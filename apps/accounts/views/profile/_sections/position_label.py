"""Kabinet bölmələrinin rol/vəzifə nişanı — «bu şəxs kimdir» sətri (YALNIZ görüntü, qapı DEYİL).

2026-12-05 (sahib): Tələbə dəstək mərkəzinin rəhbərinə sorğu yaratmaq üçün ƏLAVƏ olaraq
``quality_control_head`` (səviyyə 70) verilmişdi; «Ana səhifə» və «Müraciətlər» nişanı ƏN YÜKSƏK
səviyyəli rolu götürdüyü üçün onu «Keyfiyyətə nəzarət şöbəsinin rəhbəri» kimi göstərirdi — əsas işi
(``student_services``, 60) isə görünmürdü. Əlavə rol səlahiyyət üçündür, şəxsin vəzifəsini dəyişmir.

Qayda:

* ESAS (``is_primary``) üzvlük seçilir; yoxdursa ən yüksək səviyyəli — middleware sırası ilə eyni
  (``-is_primary, -role__level``).
* Etiket ``core.staff_position.resolve_position_label`` zənciri ilə: ``Membership.title`` →
  ``UserProfile.staff_position`` → real rol adı → "" (navbar / profil «Vəzifə» sətri ilə EYNİ mənbə).
"""

from __future__ import annotations


def _primary_membership(user, organization):
    from apps.organizations.public import get_active_memberships, request_active_memberships

    # Perf 2026-10-07: middleware-in eyni request-də oxuduğu sətirlər (eyni süzgəc).
    snapshot = request_active_memberships(user, organization)
    if snapshot is not None:
        ranked = sorted(snapshot, key=lambda item: (not item.is_primary, -item.role.level))
        return ranked[0] if ranked else None
    return (
        get_active_memberships(user, organization)
        .filter(organization=organization)
        .select_related("role")
        .order_by("-is_primary", "-role__level", "id")
        .first()
    )


def primary_position_label(user, organization) -> str:
    """Əsas üzvlüyün vəzifə etiketi; təşkilat/üzvlük yoxdursa ``""``."""
    if organization is None:
        return ""
    membership = _primary_membership(user, organization)
    if membership is None:
        return ""
    from core.staff_position import resolve_position_label

    profile = getattr(user, "profile", None)
    role = membership.role
    return str(
        resolve_position_label(
            title=getattr(membership, "title", "") or "",
            staff_position=getattr(profile, "staff_position", "") or "",
            role_name=getattr(role, "name", ""),
            role_label=getattr(role, "display_name", ""),
        )
        or ""
    )


__all__ = ["primary_position_label"]
