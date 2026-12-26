"""Jurnalın AVTOMATİK yadda saxlanması — server tərəfi (sahib 2026-10-14).

«Yadda saxla click etməyi unudulsa da avtomatik yadda saxlanılsın.» Klient
(``registrar/js/journal_grid_autosave.js``) dəyişən xanaları MÖVCUD formanın MÖVCUD ünvanına
göndərir — davamiyyət/bal ``journal_detail`` (``action=save_marks``), Midterm/kollokvium
``kollokvium_save``. Yeni yazı yolu YOXDUR: icazə (birbaşa redaktor), jurnal kilidi, dərs günü
qaydası, 2 saat pəncərəsi, İmtahan Mərkəzi pəncərəsi, roster yoxlaması və audit eyni servisdən
(``gradebook.save_marks`` / ``save_component_scores``) keçir.

Fərq yalnız CAVABDADIR: POST gövdəsində ``autosave=1`` olanda redirect + flash mesaj əvəzinə
JSON qaytarılır (flash mesaj sessiyaya yığılıb növbəti səhifədə «Jurnal yadda saxlanıldı» kimi
çıxmasın). Bayraq başlıqda deyil, GÖVDƏDƏDİR — səhifə bağlananda ``navigator.sendBeacon``
başlıq göndərə bilmir. Dublikat mümkün deyil: ``LessonMark (lesson, enrollment)`` unikaldır və
yazılar açılış sətrinin ``FOR UPDATE`` kilidi ilə ardıcıllaşır (bax ``gradebook_marks.save_marks``).
"""

from __future__ import annotations

import json
import time
from collections import Counter

from django.contrib import messages
from django.http import JsonResponse
from django.shortcuts import redirect
from django.utils.translation import pgettext

FIELD = "autosave"


def requested(request) -> bool:
    """POST avtomatik yadda saxlamadandır (JSON cavab gözləyir)."""
    return request.method == "POST" and request.POST.get(FIELD) == "1"


def saved(
    *,
    sent: int,
    written: int,
    rejected: int = 0,
    blocked: bool = False,
    conflict_cells=(),
    locked_cells=(),
    unchanged: int = 0,
    cell_locks=None,
    conflict_values=None,
    removed: int = 0,
) -> JsonResponse:
    """Yazı getdi. ``skipped`` — server qaydası ilə ötürülən xanalar (kilid / dərs günü / pəncərə).

    ``conflict_cells`` (2026-12-02) — ``"<dərs>__<qeydiyyat>"`` siyahısı: vərəqin gördüyü dəyər bazadakından fərqli
    olduğu üçün yazılmayan xanalar (başqa vərəq / cihaz daha yeni dəyər yazıb); klient onları yadda saxlanmış saymır.
    ``conflict_values`` (QA 2026-12-19, I/B3) — ``{açar: "status|bal"}``: həmin xanaların BAZADAKI dəyəri; klient xananı
    ona qaytarır (narıncı xəbərdarlıq qalır), ekranda rədd olunmuş dəyər qalmır.

    ``locked_cells`` (sahib 2026-12-07) — server qaydası ilə YAZILMAYAN xanalar (kilid, «—» müddəti, dərs günü…):
    ``{"key", "code", "value", "written_at", "lock_at", "message"}``; klient xananı bazadakı ``value``-ya qaytarır,
    «gördüyüm dəyər»i yeniləmir və mesajı göstərir (əvvəl ekranda müəllimin dəyəri qalırdı, yenilənəndə köhnəsi çıxırdı).

    ``cell_locks`` (sahib 2026-12-18) — YAZILMIŞ xananın serverdəki yeni kilid anı (``journal_cell_locks.saved_cells``):
    klient xananı həmin anda bağlayır (q/b 15 dəq. sonra ekranda da kilidli olsun, server rəddinə qədər açıq qalmasın).

    ``removed`` (QA 2026-12-26) — silinən balların sayı: onsuz da ``unchanged``-dədir, yalnız adi formanın mesajına lazımdır.
    """
    del removed
    conflict_cells = list(conflict_cells or [])
    locked_cells = list(locked_cells or [])
    # ``unchanged`` (2026-12-08) — bazadakı ilə eyni dəyər (cavabı itən sorğunun təkrarı): yazılmalı bir şey yox idi,
    # «N xana yazılmadı» xəbərdarlığına düşmür.
    skipped = max(0, sent - written - rejected - len(conflict_cells) - unchanged)
    body = {"conflict_values": dict(conflict_values)} if conflict_values else {}  # yalnız toqquşma olanda
    return JsonResponse(
        {
            **body,
            "ok": True,
            "sent": sent,
            "written": written,
            "rejected": rejected,
            "skipped": skipped,
            "blocked": bool(blocked),
            "conflict": len(conflict_cells),
            "conflict_cells": conflict_cells,
            "locked": len(locked_cells),
            "locked_cells": locked_cells,
            "cell_locks": dict(cell_locks or {}),
            # Sahib 2026-12-18: grid öz «server saatı»nı hər cavabla dəqiqləşdirir (kilid vaxtında, nə tez, nə gec).
            "server_now_ms": int(time.time() * 1000),
        }
    )


