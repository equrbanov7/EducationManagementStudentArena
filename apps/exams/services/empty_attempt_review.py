"""Yoxlanılacaq heç nəyi olmayan yazılı / praktiki cəhdin yoxlamasını bağlamaq (sahib 2026-12-05).

Sahib: «yoxlanılacaq sual yoxdu ama burda qalır … yeni qiymət yaza da bilmirəm, bir şey də edə bilmirəm».
Tələbə imtahanı açıb heç nə yazmadan bitirəndə (məs. 13 saniyəlik cəhd) cəhdin bir dənə də cavab sətri
olmur. Yoxlama səhifəsi «Bu cəhddə yoxlanılacaq sual yoxdur» deyirdi, «Yadda saxla» dəyişiklik olmadığı
üçün söndürülü idi, ``apply_manual_grading`` isə dəyişiklik görmədiyi üçün cəhdi heç vaxt «yoxlanılıb»
etmirdi — cəhd «Yoxlama gözləyənlər» siyahısında əbədi qalırdı.

İndi:

* **Avtomatik** — periodik sweep (``exams.close_empty_manual_attempts``) cavabsız cəhdi oflayn təhvil
  pəncərəsi bağlanandan sonra 0 balla «yoxlanılıb» bağlayır (müəllim yox, ``graded_by`` boş qalır). Pəncərə
  açıq ikən gözləyir: vaxta görə bağlanmış cəhdə tələbənin oflayn cavabları hələ gələ bilər, «yoxlanılıb»
  cəhd isə onları rədd edərdi (``offline_late_flush.REFUSED_GRADED``).
* **Əl ilə** — yoxlama səhifəsində «Yoxlamanı bitir» (``finish_review``): yoxlanılacaq (məzmunlu) hər cavab
  artıq qiymətləndirilibsə — və ya heç cavab yoxdursa — cəhd qalan balların cəmi ilə bağlanır; boş cavab 0 sayılır.
"""

from __future__ import annotations

import logging

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from apps.exams.domain.attempt_deadline import offline_sync_open
from apps.exams.domain.question_kinds import MIXED_EXAM_TYPE

logger = logging.getLogger(__name__)

#: Yoxlama tələb edən imtahan növləri (test avtomatik qiymətlənir).
_MANUAL_EXAM_TYPES_EXCLUDE = "test"
_FINISHED_STATUSES = ("submitted", "expired")


class FinishReviewNotAllowed(Exception):
    """Cəhdin yoxlaması hələ bağlana bilməz — ``code`` səbəbi deyir."""

    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


#: ``FinishReviewNotAllowed.code`` dəyərləri.
REASON_ALREADY_CHECKED = "already_checked"
REASON_UNGRADED_ANSWERS = "ungraded_answers"
REASON_OFFLINE_WINDOW_OPEN = "offline_window_open"


def offline_answers_may_arrive(attempt, *, now) -> bool:
    """Vaxta görə bağlanmış cəhdə tələbənin oflayn cavabları hələ gələ bilərmi (pəncərə açıqdır)."""
    return attempt.status == "expired" and offline_sync_open(attempt, at_time=now)


def _answer_needs_grading(answer, *, final_coding_question_ids) -> bool:
    """Məzmunlu (yazılmış / yüklənmiş / kodlu) və hələ balı olmayan cavab."""
    if answer.teacher_score is not None:
        return False
    if answer.question_id in final_coding_question_ids:
        return True
    from apps.exams.services.manual_grading import _answer_has_content

    return _answer_has_content(answer)


def _final_coding_question_ids(attempt) -> set:
    return set(attempt.coding_submissions.filter(is_final=True).values_list("question__question_id", flat=True))


def ungraded_answer_count(attempt) -> int:
    """Hələ bal qoyulmamış məzmunlu cavabların sayı (0 → yoxlama bağlana bilər)."""
    coding_ids = _final_coding_question_ids(attempt)
    return sum(
        1
        for answer in attempt.answers.prefetch_related("files")
        if _answer_needs_grading(answer, final_coding_question_ids=coding_ids)
    )


def can_finish_review(attempt, *, now=None) -> bool:
    """Səhifədə «Yoxlamanı bitir» göstərilsinmi: bitmiş, yoxlanmamış, yoxlanılacaq cavabı qalmayan cəhd."""
    now = now or timezone.now()
    return (
        attempt.is_finished
        and not attempt.checked_by_teacher
        and attempt.exam.exam_type != _MANUAL_EXAM_TYPES_EXCLUDE
        and ungraded_answer_count(attempt) == 0
    )


