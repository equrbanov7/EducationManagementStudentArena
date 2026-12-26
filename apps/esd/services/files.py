"""Yüklənən faylın yoxlanması (açıq mətn üzərində, antivirus daxil) və anbara yazılması."""

from __future__ import annotations

import os
from dataclasses import dataclass

from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils.translation import pgettext

from core.download_types import content_type_for_name
from core.upload_security import validate_uploaded_file, validate_zip_archive

from ..constants import (
    ATTACHMENT_EXTENSIONS,
    MAIN_FILE_EXTENSIONS,
    MAX_ATTACHMENT_MB,
    MAX_MAIN_FILE_MB,
    PDF_MAGIC,
)
from ..errors import EsdError
from . import vault

PDF_TYPE = "application/pdf"


@dataclass(frozen=True)
class SavedUpload:
    storage_name: str
    original_name: str
    size: int
    content_type: str
    sha256: str


def _clean_name(name: str) -> str:
    name = os.path.basename((name or "").replace("\\", "/"))
    name = "".join(char for char in name if char.isprintable()).strip()
    stem, extension = os.path.splitext(name)
    return f"{stem[: 255 - len(extension)]}{extension}"


def save_upload(uploaded, *, document, main: bool) -> SavedUpload:
    if uploaded is None:
        raise EsdError("file.required", pgettext("esd.error", "Fayl seçilməyib."))
    extensions = MAIN_FILE_EXTENSIONS if main else ATTACHMENT_EXTENSIONS
    limit = MAX_MAIN_FILE_MB if main else MAX_ATTACHMENT_MB
    name = _clean_name(uploaded.name)
    extension = os.path.splitext(name)[1].lower()
    try:
        validate_uploaded_file(uploaded, allowed_extensions=extensions, max_size_mb=limit)
        if extension == ".zip":
            uploaded.seek(0)
            validate_zip_archive(uploaded)
    except ValidationError as exc:
        raise EsdError("file.invalid", " ".join(exc.messages)) from exc
    uploaded.seek(0)
    plaintext = uploaded.read()
    if extension == ".pdf" and not plaintext.startswith(PDF_MAGIC):
        raise EsdError("file.not_pdf", pgettext("esd.error", "Fayl həqiqi PDF deyil."))
    stored = vault.store(plaintext, organization_id=document.organization_id, document_id=document.pk)
    return SavedUpload(stored.storage_name, name, stored.size, content_type_for_name(name), stored.sha256)


def is_pdf(version) -> bool:
    """PDF imzası yükləmədə baytlardan yoxlanılıb: ``.pdf`` adı ilə başqa məzmun anbara düşmür."""
    return version.content_type == PDF_TYPE


def max_signable_mb() -> int:
    """İmzaya gedən PDF-in həddi: imza yoxlamasının həddindən 1 MB az — hər imza faylı bir az böyüdür."""
    return max(1, int(getattr(settings, "ESD_PDF_INSPECT_MAX_MB", 20)) - 1)


__all__ = ["SavedUpload", "is_pdf", "max_signable_mb", "save_upload"]
