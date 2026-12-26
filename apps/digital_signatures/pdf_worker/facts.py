"""PDF-dəki imzaların faktları (kim olduğuna və etibara QƏRAR VERMİR — onu ``services.inspection`` bazadan edir)."""

from __future__ import annotations

import datetime as dt
import hashlib
from io import BytesIO

from pyhanko.pdf_utils.decode_limits import DecodeLimits, DocumentDecodeBudget, StreamDecodeLimits
from pyhanko.pdf_utils.misc import PdfDecodeLimitError
from pyhanko.pdf_utils.reader import PdfFileReader
from pyhanko.sign.diff_analysis import ModificationLevel
from pyhanko.sign.fields import enumerate_sig_fields
from pyhanko.sign.validation.generic_cms import validate_sig_integrity
from pyhanko.sign.validation.pdf_embedded import EmbeddedPdfSignature
from pyhanko.sign.validation.status import SignatureCoverageLevel

from .later_changes import LATER_SIGNATURES_ONLY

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


class RejectedError(Exception):
    """Fayl həddi aşır — «oxunmur»."""


def _utc(moment) -> str:
    if moment is None:
        return ""
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=dt.timezone.utc)
    return moment.isoformat()


def _covered_prefix(embedded: EmbeddedPdfSignature, data: bytes) -> str:
    """İmza qoyulan andakı faylın həşi; imza faylın əvvəlindən başlamırsa boşdur."""
    start, _first, tail, length = (int(value) for value in embedded.byte_range)
    return hashlib.sha256(data[: tail + length]).hexdigest() if start == 0 else ""


def _signature(embedded: EmbeddedPdfSignature, data: bytes) -> dict:
    embedded.compute_integrity_info(diff_policy=LATER_SIGNATURES_ONLY)
    coverage = embedded.summarise_integrity_info()["coverage"]
    level = getattr(embedded.diff_result, "modification_level", ModificationLevel.OTHER)
    digest_ok, signature_ok = validate_sig_integrity(
        embedded.signer_info,
        embedded.signer_cert,
        expected_content_type="data",
        actual_digest=embedded.compute_digest(),
    )
    certificate = embedded.signer_cert
    serial = certificate.serial_number
    return {
        "state": "read",
        "intact": bool(digest_ok and signature_ok),
        "covers_whole_file": coverage == SignatureCoverageLevel.ENTIRE_FILE,
        "modified_after": coverage < SignatureCoverageLevel.ENTIRE_REVISION or level not in _MODIFICATION_ALLOWED,
        "claimed_time": _utc(embedded.self_reported_timestamp),
        "signer": certificate.subject.human_friendly[:300],
        "serial": format(serial, "x") if 0 < serial and serial.bit_length() <= 160 else "",
        "certificate_sha256": hashlib.sha256(certificate.dump()).hexdigest(),
        "signature_sha256": hashlib.sha256(embedded.signer_info["signature"].native).hexdigest(),
        "signed_attributes_sha256": hashlib.sha256(embedded.signer_info["signed_attrs"].untag().dump()).hexdigest(),
        "file_sha256": _covered_prefix(embedded, data),
    }


def _facts(reader, name, field, data: bytes) -> dict:
    """Bir imza. Zədələnmiş imza bütün faylı «oxunmur» etmir — ayrıca vəziyyətlə qaytarılır."""
    label = {"field_name": str(name)[:100]}
    try:
        embedded = EmbeddedPdfSignature(reader, field, name)
        subfilter = str(embedded.sig_object.get("/SubFilter", ""))
        if str(embedded.sig_object_type) != "/Sig" or subfilter not in _SUPPORTED_SUBFILTERS:
            return {**label, "state": "unsupported"}
        return {**label, **_signature(embedded, data)}
    except (PdfDecodeLimitError, MemoryError):
        raise
    except Exception as exc:  # noqa: BLE001 — imza sahəsi düşmən girişidir
        return {**label, "state": "damaged", "problem": type(exc).__name__}


def read(data: bytes) -> list[dict]:
    reader = PdfFileReader(BytesIO(data), strict=False, decode_limits=_DECODE_LIMITS)
    if reader.encrypted or reader.total_revisions > MAX_REVISIONS:
        raise RejectedError
    fields = []
    for name, _value, field in enumerate_sig_fields(reader, filled_status=True):
        fields.append((name, field))
        if len(fields) > MAX_SIGNATURES:
            raise RejectedError
    return [_facts(reader, name, field, data) for name, field in fields]


__all__ = ["RejectedError", "read"]
