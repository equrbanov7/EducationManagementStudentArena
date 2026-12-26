"""Şəxsi imzanın PDF tərəfi: imzalanacaq baytların hesablanması və brauzerdən gələn imzanın yerləşdirilməsi.

Fayl iki addım arasında SAXLANMIR. ``to_be_signed`` və ``embed_signature`` eyni girişdən eyni hazırlığı qurur
(``sealing.open_session`` deterministikdir), ikinci addımda isə baytlar birincidəki ilə tutuşdurulur.
"""

from __future__ import annotations

import datetime as dt

from django.utils import timezone

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from pyhanko.sign.signers.pdf_cms import PdfCMSSignedAttributes, Signer
from pyhanko_certvalidator.registry import SimpleCertificateStore

from ..models import SigningCertificate
from .errors import SealingError
from .sealing import DIGEST, MAX_ECDSA_P256, open_session, reason_text, run_coroutine, to_asn1

FIELD_PREFIX = "SexsiImza"


class _BrowserSigner(Signer):
    """İmzanı özü yaratmır: yalnız ƏVVƏLCƏDƏN hesablanmış baytlar üçün hazır imzanı verir."""

    def __init__(self, row: SigningCertificate, *, expected: bytes = b"", signature: bytes = b""):
        self._expected, self._signature = expected, signature
        chain = [to_asn1(authority.certificate_pem) for authority in (row.issuer, row.issuer.parent)]
        super().__init__(
            signing_cert=to_asn1(row.certificate_pem), cert_registry=SimpleCertificateStore.from_certs(chain)
        )

    async def async_sign_raw(self, data: bytes, digest_algorithm: str, dry_run=False) -> bytes:
        if dry_run:
            return bytes(MAX_ECDSA_P256)
        if digest_algorithm != DIGEST or not self._expected or data != self._expected:
            raise SealingError("Fayl hazırlanmış imzaya uyğun gəlmir.")
        public_key = serialization.load_der_public_key(self.signing_cert.public_key.dump())
        public_key.verify(self._signature, data, ec.ECDSA(hashes.SHA256()))
        return self._signature


def _moment(signing_time: dt.datetime) -> dt.datetime:
    """Bazadan UTC ilə qayıdan vaxt eyni baytları versin deyə həmişə eyni saat qurşağında yazılır."""
    return timezone.localtime(signing_time).replace(microsecond=0)


async def _prepared(data: bytes, signer: Signer, *, reason: str, signing_time: dt.datetime):
    session = open_session(
        data, signer=signer, reason=reason_text(reason), signing_time=signing_time, prefix=FIELD_PREFIX
    )
    reserved = await session.estimate_signature_container_size(None)
    document = session.prepare_tbs_document(None, bytes_reserved=reserved)
    digest, output = document.digest_tbs_document()
    return document, digest.document_digest, output


def to_be_signed(data: bytes, row: SigningCertificate, *, reason: str, signing_time: dt.datetime) -> bytes:
    moment, signer = _moment(signing_time), _BrowserSigner(row)

    async def compute():
        document, digest, _output = await _prepared(data, signer, reason=reason, signing_time=moment)
        attributes = await signer.signed_attrs(
            digest,
            DIGEST,
            attr_settings=PdfCMSSignedAttributes(signing_time=moment),
            use_pades=document.use_pades,
        )
        return attributes.dump()

    return _guarded(compute)


def embed_signature(
    data: bytes, row: SigningCertificate, *, reason: str, signing_time: dt.datetime, to_sign: bytes, signature: bytes
) -> bytes:
    """``signature`` — DER; ``to_sign`` — hazırlıq addımının verdiyi baytlar."""

    moment, signer = _moment(signing_time), _BrowserSigner(row, expected=to_sign, signature=signature)

    async def finish():
        document, digest, output = await _prepared(data, signer, reason=reason, signing_time=moment)
        await document.perform_signature(
            document_digest=digest, pdf_cms_signed_attrs=PdfCMSSignedAttributes(signing_time=moment)
        )
        return output.getvalue()

    return _guarded(finish)


def _guarded(factory) -> bytes:
    try:
        return run_coroutine(factory())
    except SealingError:
        raise
    except Exception as exc:  # noqa: BLE001 — kitabxana pozuq PDF-də müxtəlif xətalar atır
        raise SealingError(f"PDF imzalanmadı: {type(exc).__name__}") from exc


__all__ = ["FIELD_PREFIX", "embed_signature", "to_be_signed"]
