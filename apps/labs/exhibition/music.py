"""Sərgi zalının fon musiqisi (2026-12-26): zalı idarə edən öz yazısını yükləyir, brauzer onu zalda səsləndirir.

* İstifadəçi zalı: musiqini zalı idarə edən qoyur. Təsdiqləyən olmayan musiqini dəyişəndə zal yenidən təsdiqə düşür
  (ad və təsvir kimi). Silmək təsdiq istəmir.
* Hazır zallar (``BUILTIN``): yalnız bütün təşkilat üzrə təsdiq edən — RİM rəhbəri / superadmin.
* Fayl yalnız icazə qapılı uçla verilir; uzantı, həcm və məzmun imzası yoxlanılır, orijinal ad saxlanılmır.
"""

from __future__ import annotations

import os

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from core.constants import AuditAction
from core.upload_security import validate_uploaded_file

from ..models.exhibition import SHORT_MAX, TITLE_MAX, Exhibition, ExhibitionMusic
from . import images, service
from .service import CTX, Refused, Viewer

BUILTIN = (
    "heroes",
    "history",
    "sculpture",
    "painting",
    "it",
    "ai",
    "illusions",
    "demo",
    "space",
    "wonders",
    "architecture",
    "instruments",
    "nature",
    "ancient",
    "inventions",
    "cultures",
    "carpet",
)
TYPES = {".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".ogg": "audio/ogg"}
MAX_MB = 15


def _missing() -> Refused:
    return Refused(pgettext(CTX, "Bu zalın öz musiqisi yoxdur."), 404)


def manages_builtin(viewer: Viewer) -> bool:
    return not viewer.read_only and viewer.approve_scope.is_org_wide


def music_data(row: ExhibitionMusic | None) -> dict | None:
    if row is None:
        return None
    return {"title": row.title, "source": row.source, "version": int(row.updated_at.timestamp() * 1000)}


def builtin_music(viewer: Viewer) -> dict:
    """Hazır zalların musiqisi və onu dəyişmək icazəsi."""
    if viewer.organization is None:
        return {"music": {}, "can_music": False}
    rows = ExhibitionMusic.objects.filter(organization=viewer.organization, exhibition__isnull=True)
    return {"music": {row.builtin: music_data(row) for row in rows}, "can_music": manages_builtin(viewer)}


def _place(viewer: Viewer, place: str, *, manage: bool) -> tuple[Exhibition | None, dict]:
    """``(zal, sətri tapan açar)``; hazır zalda ``zal`` boşdur."""
    if viewer.organization is None:
        raise _missing()
    if place in BUILTIN:
        if manage and not manages_builtin(viewer):
            raise Refused(pgettext(CTX, "Hazır zalın musiqisini yalnız RİM dəyişir."), 403)
        return None, {"organization": viewer.organization, "builtin": place}
    if not service.is_uuid(place):
        raise service._missing()
    hall = service.get_hall(viewer, place, manage=manage)
    return hall, {"organization": viewer.organization, "exhibition": hall}


def get_music(viewer: Viewer, place: str) -> ExhibitionMusic:
    _hall, key = _place(viewer, place, manage=False)
    row = ExhibitionMusic.objects.filter(**key).first()
    if row is None:
        raise _missing()
    return row


def content_type(row: ExhibitionMusic) -> str:
    return TYPES.get(os.path.splitext(row.file.name)[1].lower(), "application/octet-stream")


def _is_audio(suffix: str, head: bytes) -> bool:
    if suffix == ".mp3":
        return head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and head[1] & 0xE0 == 0xE0)
    return head[4:8] == b"ftyp" if suffix == ".m4a" else head[:4] == b"OggS"


def _check(upload) -> str:
    suffix = os.path.splitext(getattr(upload, "name", "") or "")[1].lower()
    if suffix not in TYPES:
        raise Refused(pgettext(CTX, "Musiqi MP3, M4A və ya OGG formatında olmalıdır."))
    if (getattr(upload, "size", 0) or 0) > MAX_MB * 1024 * 1024:
        raise Refused(pgettext(CTX, "Musiqinin həcmi %(mb)s MB-dan çox olmamalıdır.") % {"mb": MAX_MB})
    try:
        validate_uploaded_file(upload, allowed_extensions=set(TYPES), max_size_mb=MAX_MB)
    except ValidationError as exc:
        raise Refused(" ".join(exc.messages)) from exc
    upload.seek(0)
    head = upload.read(16)
    upload.seek(0)
    if not _is_audio(suffix, head):
        raise Refused(pgettext(CTX, "Fayl musiqi kimi oxunmadı."))
    return suffix


def save_music(viewer: Viewer, place: str, data, upload=None) -> ExhibitionMusic:
    """Yeni musiqi, faylın əvəzi və ya yalnız ad / ifaçı düzəlişi (``upload`` olmadan)."""
    hall, key = _place(viewer, place, manage=True)
    suffix = _check(upload) if upload is not None else ""
    with transaction.atomic():
        if hall is not None:
            Exhibition.objects.select_for_update().get(pk=hall.pk)
        row = ExhibitionMusic.objects.select_for_update().filter(**key).first()
        if row is None and upload is None:
            raise Refused(pgettext(CTX, "Musiqi faylını seçin."))
        action = AuditAction.CREATE if row is None else AuditAction.UPDATE
        row = row or ExhibitionMusic(**key)
        if "title" in data:
            row.title = service._text(data["title"], TITLE_MAX)
        if "source" in data:
            row.source = service._text(data["source"], SHORT_MAX)
        if not row.title:
            raise Refused(pgettext(CTX, "Musiqinin adını yazın."))
        if upload is not None:
            images.delete_on_commit(row.file)
            row.file.save(f"music{suffix}", upload, save=False)
            row.uploaded_by = viewer.user
        row.save()
        service._audit(viewer, action, row, hall=place, file=upload is not None)
        if hall is not None:
            service.content_changed(viewer, hall)
    return row


def delete_music(viewer: Viewer, place: str) -> None:
    _hall, key = _place(viewer, place, manage=True)
    with transaction.atomic():
        row = ExhibitionMusic.objects.select_for_update().filter(**key).first()
        if row is None:
            raise _missing()
        service._audit(viewer, AuditAction.DELETE, row, hall=place)
        images.delete_on_commit(row.file)
        row.delete()
