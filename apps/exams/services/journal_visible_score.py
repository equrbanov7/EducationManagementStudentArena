"""Jurnal körpüsü üçün TƏLƏBƏYƏ GÖRÜNƏN bal (sahib 2026-12-19, apellyasiya «Saxlasın»).

Apellyasiya qərarı (qəbul / rədd / geri alma) 5 dəqiqəlik redaktə pəncərəsində tələbəyə görünmür və jurnala
yalnız pəncərə bağlananda düşür (``apps.appeals.services.delivery``). Amma eyni cəhdin BAŞQA səbəbdən
sinxronizasiyası (açar düzəlişi, yoxlamanın yenidən sinxronu, imtahan resync-i, bərpa əmrləri) əvvəl
BÜTÜN aktiv düzəlişləri sayırdı — pəncərədəki bonus jurnala vaxtından əvvəl yazılırdı.

Qayda apellyasiyanın öz «student_visible» qaydası ilə EYNİDİR (``score_adjustments`` genişlənmə nöqtəsi,
appeals ``ready()``-də qoşulur; məntiq burada TƏKRARLANMIR):

* test — ``student_visible_effective_test_score`` (pəncərədəki qərarların bonusu xaric);
* yazılı / kodlaşdırma — qəbul ``attempt.teacher_score``-u DƏRHAL dəyişir; jurnal üçün pəncərədəki
  düzəlişlərin cəmi çıxılır: ``teacher_score − (bütün aktiv bonus − görünən bonus)``.

Nəticə səhifələri dəyişmir — yalnız jurnal yolu bu modulu işlədir.

``visible_at`` — görünmə anı. Çatdırılma (``deliver_appeal_result``) öz ``now``-u ilə çağıranda onu
ötürə bilər (``sync_attempt_to_journal(..., visible_at=now)``); verilməyibsə «indi».
"""

from __future__ import annotations

from contextlib import contextmanager
from contextvars import ContextVar
from decimal import Decimal

_VISIBLE_AT: ContextVar = ContextVar("exams_journal_visible_at", default=None)


@contextmanager
def visible_at(moment):
    """Bu blokdakı jurnal faiz hesabları ``moment`` anında tələbəyə görünən balı götürsün."""
    token = _VISIBLE_AT.set(moment)
    try:
        yield
    finally:
        _VISIBLE_AT.reset(token)


def current_visible_at():
    return _VISIBLE_AT.get()


def visible_test_percent(attempt):
    """Test cəhdinin tələbəyə görünən faizi (pəncərədəki apellyasiya bonusu xaric) və ya ``None``.

    ``None`` — appeals qoşulmayıb (neytral hook): çağıran xam faizə düşür."""
    from apps.exams import score_adjustments

    effective = score_adjustments.student_visible_effective_test_score(attempt, at_time=current_visible_at())
    if effective is None:
        return None
    return float(effective["effective_percentage"])


def visible_teacher_score(attempt):
    """Yazılı / kodlaşdırma cəhdinin jurnal üçün balı — pəncərədəki apellyasiya düzəlişləri çıxılmış.

    ``attempt.teacher_score`` boşdursa ``None`` (yoxlanmayıb)."""
    teacher_score = getattr(attempt, "teacher_score", None)
    if teacher_score is None:
        return None
    from apps.exams import score_adjustments

    total = Decimal(str(score_adjustments.score_state(attempt).get("bonus_points") or 0))
    visible = Decimal(
        str(
            score_adjustments.student_visible_score_state(attempt, at_time=current_visible_at()).get("bonus_points")
            or 0
        )
    )
    hidden = total - visible
    if not hidden:
        return teacher_score
    return max(Decimal(str(teacher_score)) - hidden, Decimal("0"))


__all__ = ["current_visible_at", "visible_at", "visible_teacher_score", "visible_test_percent"]
