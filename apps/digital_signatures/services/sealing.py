"""PDF-ə qurumun elektron möhürü — PAdES baseline (B-B), artımlı əlavə ilə.

* Fayl yenidən yazılmır: imza sonuna əlavə olunur, əvvəlki imzalar etibarlı qalır.
* İmza vaxtı SERVERİN saatıdır (kənar vaxt mərkəzi yoxdur) — bu, imzanın xüsusiyyətlərində açıq yazılır.
* **Determinizm**: eyni fayl + eyni sertifikat + eyni ``signing_time`` → eyni baytlar (RFC 6979 ECDSA, fayl
  identifikatoru məzmundan törəyir). ``apps.verification`` buna söykənir: sənəd təkrar yüklənəndə yenidən qurulur
  və baytları saxlanmış həşlə tutuşdurulur, möhürlənmiş faylı saxlamağa ehtiyac qalmır.
* Açarın hər istifadəsi audit-ə yazılır; audit alınmasa imza çağırana qaytarılmır.

Şəxsi imza (``services.personal_pdf``) eyni ``open_session`` addımını işlədir.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import hashlib
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO

from django.utils import timezone

from asn1crypto import pem
from asn1crypto import x509 as asn1_x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from pyhanko.pdf_utils import generic
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.sign import signers
from pyhanko.sign.fields import SigSeedSubFilter, enumerate_sig_fields
from pyhanko.sign.signers.pdf_cms import PdfCMSSignedAttributes, Signer
from pyhanko_certvalidator.registry import SimpleCertificateStore

from core.audit import log_action
from core.constants import AuditAction

from ..models import CertificateKind, CertificateStatus, KeyWrap, SigningCertificate
from . import keyvault
from .errors import DigitalSignatureError, NoActiveSealError, SealingError
from .tenant import organization_context, organization_id

AUDIT_SEAL_USE = "digital_signatures.seal_use"
DIGEST = "sha256"
_FIELD_PREFIX = "ElektronMohur"
_SERVER_CLOCK_NOTE = "imza vaxtı serverin saatına görədir"
#: P-256 ECDSA imzasının (DER) ən böyük uzunluğu — imza sahəsinin ölçüsü bununla hesablanır.
MAX_ECDSA_P256 = 72


class _SealSigner(Signer):
    """Açarı yaddaşda olan ECDSA imzalayanı; eyni məlumata həmişə eyni imzanı verir (RFC 6979)."""

    def __init__(self, *, private_key, certificate, chain):
        self._private_key = private_key
        super().__init__(signing_cert=certificate, cert_registry=SimpleCertificateStore.from_certs(chain))

    async def async_sign_raw(self, data: bytes, digest_algorithm: str, dry_run=False) -> bytes:
        if dry_run:
            return bytes(MAX_ECDSA_P256)
        if digest_algorithm != DIGEST:
            raise SealingError("Gözlənilməyən həş alqoritmi.")
        return self._private_key.sign(data, ec.ECDSA(hashes.SHA256(), deterministic_signing=True))


def to_asn1(certificate_pem: str) -> asn1_x509.Certificate:
    _name, _headers, der = pem.unarmor(certificate_pem.encode())
    return asn1_x509.Certificate.load(der)


def run_coroutine(coroutine):
    """Sinxron koddan icra; çağıran axında hadisə dövrü artıq işləyirsə ayrıca axın açılır."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coroutine)
    with ThreadPoolExecutor(max_workers=1) as pool:
        return pool.submit(asyncio.run, coroutine).result()


def _seal_rows(organization):
    return (
        SigningCertificate.objects.select_related("issuer", "issuer__parent", "organization")
        .filter(
            organization_id=organization_id(organization),
            kind=CertificateKind.ORGANIZATION_SEAL,
            key_wrap=KeyWrap.SERVER,
        )
        .order_by("-created_at")
    )


def active_seal(organization, *, moment: dt.datetime | None = None) -> SigningCertificate | None:
    """İmza ata bilən möhür sertifikatı (tenant konteksti çağırandadır)."""
    row = _seal_rows(organization).first()
    now = timezone.now()
    if row is None or any(row.status_at(at) != CertificateStatus.ACTIVE for at in {now, moment or now}):
        return None
    return row


def has_active_seal(organization) -> bool:
    with organization_context(organization):
        return active_seal(organization) is not None


def _free_field_name(writer, prefix: str) -> str:
    taken = {name for name, _value, _field in enumerate_sig_fields(writer)}
    number = 1
    while f"{prefix}{number}" in taken:
        number += 1
    return f"{prefix}{number}"


