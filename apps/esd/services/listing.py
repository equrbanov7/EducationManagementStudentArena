"""Siyahılar: bölmənin tab-ları, süzgəclər və saylar. Həm JSON ünvanı, həm kabinet paneli buradan oxuyur.

Hamısı :func:`access.visible_documents` üzərində daralır — süzgəc heç vaxt görünənlərdən artıq sənəd açmır.
"""

from __future__ import annotations

import datetime
import uuid
from dataclasses import dataclass

from django.db.models import Count, DateTimeField, Exists, OuterRef, Q
from django.db.models.functions import Coalesce
from django.utils import timezone

from core.search_text import tolerant_q

from .. import access
from ..constants import FINAL_STATUSES, PERM_VIEW_ALL, Direction, DocumentStatus, StepStatus
from ..models import RouteStep

ALL, WAITING, MINE, DRAFTS, REGISTRY, FINISHED = "all", "waiting", "mine", "drafts", "registry", "finished"
TABS = (WAITING, MINE, DRAFTS, REGISTRY, FINISHED)
_MAX_QUERY = 100


@dataclass(frozen=True)
class Filters:
    q: str = ""
    kind: uuid.UUID | None = None
    direction: str = ""
    status: str = ""
    date_from: datetime.date | None = None
    date_to: datetime.date | None = None


def has_registry(user, organization, request=None) -> bool:
    """Reyestr — ümumi baxış və ya qeydiyyat icazəsi olanlara."""
    scope = access.permission_scope(user, organization, PERM_VIEW_ALL, request)
    if scope.is_org_wide or (scope.is_unit_scoped and any(scope.unit_paths)):
        return True
    return access.is_registrar(user, organization)


def _tab_condition(tab, user) -> Q:
    steps = RouteStep.objects.filter(document=OuterRef("pk"), assignee=user)
    if tab == WAITING:
        return Q(Exists(steps.filter(status=StepStatus.ACTIVE)))
    if tab == MINE:
        return Q(author=user) & ~Q(status=DocumentStatus.DRAFT)
    if tab == DRAFTS:
        return Q(author=user, status=DocumentStatus.DRAFT)
    if tab == FINISHED:
        return Q(status__in=FINAL_STATUSES) & (Q(author=user) | Q(Exists(steps)))
    return ~Q(status=DocumentStatus.DRAFT)


def tab_counts(user, organization, request=None) -> dict[str, int]:
    """Bütün tab-ların sayı — tək aqreqat sorğu; reyestr yalnız ona baxa bilənə sayılır."""
    tabs = [tab for tab in TABS if tab != REGISTRY or has_registry(user, organization, request)]
    counts = {tab: Count("pk", filter=_tab_condition(tab, user)) for tab in tabs}
    return access.visible_documents(user, organization, request).order_by().aggregate(**counts)


def _day_start(day: datetime.date) -> datetime.datetime:
    return timezone.make_aware(datetime.datetime.combine(day, datetime.time.min))


def _search(text) -> Q | None:
    """Müəllif sətrin özündə, qalanlar yalnız gördükləri göndərilmiş surətdə axtarır."""

    def _found(prefix) -> Q | None:
        fields = [f"{prefix}subject", f"{prefix}correspondent", "registration_number"]
        return tolerant_q(text, fields, compact_fields=["registration_number"])

    if not text or _found("") is None:
        return None
    return (Q(esd_own=True) & _found("")) | (Q(esd_own=False) & _found("esd_shown__"))


def documents(user, organization, *, tab=ALL, filters: Filters | None = None, request=None):
    """Sənədlər ``registry_date`` (qeydiyyat, yoxdursa yaradılma vaxtı) üzrə, yenidən köhnəyə."""
    rows = access.visible_documents(user, organization, request, shown=True)
    if tab == REGISTRY and not has_registry(user, organization, request):
        return rows.none()
    if tab in TABS:
        rows = rows.filter(_tab_condition(tab, user))
    rows = rows.annotate(registry_date=Coalesce("registered_at", "created_at", output_field=DateTimeField()))
    filters = filters or Filters()
    if filters.kind:
        rows = rows.filter(kind_id=filters.kind)
    if filters.direction in Direction.values:
        rows = rows.filter(direction=filters.direction)
    if filters.status in DocumentStatus.values:
        rows = rows.filter(status=filters.status)
    if filters.date_from:
        rows = rows.filter(registry_date__gte=_day_start(filters.date_from))
    if filters.date_to and filters.date_to < datetime.date.max:
        rows = rows.filter(registry_date__lt=_day_start(filters.date_to + datetime.timedelta(days=1)))
    found = _search(filters.q.strip()[:_MAX_QUERY])
    if found is not None:
        rows = rows.filter(found)
    return rows.select_related("kind", "author_unit").order_by("-registry_date", "-id")


def my_active_actions(user, document_ids) -> dict:
    """``{sənəd id: məndən gözlənilən əməl}`` — səhifə üçün bir sorğu."""
    steps = RouteStep.objects.filter(document_id__in=list(document_ids), assignee=user, status=StepStatus.ACTIVE)
    return {step.document_id: step.get_action_display() for step in steps.order_by("-order")}


__all__ = [
    "ALL",
    "DRAFTS",
    "FINISHED",
    "Filters",
    "MINE",
    "REGISTRY",
    "TABS",
    "WAITING",
    "documents",
    "has_registry",
    "my_active_actions",
    "tab_counts",
]
