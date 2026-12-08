"""Üzvlüklə emal olunan şöbələr — «İnformasiya Texnologiyaları mərkəzi» (sahib 2026-12-08).

Adi şöbəni ROL ADI emal edir (``ApplicationUnit.handler_role_names``). İT mərkəzinin işçilərinin isə ayrıca
rolu yoxdur: heyət siyahısında müdir ``admin_unit_head``, əməkdaşlar ``member`` alıb, o rollar başqa
inzibati şöbələrdə də var. Ona görə bu şöbələr struktur VAHİDİNƏ bağlanır: ``MEMBER_HANDLED_UNITS`` şöbə
kodunu vahidin sabit açarına (``OrgUnit.settings["structure_key"]``) bağlayır və həmin vahidə bağlı aktiv
üzvlüyü olan hər işçi şöbənin emalçısıdır (rol adından asılı olmayaraq; tələbə/məzun/valideyn rolları
istisnadır). Rol siyahısı da işləməkdə davam edir — tenant istəsə şöbəyə rol da əlavə edə bilər.

Ad oxşarlığı ilə axtarış QƏSDƏN YOXDUR: vahid adı dəyişə bilər, açar dəyişmir.
"""

from __future__ import annotations

from django.db.models import Q

from ..constants import MEMBER_HANDLED_UNITS

#: Bu rolların daşıyıcısı vahidə bağlı olsa belə emalçı DEYİL (işçi yox, xidmət alan tərəfdir).
_NON_STAFF_ROLE_NAMES = frozenset({"student", "lead_student", "alumni", "parent"})


def bound_structure_key(unit) -> str:
    """Şöbənin bağlı olduğu struktur açarı (``"it_center"``) və ya boş sətir."""
    return MEMBER_HANDLED_UNITS.get(getattr(unit, "code", ""), "") if unit is not None else ""


def _key_matches(value, wanted: str) -> bool:
    text = str(value or "")
    return bool(wanted) and (text == wanted or text.endswith(f":{wanted}"))


def is_bound_member(unit, membership) -> bool:
    """Üzvlük şöbənin bağlı olduğu vahidin ÖZÜNƏ aiddirmi (0 sorğu — ``scope_unit`` yüklüdür)."""
    wanted = bound_structure_key(unit)
    if not wanted or membership.role.name in _NON_STAFF_ROLE_NAMES or not membership.scope_unit_id:
        return False
    scope_unit = membership.scope_unit
    return scope_unit.is_active and _key_matches((scope_unit.settings or {}).get("structure_key"), wanted)


def bound_membership_q(unit, prefix: str = "") -> Q:
    """``Membership`` sorğusu üçün eyni qayda; bağlı olmayan şöbə üçün boş dəst."""
    wanted = bound_structure_key(unit)
    if not wanted:
        return Q(pk__in=[])
    key = f"{prefix}scope_unit__settings__structure_key"
    return (Q(**{key: wanted}) | Q(**{f"{key}__endswith": f":{wanted}"})) & ~Q(
        **{f"{prefix}role__name__in": sorted(_NON_STAFF_ROLE_NAMES)}
    )


def bound_memberships(organization, unit):
    """Şöbəni üzvlüklə emal edən AKTİV üzvlüklər (``user`` yüklü); bağlı deyilsə boş."""
    from apps.organizations.models import Membership

    if organization is None or not bound_structure_key(unit):
        return Membership.objects.none()
    return Membership.objects.filter(
        bound_membership_q(unit),
        organization=organization,
        is_active=True,
        role__organization=organization,
        role__is_active=True,
        scope_unit__is_active=True,
    ).select_related("user", "role")


__all__ = ["bound_membership_q", "bound_memberships", "bound_structure_key", "is_bound_member"]
