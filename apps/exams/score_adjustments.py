"""İmtahan balına kənar düzəliş üçün GENİŞLƏNMƏ NÖQTƏSİ (M2, 2026-07-02).

Problem: exams view/servisləri apellyasiya bonusunu göstərmək üçün birbaşa
`apps.appeals.services` import edirdi → appeals↔exams dövri asılılığı.

Həll (dependency inversion): exams burada neytral-default hook-lar təyin edir;
appeals (və gələcəkdə istənilən modul) öz implementasiyalarını
AppConfig.ready()-də `register()` ilə qoşur. Appeals quraşdırılmayıbsa/qoşulmayıbsa
davranış: bonus yoxdur, apellyasiya CTA-sı görünmür — təhlükəsiz neytral hal.

Qeyd: bu, exams→appeals importunu aradan qaldırır; appeals→exams istiqaməti
(FK-lar + ready()-dəki qoşulma) qalır və legitimdir.
"""

from __future__ import annotations


def _default_bonus_map(attempt_ids):
    return {}


def _default_apply_bonus(test_result, bonus):
    return test_result


def _default_effective_test_score(attempt, *, answers=None):
    return None


def _default_score_state(attempt):
    return {"bonus_points": 0, "credited_question_ids": [], "bonus_by_question_id": {}}


def _default_student_visible_bonus_map(attempt_ids):
    return {}


def _default_student_visible_effective_test_score(attempt, *, answers=None, at_time=None):
    return None


def _default_student_visible_score_state(attempt, *, at_time=None):
    return {"bonus_points": 0, "credited_question_ids": [], "bonus_by_question_id": {}}


def _default_student_visible_status_by_qid(attempt):
    return {}


def _default_can_create(request, attempt):
    return False


def _default_remaining_window_seconds(attempt):
    return 0


def _default_is_applicable(attempt):
    return False


def _default_deadline(attempt):
    return None


def _default_status_by_attempt(attempt_ids):
    return {}


def _default_finish_corrections(attempt):
    return 0


_HOOKS = {
    "bonus_map": _default_bonus_map,
    "apply_bonus": _default_apply_bonus,
    "effective_test_score": _default_effective_test_score,
    "score_state": _default_score_state,
    "student_visible_bonus_map": _default_student_visible_bonus_map,
    "student_visible_effective_test_score": _default_student_visible_effective_test_score,
    "student_visible_score_state": _default_student_visible_score_state,
    "student_visible_status_by_qid": _default_student_visible_status_by_qid,
    "can_create": _default_can_create,
    "remaining_window_seconds": _default_remaining_window_seconds,
    "is_applicable": _default_is_applicable,
    "deadline": _default_deadline,
    "status_by_attempt": _default_status_by_attempt,
    "finish_corrections": _default_finish_corrections,
}


def register(name, fn):
    """Hook implementasiyasını qeyd et (AppConfig.ready()-dən çağırılır)."""
    if name not in _HOOKS:
        raise KeyError(f"Naməlum score-adjustment hook-u: {name!r}")
    _HOOKS[name] = fn


def finish_corrections(attempt):
    """Bitən cəhdə aktiv açar düzəlişlərini atomik, auditli tətbiq et."""
    return _HOOKS["finish_corrections"](attempt)


def bonus_map(attempt_ids):
    return _HOOKS["bonus_map"](attempt_ids)


def apply_bonus(test_result, bonus):
    return _HOOKS["apply_bonus"](test_result, bonus)


def effective_test_score(attempt, *, answers=None):
    return _HOOKS["effective_test_score"](attempt, answers=answers)


def score_state(attempt):
    return _HOOKS["score_state"](attempt)


def student_visible_bonus_map(attempt_ids):
    return _HOOKS["student_visible_bonus_map"](attempt_ids)


def student_visible_effective_test_score(attempt, *, answers=None, at_time=None):
    """Tələbəyə görünən effektiv test balı — 5 dəqiqəlik redaktə pəncərəsindəki qərarlar xaric.

    ``at_time`` — görünmə anı (``None`` = indi); yalnız verilibsə hook-a ötürülür."""
    if at_time is None:
        return _HOOKS["student_visible_effective_test_score"](attempt, answers=answers)
    return _HOOKS["student_visible_effective_test_score"](attempt, answers=answers, at_time=at_time)


def student_visible_score_state(attempt, *, at_time=None):
    if at_time is None:
        return _HOOKS["student_visible_score_state"](attempt)
    return _HOOKS["student_visible_score_state"](attempt, at_time=at_time)


def student_visible_status_by_qid(attempt):
    return _HOOKS["student_visible_status_by_qid"](attempt)


def can_create(request, attempt):
    return _HOOKS["can_create"](request, attempt)


def remaining_window_seconds(attempt):
    return _HOOKS["remaining_window_seconds"](attempt)


def is_applicable(attempt):
    """Bu cəhd növü ümumiyyətlə apellyasiya olunurmu (kateqoriya + sınaq deyil) — pəncərədən asılı deyil."""
    return _HOOKS["is_applicable"](attempt)


def deadline(attempt):
    """Apellyasiya son tarixi (aware datetime) və ya ``None`` — nəticə səhifəsində göstərmək üçün (2026-10-13)."""
    return _HOOKS["deadline"](attempt)


def status_by_attempt(attempt_ids):
    """``attempt_id`` → ``{"status", "label", "is_final"}`` (cəhdin ən son apellyasiyası; müəllim səthi).

    2026-10-25: nəticə cədvəlində «Apellyasiya» nişanı + süzgəci — appeals qoşulmayıbsa ``{}``.
    """
    return _HOOKS["status_by_attempt"](attempt_ids)