def _close_review(attempt, *, grader, now, checked_at):
    from apps.exams.services.manual_grading import _mark_attempt_graded

    scores = [score for score in attempt.answers.values_list("teacher_score", flat=True) if score is not None]
    # Əvvəlcədən qoyulur: ``_mark_attempt_graded`` dolu ``teacher_checked_at``-a toxunmur, burada isə avtomatik
    # bağlanmada yoxlama anı cəhdin bitmə anıdır (müəllim yoxlamayıb, «yenidən yoxla» pəncərəsi açılmır).
    attempt.teacher_checked_at = checked_at
    attempt.save(update_fields=["teacher_checked_at"])
    _mark_attempt_graded(attempt, grader=grader, total_score=sum(scores), checked=True, now=now)


@transaction.atomic
def finish_review(*, attempt_id, grader, current_time=None):
    """Müəllimin «Yoxlamanı bitir» əməli — yoxlanılacaq cavabı qalmayan cəhdi kilid altında bağlayır."""
    from apps.exams.models import ExamAttempt
    from apps.exams.services.manual_grading import _ensure_gradeable

    now = current_time or timezone.now()
    attempt = ExamAttempt.objects.select_for_update().select_related("exam").get(pk=attempt_id)
    _ensure_gradeable(attempt, now=now)
    if attempt.checked_by_teacher:
        raise FinishReviewNotAllowed(REASON_ALREADY_CHECKED)
    if offline_answers_may_arrive(attempt, now=now):
        raise FinishReviewNotAllowed(REASON_OFFLINE_WINDOW_OPEN)
    if ungraded_answer_count(attempt):
        raise FinishReviewNotAllowed(REASON_UNGRADED_ANSWERS)
    _close_review(attempt, grader=grader, now=now, checked_at=now)
    return attempt


def _empty_candidates(queryset):
    """Cavabsız cəhdlər + «Test + Yazılı»da müəllimin yoxlayacağı məzmunlu cavabı qalmayanlar."""
    from apps.exams.models import CodingSubmission, ExamAnswer, ExamAnswerFile

    answers = ExamAnswer.objects.filter(attempt_id=OuterRef("pk"))
    needs_teacher = answers.filter(teacher_score__isnull=True).filter(
        Q(text_answer__regex=r"\S")
        | (Q(paint_image__isnull=False) & ~Q(paint_image=""))
        | Exists(ExamAnswerFile.objects.filter(answer_id=OuterRef("pk")))
    )
    return (
        queryset.filter(status__in=_FINISHED_STATUSES, checked_by_teacher=False, teacher_score__isnull=True)
        .exclude(exam__exam_type=_MANUAL_EXAM_TYPES_EXCLUDE)
        .filter(
            ~Exists(CodingSubmission.objects.filter(attempt_id=OuterRef("pk"))),
            ~Exists(answers) | (Q(exam__exam_type=MIXED_EXAM_TYPE) & ~Exists(needs_teacher)),
        )
    )


def _close_if_empty(attempt, *, now) -> bool:
    if attempt.exam.exam_type == MIXED_EXAM_TYPE:
        from apps.exams.services.mixed_grading import close_if_fully_graded, grade_automatic_answers

        grade_automatic_answers(attempt)
        return close_if_fully_graded(attempt, now=now)
    if offline_answers_may_arrive(attempt, now=now):
        return False  # oflayn cavablar hələ gələ bilər — növbəti icra
    _close_review(attempt, grader=None, now=now, checked_at=attempt.finished_at or now)
    return True


def close_empty_manual_attempts(queryset=None, *, scope=None, now=None) -> int:
    """Cavabsız bitmiş yazılı / praktiki cəhdləri 0 balla «yoxlanılıb» bağla; bağlanan sayı qaytarır.

    İdempotentdir: bağlanmış cəhd (``checked_by_teacher``) namizəd olmur. Hər cəhd öz tranzaksiyasında,
    ``skip_locked`` sətir kilidi altında yenidən yoxlanır (``finish_attempts_under_row_lock``)."""
    from apps.exams.models import ExamAttempt
    from apps.exams.services.sweep_guard import finish_attempts_under_row_lock, sweep_overlap_lock, sweep_time_budget

    now = now or timezone.now()

    def _run(qs, time_budget=None):
        return finish_attempts_under_row_lock(
            qs,
            narrow=_empty_candidates,
            select_related=("exam", "exam__organization"),
            action=lambda attempt: _close_if_empty(attempt, now=now),
            scope=scope,
            time_budget=time_budget,
        )

    if queryset is not None:
        return _run(queryset)
    with sweep_overlap_lock("empty_manual_attempts") as acquired:
        if not acquired:
            return 0
        return _run(ExamAttempt.objects.all(), time_budget=sweep_time_budget())


__all__ = [
    "REASON_ALREADY_CHECKED",
    "REASON_OFFLINE_WINDOW_OPEN",
    "REASON_UNGRADED_ANSWERS",
    "FinishReviewNotAllowed",
    "can_finish_review",
    "close_empty_manual_attempts",
    "finish_review",
    "offline_answers_may_arrive",
    "ungraded_answer_count",
]
