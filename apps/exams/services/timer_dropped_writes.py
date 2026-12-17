"""Sual taymeri bitəndən sonra çatan cavab yazısı — səssiz atılmır (sahib 2026-12-18).

Apellyasiya «seçmədiyim variant seçilib» araşdırması: vaxtlı sualda ``started_at + limit + grace``-dən
sonra çatan yazı (son saniyədə dəyişiklik + şəbəkə gecikməsi / oflayn) ``write_posted_answers``-də ötürülürdü,
cavab isə adi ``success: true`` idi — brauzer «saxlanıldı» sayır, serverdə əvvəlki seçim qalırdı və heç bir
iz yox idi. İndi:

* atılan dəyər serverdəkindən FƏRQLİDİRSƏ ``AuditLog``-a yazılır (``AUDIT_DROPPED``; nə göndərildi, nə qaldı,
  neçə saniyə gec) — heyət apellyasiyada konkret sübuta baxa bilir;
* çağıran sualı cavabda ``skipped_questions`` ilə qaytarır: brauzer həmin sualı serverdə SAXLANMIŞ dəyərə
  qaytarır və tələbəyə görünən mesaj göstərir (``take_exam/draft_send.js``).

Eyni dəyərin təkrarı (dəyişiklik yoxdur) və tanınmayan token (``None``) «atılmış dəyişiklik» sayılmır.
"""

from __future__ import annotations

import logging

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

logger = logging.getLogger(__name__)

#: ``AuditLog.reason`` — heyət axtarışı üçün sabit ad.
AUDIT_DROPPED = "exam_answer_question_timer_dropped"
#: Bir cəhdə yazılan sətirlərin tavanı (təkrar POST ilə AuditLog şişməsin).
MAX_DROP_ROWS_PER_ATTEMPT = 60
_TEXT_MAX = 4000


def dropped_write_message() -> str:
    """Tələbəyə göstərilən mətn (mövcud kataloq sətirlərindən qurulur — yeni msgid yoxdur)."""
    return "{} — {}".format(
        pgettext("ui.status", "Son dəyişiklik saxlanılmadı"),
        pgettext("live_exam.consumer.error", "submission_outside_active_window"),
    )


def _late_seconds(attempt, question):
    from apps.exams.services.question_timer import _question_started_at, question_time_limit_seconds

    started_at = _question_started_at(attempt, question)
    limit = question_time_limit_seconds(question)
    if started_at is None or not limit:
        return None
    return int((timezone.now() - started_at).total_seconds() - limit)


def _rows_so_far(attempt) -> int:
    from django.apps import apps as django_apps

    AuditLog = django_apps.get_model("audit", "AuditLog")
    return AuditLog.objects.filter(object_id=str(attempt.pk), reason=AUDIT_DROPPED).count()


def record_dropped_write(request, attempt, question, *, posted, kept) -> None:
    """Atılan yazının sübutu. ``posted`` / ``kept`` — variant id siyahısı (test) və ya mətn (yazılı)."""
    try:
        if _rows_so_far(attempt) >= MAX_DROP_ROWS_PER_ATTEMPT:
            return
    except Exception:  # noqa: BLE001 — say alınmasa da yazmağa çalışırıq
        pass
    if isinstance(posted, str):
        posted = posted[:_TEXT_MAX]
    if isinstance(kept, str):
        kept = kept[:_TEXT_MAX]
    user = getattr(request, "user", None)
    try:
        with transaction.atomic():  # savepoint — audit xətası imtahan tranzaksiyasını zəhərləməsin
            log_action(
                action=AuditAction.DENY,
                user=user if getattr(user, "is_authenticated", False) else None,
                organization=getattr(attempt.exam, "organization", None),
                obj=attempt,
                new_values={
                    "question_id": question.pk,
                    "posted": posted,
                    "kept": kept,
                    "late_seconds_after_limit": _late_seconds(attempt, question),
                    "submit_action": (request.POST.get("submit_action") or "")[:32],
                    "autosave_writer": (request.POST.get("autosave_writer") or "")[:64],
                    "autosave_seq": (request.POST.get("autosave_seq") or "")[:16],
                },
                reason=AUDIT_DROPPED,
                request=request,
                resource_type="exams.ExamAttempt",
                resource_id=str(attempt.pk),
                resource_repr=str(getattr(attempt.exam, "title", ""))[:200],
            )
    except Exception:  # noqa: BLE001 — audit imtahanı dayandırmır
        logger.exception("timer_dropped_writes: audit yazılmadı attempt=%s question=%s", attempt.pk, question.pk)


__all__ = ["AUDIT_DROPPED", "dropped_write_message", "record_dropped_write"]
