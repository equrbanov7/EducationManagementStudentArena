"""Müəllim yoxlamasının redaktə pəncərəsi və tələbənin adının görünməsi.

* Müəllimin yoxladığı cəhd — ``REVIEW_EDIT_LOCK_WINDOW`` (5 dəqiqə) düzəldilə bilər, sonra dəyişməz.
* SİSTEMİN bağladığı «Test + Yazılı» cəhdi (2026-12-20) — balı heç kim yoxlamayıb: «konkret cavab» tutuşdurması
  düz cavabı səhv saya bilər (yazı fərqi), 5 dəqiqə isə təhvildən sayılır — müəllim cəhdi heç görmür. Ona görə
  düzəliş pəncərəsi tələbənin apellyasiya müddəti qədərdir (``exam.appeal_window_days``, defolt 3 gün). Yalnız
  «konkret cavab»lı suallar dəyişilir (``manual_grading``); ilk düzəlişdən sonra cəhd müəllimindir və adi
  5 dəqiqəlik pəncərə başlayır. Apellyasiya ilə bal verilibsə uzun pəncərə bağlıdır — düzəliş apellyasiyadadır.
"""

from datetime import timedelta

from django.utils import timezone

from apps.exams.domain.question_kinds import MIXED_EXAM_TYPE
from core.helpers import REVIEW_EDIT_LOCK_WINDOW


def closed_by_system(attempt) -> bool:
    """«Test + Yazılı» cəhdin yoxlamasını sistem bağlayıb (müəllim hələ toxunmayıb)."""
    return (
        attempt.exam.exam_type == MIXED_EXAM_TYPE and bool(attempt.checked_by_teacher) and attempt.graded_by_id is None
    )


def _edit_window(attempt) -> timedelta:
    if not closed_by_system(attempt):
        return REVIEW_EDIT_LOCK_WINDOW
    from core import runtime_settings

    return timedelta(days=max(1, runtime_settings.get_int("exam.appeal_window_days")))


def resolve_exam_attempt_name_visibility(attempt, *, current_time=None):
    now = current_time or timezone.now()

    if attempt.exam.exam_type in {"test", "coding"}:
        return True, 0

    organization = getattr(attempt.exam, "organization", None)
    if organization is not None and organization.written_exam_identity_reveal_enabled:
        return True, 0

    if not attempt.checked_by_teacher:
        return False, 0

    if not attempt.teacher_checked_at:
        return True, 0

    reveal_at = attempt.teacher_checked_at + REVIEW_EDIT_LOCK_WINDOW
    if now >= reveal_at:
        return True, 0

    seconds_remaining = max(0, int((reveal_at - now).total_seconds()))
    return False, seconds_remaining


def resolve_exam_attempt_review_window_seconds(attempt, *, current_time=None):
    if attempt.exam.exam_type == "test":
        return 0

    if not attempt.checked_by_teacher or not attempt.teacher_checked_at:
        return 0

    now = current_time or timezone.now()
    closes_at = attempt.teacher_checked_at + _edit_window(attempt)
    if now >= closes_at:
        return 0

    return max(0, int((closes_at - now).total_seconds()))


def _has_appeal_credit(attempt) -> bool:
    from apps.exams import score_adjustments

    return bool(score_adjustments.score_state(attempt).get("bonus_points"))


def attempt_review_window_locked(attempt, *, current_time=None):
    if attempt.exam.exam_type == "test":
        return False

    if not attempt.checked_by_teacher:
        return False

    if not attempt.teacher_checked_at:
        return False

    if resolve_exam_attempt_review_window_seconds(attempt, current_time=current_time) == 0:
        return True

    return closed_by_system(attempt) and _has_appeal_credit(attempt)
