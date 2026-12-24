"""İmtahandan çıxarılan / nəticəsi ləğv edilən cəhd = 0 bal (sahib 2026-12-24).

Sahib: «nəzarətçi kimisə çıxarıbsa 0 olacaq o bal, bununla bağlı bildiriş də göndərilsin — nəyə görə 0 oldu».

* Bal: tələbə kabinetində və jurnalda artıq 0 idi; müəllim / mərkəz siyahıları isə yoxlanan xam balı göstərirdi.
  İndi hamısı :func:`is_zeroed` ilə eyni qərarı verir. Xam bal bazada QALIR — ləğv bərpa olunanda geri qayıdır.
* Bildiriş: :func:`notify_zero_result` — səbəblə, best-effort (xəta imtahan əməlini sındırmır).
"""

from __future__ import annotations

import logging

from django.db import transaction
from django.urls import reverse
from django.utils.translation import pgettext

from .interventions import get_attempt_intervention

logger = logging.getLogger(__name__)

_CTX = "exams.zero_result"
NOTICE_KIND = "exam_result_zero"


def is_zeroed(attempt) -> bool:
    """Cəhdin rəsmi nəticəsi 0-dır (texniki dayandırma və müvəqqəti kilid sayılmır).

    Siyahılarda ``attach_attempt_interventions`` əvvəlcədən çağırılıbsa əlavə sorğu yoxdur."""
    if attempt is None or attempt.supervision_status != "removed":
        return False
    intervention = getattr(attempt, "exam_intervention", None)
    if intervention is None:
        intervention = get_attempt_intervention(attempt)
    return bool(intervention.get("is_annulled"))


def _texts(attempt, reason, *, annulled):
    exam_title = getattr(attempt.exam, "title", "") or ""
    if annulled:
        title = pgettext(_CTX, "İmtahan nəticəniz ləğv edildi — 0 bal")
        message = pgettext(_CTX, "«{exam}» imtahanının nəticəsi ləğv olunduğu üçün balınız 0-dır.")
    elif not reason and _closed_by_system(attempt):
        title = pgettext(_CTX, "İmtahanınız dayandırıldı — nəticəniz 0 bal")
        message = pgettext(
            _CTX,
            "«{exam}» imtahanı qayda pozuntularına görə kilidləndi və davam icazəsi verilmədən bağlandı, "
            "ona görə balınız 0-dır.",
        )
    else:
        title = pgettext(_CTX, "İmtahandan çıxarıldınız — nəticəniz 0 bal")
        message = pgettext(_CTX, "«{exam}» imtahanında nəzarətçi sizi imtahandan çıxardığı üçün balınız 0-dır.")
    message = message.format(exam=exam_title)
    if reason:
        message = f"{message} " + pgettext(_CTX, "Səbəb: {reason}").format(reason=reason)
    return title[:255], message[:2000]


def _closed_by_system(attempt) -> bool:
    """Nəzarətçi çıxarmayıb: pozuntu limiti kilidi + davam pəncərəsinin bitməsi (``expire_if_resume_window_expired``)."""
    from apps.exams.models import SupervisionIncident

    return SupervisionIncident.objects.filter(
        attempt_id=attempt.pk, teacher_action="auto_locked_window_expired"
    ).exists()


def _already_notified(attempt) -> bool:
    from apps.notifications.public import notified_metadata_values

    sent = notified_metadata_values(
        recipient_ids=[attempt.user_id], key="zero_attempt_ids", match={"kind": NOTICE_KIND}
    )
    return str(attempt.pk) in sent.get(attempt.user_id, set())


def notify_zero_result(attempt, reason="", *, annulled=False, once=False) -> None:
    """Tələbəyə «nəticəniz 0 baldır + səbəb» bildirişi (commit-dən sonra). ``once`` — artıq gedibsə təkrarlama."""
    if getattr(attempt, "is_trial", False):
        return
    reason = (reason or "").strip()

    def _send():
        from apps.notifications.public import create_notification
        from core.rls import bypass_rls
        from core.rls_pooling import rls_worker_atomic

        try:
            # Commit-dən sonra (sorğuda və Celery sweep-ində) açıq tranzaksiya yoxdur — RLS konteksti öz blokunda qurulur.
            with rls_worker_atomic(), bypass_rls():
                if once and _already_notified(attempt):
                    return
                title, message = _texts(attempt, reason, annulled=annulled)
                create_notification(
                    recipient=attempt.user,
                    title=title,
                    message=message,
                    link=reverse("exams:exam_result", kwargs={"slug": attempt.exam.slug, "attempt_id": attempt.pk}),
                    notification_type="grade",
                    metadata={"kind": NOTICE_KIND, "task_kind": "exam", "zero_attempt_ids": [attempt.pk]},
                    organization=attempt.exam.organization_id,
                )
        except Exception:  # noqa: BLE001 — bildiriş imtahan əməlini sındırmamalıdır
            logger.warning("zero_result: notification failed for attempt %s", attempt.pk, exc_info=True)

    transaction.on_commit(_send)


__all__ = ["NOTICE_KIND", "is_zeroed", "notify_zero_result"]