def marks_response(result: dict, *, sent: int) -> JsonResponse:
    """``save_marks(report=True)`` nəticəsi → JSON. Kilidli xanaya dəyişiklik gəlib və heç nə yazılmayıbsa
    409 (``code="mark_locked"``) — API birbaşa çağırılsa da kilid server qərarıdır (sahib 2026-10-25)."""
    written, rejected = result["written"], result["rejected"]
    conflict_cells = result.get("conflict_cells") or []
    locked_cells = result.get("locked_cells") or []
    if result.get("locked") and not written and not conflict_cells:
        return refused(
            result["locked_reason"], code="mark_locked", locked_cells=locked_cells, cell_locks=result.get("cell_locks")
        )
    return saved(
        sent=sent,
        written=written,
        rejected=rejected,
        conflict_cells=conflict_cells,
        locked_cells=locked_cells,
        unchanged=result.get("unchanged", 0),
        cell_locks=result.get("cell_locks"),
        conflict_values=result.get("conflict_values"),
    )


def refused(message, *, code: str = "refused", status: int = 409, locked_cells=(), cell_locks=None) -> JsonResponse:
    """Heç nə yazılmadı və təkrar cəhd kömək etməz (jurnal bağlı, pəncərə bağlı…). ``locked_cells``, ``cell_locks``
    (dəyişməz təkrar xananın son anı, QA 2026-12-18) — :func:`saved`."""
    payload = {"ok": False, "code": code, "message": str(message), "server_now_ms": int(time.time() * 1000)}
    if locked_cells:
        payload["locked_cells"] = list(locked_cells)
    if cell_locks:
        payload["cell_locks"] = dict(cell_locks)
    return JsonResponse(payload, status=status)


def reason_response(result: dict, message, *, sent: int) -> JsonResponse:
    """409 ``reason_required`` — YALNIZ ``reason_cells`` yazılmayıb, eyni göndərişin digər xanaları artıq bazadadır.

    2026-12-23 (Fizika 236 K): əvvəl cavab hansı xananın səbəb gözlədiyini demirdi, klient bütün səhifənin yazısını
    dayandırırdı və bugünkü davamiyyət göndərilmirdi. İndi yazılanların vəziyyəti (kilid, toqquşma) da qayıdır."""
    from .journal_full_edit import REASON_REQUIRED_CODE

    cells = result["reason_cells"]
    waiting = len(cells)
    partial = {**result, "locked": 0}  # kilidli xana varsa da cavab «səbəb»dir; xanalar ``locked_cells``-dədir
    body = json.loads(marks_response(partial, sent=sent - waiting).content)
    days = Counter(cells.values())
    body.update(
        ok=False,
        code=REASON_REQUIRED_CODE,
        message=str(message),
        reason_cells=list(cells),
        reason_lessons=[{"date": day.strftime("%d.%m.%Y"), "count": days[day]} for day in sorted(days)],
    )
    return JsonResponse(body, status=409)


def expired(request):
    """Brauzer bu göndərişdən artıq imtina edib (``until_ms`` — gözlədiyi son an, server saatı ilə): yazılmır.

    2026-12-24: şəbəkədə ilişib gec çatan köhnə göndəriş müəllimin ondan SONRA etdiyi dəyişikliyin (məs. boşaltdığı
    xananın) üstünə yazılırdı. Qeyd brauzer seyfindədir və yenidən göndərilir; cavabdakı ``server_now_ms`` saatı düzəldir.
    """
    raw = str(request.POST.get("until_ms") or "")
    if not requested(request) or not (raw.isascii() and raw.isdigit() and len(raw) < 15):
        return None
    if time.time() * 1000 <= int(raw):
        return None
    return refused("", code="expired", status=503)


def denial(request):
    """Autosave-in girişi: başqa hesabın vərəqi və ya vaxtı keçmiş göndəriş → cavab; əks halda ``None``."""
    return wrong_user(request) or expired(request)


def wrong_user(request):
    """QA 2026-12-19 (I/B5): açıq qalmış tab başqa istifadəçi daxil olandan sonra XANALARI ONUN ADI ilə yazırdı.
    Autosave səhifəni açan istifadəçini (``page_user``) göndərir; sessiyadakı istifadəçi fərqlidirsə heç nə yazılmır —
    yazılmamış xanalar əvvəlki istifadəçinin qaralamasında qalır.

    2026-12-26: bütün jurnal formaları bu sahəni daşıyır (sərbəst iş, kurs işi, yaradıcılıq, birgə jurnal, dərs) —
    AJAX olmayan göndərişə JSON yox, bildiriş + profil səhifəsi qaytarılır. Sahə yoxdursa (köhnə açıq səhifə) yoxlanmır.
    """
    page_user = str(request.POST.get("page_user") or "").strip()
    if request.method != "POST" or not page_user or page_user == str(request.user.pk):
        return None
    message = pgettext(
        "registrar.journal",
        "Bu səhifə başqa hesabla açılıb — hesab dəyişib. Səhifəni yeniləyin; yazılmamış xanalar əvvəlki hesabın "
        "qaralamasında qalır.",
    )
    if requested(request) or request.headers.get("X-Requested-With") == "XMLHttpRequest":
        return refused(message, code="user_changed")
    if not getattr(request, "_page_user_told", False):  # qapı bir sorğuda bir neçə yerdən çağırılır
        request._page_user_told = True
        messages.error(request, message)
    return redirect("accounts:profile")
