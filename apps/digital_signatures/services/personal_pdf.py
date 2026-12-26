"""Şəxsi imzanın PDF tərəfi. Fayl başqasınındır, ona görə hər iki addım ayrıca prosesdə gedir (``pdf_sandbox``)."""

from __future__ import annotations

import base64
import datetime as dt

from django.utils import timezone

from ..models import SigningCertificate
from . import pdf_sandbox
from .errors import SealingError
from .sealing import reason_text, to_asn1


def _job(op: str, row: SigningCertificate, reason: str, signing_time: dt.datetime, **extra: bytes) -> dict:
    # Bazadan UTC ilə qayıdan vaxt eyni baytları versin deyə həmişə eyni saat qurşağında yazılır.
    moment = timezone.localtime(signing_time).replace(microsecond=0)
    chain = [row.issuer, row.issuer.parent]
    return {
        "op": op,
        "certificate": _b64(to_asn1(row.certificate_pem).dump()),
        "chain": [_b64(to_asn1(authority.certificate_pem).dump()) for authority in chain],
        "reason": reason_text(reason),
        "signing_time": moment.isoformat(),
        **{name: _b64(value) for name, value in extra.items()},
    }


def _b64(value: bytes) -> str:
    return base64.b64encode(value).decode()


def _run(job: dict, data: bytes) -> bytes:
    """:raises pdf_sandbox.SandboxBusy: yer yoxdur — faylla bağlı deyil."""
    try:
        _facts, body = pdf_sandbox.run(job, data)
    except pdf_sandbox.SandboxRejected as exc:
        raise SealingError(f"PDF imzalanmadı: {exc}") from exc
    return body


def to_be_signed(data: bytes, row: SigningCertificate, *, reason: str, signing_time: dt.datetime) -> bytes:
    return _run(_job("to_be_signed", row, reason, signing_time), data)


def embed_signature(
    data: bytes, row: SigningCertificate, *, reason: str, signing_time: dt.datetime, to_sign: bytes, signature: bytes
) -> bytes:
    """``signature`` — DER; ``to_sign`` — hazırlıq addımının verdiyi baytlar."""
    return _run(_job("embed", row, reason, signing_time, to_sign=to_sign, signature=signature), data)


__all__ = ["embed_signature", "to_be_signed"]