def reason_text(reason) -> str:
    """İmzanın xüsusiyyətlərindəki «Reason»: çağıranın mətni + vaxtın mənbəyi."""
    note = " ".join(str(reason or "").split())[:200]
    return f"{note} ({_SERVER_CLOCK_NOTE})" if note else _SERVER_CLOCK_NOTE


class _DeterministicWriter(IncrementalPdfFileWriter):
    """Sənədin metadata-sına toxunmur: kitabxana ora «indi»ki vaxtı yazardı və baytlar hər dəfə fərqlənərdi."""

    def _update_meta(self):
        return None


def open_session(data: bytes, *, signer: Signer, reason: str, signing_time: dt.datetime, prefix: str = _FIELD_PREFIX):
    # MuPDF-in yazdığı xref cədvəlində boş obyektin nömrəsi 65536 ola bilir — «strict» oxucu bunu rədd edir.
    writer = _DeterministicWriter(BytesIO(data), strict=False)
    # Kitabxana fayl identifikatorunun ikinci hissəsini təsadüfi verir; burada məzmundan törəyir (determinizm).
    seed = hashlib.sha256(data + signing_time.isoformat().encode()).digest()
    first = writer._document_id[0] if "/ID" in writer.prev.trailer else generic.ByteStringObject(seed[16:])
    writer._document_id = generic.ArrayObject([first, generic.ByteStringObject(seed[:16])])
    metadata = signers.PdfSignatureMetadata(
        field_name=_free_field_name(writer, prefix),
        md_algorithm=DIGEST,
        subfilter=SigSeedSubFilter.PADES,
        reason=reason,
    )
    session = signers.PdfSigner(metadata, signer=signer).init_signing_session(writer)
    session.system_time = signing_time
    return session


async def _sign(data: bytes, *, signer: Signer, reason: str, signing_time: dt.datetime) -> bytes:
    session = open_session(data, signer=signer, reason=reason, signing_time=signing_time)
    reserved = await session.estimate_signature_container_size(None)
    document = session.prepare_tbs_document(None, bytes_reserved=reserved)
    prepared, output = document.digest_tbs_document()
    await document.perform_signature(
        document_digest=prepared.document_digest,
        pdf_cms_signed_attrs=PdfCMSSignedAttributes(signing_time=signing_time),
    )
    return output.getvalue()


def seal_pdf(pdf_bytes: bytes, *, organization, reason: str, actor=None, signing_time=None) -> bytes:
    """Qurumun möhürü ilə imzalanmış PDF. ``signing_time`` verilməsə serverin indiki vaxtı.

    :raises NoActiveSealError: işlək möhür sertifikatı yoxdur (və ya ``signing_time`` onun müddətindən kənardır).
    :raises SealingError: fayl imzalana bilmədi.
    """
    moment = timezone.localtime(signing_time or timezone.now()).replace(microsecond=0)
    data = bytes(pdf_bytes)
    with organization_context(organization):
        row = active_seal(organization, moment=moment)
        if row is None:
            raise NoActiveSealError("Təşkilatın işlək elektron möhür sertifikatı yoxdur.")
        certificate = to_asn1(row.certificate_pem)
        chain = [to_asn1(authority.certificate_pem) for authority in (row.issuer, row.issuer.parent)]
        try:
            signer = _SealSigner(private_key=keyvault.load_private_key(row), certificate=certificate, chain=chain)
            note = " ".join(str(reason or "").split())[:200]
            sealed = run_coroutine(_sign(data, signer=signer, reason=reason_text(reason), signing_time=moment))
        except DigitalSignatureError:
            raise
        except Exception as exc:  # noqa: BLE001 — kitabxana pozuq PDF-də müxtəlif xətalar atır
            raise SealingError(f"PDF möhürlənmədi: {type(exc).__name__}") from exc
        log_action(
            AuditAction.CREATE,
            user=actor if getattr(actor, "pk", None) else None,
            organization=row.organization,
            resource_type=AUDIT_SEAL_USE,
            resource_id=str(row.pk),
            resource_repr=str(row)[:200],
            reason=note,
            new_values={
                "serial": row.serial,
                "input_sha256": hashlib.sha256(data).hexdigest(),
                "output_sha256": hashlib.sha256(sealed).hexdigest(),
                "signing_time": moment.isoformat(),
            },
        )
    return sealed


__all__ = [
    "DIGEST",
    "MAX_ECDSA_P256",
    "active_seal",
    "has_active_seal",
    "open_session",
    "reason_text",
    "run_coroutine",
    "seal_pdf",
    "to_asn1",
]
