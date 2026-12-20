"""Praktiki imtahanın final təhvili: final yazılar + gizli testlərlə qiymətləndirmə (2026-12-19 bölgüsü).

İki rejim (``settings.CODING_SUBMIT_DEFERRED_GRADING``):

* sinxron (defolt, lokal/test) — təhvil sorğusu testləri özü işlədir (əvvəlki davranış);
* təxirə salınmış (prod) — təhvil kodu saxlayıb cəhdi DƏRHAL bitirir, qiymətləndirmə Celery-də
  (``exams.grade_coding_attempt``, «heavy» növbəsi) gedir. Səbəb (bench 2026-12-19): 200 tələbə imtahan
  sonunda eyni anda təhvil verəndə 1000 icra Piston-da ~25 s+ çəkir — sinxron rejimdə bu müddət ərzində
  app-in bütün sorğu thread-ləri (14 replika × 12) tutulur və digər imtahanlar da donurdu.

İcra serveri əlçatan olmayanda (``sandbox_unavailable``) bal YAZILMIR: əvvəl bu hal 0 bal kimi avtomatik
«yoxlanılıb» işarələnib jurnala gedirdi. Celery rejimində tapşırıq sonra təkrar cəhd edir.
"""

from __future__ import annotations

import logging
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.exams.models import CodingSubmission, ExamAttempt
from apps.exams.services.coding_runner_gate import language_weight

from .grading import grade_files_against_tests
from .submission import create_final_submission

logger = logging.getLogger(__name__)

SCORE_FIELDS = ["correct_count", "wrong_count", "teacher_score", "checked_by_teacher", "teacher_checked_at"]
_SUBMISSION_FIELDS = [
    "execution_status",
    "output",
    "error_message",
    "test_results",
    "score",
    "execution_time_ms",
    "memory_usage_kb",
    "updated_at",
]


class RunnerUnavailable(Exception):
    """İcra serveri əlçatan deyil — bal yazılmadı (Celery təkrar cəhd edir)."""


def deferred_grading_enabled() -> bool:
    return bool(getattr(settings, "CODING_SUBMIT_DEFERRED_GRADING", False))


def _runner_unavailable(result) -> bool:
    unavailable = CodingSubmission.STATUS_SANDBOX_UNAVAILABLE
    return result["status"] == unavailable or any(case.get("status") == unavailable for case in result["test_results"])


def grade_submission(submission, files, *, parallel=1):
    """Bir final yazını qiymətləndirib saxlayır → ``(bal, keçən, keçməyən)`` və ya ``None`` (bal yoxdur)."""
    coding_question = submission.question
    result = grade_files_against_tests(
        coding_question=coding_question,
        selected_language=submission.selected_language,
        files=files,
        include_hidden=True,
        parallel=parallel,
    )
    submission.execution_status = (
        result["status"] if coding_question.enable_code_execution else CodingSubmission.STATUS_SUBMITTED
    )
    submission.output = result["output"]
    submission.error_message = result["error"]
    submission.test_results = result["test_results"]
    submission.execution_time_ms = result["execution_time_ms"]
    submission.memory_usage_kb = result["memory_usage_kb"]
    parts = None
    if result["score"] is not None and not _runner_unavailable(result):
        submission.score = min(Decimal(result["score"]), Decimal(coding_question.max_score))
        passed = sum(1 for case in result["test_results"] if case.get("passed"))
        parts = (Decimal(submission.score), passed, max(len(result["test_results"]) - passed, 0))
    submission.save(update_fields=_SUBMISSION_FIELDS)
    return parts


def _apply_totals(attempt, parts) -> bool:
    if not parts or any(item is None for item in parts):
        return False
    attempt.correct_count = sum(item[1] for item in parts)
    attempt.wrong_count = sum(item[2] for item in parts)
    attempt.teacher_score = int(sum(item[0] for item in parts))
    attempt.checked_by_teacher = True
    if not attempt.teacher_checked_at:
        attempt.teacher_checked_at = timezone.now()
    return True


