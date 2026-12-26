"""Kriptoqrafik imzalayıcı hook-u (AGENTS naxış 3): imza app-ı özünü qeyd edir, ESD onu tanımır.

İmzalayıcı ``SignRequest`` alır və imzanın istinadını (mətn, ≤255) qaytarır; istisna atarsa imza addımı tamamlanmır.
Qeyd yoxdursa imza yalnız hesab təsdiqidir (``signature_ref`` = NULL).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass

from ..errors import EsdError


@dataclass(frozen=True)
class SignRequest:
    organization: object
    actor: object
    document_id: str
    version_id: str
    step_id: str
    sha256: str
    original_name: str
    #: Dondurulmuş versiyanın yoxlanmış açıq məzmunu (yalnız lazım olanda oxunur).
    read_file: Callable[[], bytes]


Signer = Callable[[SignRequest], str]
_signer: Signer | None = None


def register_document_signer(signer: Signer | None) -> None:
    """``AppConfig.ready()``-dən çağırılır; ``None`` — hesab təsdiqinə qayıdış."""
    global _signer
    _signer = signer


def signature_for(request: SignRequest) -> str | None:
    if _signer is None:
        return None
    reference = _signer(request)
    if not isinstance(reference, str) or not 0 < len(reference) <= 255:
        raise EsdError("signature.failed", "Signer returned no usable reference.")
    return reference


__all__ = ["SignRequest", "register_document_signer", "signature_for"]
