"""Elan şəkli (sahib 2026-12-08) — yükləmə, yenidən kodlama, silmə.

Təhlükəsizlik (best practice): klientin faylı OLDUĞU KİMİ saxlanılmır. Pillow ilə açılır (uzantı ağ siyahısı +
ölçü + piksel həddi), EXIF oriyentasiyası tətbiq edilir, metadata atılır və uzun tərəfi ``IMAGE_MAX_SIDE``-a
qədər kiçildilmiş JPEG kimi yenidən yazılır. Beləliklə «poliqlot» (həm şəkil, həm HTML/skript) fayl və GPS kimi
gizli metadata serverə düşmür; cavab həmişə ``image/jpeg``-dir.
"""

from __future__ import annotations

import io
import os
import uuid

from django.core.exceptions import ValidationError
from django.core.files.base import ContentFile
from django.db import transaction
from django.utils.translation import pgettext

from ..constants import IMAGE_EXTENSIONS, IMAGE_MAX_MB, IMAGE_MAX_PIXELS, IMAGE_MAX_SIDE

_CTX = "announcements.manage"
_JPEG_QUALITY = 85


def _error(message: str) -> ValidationError:
    return ValidationError({"image": [message]})


def encode(upload) -> ContentFile:
    """Yüklənmiş faylı yoxlayıb təmiz JPEG ``ContentFile``-a çevirir; uyğun deyilsə ``ValidationError``."""
    from PIL import Image, ImageOps, UnidentifiedImageError

    extension = os.path.splitext(getattr(upload, "name", "") or "")[1].lower()
    if extension not in IMAGE_EXTENSIONS:
        raise _error(pgettext(_CTX, "Şəkil JPG, PNG və ya WEBP formatında olmalıdır."))
    if (getattr(upload, "size", 0) or 0) > IMAGE_MAX_MB * 1024 * 1024:
        raise _error(pgettext(_CTX, "Şəklin həcmi %(mb)s MB-dan çox olmamalıdır.") % {"mb": IMAGE_MAX_MB})
    try:
        upload.seek(0)
        with Image.open(upload) as probe:
            if probe.width * probe.height > IMAGE_MAX_PIXELS:
                raise _error(pgettext(_CTX, "Şəklin ölçüsü çox böyükdür."))
            probe.verify()
        upload.seek(0)
        with Image.open(upload) as source:
            image = ImageOps.exif_transpose(source)
            if image.mode not in ("RGB", "L"):
                background = Image.new("RGB", image.size, (255, 255, 255))
                rgba = image.convert("RGBA")
                background.paste(rgba, mask=rgba.split()[-1])
                image = background
            else:
                image = image.convert("RGB")
            image.thumbnail((IMAGE_MAX_SIDE, IMAGE_MAX_SIDE))
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=_JPEG_QUALITY, optimize=True, progressive=True)
    except ValidationError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise _error(pgettext(_CTX, "Fayl şəkil kimi oxunmadı.")) from exc
    return ContentFile(buffer.getvalue(), name=f"{uuid.uuid4().hex}.jpg")


def _delete_on_commit(storage, name: str) -> None:
    if not name:
        return

    def _remove():
        try:
            storage.delete(name)
        except OSError:  # pragma: no cover — fayl artıq yoxdur
            pass

    transaction.on_commit(_remove)


def replace(announcement, upload) -> None:
    """Yeni şəkli saxlayır, köhnəsini (tranzaksiya uğurla bitəndən sonra) diskdən silir."""
    content = encode(upload)
    old_name = announcement.image.name if announcement.image else ""
    storage = announcement.image.storage
    announcement.image.save(content.name, content, save=False)
    announcement.save(update_fields=["image", "updated_at"])
    _delete_on_commit(storage, old_name)


def remove(announcement) -> bool:
    if not announcement.image:
        return False
    old_name, storage = announcement.image.name, announcement.image.storage
    announcement.image = ""
    announcement.save(update_fields=["image", "updated_at"])
    _delete_on_commit(storage, old_name)
    return True


__all__ = ["encode", "remove", "replace"]
