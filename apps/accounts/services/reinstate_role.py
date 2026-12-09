"""Bərpa əmri üzvlüyün rolunu da qaytarır: «Məzun / arxiv» (``alumni``) → «Tələbə» (``student``) (2026-12-09).

Hal. Bərpa əmri (``reinstatement``) akademik qeydi ``enrolled`` edir və girişi açır
(:mod:`identity_reinstate`), amma üzvlüyün rolu dəyişmirdi. Köhnə idxaldan arxivlənmiş (xaric / məzun) tələbənin
YEGANƏ üzvlüyü ``alumni`` idi — bərpadan sonra daxil olurdu, amma kabinetdə tələbə bölmələri (jurnal, imtahan,
müraciət) yox idi, çünki ``alumni`` rolunun icazə dəsti boşdur. Prod-da iki hal: 2529 M (25.11, əl ilə düzəldildi)
və 2529 DI (17.11).

Qayda (dar, idempotent):

* yalnız ``alumni → student``; heişçi (staff) və başqa rollara TOXUNULMUR;
* şəxsin onsuz da AKTİV ``student`` / ``lead_student`` üzvlüyü varsa heç nə dəyişmir;
* üzvlük sətri SİLİNMİR — həmin ``alumni`` sətrinin rolu dəyişir (``scope_unit`` / ``is_primary`` qalır); eyni
  ``scope_unit``-də söndürülmüş ``student`` sətri artıq varsa (``unique_together``), O aktivləşdirilir, ``alumni``
  sətri söndürülür;
* hər dəyişiklik audit jurnalındadır (köhnə/yeni rol + səbəb), ``UserProfile.role`` (köhnə enum) yenilənir.

Çağıran tranzaksiyanın içində işləyir (bərpa əmri ilə EYNİ tranzaksiya) — ayrıca ``atomic`` açmır.
"""

from __future__ import annotations

import logging
from typing import NamedTuple

from django.apps import apps as django_apps
from django.db import transaction

from core.audit import log_action
from core.constants import AuditAction

logger = logging.getLogger(__name__)

ALUMNI_ROLE = "alumni"
STUDENT_ROLE = "student"
STUDENT_FAMILY = frozenset({STUDENT_ROLE, "lead_student"})
AUDIT_REASON = "student_reinstatement_role"

#: Nəticə kodları — əmr sayğacı da bunları işlədir (yalnız ``[a-z_]``).
SWITCHED = "role_switched"
ALREADY_STUDENT = "already_student"
NO_ALUMNI = "no_alumni_membership"
NO_STUDENT_ROLE = "student_role_missing"


class RoleRestore(NamedTuple):
    code: str
    alumni_id: str = ""
    target_id: str = ""


def _pick_alumni(memberships):
    """Dəyişəcək ``alumni`` sətri: aktiv → əsas (primary) → ən köhnə."""
    alumni = [m for m in memberships if m.role.name == ALUMNI_ROLE]
    alumni.sort(key=lambda m: (not m.is_active, not m.is_primary))  # stabil: sonra pk sırası
    return alumni[0] if alumni else None


def restore_student_role(*, user, organization, actor, request=None, reason: str = AUDIT_REASON) -> RoleRestore:
    """Bərpa olunan tələbənin ``alumni`` üzvlüyünü ``student`` edir; nəticə kodu + dəyişən sətirlər (geri qaytarma üçün).

    DB xətası udulmur — çağırana qalxır ki, bərpa əmri ilə birlikdə geri qayıtsın (eyni tranzaksiya)."""

    Membership = django_apps.get_model("organizations", "Membership")
    Role = django_apps.get_model("organizations", "Role")

    memberships = list(
        Membership.objects.select_for_update(of=("self",))
        .select_related("role")
        .filter(user_id=user.pk, organization=organization)
        .order_by("pk")
    )
    if any(m.is_active and m.role.name in STUDENT_FAMILY for m in memberships):
        return RoleRestore(ALREADY_STUDENT)
    alumni = _pick_alumni(memberships)
    if alumni is None:
        return RoleRestore(NO_ALUMNI)
    student_role = Role.objects.filter(organization=organization, name=STUDENT_ROLE, is_active=True).first()
    if student_role is None:
        return RoleRestore(NO_STUDENT_ROLE)

    old_values = {"membership": str(alumni.pk), "role": ALUMNI_ROLE, "is_active": alumni.is_active}
    twin = next(
        (m for m in memberships if m.role_id == student_role.pk and m.scope_unit_id == alumni.scope_unit_id),
        None,
    )
    if twin is not None:
        # unique_together (user, org, role, scope_unit): söndürülmüş student sətri artıq var — onu aç, alumni-ni söndür.
        primary = alumni.is_primary
        alumni.is_active = False
        alumni.is_primary = False
        alumni.save(update_fields=["is_active", "is_primary", "updated_at"])
        twin.is_active = True
        twin.is_primary = twin.is_primary or primary
        twin.save(update_fields=["is_active", "is_primary", "updated_at"])
        target = twin
    else:
        alumni.role = student_role
        alumni.is_active = True
        alumni.save(update_fields=["role", "is_active", "updated_at"])
        target = alumni

    log_action(
        action=AuditAction.UPDATE,
        user=actor,
        organization=organization,
        obj=target,
        request=request,
        reason=reason,
        old_values=old_values,
        new_values={"membership": str(target.pk), "role": STUDENT_ROLE, "is_active": True},
        changes={"event": "alumni_to_student", "user_id": str(user.pk)},
    )
    from .role_catalog import sync_profile_primary_role

    try:
        with transaction.atomic():  # savepoint: enum sinxronunun xətası tranzaksiyanı zəhərləməsin
            sync_profile_primary_role(user, organization)
    except Exception:  # noqa: BLE001 — köhnə enum sinxronu bərpanı sındırmamalıdır
        logger.exception("reinstate_role: profile role sync failed for user=%s", getattr(user, "pk", None))
    return RoleRestore(SWITCHED, str(alumni.pk), str(target.pk))


__all__ = [
    "ALREADY_STUDENT",
    "AUDIT_REASON",
    "NO_ALUMNI",
    "NO_STUDENT_ROLE",
    "RoleRestore",
    "SWITCHED",
    "restore_student_role",
]