def finalize_submissions(attempt, submission_items, *, status):
    """Təhvil (cəhd kilidi altında): final yazılar, qiymətləndirmə və ya növbəyə qoyma, cəhdi bitirmə."""
    defer = deferred_grading_enabled() and any(
        item["coding_question"].enable_code_execution for item in submission_items
    )
    submissions, parts = [], []
    for item in submission_items:
        submission = create_final_submission(
            attempt=attempt,
            coding_question=item["coding_question"],
            selected_language=item["selected_language"],
            files=item["files"],
        )
        submissions.append(submission)
        if not defer:
            parts.append(grade_submission(submission, item["files"]))
    if not defer:
        _apply_totals(attempt, parts)
    attempt.mark_finished(status=status, extra_update_fields=SCORE_FIELDS)
    if defer:
        attempt_id = attempt.pk
        transaction.on_commit(lambda: enqueue_grading(attempt_id))
    return submissions


def promote_unsent_drafts(attempt) -> int:
    """Təhvilsiz bağlanan cəhd (vaxt bitdi, brauzer bağlandı, nəzarətçi bitirdi): avtomatik saxlanan kod final olur.

    2026-12-20 (QA): müəllim səhifəsi və qiymətləndirmə yalnız ``is_final=True`` yazını oxuyur — qaralama final
    olmayanda tələbənin kodu görünmürdü və «Yoxlamanı bitir» ona 0 yazırdı. ``ExamAttempt.mark_finished`` bitmə
    anında çağırır. Tələbə özü təhvil veribsə heç nə dəyişmir. Final olan yazıların sayını qaytarır.
    """
    if attempt.exam.exam_type != "coding" or attempt.coding_submissions.filter(is_final=True).exists():
        return 0
    latest = {}
    for draft in attempt.coding_submissions.select_related("question__question").order_by("-updated_at", "-id"):
        latest.setdefault(draft.question_id, draft)
    for draft in latest.values():
        create_final_submission(
            attempt=attempt,
            coding_question=draft.question,
            selected_language=draft.selected_language,
            files=draft.files or [],
        )
    if deferred_grading_enabled() and any(draft.question.enable_code_execution for draft in latest.values()):
        attempt_id = attempt.pk
        transaction.on_commit(lambda: enqueue_grading(attempt_id))
    return len(latest)


def enqueue_grading(attempt_id: int) -> None:
    from apps.exams.coding_tasks import grade_coding_attempt

    try:
        grade_coding_attempt.delay(attempt_id)
    except Exception:  # noqa: BLE001 — broker xətası təhvili pozmasın; cəhd müəllim yoxlamasında qalır
        logger.exception("coding grading enqueue failed for attempt %s", attempt_id)


def grade_deferred_attempt(attempt_id: int) -> str:
    """Celery: bitmiş cəhdin final yazılarını qiymətləndir. Piston çağırışları DB kilidindən KƏNARDADIR."""
    attempt = ExamAttempt.objects.filter(pk=attempt_id).first()
    if attempt is None or attempt.checked_by_teacher:
        return "skipped"
    submissions = list(CodingSubmission.objects.filter(attempt=attempt, is_final=True).select_related("question"))
    if not submissions:
        return "empty"
    # heavy worker-in 2 zolağı var — bir təhvilin test keysləri paralel (Piston yükü qapıdadır).
    parallel = max(int(getattr(settings, "CODING_GRADING_PARALLEL_CASES", 4) or 1), 1)
    # 2026-12-20 (QA): ağır dil (Java — 2 yer) az paralel gedir; əks halda iki təhvil bütün qapını tuturdu və hələ
    # yazan tələbələrin «İşlət»i yoxlama bitənə qədər «server məşğuldur» alırdı.
    parts = [
        grade_submission(
            submission,
            submission.files or [],
            parallel=max(parallel // language_weight(submission.selected_language), 1),
        )
        for submission in submissions
    ]
    if any(item is None for item in parts) and any(
        submission.execution_status == CodingSubmission.STATUS_SANDBOX_UNAVAILABLE for submission in submissions
    ):
        raise RunnerUnavailable(attempt_id)
    from apps.exams.services.journal_sync import schedule_journal_sync

    with transaction.atomic():
        locked = ExamAttempt.objects.select_for_update().get(pk=attempt_id)
        if locked.checked_by_teacher:
            return "already_checked"  # müəllim bu arada əl ilə yoxlayıb — üzərinə yazmırıq
        if not _apply_totals(locked, parts):
            return "partial"
        locked.save(update_fields=SCORE_FIELDS)
        schedule_journal_sync(locked)
    return "graded"


__all__ = [
    "RunnerUnavailable",
    "deferred_grading_enabled",
    "enqueue_grading",
    "finalize_submissions",
    "grade_deferred_attempt",
    "grade_submission",
    "promote_unsent_drafts",
]
