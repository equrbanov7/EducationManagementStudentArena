"""PDF-dəki imzaların yoxlanması — DÜŞMƏN girişi üçün.

* Fayl BU prosesdə oxunmur: ``pdf_worker`` onu ayrıca prosesdə, vaxt / CPU / yaddaş limiti ilə açır və yalnız
  faktları qaytarır (``services.pdf_sandbox``); burada faktlar bazadakı sertifikatlarla tutuşdurulur;
* ölçü həddi, fayldakı sıxılmış axınların açılma həddi, imza və dəyişiklik qatlarının sayına hədd;
* şəbəkəyə çıxış YOXDUR: fayldakı ünvanlara (AIA / CRL / OCSP) heç vaxt müraciət edilmir;
* etibar yalnız BU təşkilatın bazadakı sertifikatlarına görədir — fayla qoyulmuş sertifikatlardan zəncir
  qurulmur, onlardan yalnız imzanın riyazi yoxlanması üçün açıq açar götürülür;
* hər xəta «oxunmur» nəticəsinə çevrilir, çağıran istisna görmür; yoxlama yerləri tutulubsa nəticə ``BUSY``-dir.

Fayl yalnız o halda ``VALID``-dir ki, bütün imzalar etibarlıdır VƏ sonuncusu faylın hamısını əhatə edir. Möhürdən
sonra əlavə edilən hər şey (hətta forma / qeyd / yad şəxsin görünən imzası) nəticəni pisləşdirir: belə
əlavələrlə səhifənin üstünə başqa mətn çəkmək olur. Bir neçə şəxs və sonda möhür olanda əvvəlki imzalar yalnız
sonrakı dəyişikliklər görünməyən imzalardan ibarətdirsə qüvvədədir (``pdf_worker.later_changes``).

ŞƏXSİ imzanın nə vaxt atıldığını PDF yox, serverin ``PersonSignature`` qeydi deyir: həmin qeyd varsa, sonradan
adi qaydada ləğv edilmiş sertifikatla atılmış köhnə imza qüvvədə qalır. Qeyd yoxdursa əvvəlki sərt qayda işləyir.
"""

from __future__ import annotations

import datetime as dt
import enum
import hashlib
import logging
from dataclasses import dataclass

from django.conf import settings
from django.db import DatabaseError
from django.utils import timezone

from pyhanko_certvalidator import CertificateValidator, ValidationContext

from ..models import (
    AuthorityKind,
    CertificateAuthority,
    CertificateKind,
    CertificateStatus,
    PersonSignature,
    SigningCertificate,
)
from .pdf_sandbox import Pool, SandboxBusy, SandboxRejected, run
from .sealing import run_coroutine, to_asn1
from .tenant import organization_context, organization_id

logger = logging.getLogger("digital_signatures")

DEFAULT_MAX_MB = 20
_MIB = 1024 * 1024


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
    #: Yoxlama aparılmadı (yer yoxdur) — fayl haqqında heç nə demir.
    BUSY = "busy"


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

    def find(self, facts: dict) -> SigningCertificate | None:
        if not facts["serial"]:
            return None
        row = (
            SigningCertificate.objects.select_related("issuer")
            .filter(organization_id=self._organization_id, serial=facts["serial"])
            .first()
        )
        if row is None:
            return None
        ours = hashlib.sha256(to_asn1(row.certificate_pem).dump()).hexdigest()
        return row if ours == facts["certificate_sha256"] else None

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


def _evidence(facts: dict, row: SigningCertificate) -> PersonSignature | None:
    """Məhz BU imzanın serverdəki qeydi: sertifikat, imzanın qiyməti, imzalanmış xüsusiyyətlər və faylın o anki
    baytları birlikdə uyğun gəlməlidir."""
    if row.kind != CertificateKind.PERSON or not facts["file_sha256"]:
        return None
    return PersonSignature.objects.filter(
        organization_id=row.organization_id,
        certificate=row,
        signature_sha256=facts["signature_sha256"],
        signed_attributes_sha256=facts["signed_attributes_sha256"],
        output_sha256=facts["file_sha256"],
    ).first()


