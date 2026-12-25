"""«Akademik qeydlər» qutularını gözlətmədən vermək (sahib 2026-12-25: «səhifə çox yavaş açılır»).

Qutular bütün süzgəc sahəsinin aqreqatıdır: org-səviyyəli aktorda 6–8 saniyə. :func:`summary_for` sırası:

1. təzə nüsxə (5 dəqiqə) varsa — o;
2. köhnə nüsxə varsa — DƏRHAL o (``refreshing: True``), arxa fonda yenisi hesablanır, JS bir azdan təkrar soruşur;
3. heç biri yoxdursa — yerində hesablanır (əvvəlki davranış).

Süzgəcsiz org-geniş nüsxəni iş saatlarında beat isidir (:func:`warm_org_wide`), ona görə səhər ilk açılış da sürətlidir.
"""

from __future__ import annotations

import logging

from celery import shared_task

from apps.accounts import academic_records, academic_records_cache
from apps.organizations.public import ORG_WIDE_SCOPE, UnitScope

logger = logging.getLogger(__name__)

#: Bir hesablama ən çoxu bu qədər çəkir — bu müddətdə eyni iş təkrar növbəyə düşmür.
REFRESH_LOCK_SECONDS = 120


def summary_for(*, organization, scope, filters) -> dict:
    fresh = academic_records_cache.get_summary(organization, scope, filters)
    if fresh is not None:
        return fresh
    stale = academic_records_cache.get_stale_summary(organization, scope, filters)
    if stale is not None and _enqueue(organization, scope, filters):
        return {**stale, "refreshing": True}
    return academic_records.build_records_summary(organization=organization, scope=scope, filters=filters)


def _enqueue(organization, scope, filters) -> bool:
    """Arxa fon hesablaması növbədədirmi (artıq gedirsə də ``True``); növbə əlçatmazdırsa ``False``."""
    if not academic_records_cache.claim_refresh(organization, scope, filters, REFRESH_LOCK_SECONDS):
        return True
    try:
        refresh_records_summary_task.delay(
            str(organization.pk), _dump_scope(scope), {key: str(value) for key, value in filters.items() if value}
        )
    except Exception:  # noqa: BLE001 — broker yoxdursa istifadəçi yerində hesablama alır
        logger.warning("academic records summary refresh could not be queued", exc_info=True)
        return False
    return True


def _dump_scope(scope) -> dict:
    return {
        "scope_type": scope.scope_type,
        "unit_ids": sorted(str(value) for value in scope.unit_ids),
        "unit_paths": list(scope.unit_paths),
        "excluded_unit_ids": sorted(str(value) for value in scope.excluded_unit_ids),
    }


def _load_scope(data) -> UnitScope:
    return UnitScope(
        scope_type=data["scope_type"],
        unit_ids=frozenset(data["unit_ids"]),
        unit_paths=tuple(data["unit_paths"]),
        excluded_unit_ids=frozenset(data["excluded_unit_ids"]),
    )


def _compute(organization_id, scope, filters) -> bool:
    from apps.organizations.models import Organization
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        organization = Organization.objects.filter(pk=organization_id, is_active=True).first()
        if organization is None:
            return False
        academic_records.build_records_summary(organization=organization, scope=scope, filters=filters)
    return True


@shared_task(name="accounts.refresh_academic_records_summary", ignore_result=True)
def refresh_records_summary_task(organization_id, scope, filters) -> bool:
    return _compute(organization_id, _load_scope(scope), filters)


@shared_task(name="accounts.warm_academic_records_summary", ignore_result=True)
def warm_records_summary_task() -> int:
    """Süzgəcsiz org-geniş qutular — tələbəsi olan hər aktiv təşkilat üçün."""
    from apps.organizations.models import Organization
    from apps.registrar.public import student_results_read
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    with rls_worker_atomic(), bypass_rls():
        with_records = student_results_read.organization_ids_with_students()
        ids = list(Organization.objects.filter(is_active=True, pk__in=with_records).values_list("pk", flat=True))
    return sum(_compute(pk, ORG_WIDE_SCOPE, {}) for pk in ids)


__all__ = ["refresh_records_summary_task", "summary_for", "warm_records_summary_task"]
