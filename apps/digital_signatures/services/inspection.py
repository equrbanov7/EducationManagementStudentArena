"""PDF-dəki imzaların yoxlanması — DÜŞMƏN girişi üçün.

* Ölçü həddi, fayldakı sıxılmış axınların açılma həddi, imza və dəyişiklik qatlarının sayına hədd;
* şəbəkəyə çıxış YOXDUR: fayldakı ünvanlara (AIA / CRL / OCSP) heç vaxt müraciət edilmir;
* etibar yalnız BU təşkilatın bazadakı sertifikatlarına görədir — fayla qoyulmuş sertifikatlardan zəncir
  qurulmur, onlardan yalnız imzanın riyazi yoxlanması üçün açıq açar götürülür;
* hər xəta «oxunmur» nəticəsinə çevrilir, çağıran istisna görmür.

Fayl yalnız o halda ``VALID``-dir ki, bütün imzalar etibarlıdır VƏ sonuncusu faylın hamısını əhatə edir. Möhürdən
sonra əlavə edilən hər şey (hətta forma / qeyd / yad şəxsin görünən imzası) nəticəni pisləşdirir: belə
əlavələrlə səhifənin üstünə başqa mətn çəkmək olur. Bir neçə şəxs və sonda möhür olanda əvvəlki imzalar yalnız
sonrakı dəyişikliklər görünməyən imzalardan ibarətdirsə qüvvədədir (``services.later_changes``).

ŞƏXSİ imzanın nə vaxt atıldığını PDF yox, serverin ``PersonSignature`` qeydi deyir: həmin qeyd varsa, sonradan
adi qaydada ləğv edilmiş sertifikatla atılmış köhnə imza qüvvədə qalır. Qeyd yoxdursa əvvəlki sərt qayda işləyir.
"""

from __future__ import annotations

import datetime as dt
import enum
import hashlib
import logging
from dataclasses import dataclass
from io import BytesIO

from django.conf import settings
from django.db import DatabaseError
from django.utils import timezone

from pyhanko.pdf_utils.decode_limits import DecodeLimits, DocumentDecodeBudget, StreamDecodeLimits
from pyhanko.pdf_utils.misc import PdfDecodeLimitError
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign.diff_analysis import ModificationLevel
from pyhanko.sign.fields import enumerate_sig_fields
from pyhanko.sign.validation.generic_cms import validate_sig_integrity
from pyhanko.sign.validation.pdf_embedded import EmbeddedPdfSignature
from pyhanko.sign.validation.status import SignatureCoverageLevel
from pyhanko_certvalidator import CertificateValidator, ValidationContext

from ..models import (
    AuthorityKind,
    CertificateAuthority,
    CertificateKind,
    CertificateStatus,
    PersonSignature,
    SigningCertificate,
)
from .later_changes import LATER_SIGNATURES_ONLY
from .sealing import run_coroutine, to_asn1
from .tenant import organization_context, organization_id

logger = logging.getLogger("digital_signatures")

DEFAULT_MAX_MB = 20
MAX_SIGNATURES = 20
MAX_REVISIONS = 40
_MIB = 1024 * 1024
_SUPPORTED_SUBFILTERS = frozenset({"/ETSI.CAdES.detached", "/adbe.pkcs7.detached"})
_DECODE_LIMITS = DecodeLimits(
    per_stream=StreamDecodeLimits(max_output_size=32 * _MIB),
    document_budget=DocumentDecodeBudget(base_allowance=64 * _MIB, max_ratio=4),
)
_MODIFICATION_ALLOWED = frozenset(
    {ModificationLevel.NONE, ModificationLevel.LTA_UPDATES, ModificationLevel.FORM_FILLING}
)


class Verdict(str, enum.Enum):
    VALID = "valid"
    #: Möhürdən sonra dəyişdirilib və ya imza məzmuna uyğun gəlmir.
    MODIFIED = "modified"
    #: Sertifikat ləğv edilib / dayandırılıb.
    REVOKED = "revoked"
    #: İmza vaxtı sertifikatın qüvvədə olduğu müddətdən kənardır.
    EXPIRED = "expired"
    #: İmzalayan bu təşkilatın sertifikat siyahısında yoxdur.
    UNKNOWN_SIGNER = "unknown_signer"
    NO_SIGNATURE = "no_signature"
    UNREADABLE = "unreadable"


@dataclass(frozen=True)
class SignatureReport:
    """Bir imzanın faktları. ``signer`` fayldan gəlir — yad imzada etibarsız mətndir."""

    verdict: Verdict
    field_name: str = ""
    signer: str = ""
    kind: str = ""
    claimed_time: dt.datetime | None = None
    #: İmza məzmuna riyazi olaraq uyğundur.
    intact: bool = False
    covers_whole_file: bool = False
    modified_after: bool = False
    #: Zəncir bu təşkilatın kökünə çıxır.
    trusted: bool = False
    status_now: str | None = None
    status_at_signing: str | None = None
    valid_from: dt.datetime | None = None
    valid_until: dt.datetime | None = None
    #: Şəxsi imzanın SERVERDƏ qeydə alınmış vaxtı; ``None`` — belə qeyd yoxdur.
    recorded_time: dt.datetime | None = None


