"""Yükləmə məzmunu: HEIF imzası + ofis makrosları (pentest 2026-12-09).

``core/upload_security.py`` modul limitindədir — bu yoxlamalar ayrıca modulda (``upload_ooxml.py`` nümunəsi).

1. ``.heic`` / ``.heif`` imza cədvəlində yox idi: istənilən məzmun (hətta HTML) ``text/plain`` /
   ``application/octet-stream`` tipi ilə keçirdi. İndi ISO-BMFF ``ftyp`` qutusu + HEIF ailəsinin markası tələb olunur.
2. Köhnə ``.doc`` / ``.xls`` / ``.ppt`` (OLE) faylında VBA makrosu, OOXML paketində ``vbaProject`` / macroEnabled
   məzmun tipi — rədd olunur (makros endirən istifadəçinin kompüterində icra oluna bilər). Adi sənədlər keçir.
"""

from __future__ import annotations

import zipfile

from django.core.exceptions import ValidationError
from django.utils.translation import pgettext

HEIF_EXTENSIONS = {".heic", ".heif"}

#: ``ftyp`` qutusunun əsas markası — yalnız HEIF ailəsi (AVIF qəsdən yoxdur).
HEIF_BRANDS = {b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1", b"heim", b"heis"}

OFFICE_EXTENSIONS = {".doc", ".xls", ".ppt", ".docx", ".xlsx", ".pptx"}

_OLE_SIGNATURE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"

#: OLE kataloqundakı makros axın / anbar adları (UTF-16LE; ad sonu ``\\0\\0``).
_OLE_MACRO_NAMES = tuple(
    name.encode("utf-16-le") + suffix
    for name, suffix in (("_VBA_PROJECT", b""), ("VBA", b"\x00\x00"), ("Macros", b"\x00\x00"))
)

_OOXML_MACRO_MARKERS = (b"vbaproject", b"macroenabled")

_CHUNK = 1024 * 1024


def heif_signature_ok(head: bytes) -> bool:
    return len(head) >= 12 and head[4:8] == b"ftyp" and head[8:12] in HEIF_BRANDS


def validate_heif(extension: str, head: bytes) -> None:
    if extension in HEIF_EXTENSIONS and not heif_signature_ok(head):
        raise ValidationError(
            pgettext("upload.security.error", "Fayl məzmunu bəyan edilən şəkil formatına uyğun deyil.")
        )


def macro_message() -> str:
    return pgettext(
        "upload.security.error",
        "Makros (VBA) olan ofis faylı qəbul edilmir — sənədi makrossuz (.docx və ya PDF) saxlayıb yükləyin.",
    )


def _ole_has_macros(stream) -> bool:
    overlap = max(len(marker) for marker in _OLE_MACRO_NAMES)
    tail = b""
    while True:
        chunk = stream.read(_CHUNK)
        if not chunk:
            return False
        window = tail + chunk
        if any(marker in window for marker in _OLE_MACRO_NAMES):
            return True
        tail = window[-overlap:]


def _ooxml_has_macros(stream) -> bool:
    try:
        with zipfile.ZipFile(stream) as archive:
            names = [name.lower() for name in archive.namelist()]
            if any(name.endswith("vbaproject.bin") or name.endswith("vbadata.xml") for name in names):
                return True
            try:
                types = archive.read("[Content_Types].xml").lower()
            except KeyError:
                return False
    except (zipfile.BadZipFile, OSError, ValueError):
        return False  # imza / arxiv yoxlamaları öz xətasını verir
    return any(marker in types for marker in _OOXML_MACRO_MARKERS)


def validate_office_macros(uploaded_file, extension: str, head: bytes) -> None:
    """OLE və ya OOXML ofis faylında makros varsa ``ValidationError``; fayl mövqeyi geri qaytarılır."""
    is_ole = head.startswith(_OLE_SIGNATURE)
    is_zip = head.startswith(b"PK")
    if not (is_ole or (is_zip and extension in OFFICE_EXTENSIONS)):
        return
    try:
        position = uploaded_file.tell()
    except Exception:
        position = None
    try:
        uploaded_file.seek(0)
        found = _ole_has_macros(uploaded_file) if is_ole else _ooxml_has_macros(uploaded_file)
    except Exception:
        found = False
    finally:
        if position is not None:
            try:
                uploaded_file.seek(position)
            except Exception:
                pass
    if found:
        raise ValidationError(macro_message())


def validate_content(uploaded_file, extension: str, head: bytes) -> None:
    validate_heif(extension, head)
    validate_office_macros(uploaded_file, extension, head)


__all__ = ["HEIF_BRANDS", "heif_signature_ok", "macro_message", "validate_content"]
