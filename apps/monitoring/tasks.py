"""Sistem Monitorinqi Celery task-ları (beat cədvəli celery_cache.py-dadır).

2026-10-21 («Sistem tənzimləmələri → Monitorinq»): in-app insident uzlaşdırması (``reconcile_incidents``)
monitorinq söndürüləndə və ya server yüklü olanda Alertmanager-ə getmədən dərhal qayıdır. Celery/backup
kollektorları isə QƏSDƏN qapıdan asılı deyil: onlar Prometheus alertlərinin (CeleryWorkersDown /
CeleryBeatStale / CeleryHeavyWorkerDown / BackupTooOld) mənbəyidir — dayansalar alertlər yalançı yanar və ya
real nasazlıq görünməz; dəyəri də ucuzdur (dəqiqədə bir broadcast ping + LLEN, 15 dəqiqədə bir qovluq siyahısı).
"""

from __future__ import annotations

from celery import shared_task


@shared_task(name="monitoring.collect_celery_stats", ignore_result=True)
def collect_celery_stats_task():
    from core.rls_pooling import rls_worker_atomic

    from .collectors import collect_celery_stats

    # Task DB-yə toxunmur (cache+broker), amma worker giriş nöqtəsi vahid
    # qaydaya tabedir — RLS-təhlükəsiz tranzaksiya çərçivəsində işləyir.
    with rls_worker_atomic():
        collect_celery_stats()


@shared_task(name="monitoring.reconcile_incidents", ignore_result=True)
def reconcile_incidents_task():
    """Alertmanager-də artıq yanmayan, amma «açıq» qalmış insidentləri bağlayır (2026-10-02)."""
    from core.rls_pooling import rls_worker_atomic

    from .clients import AlertmanagerClient
    from .incidents import reconcile_stale_incidents
    from .switches import current_gate

    with rls_worker_atomic():  # tənzimləmə oxusu (keş → baza) worker qaydasına tabe
        gate = current_gate()
    if not gate.active:
        return {"skipped": gate.reason}
    active = AlertmanagerClient().alerts()
    with rls_worker_atomic():
        reconcile_stale_incidents(active)


@shared_task(name="monitoring.collect_backup_age", ignore_result=True)
def collect_backup_age_task():
    from core.rls_pooling import rls_worker_atomic

    from .collectors import collect_backup_age

    with rls_worker_atomic():
        collect_backup_age()


@shared_task(name="monitoring.notify_security_event", ignore_result=True)
def notify_security_event_task(event_id: int):
    """Yüksək önəmli təhlükəsizlik hadisəsi → superadmin + RİM rəhbəri bildirişi (SOC 2026-12-15, shield/notify.py)."""
    from core.rls_pooling import rls_worker_atomic

    from .shield.notify import deliver

    with rls_worker_atomic():
        return deliver(event_id)


@shared_task(name="monitoring.repeat_block_warning", ignore_result=True)
def repeat_block_warning_task(ip: str):
    """Avtomatik blokdan sonra: hesabla əlaqəli bloklar həddə çatıbsa RİM adından xəbərdarlıq (2026-12-22)."""
    from core.rls_pooling import rls_worker_atomic

    from .shield.repeat_block import check_ip

    with rls_worker_atomic():
        return check_ip(ip)


# Make journal outbox tasks discoverable without instantiating their model workflow at import time.
from .journal_watch_mail import (  # noqa: E402,F401
    deliver_confirmation,
    deliver_journal_watch,
    recover_journal_watch_outbox,
)
