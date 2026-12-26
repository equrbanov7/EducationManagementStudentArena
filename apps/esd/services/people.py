"""Şəxsin ad / vəzifə surəti — sənəddə və tarixçədə sonrakı dəyişikliklərdən asılı olmadan qalır."""

from __future__ import annotations

from dataclasses import dataclass

from django.contrib.auth import get_user_model
from django.db.models import F, Q

from apps.organizations.models import Membership
from apps.organizations.public import get_active_memberships
from core.search_text import tolerant_q

from ..access import MIN_STAFF_LEVEL


@dataclass(frozen=True)
class PersonSnapshot:
    name: str
    position: str
    unit: object | None


def _snapshot(user, memberships) -> PersonSnapshot:
    name = " ".join(user.get_full_name().split()) or user.get_username()
    if not memberships:
        return PersonSnapshot(name[:200], "", None)
    main = memberships[0]
    unit = main.scope_unit or next((item.scope_unit for item in memberships if item.scope_unit_id), None)
    position = " — ".join(part for part in (main.role.display_name, unit.name if unit else "") if part)
    return PersonSnapshot(name[:200], position[:300], unit)


def snapshot(user, organization) -> PersonSnapshot:
    return _snapshot(user, list(get_active_memberships(user, organization)))


def person_label(name, position) -> str:
    return " — ".join(part for part in (name, position) if part)


def staff_in(organization):
    """Marşruta salına bilən üzvlüklər (:func:`access.is_staff_member` ilə eyni şərt, bütün təşkilat üzrə)."""
    return Membership.objects.filter(
        organization=organization,
        is_active=True,
        role__is_active=True,
        role__organization_id=F("organization_id"),
        role__level__gte=MIN_STAFF_LEVEL,
    )


def search_staff(organization, words, *, offset, limit) -> tuple[list[tuple], bool]:
    """``([(istifadəçi, surət)], davamı var)`` — səhifə üçün iki sorğu."""
    people = get_user_model().objects.filter(is_active=True, pk__in=staff_in(organization).values("user_id"))
    for word in words:
        people = people.filter(tolerant_q(word, ["first_name", "last_name"]) or Q())
    rows = list(people.order_by("last_name", "first_name", "id")[offset : offset + limit + 1])
    found = rows[:limit]
    grouped: dict = {}
    memberships = (
        Membership.objects.filter(
            organization=organization,
            user__in=found,
            is_active=True,
            role__is_active=True,
            role__organization_id=F("organization_id"),
        )
        .select_related("role", "scope_unit")
        .order_by("-is_primary", "-role__level", "id")
    )
    for row in memberships:
        grouped.setdefault(row.user_id, []).append(row)
    return [(user, _snapshot(user, grouped.get(user.pk, []))) for user in found], len(rows) > limit


def active_person(value):
    """Sorğudan gələn id üzrə aktiv hesab; yararsız id — ``None`` (heyət yoxlaması servisdədir)."""
    text = str(value or "")
    if not (text.isascii() and text.isdigit() and len(text) < 19):
        return None
    return get_user_model().objects.filter(pk=int(text), is_active=True).first()


__all__ = ["PersonSnapshot", "active_person", "person_label", "search_staff", "snapshot"]
