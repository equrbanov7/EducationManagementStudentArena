"""Sərgi şəkli: klientin faylı heç vaxt olduğu kimi saxlanılmır.

Pillow ilə yoxlanır (uzantı, həcm, piksel həddi), metadata atılır və iki təmiz JPEG yazılır: böyük (yaxından baxmaq)
və kiçik (divar / siyahı). «Poliqlot» fayl və GPS kimi gizli məlumat serverə düşmür.
"""

from __future__ import annotations

import io
import os
import threading

from django.core.files.base import ContentFile
from django.db import transaction
from django.utils.translation import pgettext

CTX = "labs.science_room"
EXTENSIONS = frozenset({".jpg", ".jpeg", ".png", ".webp"})
MAX_MB = 8
MAX_PIXELS = 40_000_000  # JPEG: ``draft`` onu yaddaşda kiçik ölçüdə açır
MAX_PIXELS_PLAIN = 12_000_000  # PNG / WEBP bütöv açılır — 4 KB-lıq fayl belə yüzlərlə MB tuta bilər
BUSY_WAIT = 3  # saniyə
MIN_SIDE = 200
FULL_SIDE = 2000
THUMB_SIDE = 720


#: Şəkil imtahanla eyni prosesdə açılır: paralel yükləmələr yaddaşı doldurmasın deyə növbə ilə, bir-bir.
_one_at_a_time = threading.BoundedSemaphore(1)


class ImageRefused(ValueError):
    """Mesaj istifadəçiyə göstərilir."""


class ImageBusy(ImageRefused):
    """Başqa şəkil işlənir — bir azdan yenidən göndərmək olar."""


def _jpeg(image, side: int, quality: int) -> ContentFile:
    copy = image.copy()
    copy.thumbnail((side, side))
    buffer = io.BytesIO()
    copy.save(buffer, format="JPEG", quality=quality, optimize=True, progressive=True)
    return ContentFile(buffer.getvalue(), name="work.jpg")


def encode(upload) -> tuple[ContentFile, ContentFile, int, int]:
    """``(böyük, kiçik, en, hündürlük)``; uyğun deyilsə :class:`ImageRefused`."""
    from PIL import Image, ImageOps, UnidentifiedImageError

    if upload is None:
        raise ImageRefused(pgettext(CTX, "Şəkil seçin."))
    if os.path.splitext(getattr(upload, "name", "") or "")[1].lower() not in EXTENSIONS:
        raise ImageRefused(pgettext(CTX, "Şəkil JPG, PNG və ya WEBP formatında olmalıdır."))
    if (getattr(upload, "size", 0) or 0) > MAX_MB * 1024 * 1024:
        raise ImageRefused(pgettext(CTX, "Şəklin həcmi %(mb)s MB-dan çox olmamalıdır.") % {"mb": MAX_MB})
    if not _one_at_a_time.acquire(timeout=BUSY_WAIT):
        raise ImageBusy(pgettext(CTX, "Server başqa şəkillə məşğuldur. Bir az sonra yenidən göndərin."))
    try:
        upload.seek(0)
        with Image.open(upload, formats=("JPEG", "PNG", "WEBP")) as probe:
            if probe.width * probe.height > (MAX_PIXELS if probe.format == "JPEG" else MAX_PIXELS_PLAIN):
                raise ImageRefused(pgettext(CTX, "Şəklin ölçüsü çox böyükdür."))
            if min(probe.width, probe.height) < MIN_SIDE:
                raise ImageRefused(pgettext(CTX, "Şəkil çox kiçikdir: hər tərəfi ən azı 200 piksel olmalıdır."))
            probe.verify()
        upload.seek(0)
        with Image.open(upload, formats=("JPEG", "PNG", "WEBP")) as source:
            source.draft("RGB", (FULL_SIDE, FULL_SIDE))  # JPEG: böyük foto yaddaşda kiçik ölçüdə açılır
            image = ImageOps.exif_transpose(source)
            if image.mode not in ("RGB", "L"):
                rgba = image.convert("RGBA")
                rgba.thumbnail((FULL_SIDE, FULL_SIDE))
                image = Image.new("RGB", rgba.size, (255, 255, 255))
                image.paste(rgba, mask=rgba.split()[-1])
            image = image.convert("RGB")
            image.thumbnail((FULL_SIDE, FULL_SIDE))
            full, thumb = _jpeg(image, FULL_SIDE, 86), _jpeg(image, THUMB_SIDE, 80)
            return full, thumb, image.width, image.height
    except ImageRefused:
        raise
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        raise ImageRefused(pgettext(CTX, "Fayl şəkil kimi oxunmadı.")) from exc
    finally:
        _one_at_a_time.release()


def delete_on_commit(*fields) -> None:
    delete_files_on_commit([(field.storage, field.name) for field in fields if field and field.name])


def delete_files_on_commit(files: list) -> None:
    """``[(storage, ad)]`` — əvəz olunan və ya silinən fayllar yalnız yazı təsdiqlənəndən sonra gedir."""

    def _remove():
        for storage, name in files:
            try:
                storage.delete(name)
            except OSError:  # pragma: no cover — fayl artıq yoxdur
                pass

    transaction.on_commit(_remove)