@dataclass(frozen=True)
class PdfInspection:
    verdict: Verdict
    signatures: tuple[SignatureReport, ...] = ()

    @property
    def is_valid(self) -> bool:
        return self.verdict is Verdict.VALID


class _Rejected(Exception):
    """Fayl həddi aşır — «oxunmur»."""


#: Bir neçə imza olanda faylın yekun nəticəsi — ən pisi.
_SEVERITY = (Verdict.MODIFIED, Verdict.REVOKED, Verdict.UNKNOWN_SIGNER, Verdict.EXPIRED, Verdict.VALID)


def max_bytes() -> int:
    try:
        megabytes = int(getattr(settings, "ESD_PDF_INSPECT_MAX_MB", DEFAULT_MAX_MB))
    except (TypeError, ValueError):
        megabytes = DEFAULT_MAX_MB
    return max(1, megabytes) * _MIB


class _TrustStore:
    """Təşkilatın bazadakı sertifikatları (yalnız DER üst-üstə düşəndə tanınır)."""

    def __init__(self, organization):
        self._organization_id = organization_id(organization)
        authorities = list(CertificateAuthority.objects.filter(organization_id=self._organization_id))
        self.roots = [to_asn1(a.certificate_pem) for a in authorities if a.kind == AuthorityKind.ROOT]
        self.intermediates = [to_asn1(a.certificate_pem) for a in authorities if a.kind == AuthorityKind.ISSUING]

    def find(self, certificate) -> SigningCertificate | None:
        serial = certificate.serial_number
        if serial <= 0 or serial.bit_length() > 160:
            return None
        row = (
            SigningCertificate.objects.select_related("issuer")
            .filter(organization_id=self._organization_id, serial=format(serial, "x"))
            .first()
        )
        if row is None or to_asn1(row.certificate_pem).dump() != certificate.dump():
            return None
        return row

    def chain_is_valid(self, row: SigningCertificate) -> bool:
        """Zəncirin kriptoqrafik yoxlanması; müddət və ləğv ayrıca, bazadan qiymətləndirilir."""
        if not self.roots:
            return False
        context = ValidationContext(
            trust_roots=self.roots,
            other_certs=self.intermediates,
            moment=row.not_before + (row.not_after - row.not_before) / 2,
            allow_fetching=False,
            revocation_mode="soft-fail",
        )
        validator = CertificateValidator(to_asn1(row.certificate_pem), validation_context=context)
        try:
            run_coroutine(validator.async_validate_usage({"non_repudiation"}))
        except Exception:  # noqa: BLE001 — istənilən zəncir xətası = etibar yoxdur
            return False
        return True


def _evidence(embedded: EmbeddedPdfSignature, data: bytes, row: SigningCertificate) -> PersonSignature | None:
    """Məhz BU imzanın serverdəki qeydi: sertifikat, imzanın qiyməti, imzalanmış xüsusiyyətlər və faylın o anki
    baytları birlikdə uyğun gəlməlidir."""
    if row.kind != CertificateKind.PERSON:
        return None
    start, _first, tail, length = (int(value) for value in embedded.byte_range)
    signed_attributes = embedded.signer_info["signed_attrs"].untag().dump()
    if start != 0:
        return None
    return PersonSignature.objects.filter(
        organization_id=row.organization_id,
        certificate=row,
        signature_sha256=hashlib.sha256(embedded.signer_info["signature"].native).hexdigest(),
        signed_attributes_sha256=hashlib.sha256(signed_attributes).hexdigest(),
        output_sha256=hashlib.sha256(data[: tail + length]).hexdigest(),
    ).first()


def _aware(moment):
    if moment is not None and timezone.is_naive(moment):
        return moment.replace(tzinfo=dt.timezone.utc)
    return moment


def _report(reader, name: str, field, trust: _TrustStore, now: dt.datetime, data: bytes) -> SignatureReport:
    """Bir imzanın hesabatı. Zədələnmiş imza bütün faylı «oxunmur» etmir — ``MODIFIED`` kimi görünür."""
    try:
        embedded = EmbeddedPdfSignature(reader, field, name)
        subfilter = str(embedded.sig_object.get("/SubFilter", ""))
        if str(embedded.sig_object_type) != "/Sig" or subfilter not in _SUPPORTED_SUBFILTERS:
            return SignatureReport(verdict=Verdict.UNKNOWN_SIGNER, field_name=str(name)[:100])
        return _evaluate(embedded, trust, now, data)
    except (DatabaseError, PdfDecodeLimitError):
        raise
    except Exception as exc:  # noqa: BLE001 — imza sahəsi düşmən girişidir
        logger.info("digital_signatures: imza oxunmadı (%s)", type(exc).__name__)
        return SignatureReport(verdict=Verdict.MODIFIED, field_name=str(name)[:100])


