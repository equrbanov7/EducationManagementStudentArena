"""Tələbə + heyət rolu olan hesabın jurnal üzü (MR-1129, 2026-12-03).

Həm tələbə, həm də laborant (tyutor, müəllim …) olan hesab «Elektron jurnal»da yalnız öz tələbə
jurnalına yönlənirdi — heyət rolu ilə kafedra jurnallarına çata bilmirdi. Belə hesab ``/jurnal/``
heyət siyahısında qalır; öz qrupu / öz jurnalı heyət rolu ilə yenə bağlıdır
(``organizations.self_conflict``, sahib 2026-11-08).
"""

from __future__ import annotations

from django.apps import apps as django_apps

#: Heyət sayılmayan rollar (``organizations.self_conflict.NON_STAFF_ROLE_NAMES`` + məzun).
NON_STAFF_ROLE_NAMES = ("student", "lead_student", "alumni", "parent", "member")


def has_staff_membership(organization, user) -> bool:
    """Bu orqda tələbə ailəsindən KƏNAR aktiv heyət üzvlüyü varmı?"""
    if organization is None or not getattr(user, "is_authenticated", False):
        return False
    Membership = django_apps.get_model("organizations", "Membership")
    return (
        Membership.objects.filter(organization=organization, user=user, is_active=True, role__is_active=True)
        .exclude(role__name__in=NON_STAFF_ROLE_NAMES)
        .exists()
    )
