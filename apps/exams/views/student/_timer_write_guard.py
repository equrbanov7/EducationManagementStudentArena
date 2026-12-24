"""Vaxtlı sual yazıları üçün HTTP-səviyyəli strict-protokol qapısı."""

from django.contrib import messages
from django.http import JsonResponse
from django.shortcuts import redirect
from django.utils.translation import pgettext

from apps.exams.domain.question_kinds import is_choice_question
from apps.exams.services.question_timer import question_timer_start_required


def _request_has_answer_payload(request, question, *, exam_type, action):
    """Boş/unvisited finish sahəsini real cavab yazısından fərqləndir."""
    if action == "autosave":
        return True
    if is_choice_question(question, exam_type):
        return bool(request.POST.getlist(f"q_{question.id}"))
    return bool(
        (request.POST.get(f"q_{question.id}") or "").strip()
        or request.FILES.getlist(f"file_{question.id}[]")
        or (request.POST.get(f"paint_data_{question.id}") or "").strip()
    )


def reject_unstarted_timed_write(request, attempt, question, *, exam_type, action, is_ajax):
    """Strict attempt-də `question-seen` olmadan cavab yazısını rədd et."""
    if not _request_has_answer_payload(request, question, exam_type=exam_type, action=action):
        return None
    if not question_timer_start_required(attempt, question):
        return None

    message = pgettext(
        "exams.view.access.message",
        "Sual taymeri serverlə sinxronlaşmayıb. Cavabınız lokal saxlanılıb; səhifəni yeniləyin.",
    )
    if is_ajax:
        return JsonResponse(
            {
                "success": False,
                "conflict": False,
                "error": "question_timer_not_started",
                "question_id": question.id,
                "message": message,
            },
            status=409,
        )
    messages.error(request, message)
    return redirect(request.get_full_path())


def timer_skipped_payload(skipped) -> dict:
    """Autosave/qaralama cavabına: taymeri bitdiyi üçün atılan yazılar (boşdursa heç nə əlavə olunmur)."""
    if not skipped:
        return {}
    from apps.exams.services.timer_dropped_writes import dropped_write_message

    return {"skipped_questions": skipped, "skipped_message": dropped_write_message()}


def exam_remaining_payload(attempt) -> dict:
    """Autosave / təxirə salınmış təhvil cavabına serverdəki QALAN vaxt (2026-12-18, QA #22).

    Brauzer taymeri səhifə açılanda bir dəfə qurulurdu; müəllim imtahan müddətini/bitmə vaxtını dəyişəndə və ya
    kompüterin saatı sürüşəndə brauzer 00:00-a serverdən əvvəl (və ya sonra) çatırdı. İndi hər cavab serverin
    qalığını daşıyır və brauzer öz deadline-ını onunla düzəldir (``take_exam/timers.js::syncExamDeadline``).
    """
    deadline = attempt.deadline_at
    if deadline is None:
        return {}
    from django.utils import timezone

    return {"remaining_seconds": max(0, int((deadline - timezone.now()).total_seconds()))}


def time_payload(attempt) -> dict:
    """Əlavə vaxtın CƏMİ + qalan vaxt — brauzer taymeri səhifə yenilənmədən düzəlir (praktiki imtahan, 2026-12-24)."""
    return {"extra_time_seconds": attempt.extra_time_seconds, **exam_remaining_payload(attempt)}


__all__ = ["exam_remaining_payload", "reject_unstarted_timed_write", "time_payload", "timer_skipped_payload"]
