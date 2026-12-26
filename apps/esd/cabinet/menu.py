"""Menyu bəndinin görünürlüyü və sayğacı.

``accounts`` bu app-ı tanımır: funksiyalar ``EsdConfig.ready()``-də ``accounts.profile_hooks``-a qeyd olunur.
"""

from __future__ import annotations

from django.db.models import Exists

from core.permissions import has_permission

from ..constants import ALL_PERMISSIONS, StepStatus


def _below_staff(user, organization) -> bool:
    """Middleware-in bağladığı üzvlüklərin hamısı tələbə səviyyəsindədirsə — marşruta düşə bilməz (sorğusuz)."""
    from ..access import MIN_STAFF_LEVEL

    bound = getattr(user, "_active_organization", None)
    memberships = getattr(user, "_active_org_memberships", None)
    if getattr(bound, "pk", None) != organization.pk or not memberships:
        return False
    return all((getattr(getattr(m, "role", None), "level", 0) or 0) < MIN_STAFF_LEVEL for m in memberships)


def section_visible(user, organization, permissions, *, privileged: bool) -> bool:
    """ESD icazəsi olan hər kəs; icazəsizlərdən — göndərilmiş sənəddə addımı olan (tək ``EXISTS``)."""
    if organization is None:
        return False
    if privileged or any(has_permission(permissions, key) for key in ALL_PERMISSIONS):
        return True
    if _below_staff(user, organization):
        return False
    return _has_step(user, organization)


def _has_step(user, organization) -> bool:
    """Sorğu ərzində bir dəfə hesablanır (nəticə sorğunun ``user`` obyektində); indeks — ``esd_step_org_assignee_idx``."""
    known = getattr(user, "_esd_has_step", None)
    if known is not None and known[0] == organization.pk:
        return known[1]
    from ..access import earned_steps, staff_memberships

    steps = earned_steps(user).filter(Exists(staff_memberships(user, organization)), organization=organization)
    user._esd_has_step = (organization.pk, steps.exists())
    return user._esd_has_step[1]


def waiting_count(user, organization) -> int:
    """Növbəsi məndə olan sənədlərin sayı (bir sorğu; nəticəni ``accounts`` keşləyir, qərarlar keşi təmizləyir)."""
    if organization is None:
        return 0
    from ..access import staff_memberships
    from ..models import RouteStep

    active = RouteStep.objects.filter(
        Exists(staff_memberships(user, organization)),
        organization=organization,
        assignee=user,
        status=StepStatus.ACTIVE,
    )
    return active.order_by().values("document_id").distinct().count()


def register_hooks() -> None:
    from apps.accounts.public import profile_hooks

    profile_hooks.register("documents_section_visible", section_visible)
    profile_hooks.register("documents_waiting_count", waiting_count)


__all__ = ["register_hooks", "section_visible", "waiting_count"]
