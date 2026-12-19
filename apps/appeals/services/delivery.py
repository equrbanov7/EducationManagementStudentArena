"""Apellyasiya nəticəsinin gecikdirilmiş çatdırılması — jurnal + tələbə bildirişi (sahib 2026-12-19, «Saxlasın»).

QA 2026-12-19 (F/B2): əvvəl hər qərar / geri alma jurnal balını DƏRHAL yazırdı (``_schedule_journal_sync``),
tələbə «Apellyasiyanıza baxıldı» və «Midterm balı yazıldı» bildirişlərini ilk yadda saxlamada alırdı —
«Apellyasiyalarım» isə hələ «Baxılır» göstərirdi; qəbul→rədd→qəbul jurnalda 11→10→11 kimi görünürdü.

Qayda: 5 dəqiqəlik redaktə pəncərəsində (``REVIEW_EDIT_LOCK_WINDOW``) tələbəyə görünən HEÇ NƏ dəyişmir —
nə jurnal xanası (``ComponentScore`` / ``FinalGrade``), nə tələbə bildirişi. Pəncərə bağlananda (müraciətin
ƏN SON ``AppealItem.resolved_at``-ı + 5 dəq) BİR jurnal sinxronizasiyası (yekun qərarın balı ilə) və BİR
nəticə bildirişi gedir.

İdempotentlik (Celery təkrarı, beat üst-üstə düşməsi, countdown + sweep yarışı):

* ``Appeal`` sətri ``FOR UPDATE`` ilə kilidlənir — eyni müraciətin iki çatdırılması ardıcıllaşır;
* ``Appeal.result_delivered_at`` — çatdırılmış ən son qərarın ``resolved_at``-ı (su nişanı): yeni qərar yoxdursa
  jurnal yenidən yazılmır; ``Appeal.result_notified_at`` — nəticə bildirişi bir dəfə;
* jurnal yazısı registrar tərəfində də idempotentdir (bal dəyişməyibsə nə yazı, nə «bal yazıldı» bildirişi) —
  pəncərədə ilkin qərara qaytarılmış müraciət jurnalda heç nə dəyişmir.

Çatdırılma iki yoldan gəlir (biri itərsə digəri çatdırır):

1. qərar tranzaksiyası təsdiqlənəndə ``appeals.deliver_appeal_result`` task-ı pəncərə + bir neçə saniyə
   ``countdown`` ilə növbəyə düşür (dəqiq vaxt);
2. ``appeals.deliver_due_appeal_results`` beat sweep-i hər dəqiqə vaxtı keçmiş çatdırılmamışları tapır
   (worker restartında itən countdown task-ı, broker xətası).
"""

from __future__ import annotations

import logging
from contextlib import nullcontext

from django.db import transaction
from django.db.models import F, Max, Q
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext

from apps.appeals.constants import APPEAL_STATUS_FINAL
from apps.appeals.models import Appeal, AppealItem
from core.helpers import REVIEW_EDIT_LOCK_WINDOW

logger = logging.getLogger(__name__)

#: Countdown task-ı pəncərə bağlanandan bu qədər saniyə SONRA gəlsin (web/worker saat fərqi).
DELIVERY_SLACK_SECONDS = 5
#: Bir sweep-də ən çox bu qədər müraciət (qalanı növbəti dəqiqə).
SWEEP_BATCH_LIMIT = 200

DELIVERED = "delivered"
IN_WINDOW = "in_window"
NOTHING_DUE = "nothing_due"
MISSING = "missing"


def delivery_countdown_seconds():
    return int(REVIEW_EDIT_LOCK_WINDOW.total_seconds()) + DELIVERY_SLACK_SECONDS


def schedule_result_delivery(appeal_id):
    """Qərar tranzaksiyası təsdiqlənəndən SONRA çatdırılma task-ını pəncərə qədər gecikmə ilə növbəyə qoy.

    Hər yadda saxlama yeni task qoyur; erkən gələnlər (pəncərə yenidən başlayıbsa) ``IN_WINDOW`` ilə boş
    keçir, son qərarın task-ı çatdırır. Növbə əlçatmazdırsa sweep çatdırır — qərar tranzaksiyası sınmır."""

    def _enqueue():
        try:
            from apps.appeals.tasks import deliver_appeal_result as task

            task.apply_async(args=[appeal_id], countdown=delivery_countdown_seconds())
        except Exception:  # noqa: BLE001 — broker düşübsə beat sweep çatdırır
            logger.warning("appeal delivery task not queued (appeal=%s) — sweep will deliver", appeal_id, exc_info=True)

    transaction.on_commit(_enqueue)


def _last_decided_item(appeal_id):
    return (
        AppealItem.objects.filter(appeal_id=appeal_id, resolved_at__isnull=False)
        .select_related("resolved_by")
        .order_by("-resolved_at", "-pk")
        .first()
    )


def _other_appeal_in_window(appeal, *, now):
    """Eyni cəhdin BAŞQA müraciətində hələ pəncərəsi açıq qərar varmı (onun çatdırılması jurnalı yazacaq)."""
    return (
        AppealItem.objects.filter(appeal__attempt_id=appeal.attempt_id, resolved_at__gt=now - REVIEW_EDIT_LOCK_WINDOW)
        .exclude(appeal_id=appeal.pk)
        .exists()
    )


