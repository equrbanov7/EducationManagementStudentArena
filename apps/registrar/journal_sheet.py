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
saxlamır (fail-open) — orada əvvəlki kimi ``orig__`` toqquşma yoxlaması işləyir.

EYNİ BRAUZER «başqa yer» deyil: səhifə brauzerin sabit nişanını (``sheet_place``, localStorage) göndərir. Səhifə
yenilənəndə köhnə səhifənin çıxış göndərişi (beacon) yeni səhifənin render anından bir neçə ms SONRA çata bilər — o,
yeni səhifəni «köhnə» etmir, növbə də yalnız İRƏLİ (daha yeni vərəqə) keçir. Eyni brauzerin iki vərəqini
``journal_tab_lock.js`` ayırır.

Rədd olunan xanalar iki yerdə qalır: brauzer seyfində (``journal_unsent.js`` — səhifə yenilənəndə özü göndərilir;
cavabda ``safe`` YOXDUR ki, seyf onları silməsin) və serverdə «Yazılmamış qeydlər»də (səbəb ``moved``) — müəllim
yeniləmədən brauzeri bağlasa da qeyd itmir. Sətri mövcud mexanizm (``journal_unwritten.watch``) yazır və bağlayır:
bazadakı dəyər göndərilənlə eynidirsə sətir yaranmır, eyni dəyər sonra yazılanda sətir özü bağlanır. Ona görə
çağıran sıra belədir: ``gate`` → ``journal_unwritten.watch`` → ``refused`` (bax views.py ``journal_detail``).
Birgə jurnalın seyfi yoxdur — orada forma qaralaması (``form_draft.js``) sahələri qaytarır, mətn də ayrıdır.
Klient: ``registrar/js/journal_sheet_moved.js``.
"""

from __future__ import annotations

import json
import logging
import time

from django.contrib import messages
from django.core.cache import cache
from django.shortcuts import redirect
from django.utils.translation import pgettext

logger = logging.getLogger(__name__)

FIELD = "sheet_ms"
PLACE = "sheet_place"
CODE = "moved"
TTL = 7 * 24 * 3600
_CTX = "registrar.journal_sheet"


def message(*, joint: bool = False) -> str:
    if joint:  # birgə jurnal özü göndərmir: sahələr formaya qayıdır, müəllim «Yadda saxla» basır
        return pgettext(
            _CTX,
            "Jurnal başqa yerdə (başqa kompüter, telefon və ya brauzerdə) açılıb və orada yazılıb, ona görə bu "
            "göndəriş yazılmadı. Səhifə yeniləndi: yazdığınız qeydlər formaya qaytarılır — yoxlayın və «Yadda saxla» "
            "düyməsini basın.",
        )
    return pgettext(
        _CTX,
        "Jurnal başqa yerdə (başqa kompüter, telefon və ya brauzerdə) açılıb və orada yazılıb. Bu səhifə köhnədir — "
        "yeniləyin. Yazdığınız qeydlər itmir: səhifə yenilənəndə göndərilir. Eyni xana orada da dəyişdirilibsə, oradakı "
        "qeyd qala bilər — yazılmayan qeydiniz jurnalda qırmızı xana ilə göstərilir.",
    )


def sheet_of(request) -> int | None:
    """Göndərişin vərəqi (server render anı, ms) — yoxdursa / düzgün deyilsə ``None`` (qayda tətbiq olunmur)."""
    raw = str(request.POST.get(FIELD) or "")
    if not (raw.isascii() and raw.isdigit() and 11 <= len(raw) <= 14):
        return None
    return int(raw)


def place_of(request) -> str:
    """Brauzerin sabit nişanı (``journal_sheet_moved.js``) — yoxdursa «» (yalnız vərəq qaydası işləyir)."""
    raw = str(request.POST.get(PLACE) or "")
    return raw if raw.isascii() and raw.isalnum() and 8 <= len(raw) <= 40 else ""


def _key(request, target) -> str:
    # View-as rejimində yazan ƏSL şəxsdir (``journal_unwritten.watch`` ilə eyni qayda) — təqlid edilən müəllimin öz
    # cihazı dayandırılmır. ``target`` — açılış (``pk``) və ya birgə jurnalın sabit açarı (mətn).
    actor = getattr(request, "real_user", None) if getattr(request, "is_view_as", False) else None
    actor = actor or request.user
    return f"jd-sheet:{actor.pk}:{getattr(target, 'pk', target)}"


def _entry(request, target):
    """Keşdəki qeyd: (son yazan vərəq, onun son yazı anı, brauzer nişanı) və ya ``None``."""
    entry = cache.get(_key(request, target))
    if not entry:
        return None
    return int(entry[0]), int(entry[1]), str(entry[2]) if len(entry) > 2 else ""


def stale(request, target, *, back=None, joint=False):
    """Bu səhifə açılandan sonra eyni istifadəçi BAŞQA YERDƏN yazıb → rədd cavabı; əks halda ``None``.

    ``back`` — adi forma göndərişində qayıdış ünvanı (yoxdursa göndərişin öz ünvanı)."""
    sheet = sheet_of(request)
    if sheet is None:
        return None
    try:
        entry = _entry(request, target)
    except Exception:  # keş əlçatmazdır / qeyd pozuqdur — yazı saxlanmır
        logger.warning("journal sheet: cache read failed target=%s", getattr(target, "pk", target), exc_info=True)
        return None
    if entry is None:
        return None
    owner, last_write, where = entry
    place = place_of(request)
    if owner == sheet or last_write <= sheet or (place and place == where):
        return None
    from . import journal_autosave

    if journal_autosave.requested(request):
        return journal_autosave.refused(message(joint=joint), code=CODE)
    messages.warning(request, message(joint=joint))
    return redirect(back or request.get_full_path())


def claim(request, target) -> None:
    """Yazı göndərişi qapıdan keçib: növbə bu vərəqdədir (vərəq + indiki an, server saatı).

    Eyni brauzerin KÖHNƏ vərəqi (yenilənən səhifənin gec çatan çıxış göndərişi) növbəni geri çəkmir."""
    sheet = sheet_of(request)
    if sheet is None:
        return
    place = place_of(request)
    try:
        entry = _entry(request, target)
        if entry and place and entry[2] == place:
            sheet = max(sheet, entry[0])
        cache.set(_key(request, target), (sheet, int(time.time() * 1000), place), TTL)
    except Exception:
        logger.warning("journal sheet: cache write failed target=%s", getattr(target, "pk", target), exc_info=True)


def gate(request, target, *, back=None, joint=False):
    """Yazı əməlinin girişi: köhnə vərəq → rədd cavabı; əks halda növbəni götürür və ``None`` qaytarır."""
    denied = stale(request, target, back=back, joint=joint)
    if denied is None:
        claim(request, target)
    return denied


def refused(denied):
    """``gate``-in rədd cavabını qaytarmazdan əvvəl, ``journal_unwritten.watch``-dan SONRA çağırılır.

    ``watch`` rədd olunan xanaları serverdə saxlayır və cavaba ``safe: true`` yazır — onda brauzer seyfi xananı silərdi
    və yenilənəndən sonra özü göndərilməzdi. Burada bayraq geri alınır (5xx-dəki kimi: nüsxə siyahıdadır, brauzer də
    saxlayıb təkrar göndərir) və izah «RİM-ə müraciət» yox, «yeniləyin» olur."""
    from core.deferred_audit import run_after_view

    run_after_view(_keep_in_browser)
    return denied


def _keep_in_browser(response) -> None:
    if "json" not in str(response.headers.get("Content-Type", "")):
        return
    body = json.loads(response.content)
    if not isinstance(body, dict) or body.get("code") != CODE:
        return
    body["safe"] = False
    if body.get("unwritten_cells"):
        body["unwritten_notes"] = {key: message() for key in body["unwritten_cells"]}
    response.content = json.dumps(body)
