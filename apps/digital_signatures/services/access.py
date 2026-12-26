"""Şəxsi imzada kim nə edə bilər (FAIL-CLOSED).

* imza sahibi yalnız heyət üzvüdür — ``apps/esd/access.py`` ilə eyni səviyyə həddi (tələbə, məzun, qonaq xaric);
* mərkəzin işi (``esign.*``) bütün təşkilata aiddir: yalnız bir bölmə üzrə verilmiş icazə kifayət deyil;
* «başqasının adından» rejimi yalnız oxuyur.
"""

from __future__ import annotations

from apps.organizations.public import get_active_memberships, get_permission_scope

PERM_ISSUE = "esign.issue"
PERM_APPROVE = "esign.approve"
PERM_REVOKE = "esign.revoke"
PERMISSIONS = (PERM_ISSUE, PERM_APPROVE, PERM_REVOKE)
MIN_STAFF_LEVEL = 40


def is_read_only(request) -> bool:
    return bool(getattr(request, "is_view_as", False))


def _usable(user, organization) -> bool:
    return bool(
        organization is not None
        and user is not None
        and getattr(user, "is_authenticated", False)
        and getattr(user, "is_active", False)
    )


def staff_memberships(user, organization):
    if not _usable(user, organization):
        return []
    return list(
        get_active_memberships(user, organization)
        .filter(role__level__gte=MIN_STAFF_LEVEL)
        .select_related("role", "scope_unit")
        .order_by("-role__level", "pk")
    )


def is_staff_member(user, organization) -> bool:
    if not _usable(user, organization):
        return False
    return get_active_memberships(user, organization).filter(role__level__gte=MIN_STAFF_LEVEL).exists()


def can(user, organization, permission: str, request=None) -> bool:
    if not _usable(user, organization):
        return False
    return bool(get_permission_scope(user, organization, permission, request=request).is_org_wide)


def centre_permissions(user, organization, request=None) -> frozenset[str]:
    return frozenset(key for key in PERMISSIONS if can(user, organization, key, request))


def position_of(user, organization) -> str:
    """Hazırkı vəzifə: «rol — bölmə» (ən yüksək səviyyəli üzvlük)."""
    memberships = staff_memberships(user, organization)
    if not memberships:
        return ""
    main = memberships[0]
    return " — ".join(
        part for part in (main.role.display_name, main.scope_unit.name if main.scope_unit else "") if part
    )[:300]


def display_name(user) -> str:
    return " ".join((user.get_full_name() or user.get_username() or "").split())[:200]


__all__ = [
    "PERMISSIONS",
    "PERM_APPROVE",
    "PERM_ISSUE",
    "PERM_REVOKE",
    "can",
    "centre_permissions",
    "display_name",
    "is_read_only",
    "is_staff_member",
    "position_of",
    "staff_memberships",
]