def _sync_journal(appeal, *, actor, now):
    """Yekun qərarın balını rəsmi jurnala yaz (best-effort; registrar bal dəyişməyibsə heç nə yazmır)."""
    if _other_appeal_in_window(appeal, now=now):
        # Test balı bütün aktiv düzəlişlərdən hesablanır — digər müraciətin pəncərədəki qərarı sızmasın.
        return
    try:
        from apps.exams.public import sync_attempt_to_journal

        with transaction.atomic():  # savepoint: jurnal xətası çatdırılma tranzaksiyasını zəhərləməsin
            sync_attempt_to_journal(appeal.attempt, actor=actor, appeal_id=appeal.pk, visible_at=now)
    except Exception:
        logger.warning("Appeal journal sync failed (appeal=%s).", appeal.pk, exc_info=True)


def notify_student_appeal_resolved(appeal):
    """Apellyasiya nəticələnəndə tələbəyə in-app bildiriş. Xəta flow-u pozmur."""
    try:
        from apps.notifications.public import create_notification

        with transaction.atomic():  # savepoint — bax _sync_journal
            create_notification(
                recipient=appeal.student,
                title=pgettext("appeals.notification", "Apellyasiyanıza baxıldı"),
                message=pgettext(
                    "appeals.notification",
                    '"{exam}" imtahanı üzrə apellyasiyanız nəticələndi. Nəticəyə baxın.',
                ).format(exam=appeal.exam.title),
                link=reverse("appeals:appeal_detail", kwargs={"appeal_id": appeal.id}),
                notification_type="grade",
                metadata={"appeal_id": appeal.id, "attempt_id": appeal.attempt_id, "exam_id": appeal.exam_id},
                organization=appeal.organization,
            )
    except Exception:
        logger.warning("Appeal resolved notification failed.", exc_info=True)


@transaction.atomic
def deliver_appeal_result(appeal_id, *, now=None):
    """Pəncərəsi bağlanmış müraciətin nəticəsini çatdır → ``DELIVERED`` | ``IN_WINDOW`` | ``NOTHING_DUE`` | ``MISSING``.

    Təkrar çağırış təhlükəsizdir (bax modul docstring-i). ``now`` — testlər / sweep üçün."""
    now = now or timezone.now()
    appeal = Appeal.objects.select_for_update(of=("self",)).filter(pk=appeal_id).first()
    if appeal is None:
        return MISSING
    last_item = _last_decided_item(appeal.pk)
    last = last_item.resolved_at if last_item is not None else None
    if last is not None and now < last + REVIEW_EDIT_LOCK_WINDOW:
        return IN_WINDOW
    journal_due = last is not None and (appeal.result_delivered_at is None or last > appeal.result_delivered_at)
    notify_due = appeal.status in APPEAL_STATUS_FINAL and appeal.result_notified_at is None
    if not (journal_due or notify_due):
        return NOTHING_DUE
    changes = {}
    if journal_due:
        actor = last_item.resolved_by or appeal.reviewed_by
        _sync_journal(appeal, actor=actor, now=now)
        changes["result_delivered_at"] = last
    if notify_due:
        notify_student_appeal_resolved(appeal)
        changes["result_notified_at"] = now
    # ``update`` — ``updated_at`` (müraciətin «son dəyişiklik» vaxtı) çatdırılma ilə sürüşməsin.
    Appeal.objects.filter(pk=appeal.pk).update(**changes)
    for field, value in changes.items():
        setattr(appeal, field, value)
    return DELIVERED


def due_appeal_ids(*, now=None, limit=SWEEP_BATCH_LIMIT):
    """Pəncərəsi bağlanmış, hələ çatdırılmamış (və ya bildirilməmiş final) müraciətlərin id-ləri."""
    now = now or timezone.now()
    undelivered = (
        AppealItem.objects.filter(resolved_at__isnull=False)
        .filter(Q(appeal__result_delivered_at__isnull=True) | Q(resolved_at__gt=F("appeal__result_delivered_at")))
        .values_list("appeal_id", flat=True)
        .distinct()
    )
    unnotified = Appeal.objects.filter(status__in=APPEAL_STATUS_FINAL, result_notified_at__isnull=True).values_list(
        "pk", flat=True
    )
    candidates = set(undelivered) | set(unnotified)
    if not candidates:
        return []
    open_ids = set(
        Appeal.objects.filter(pk__in=candidates)
        .annotate(last_decided=Max("items__resolved_at"))
        .filter(last_decided__gt=now - REVIEW_EDIT_LOCK_WINDOW)
        .values_list("pk", flat=True)
    )
    return sorted(candidates - open_ids)[:limit]


def deliver_due_results(*, now=None, scope=None, limit=SWEEP_BATCH_LIMIT):
    """Beat sweep: vaxtı keçmiş hər müraciəti ÖZ tranzaksiyasında çatdır; biri sınsa digərləri davam edir."""
    with scope() if scope is not None else nullcontext():
        appeal_ids = due_appeal_ids(now=now, limit=limit)
    delivered = 0
    for appeal_id in appeal_ids:
        try:
            with scope() if scope is not None else nullcontext():
                if deliver_appeal_result(appeal_id, now=now) == DELIVERED:
                    delivered += 1
        except Exception:
            logger.exception("Appeal result delivery failed (appeal=%s).", appeal_id)
    return delivered


__all__ = [
    "DELIVERED",
    "IN_WINDOW",
    "MISSING",
    "NOTHING_DUE",
    "deliver_appeal_result",
    "deliver_due_results",
    "delivery_countdown_seconds",
    "due_appeal_ids",
    "notify_student_appeal_resolved",
    "schedule_result_delivery",
]
