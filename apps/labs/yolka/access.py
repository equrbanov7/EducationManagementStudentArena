"""Arzunu KİMİN yazdığını kim görür: YALNIZ müəllifi və RİM rəhbəri — FAIL-CLOSED.

Hamı üçün açıq siyahı (sahib 2026-12-26) ayrıca ``service.public_wishes``-dir: orada yalnız mətn var, ad yoxdur.

RİM rəhbəri = bu təşkilatda aktiv, təşkilat əhatəli SİSTEM rolu ``ikt_rehber`` (``journal_watch_access`` naxışı).
Superadmin, rektor, RİM əməkdaşı və başqa heç bir rol adlı siyahını görmür. Başqasının adından baxış (view-as) zamanı
arzu heç kimə — nə aktora, nə də hədəfin öz arzusu kimi — verilmir.
"""

from __future__ import annotations

from apps.organizations.public import get_active_memberships
from core.constants import RoleScopeType

RIM_HEAD_ROLE = "ikt_rehber"


def is_rim_head(user, organization) -> bool:
    if organization is None or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
        return False
    return any(
        m.is_active
        and m.organization_id == organization.pk
        and m.role.organization_id == organization.pk
        and m.role.is_active
        and m.role.is_system
        and m.role.name == RIM_HEAD_ROLE
        and m.role.scope_type == RoleScopeType.ORGANIZATION
        for m in get_active_memberships(user, organization)
    )


def can_read_wishes(request) -> bool:
    """Arzuların ADLI siyahısı — yalnız RİM rəhbərinin ÖZ sessiyasında."""
    if getattr(request, "is_view_as", False):
        return False
    return is_rim_head(getattr(request, "user", None), getattr(request, "organization", None))


def can_see_own_wish(request) -> bool:
    """Müəllif öz arzusunu görür — view-as altında yox (aktor hədəfin arzusunu oxumasın)."""
    return not getattr(request, "is_view_as", False)


__all__ = ["RIM_HEAD_ROLE", "can_read_wishes", "can_see_own_wish", "is_rim_head"]
