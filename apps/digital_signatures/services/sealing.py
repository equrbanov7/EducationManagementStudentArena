"""PDF-ə qurumun elektron möhürü — PAdES baseline (B-B), artımlı əlavə ilə.

* Fayl yenidən yazılmır: imza sonuna əlavə olunur, əvvəlki imzalar etibarlı qalır.
* İmza vaxtı SERVERİN saatıdır (kənar vaxt mərkəzi yoxdur) — bu, imzanın xüsusiyyətlərində açıq yazılır.
* **Determinizm**: eyni fayl + eyni sertifikat + eyni ``signing_time`` → eyni baytlar (RFC 6979 ECDSA, fayl
  identifikatoru məzmundan törəyir). ``apps.verification`` buna söykənir: sənəd təkrar yüklənəndə yenidən qurulur
  və baytları saxlanmış həşlə tutuşdurulur, möhürlənmiş faylı saxlamağa ehtiyac qalmır.
* Açarın hər istifadəsi audit-ə yazılır; audit alınmasa imza çağırana qaytarılmır.

Fayl BU prosesdə oxunur: ``seal_pdf``-ə yalnız sistemin özünün qurduğu və ya ``inspect_pdf``-dən keçmiş baytlar verilir.
Şəxsi imza (``services.personal_pdf``) eyni ``open_session`` addımını ayrıca prosesdə işlədir.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import hashlib
from concurrent.futures import ThreadPoolExecutor

from django.utils import timezone

from asn1crypto import pem
from asn1crypto import x509 as asn1_x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from pyhanko.sign.signers.pdf_cms import PdfCMSSignedAttributes, Signer
from pyhanko_certvalidator.registry import SimpleCertificateStore

from core.audit import log_action
from core.constants import AuditAction

from ..models import CertificateAuthority, CertificateKind, CertificateStatus, KeyWrap, SigningCertificate
from ..pdf_worker.signing import DIGEST, MAX_ECDSA_P256, open_session
from . import keyvault
from .errors import DigitalSignatureError, NoActiveSealError, SealingError
from .tenant import organization_context, organization_id

AUDIT_SEAL_USE = "digital_signatures.seal_use"
_SERVER_CLOCK_NOTE = "imza vaxtı serverin saatına görədir"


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


def has_certificate_centre(organization) -> bool:
    """Təşkilat elektron imza mərkəzini ümumiyyətlə qurubmu (möhürün işlək olub-olmadığını DEMİR)."""
    with organization_context(organization):
        return CertificateAuthority.objects.filter(organization_id=organization_id(organization)).exists()


def reason_text(reason) -> str:
    """İmzanın xüsusiyyətlərindəki «Reason»: çağıranın mətni + vaxtın mənbəyi."""
    note = " ".join(str(reason or "").split())[:200]
    return f"{note} ({_SERVER_CLOCK_NOTE})" if note else _SERVER_CLOCK_NOTE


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
    "active_seal",
    "has_active_seal",
    "has_certificate_centre",
    "reason_text",
    "run_coroutine",
    "seal_pdf",
    "to_asn1",
]