def _report(facts: dict, trust: _TrustStore, now: dt.datetime) -> SignatureReport:
    if facts["state"] == "unsupported":
        return SignatureReport(verdict=Verdict.UNKNOWN_SIGNER, field_name=facts["field_name"])
    if facts["state"] != "read":
        # Zədələnmiş imza bütün faylı «oxunmur» etmir.
        logger.info("digital_signatures: imza oxunmadı (%s)", facts.get("problem", ""))
        return SignatureReport(verdict=Verdict.MODIFIED, field_name=facts["field_name"])
    intact, modified_after = facts["intact"], facts["modified_after"]
    claimed_time = dt.datetime.fromisoformat(facts["claimed_time"]) if facts["claimed_time"] else None
    row = trust.find(facts)
    trusted = row is not None and trust.chain_is_valid(row)
    status_now = status_then = None
    if row is not None:
        status_now = str(row.status_at(now))
        status_then = str(row.status_at(claimed_time or now))
    evidence = _evidence(facts, row) if trusted and intact else None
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
        field_name=facts["field_name"],
        signer=(row.subject if row is not None else facts["signer"])[:300],
        kind=row.kind if row is not None else "",
        claimed_time=claimed_time,
        intact=intact,
        covers_whole_file=facts["covers_whole_file"],
        modified_after=modified_after,
        trusted=trusted,
        status_now=status_now,
        status_at_signing=status_then,
        valid_from=row.not_before if row is not None else None,
        valid_until=row.not_after if row is not None else None,
        recorded_time=evidence.signed_at if evidence is not None else None,
    )


def _judge(signatures: list[dict], organization) -> PdfInspection:
    if not signatures:
        return PdfInspection(Verdict.NO_SIGNATURE)
    now = timezone.now()
    with organization_context(organization):
        trust = _TrustStore(organization)
        reports = tuple(_report(facts, trust, now) for facts in signatures)
    verdicts = {report.verdict for report in reports}
    if not any(report.covers_whole_file for report in reports):
        verdicts.add(Verdict.MODIFIED)
    return PdfInspection(next(verdict for verdict in _SEVERITY if verdict in verdicts), reports)


def inspect_pdf(pdf_bytes: bytes, *, organization, pool: Pool = Pool.STAFF) -> PdfInspection:
    """Fayldakı bütün imzalar və yekun nəticə. İstisna atmır (oxunmayan fayl → ``UNREADABLE``).

    :param pool: girişsiz səhifə ``Pool.PUBLIC`` verməlidir — onun yerləri işçilərinkindən ayrıdır.
    """
    data = bytes(pdf_bytes or b"")
    if not data.startswith(b"%PDF-") or len(data) > max_bytes():
        return PdfInspection(Verdict.UNREADABLE)
    try:
        facts, _body = run({"op": "facts"}, data, pool=pool)
    except SandboxBusy:
        return PdfInspection(Verdict.BUSY)
    except SandboxRejected as exc:
        logger.info("digital_signatures: PDF oxunmadı (%s)", exc)
        return PdfInspection(Verdict.UNREADABLE)
    try:
        return _judge(facts["signatures"], organization)
    except DatabaseError:
        logger.exception("digital_signatures: imza yoxlaması bazadan oxuya bilmədi")
        return PdfInspection(Verdict.UNREADABLE)
    except Exception as exc:  # noqa: BLE001 — düşmən girişi: hər xəta «oxunmur»dur, 500 yox
        logger.info("digital_signatures: PDF oxunmadı (%s)", type(exc).__name__)
        return PdfInspection(Verdict.UNREADABLE)


__all__ = ["PdfInspection", "SignatureReport", "Verdict", "inspect_pdf"]
