"""Jurnal xanasının «gördüyüm dəyər» yoxlaması (sahib 2026-12-02: «qiymət yazmışam itib», «q/b yazmışam i/e olub»).

Səbəb (prod izi, 235 İ-1 az, 01.12): müəllim 16:17–16:20-də 7 bal yazdı, 16:24-də BAŞQA (köhnə) vərəq / cihaz və ya
brauzer qaralaması həmin xanaları balsız göndərdi və server üzərinə yazdı — versiya yoxlaması yox idi.

Qayda: grid hər yazıla bilən xanada serverin render etdiyi dəyəri gizli ``orig__<dərs>__<qeydiyyat>`` sahəsində
saxlayır (``"status|bal"``, xana boşdursa ``""``); göndəriş onu da aparır. Server bazadakı dəyər HƏMİN deyilsə xananı
YAZMIR (``conflict``) — başqa yerdə edilmiş daha yeni dəyişiklik köhnə vərəqlə silinmir. Sahə göndərilməyibsə (köhnə
klient, API, seed) davranış dəyişmir.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.utils import timezone
from django.utils.translation import gettext as _

FIELD_PREFIX = "orig__"
SENT_PREFIX = "origsent__"  # bu vərəqin cavabı gəlməmiş göndərişi (matches_any)
SENT_LIMIT = 5
AGE_PREFIX = "age__"  # brauzer seyfindən gec gələn qeydin yaşı (typed_at)
MAX_AGE_SECONDS = 180 * 86400


def field_name(lesson_id, enrollment_id) -> str:
    return f"{FIELD_PREFIX}{lesson_id}__{enrollment_id}"


def _score(raw):
    raw = (raw or "").strip().replace(",", ".")
    if not raw:
        return None
    try:
        return Decimal(raw)
    except (InvalidOperation, ValueError):
        return "invalid"


def matches(mark, expected) -> bool:
    """Bazadakı xana (``mark`` və ya ``None``) vərəqin gördüyü ``expected`` dəyəri ilədirmi."""
    expected = str(expected or "").strip()
    if not expected:
        return mark is None
    if expected.startswith("clear"):
        return mark is None  # QA 2026-12-19 (I/B2): «təmizlə» göndərişindən sonra xana bazada boşdur
    if mark is None:
        return False
    status, _sep, raw_score = expected.partition("|")
    if status != mark.status:
        return False
    score = _score(raw_score)
    if score == "invalid":
        return False
    if score is None or mark.score is None:
        return score is None and mark.score is None
    return Decimal(mark.score) == score


def matches_any(mark, expected, sent=None) -> bool:
    """:func:`matches` + vərəqin ÖZ təsdiqlənməmiş göndərişi (``origsent__``, sahib 2026-12-08).

    İnternet kəsiləndə sorğu serverə çatıb yazıla, cavabı isə itə bilər. Klient o anda göndərdiyi dəyəri
    ``origsent__<dərs>__<qeydiyyat>`` sahəsində saxlayır (bir neçə cavabsız göndəriş ``;`` ilə, ən çox 5); bazada
    onlardan biri varsa bu, başqa vərəqin yox, bu vərəqin öz yazısıdır — sonrakı düzəliş toqquşma sayılmır. Boş
    dəyər nəzərə alınmır (göndərilən xana heç vaxt boş deyil).
    """
    if matches(mark, expected):
        return True
    candidates = [part.strip() for part in str(sent or "").split(";")[:SENT_LIMIT]]
    return any(part and matches(mark, part) for part in candidates)


def typed_at(post, key):
    """Brauzer seyfindən GEC gələn qeydin yazıldığı an (``age__<xana>`` — yaşı, saniyə); yoxdursa ``None``."""
    raw = (post.get(f"{AGE_PREFIX}{key}") or "").strip()
    if not (raw.isascii() and raw.isdigit() and len(raw) < 12):
        return None
    return timezone.now() - timedelta(seconds=min(int(raw), MAX_AGE_SECONDS))


def accepts(mark, entry) -> bool:
    """Xana yazıla bilərmi: vərəqin gördüyü dəyər bazadadır və qeyd bazadakından SONRA yazılıb.

    Sahib 2026-12-23: auditoriya kompüterində seyfdə qalmış köhnə q/b, müəllim telefonda i/e-yə qaytarandan sonra
    gəlirdi — «gördüyüm dəyər» yenə üst-üstə düşür. Yazılma vaxtı köhnədirsə toqquşmadır (siyahıda qalır)."""
    if not matches_any(mark, entry.get("expected"), entry.get("expected_sent")):
        return False
    return not _older(entry, mark) or not matches(mark, entry.get("expected"))


def _older(entry, row) -> bool:
    typed = entry.get("typed_at")
    return bool(typed and row is not None and row.updated_at > typed)


def conflict_message(count) -> str:
    """Köhnə vərəqin yazılmayan xanaları üçün mətn (grid, Midterm tabı, birgə jurnal — tərcümə ortaqdır)."""
    return _(
        "%(n)s xana başqa vərəqdə və ya cihazda artıq dəyişdirilib — köhnə dəyər üzərinə yazılmadı. "
        "Jurnal yenidən açıldı, xanaları yoxlayın."
    ) % {"n": count}


__all__ = ["FIELD_PREFIX", "SENT_PREFIX", "conflict_message", "field_name", "matches", "matches_any"]