def _evaluate(embedded: EmbeddedPdfSignature, trust: _TrustStore, now: dt.datetime, data: bytes) -> SignatureReport:
    embedded.compute_integrity_info(diff_policy=LATER_SIGNATURES_ONLY)
    coverage = embedded.summarise_integrity_info()["coverage"]
    level = getattr(embedded.diff_result, "modification_level", ModificationLevel.OTHER)
    modified_after = coverage < SignatureCoverageLevel.ENTIRE_REVISION or level not in _MODIFICATION_ALLOWED
    digest_ok, signature_ok = validate_sig_integrity(
        embedded.signer_info,
        embedded.signer_cert,
        expected_content_type="data",
        actual_digest=embedded.compute_digest(),
    )
    intact = digest_ok and signature_ok
    claimed_time = _aware(embedded.self_reported_timestamp)
    row = trust.find(embedded.signer_cert)
    trusted = row is not None and trust.chain_is_valid(row)
    status_now = status_then = None
    if row is not None:
        status_now = str(row.status_at(now))
        status_then = str(row.status_at(claimed_time or now))
    evidence = _evidence(embedded, data, row) if trusted and intact else None
    # Vaxtı kənar mərkəz təsdiqləmir, ona görə ləğv edilmiş sertifikatın «əvvəlki tarixli» imzasına da inanılmır.
    revoked = {CertificateStatus.REVOKED.value, CertificateStatus.SUSPENDED.value}
    if not intact or modified_after:
        verdict = Verdict.MODIFIED
    elif not trusted:
        verdict = Verdict.UNKNOWN_SIGNER
    elif evidence is not None and row.signature_stands(evidence.signed_at):
        verdict = Verdict.VALID
    elif status_now in revoked:
        verdict = Verdict.REVOKED
    elif status_then != CertificateStatus.ACTIVE.value:
        verdict = Verdict.EXPIRED
    else:
        verdict = Verdict.VALID
    return SignatureReport(
        verdict=verdict,
        field_name=str(embedded.field_name)[:100],
        signer=(row.subject if row is not None else embedded.signer_cert.subject.human_friendly)[:300],
        kind=row.kind if row is not None else "",
        claimed_time=claimed_time,
        intact=intact,
        covers_whole_file=coverage == SignatureCoverageLevel.ENTIRE_FILE,
        modified_after=modified_after,
        trusted=trusted,
        status_now=status_now,
        status_at_signing=status_then,
        valid_from=row.not_before if row is not None else None,
        valid_until=row.not_after if row is not None else None,
        recorded_time=evidence.signed_at if evidence is not None else None,
    )


def _inspect(data: bytes, organization) -> PdfInspection:
    reader = PdfFileReader(BytesIO(data), strict=False, decode_limits=_DECODE_LIMITS)
    if reader.encrypted or reader.total_revisions > MAX_REVISIONS:
        raise _Rejected
    fields = []
    for name, _value, field in enumerate_sig_fields(reader, filled_status=True):
        fields.append((name, field))
        if len(fields) > MAX_SIGNATURES:
            raise _Rejected
    if not fields:
        return PdfInspection(Verdict.NO_SIGNATURE)
    now = timezone.now()
    with organization_context(organization):
        trust = _TrustStore(organization)
        reports = tuple(_report(reader, name, field, trust, now, data) for name, field in fields)
    verdicts = {report.verdict for report in reports}
    if not any(report.covers_whole_file for report in reports):
        verdicts.add(Verdict.MODIFIED)
    return PdfInspection(next(verdict for verdict in _SEVERITY if verdict in verdicts), reports)


def inspect_pdf(pdf_bytes: bytes, *, organization) -> PdfInspection:
    """Fayldakı bütün imzalar və yekun nəticə. İstisna atmır (oxunmayan fayl → ``UNREADABLE``)."""
    data = bytes(pdf_bytes or b"")
    if not data.startswith(b"%PDF-") or len(data) > max_bytes():
        return PdfInspection(Verdict.UNREADABLE)
    try:
        return _inspect(data, organization)
    except DatabaseError:
        logger.exception("digital_signatures: imza yoxlaması bazadan oxuya bilmədi")
        return PdfInspection(Verdict.UNREADABLE)
    except Exception as exc:  # noqa: BLE001 — düşmən girişi: hər xəta «oxunmur»dur, 500 yox
        logger.info("digital_signatures: PDF oxunmadı (%s)", type(exc).__name__)
        return PdfInspection(Verdict.UNREADABLE)


__all__ = ["PdfInspection", "SignatureReport", "Verdict", "inspect_pdf"]
