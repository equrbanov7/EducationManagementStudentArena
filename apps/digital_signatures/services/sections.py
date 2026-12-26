"""Kabinet bölmələrinin menyuda görünməsi. Data qapısı ayrıca yoxlanılır (``services.cabinet`` / ``centre_panel``)."""

from __future__ import annotations

from core.permissions import has_permission

from . import access


def own_section_visible(user, organization) -> bool:
    """«Mənim elektron imzam» — hər heyət üzvü. Middleware-in bağladığı üzvlüklər varsa sorğu getmir."""
    if organization is None or user is None or not getattr(user, "is_authenticated", False):
        return False
    bound = getattr(user, "_active_organization", None)
    memberships = getattr(user, "_active_org_memberships", None)
    if memberships is None or getattr(bound, "pk", None) != organization.pk:
        return access.is_staff_member(user, organization)
    return any((getattr(getattr(row, "role", None), "level", 0) or 0) >= access.MIN_STAFF_LEVEL for row in memberships)


def centre_section_visible(permissions, *, privileged: bool = False) -> bool:
    permissions = list(permissions or [])
    return bool(privileged or any(has_permission(permissions, key) for key in access.PERMISSIONS))


__all__ = ["centre_section_visible", "own_section_visible"]
