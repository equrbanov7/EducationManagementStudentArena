"""Aktor konteksti və FAIL-CLOSED əhatə yoxlaması (sillabus naxışı).

Kafedra müdiri YALNIZ öz kafedrasının tapşırığını görür və bölür; müəllim
yalnız ÖZ bölgü sətirlərini görür. Əhatə ``Membership.scope_unit`` üzərindən
mövcud :mod:`apps.organizations.scoping` servisi ilə hesablanır — yeni scope
məntiqi icad edilmir.
"""

from __future__ import annotations

from dataclasses import dataclass

from apps.organizations.public import get_permission_scope, user_scope_covers_unit

from ..constants import PERM_DISTRIBUTE, PERM_MANAGE, PERM_REPORT, PERM_VIEW


class WorkloadDenied(Exception):
    """İcazə/əhatə pozuntusu — view qatı bunu 403-ə çevirir."""

    def __init__(self, code: str, message: str = ""):
        super().__init__(code, message)
        self.code = code
        self.message = message or code

    def __str__(self):
        return self.message


@dataclass(frozen=True)
class WorkloadActor:
    """Dərs yükü əməliyyatını icra edən şəxsin həll olunmuş konteksti."""

    user: object
    organization: object
    permissions: tuple
    is_superadmin: bool = False

    @property
    def user_id(self):
        return getattr(self.user, "pk", None)

    def has(self, permission: str) -> bool:
        from core.permissions import has_permission

        return self.is_superadmin or has_permission(list(self.permissions), permission)

    def covers_unit(self, unit_id, permission: str) -> bool:
        """Aktorun struktur əhatəsi verilmiş kafedranı tuturmu (fail-closed)."""
        if self.is_superadmin:
            return True
        if unit_id is None:
            return False
        if user_scope_covers_unit(self.user, self.organization, unit_id, permission=permission):
            return True
        watcher = self.faculty_q(permission)
        if watcher is None:
            return False
        from django.apps import apps as django_apps

        OrgUnit = django_apps.get_model("organizations", "OrgUnit")
        return OrgUnit.objects.filter(organization=self.organization, pk=unit_id).filter(watcher).exists()

    def faculty_q(self, permission: str):
        """Tyutor / proqram koordinatoru — ixtisasa / qrupa bağlı üzvlüyün ƏN YAXIN FAKÜLTƏSİNİN alt-ağacı (sahib
        2026-12-08: «tyutorlara da yük bölgüsü»; jurnaldakı MR-000380 qaydası). ``OrgUnit`` üzərində ``Q`` və ya
        ``None`` (belə üzvlük / açar yoxdur)."""
        if self.user is None or self.organization is None:
            return None
        from django.db.models import Q

        from apps.organizations.public import faculty_watcher_paths

        condition = None
        for path in faculty_watcher_paths(self.user, self.organization, permission):
            if not path:
                continue
            part = Q(path=path) | Q(path__startswith=f"{path}/")
            condition = part if condition is None else condition | part
        return condition

    def scope_for(self, permission: str):
        if self.is_superadmin:
            from apps.organizations.public import ORG_WIDE_SCOPE

            return ORG_WIDE_SCOPE
        return get_permission_scope(self.user, self.organization, permission)


def resolve_actor(user, organization, *, request=None) -> WorkloadActor:
    """Aktiv üzvlüklərdən (və ya middleware kontekstindən) icazə dəstini toplayır."""
    from core.permissions import is_superadmin_user

    permissions: list = []
    if request is not None and getattr(request, "org_permissions", None):
        permissions = list(request.org_permissions)
    elif user is not None and getattr(user, "is_authenticated", False) and organization is not None:
        from apps.organizations.public import get_active_memberships

        for membership in get_active_memberships(user, organization):
            role = membership.role
            if role and role.is_active:
                permissions.extend(role.permissions or [])

    return WorkloadActor(
        user=user,
        organization=organization,
        permissions=tuple(dict.fromkeys(permissions)),
        is_superadmin=is_superadmin_user(user),
    )


# ── Qapılar ─────────────────────────────────────────────────────────────────


def can_view_task(actor: WorkloadActor, task) -> bool:
    if not actor.has(PERM_VIEW):
        return False
    return actor.covers_unit(task.chair_id, PERM_VIEW)


def can_manage_chair(actor: WorkloadActor, chair_id) -> bool:
    """Tapşırıq yaratmaq/sətir redaktə etmək (kafedra müdiri, RİM, rektorluq)."""
    if not actor.has(PERM_MANAGE):
        return False
    return actor.covers_unit(chair_id, PERM_MANAGE)


def can_distribute_chair(actor: WorkloadActor, chair_id) -> bool:
    if not actor.has(PERM_DISTRIBUTE):
        return False
    return actor.covers_unit(chair_id, PERM_DISTRIBUTE)


def can_report(actor: WorkloadActor) -> bool:
    return actor.has(PERM_REPORT)


def ensure_can_manage(actor: WorkloadActor, chair_id) -> None:
    if not can_manage_chair(actor, chair_id):
        raise WorkloadDenied("workload.manage_denied", "Bu kafedranın tapşırığını idarə etmək səlahiyyətiniz yoxdur.")


def ensure_can_distribute(actor: WorkloadActor, chair_id) -> None:
    if not can_distribute_chair(actor, chair_id):
        raise WorkloadDenied("workload.distribute_denied", "Bu kafedranın yükünü bölmək səlahiyyətiniz yoxdur.")


def ensure_can_view(actor: WorkloadActor, task) -> None:
    if not can_view_task(actor, task):
        raise WorkloadDenied("workload.view_denied", "Bu tapşırığa baxış səlahiyyətiniz yoxdur.")


def manageable_chairs(actor: WorkloadActor, *, permission: str = PERM_MANAGE):
    """Aktorun idarə edə bildiyi kafedra ``OrgUnit`` queryset-i (fail-closed)."""
    from django.apps import apps as django_apps

    from apps.organizations.public import kafedra_unit_types

    if not actor.has(permission):
        return _empty_units()
    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    base = OrgUnit.objects.filter(
        organization=actor.organization,
        is_active=True,
        unit_type__in=kafedra_unit_types(actor.organization),
    )
    scope = actor.scope_for(permission)
    if scope.is_org_wide:
        return base.order_by("name")
    condition = scope.unit_subtree_q() if scope.has_structure_access else None
    watcher = actor.faculty_q(permission)
    if watcher is not None:
        condition = watcher if condition is None else condition | watcher
    if condition is None:
        return _empty_units()
    return base.filter(condition).order_by("name")


def _empty_units():
    from django.apps import apps as django_apps

    return django_apps.get_model("organizations", "OrgUnit").objects.none()


__all__ = [
    "PERM_REPORT",
    "WorkloadActor",
    "WorkloadDenied",
    "can_distribute_chair",
    "can_manage_chair",
    "can_report",
    "can_view_task",
    "ensure_can_distribute",
    "ensure_can_manage",
    "ensure_can_view",
    "manageable_chairs",
    "resolve_actor",
]
