"""Şəxsin ad / vəzifə surəti — sənəddə və tarixçədə sonrakı dəyişikliklərdən asılı olmadan qalır."""

from __future__ import annotations

from dataclasses import dataclass

from django.contrib.auth import get_user_model

from apps.organizations.public import get_active_memberships


@dataclass(frozen=True)
class PersonSnapshot:
    name: str
    position: str
    unit: object | None


def snapshot(user, organization) -> PersonSnapshot:
    name = " ".join(user.get_full_name().split()) or user.get_username()
    memberships = list(get_active_memberships(user, organization))
    if not memberships:
        return PersonSnapshot(name[:200], "", None)
    main = memberships[0]
    unit = main.scope_unit or next((item.scope_unit for item in memberships if item.scope_unit_id), None)
    position = " — ".join(part for part in (main.role.display_name, unit.name if unit else "") if part)
    return PersonSnapshot(name[:200], position[:300], unit)


def active_person(value):
    """Sorğudan gələn id üzrə aktiv hesab; yararsız id — ``None`` (heyət yoxlaması servisdədir)."""
    text = str(value or "")
    if not (text.isascii() and text.isdigit() and len(text) < 19):
        return None
    return get_user_model().objects.filter(pk=int(text), is_active=True).first()


__all__ = ["PersonSnapshot", "active_person", "snapshot"]
