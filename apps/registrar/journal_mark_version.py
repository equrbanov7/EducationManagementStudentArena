"""Jurnal xanasının «gördüyüm dəyər» yoxlaması (sahib 2026-12-02: «qiymət yazmışam itib», «q/b yazmışam i/e olub»).

Səbəb (prod izi, 235 İ-1 az, 01.12): müəllim 16:17–16:20-də 7 bal yazdı, 16:24-də BAŞQA (köhnə) vərəq / cihaz və ya
brauzer qaralaması həmin xanaları balsız göndərdi və server üzərinə yazdı — versiya yoxlaması yox idi.

Qayda: grid hər yazıla bilən xanada serverin render etdiyi dəyəri gizli ``orig__<dərs>__<qeydiyyat>`` sahəsində
saxlayır (``"status|bal"``, xana boşdursa ``""``); göndəriş onu da aparır. Server bazadakı dəyər HƏMİN deyilsə xananı
YAZMIR (``conflict``) — başqa yerdə edilmiş daha yeni dəyişiklik köhnə vərəqlə silinmir. Sahə göndərilməyibsə (köhnə
klient, API, seed) davranış dəyişmir.
"""

from __future__ import annotations

from decimal import Decimal, InvalidOperation

FIELD_PREFIX = "orig__"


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


__all__ = ["FIELD_PREFIX", "field_name", "matches"]
