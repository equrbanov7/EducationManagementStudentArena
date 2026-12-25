"""Jurnal eyni vaxtda BİR YERDƏN yazılır (sahib 2026-12-25).

Eyni müəllim e-jurnalı iki yerdə (başqa kompüter, telefon, başqa brauzer) açıq saxlayırsa, KÖHNƏ səhifə yaza bilmir:
ona «jurnal başqa yerdə açılıb» deyilir və yalnız yeniləndikdən sonra davam edir.

«Vərəq» — səhifənin serverdə render olunduğu an (``request.jd_seen_ms``, ms): hər yazı onu ``sheet_ms`` sahəsində
göndərir. Keşdə istifadəçi + jurnal üzrə SON YAZAN vərəq və onun son yazı anı saxlanır:

* qeyd yoxdur və ya eyni vərəqdir → yazılır;
* başqa vərəqdir, amma bu səhifə onun son yazısından SONRA açılıb (hamısını görüb) → yazılır, növbə bu vərəqə keçir;
* başqa vərəq bu səhifə açılandan SONRA yazıb → bu səhifə köhnədir: heç nə yazılmır (409 ``moved`` / xəbərdarlıq).

Saat yalnız SERVERİNDİR (render anı + yazı anı) — kompüterin saatı iştirak etmir. Qayda İSTİFADƏÇİ üzrədir: RİM
əməkdaşı və ya ikinci müəllim bir-birini dayandırmır. ``sheet_ms`` göndərməyən köhnə açıq səhifə və keş xətası yazını
saxlamır (fail-open) — orada əvvəlki kimi ``orig__`` toqquşma yoxlaması işləyir. Rədd olunan göndəriş «Yazılmamış
qeydlər»ə düşmür: dəyərlər brauzer seyfindədir (``journal_unsent.js``) və səhifə yenilənəndə özü göndərilir.
Klient: ``registrar/js/journal_sheet_moved.js``.
"""

from __future__ import annotations

import logging
import time

from django.contrib import messages
from django.core.cache import cache
from django.shortcuts import redirect
from django.utils.translation import pgettext

logger = logging.getLogger(__name__)

FIELD = "sheet_ms"
CODE = "moved"
TTL = 7 * 24 * 3600


def message() -> str:
    return pgettext(
        "registrar.journal_sheet",
        "Jurnal başqa yerdə (başqa kompüter, telefon və ya brauzerdə) açılıb və orada yazılıb. Bu səhifə köhnədir — "
        "yeniləyin; yazdığınız qeydlər itmir, səhifə yenilənəndə özü göndəriləcək.",
    )


def sheet_of(request) -> int | None:
    """Göndərişin vərəqi (server render anı, ms) — yoxdursa / düzgün deyilsə ``None`` (qayda tətbiq olunmur)."""
    raw = str(request.POST.get(FIELD) or "")
    if not (raw.isascii() and raw.isdigit() and 11 <= len(raw) <= 14):
        return None
    return int(raw)


def _key(request, target) -> str:
    # View-as rejimində yazan ƏSL şəxsdir (``journal_unwritten.watch`` ilə eyni qayda) — təqlid edilən müəllimin öz
    # cihazı dayandırılmır. ``target`` — açılış (``pk``) və ya birgə jurnalın sabit açarı (mətn).
    actor = getattr(request, "real_user", None) if getattr(request, "is_view_as", False) else None
    actor = actor or request.user
    return f"jd-sheet:{actor.pk}:{getattr(target, 'pk', target)}"


def stale(request, target, *, back=None):
    """Bu səhifə açılandan sonra eyni istifadəçi BAŞQA vərəqdən yazıb → rədd cavabı; əks halda ``None``.

    ``back`` — adi forma göndərişində qayıdış ünvanı (yoxdursa göndərişin öz ünvanı)."""
    sheet = sheet_of(request)
    if sheet is None:
        return None
    try:
        entry = cache.get(_key(request, target))
        owner, last_write = (int(entry[0]), int(entry[1])) if entry else (sheet, 0)
    except Exception:  # keş əlçatmazdır / qeyd pozuqdur — yazı saxlanmır
        logger.warning("journal sheet: cache read failed target=%s", getattr(target, "pk", target), exc_info=True)
        return None
    if owner == sheet or last_write <= sheet:
        return None
    from . import journal_autosave

    if journal_autosave.requested(request):
        return journal_autosave.refused(message(), code=CODE)
    messages.warning(request, message())
    return redirect(back or request.get_full_path())


def claim(request, target) -> None:
    """Yazı göndərişi qapıdan keçib: növbə bu vərəqdədir (vərəq + indiki an, server saatı)."""
    sheet = sheet_of(request)
    if sheet is None:
        return
    try:
        cache.set(_key(request, target), (sheet, int(time.time() * 1000)), TTL)
    except Exception:
        logger.warning("journal sheet: cache write failed target=%s", getattr(target, "pk", target), exc_info=True)


def gate(request, target, *, back=None):
    """Yazı əməlinin girişi: köhnə vərəq → rədd cavabı; əks halda növbəni götürür və ``None`` qaytarır."""
    denied = stale(request, target, back=back)
    if denied is None:
        claim(request, target)
    return denied
