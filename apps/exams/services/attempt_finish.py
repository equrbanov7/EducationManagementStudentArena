"""Cəhd bitəndə növə görə yekunlaşdırma — ``ExamAttempt.mark_finished`` bitmə anında BİR dəfə çağırır (2026-12-20)."""

from __future__ import annotations


def finalize_by_type(attempt) -> None:
    """«Test + Yazılı» — test balı sayılır; praktiki — təhvil verilməmiş, amma saxlanmış kod final olur."""
    exam_type = getattr(attempt.exam, "exam_type", None)
    if exam_type == "mixed":
        from apps.exams.services.mixed_grading import finalize_mixed_attempt

        finalize_mixed_attempt(attempt)
    elif exam_type == "coding":
        from apps.exams.services.coding_runtime.finalize import promote_unsent_drafts

        promote_unsent_drafts(attempt)
