"""Celery tapşırığı — sənəd dövriyyəsinin günlük ümumi həşi audit jurnalına yazılır.

Niyə audit jurnalı: ``audit_auditlog`` PostgreSQL trigger-i ilə yalnız-əlavədir və hər gecəki baza nüsxəsi ilə
serverdən kənara gedir. Sonradan kimsə bazada tarixçəni «təzədən qursa» belə, kənar nüsxədəki həş uyğun gəlməz:
``services.history.daily_digest`` istənilən köhnə günü yenidən hesablayır, nəticə qeydlə tutuşdurulur.

Beat cədvəli: ``config/settings/components/celery_cache.py`` → ``esd-store-daily-digest``. İdempotentdir: yazılmış
gün təkrarlanmır; buraxılmış günlər (server sönük olub) növbəti işdə tamamlanır. İmza mərkəzi olmayan təşkilat
üçün heç nə edilmir.
"""

from __future__ import annotations

import datetime as dt
import logging

from django.utils import timezone

from celery import shared_task

logger = logging.getLogger(__name__)

AUDIT_RESOURCE = "esd.daily_digest"


@shared_task(name="esd.store_daily_digest")
def store_daily_digest():
    from django.apps import apps as django_apps

    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    yesterday = timezone.localdate() - dt.timedelta(days=1)
    Organization = django_apps.get_model("organizations", "Organization")
    with rls_worker_atomic(), bypass_rls():
        organizations = list(
            Organization.objects.filter(certificate_authorities__isnull=False).distinct().order_by("pk")
        )
    written, failed = 0, []
    for organization in organizations:
        try:
            # Request konteksti yoxdur; aşağıdakı bütün sorğular ``organization`` ilə açıq süzülür.
            with rls_worker_atomic(), bypass_rls():
                written += _store(organization, yesterday)
        except Exception:  # noqa: BLE001 — bir tenantın xətası qalanları saxlamasın
            logger.exception("ESD günlük həşi: təşkilat %s üçün yazılmadı", organization.slug)
            failed.append(organization.slug)
    return {"organizations": len(organizations), "written": written, "failed": failed}


def _store(organization, last_day: dt.date) -> int:
    """Axırıncı qeyddən ``last_day``-ə qədər hər gün üçün bir qeyd (ilk işdə yalnız ``last_day``)."""
    from django.apps import apps as django_apps

    from core.audit import log_action
    from core.constants import AuditAction

    from .services.history import daily_digest

    AuditLog = django_apps.get_model("audit", "AuditLog")
    previous = (
        AuditLog.objects.filter(organization=organization, resource_type=AUDIT_RESOURCE)
        .order_by("-resource_id")  # ISO tarix: əlifba sırası = təqvim sırası
        .values_list("resource_id", flat=True)
        .first()
    )
    day = dt.date.fromisoformat(previous) + dt.timedelta(days=1) if previous else last_day
    written = 0
    while day <= last_day:
        digest = daily_digest(organization, day)
        log_action(
            AuditAction.CREATE,
            organization=organization,
            resource_type=AUDIT_RESOURCE,
            resource_id=day.isoformat(),
            resource_repr=f"ESD günlük həşi {day:%d.%m.%Y}",
            reason="Sənəd dövriyyəsi tarixçəsinin günlük həşi.",
            new_values={"day": day.isoformat(), "documents": digest.documents, "sha256": digest.digest},
        )
        logger.info(
            "ESD günlük həşi org=%s gün=%s sənəd=%s sha256=%s", organization.slug, day, digest.documents, digest.digest
        )
        written += 1
        day += dt.timedelta(days=1)
    return written
