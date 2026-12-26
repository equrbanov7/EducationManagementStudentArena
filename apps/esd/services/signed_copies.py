"""İmzalanmış nüsxələrin yazılışı və oxunuşu.

Hər yeni imza (və möhür) versiyanın SON nüsxəsinin üzərindədir; nüsxə yoxdursa — dondurulmuş faylın. Yazan funksiyanı
yalnız sənəd sətrini kilidləmiş çağıran işlədir.
"""

from __future__ import annotations

import os
from dataclasses import dataclass

from django.utils.translation import pgettext

from ..constants import PERSONAL_REFERENCE_PREFIX, CopyKind, EventKind, SignatureMethod, StepAction, StepStatus
from ..models import SignedCopy
from . import vault


@dataclass(frozen=True)
class SignedInput:
    """Növbəti imzanın girişi."""

    sha256: str
    data: bytes


def latest(version) -> SignedCopy | None:
    return version.signed_copies.order_by("-sequence").first()


def file_name(version) -> str:
    stem = os.path.splitext(version.original_name)[0]
    return f"{stem[:200]} ({pgettext('esd.ui', 'imzalanmış')}).pdf"


def is_sealed(version) -> bool:
    return version.signed_copies.filter(kind=CopyKind.SEAL).exists()


def current_input(version) -> SignedInput:
    row = latest(version) or version
    return SignedInput(row.sha256, vault.load(row.storage_name, sha256=row.sha256))


def add(version, *, document, data: bytes, kind, step=None) -> SignedCopy:
    """Nüsxəni şifrləyib yazır. ``vault.discard_on_error`` çağırandadır."""
    last = latest(version)
    stored = vault.store(data, organization_id=document.organization_id, document_id=document.pk)
    return SignedCopy.objects.create(
        organization_id=document.organization_id,
        version=version,
        step=step,
        kind=kind,
        sequence=last.sequence + 1 if last else 1,
        storage_name=stored.storage_name,
        sha256=stored.sha256,
        size=stored.size,
    )


def describe(copy) -> dict:
    """Tarixçəyə yazılan təsvir; yoxlama (:mod:`replay`) sətirləri bununla tutuşdurur."""
    return {"sequence": copy.sequence, "kind": str(copy.kind), "sha256": copy.sha256, "size": copy.size}


def damaged(document) -> bool:
    """Saxlanmış nüsxələrdən biri açılmır və ya həşi uyğun gəlmir."""
    for copy in SignedCopy.objects.filter(version__document=document):
        try:
            vault.load(copy.storage_name, sha256=copy.sha256)
        except vault.VaultError:
            return True
    return False


def _method(reference) -> SignatureMethod:
    personal = str(reference or "").startswith(PERSONAL_REFERENCE_PREFIX)
    return SignatureMethod.PERSONAL if personal else SignatureMethod.ACCOUNT


def method_of_step(step) -> SignatureMethod | None:
    """Tamamlanmış imza addımının üsulu; başqa addımda ``None``."""
    if step.action != StepAction.SIGN or step.status != StepStatus.DONE:
        return None
    return _method(step.signature_ref)


def method_of_event(event) -> SignatureMethod | None:
    return _method(event.payload.get("signature_ref")) if event.kind == EventKind.SIGNED else None


__all__ = [
    "SignedInput",
    "add",
    "current_input",
    "damaged",
    "describe",
    "file_name",
    "is_sealed",
    "latest",
    "method_of_event",
    "method_of_step",
]
