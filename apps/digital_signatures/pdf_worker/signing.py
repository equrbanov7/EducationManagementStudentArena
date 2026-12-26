"""İmzanın PDF-ə yerləşdirilməsi: deterministik hazırlıq və brauzerdə yaranmış şəxsi imza.

``open_session`` qurumun möhürü ilə (``services.sealing``) ortaqdır. Şəxsi imzanın iki addımı arasında fayl
SAXLANMIR: ``to_be_signed`` və ``embed_signature`` eyni girişdən eyni hazırlığı qurur, ikinci addımda isə baytlar
birincidəki ilə tutuşdurulur.
"""

from __future__ import annotations

import asyncio
import datetime as dt
import hashlib
from io import BytesIO

from asn1crypto import x509 as asn1_x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from pyhanko.pdf_utils import generic
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from pyhanko.sign import signers
from pyhanko.sign.fields import SigSeedSubFilter, enumerate_sig_fields
from pyhanko.sign.signers.pdf_cms import PdfCMSSignedAttributes, Signer
from pyhanko_certvalidator.registry import SimpleCertificateStore

DIGEST = "sha256"
SEAL_PREFIX = "ElektronMohur"
PERSON_PREFIX = "SexsiImza"
#: P-256 ECDSA imzasının (DER) ən böyük uzunluğu — imza sahəsinin ölçüsü bununla hesablanır.
MAX_ECDSA_P256 = 72


class MismatchError(Exception):
    """Fayl hazırlanmış imzaya uyğun gəlmir."""


class _DeterministicWriter(IncrementalPdfFileWriter):
    """Sənədin metadata-sına toxunmur: kitabxana ora «indi»ki vaxtı yazardı və baytlar hər dəfə fərqlənərdi."""

    def _update_meta(self):
        return None


def _free_field_name(writer, prefix: str) -> str:
    taken = {name for name, _value, _field in enumerate_sig_fields(writer)}
    number = 1
    while f"{prefix}{number}" in taken:
        number += 1
    return f"{prefix}{number}"


def open_session(data: bytes, *, signer: Signer, reason: str, signing_time: dt.datetime, prefix: str = SEAL_PREFIX):
    # MuPDF-in yazdığı xref cədvəlində boş obyektin nömrəsi 65536 ola bilər — «strict» oxucu bunu rədd edir.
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


class _BrowserSigner(Signer):
    """İmzanı özü yaratmır: yalnız ƏVVƏLCƏDƏN hesablanmış baytlar üçün hazır imzanı verir."""

    def __init__(self, certificate: bytes, chain, *, expected: bytes = b"", signature: bytes = b""):
        self._expected, self._signature = expected, signature
        super().__init__(
            signing_cert=asn1_x509.Certificate.load(certificate),
            cert_registry=SimpleCertificateStore.from_certs([asn1_x509.Certificate.load(der) for der in chain]),
        )

    async def async_sign_raw(self, data: bytes, digest_algorithm: str, dry_run=False) -> bytes:
        if dry_run:
            return bytes(MAX_ECDSA_P256)
        if digest_algorithm != DIGEST or not self._expected or data != self._expected:
            raise MismatchError
        public_key = serialization.load_der_public_key(self.signing_cert.public_key.dump())
        public_key.verify(self._signature, data, ec.ECDSA(hashes.SHA256()))
        return self._signature


async def _prepared(data: bytes, signer: Signer, *, reason: str, signing_time: dt.datetime):
    session = open_session(data, signer=signer, reason=reason, signing_time=signing_time, prefix=PERSON_PREFIX)
    reserved = await session.estimate_signature_container_size(None)
    document = session.prepare_tbs_document(None, bytes_reserved=reserved)
    digest, output = document.digest_tbs_document()
    return document, digest.document_digest, output


def to_be_signed(data: bytes, *, certificate: bytes, chain, reason: str, signing_time: dt.datetime) -> bytes:
    signer = _BrowserSigner(certificate, chain)

    async def compute():
        document, digest, _output = await _prepared(data, signer, reason=reason, signing_time=signing_time)
        attributes = await signer.signed_attrs(
            digest,
            DIGEST,
            attr_settings=PdfCMSSignedAttributes(signing_time=signing_time),
            use_pades=document.use_pades,
        )
        return attributes.dump()

    return asyncio.run(compute())


def embed_signature(
    data: bytes,
    *,
    certificate: bytes,
    chain,
    reason: str,
    signing_time: dt.datetime,
    to_sign: bytes,
    signature: bytes,
) -> bytes:
    """``signature`` — DER; ``to_sign`` — hazırlıq addımının verdiyi baytlar."""
    signer = _BrowserSigner(certificate, chain, expected=to_sign, signature=signature)

    async def finish():
        document, digest, output = await _prepared(data, signer, reason=reason, signing_time=signing_time)
        await document.perform_signature(
            document_digest=digest, pdf_cms_signed_attrs=PdfCMSSignedAttributes(signing_time=signing_time)
        )
        return output.getvalue()

    return asyncio.run(finish())


__all__ = [
    "DIGEST",
    "MAX_ECDSA_P256",
    "PERSON_PREFIX",
    "SEAL_PREFIX",
    "embed_signature",
    "open_session",
    "to_be_signed",
]
