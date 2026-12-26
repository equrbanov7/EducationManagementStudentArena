"""Şəxsin ad / vəzifə surəti — sənəddə və tarixçədə sonrakı dəyişikliklərdən asılı olmadan qalır."""

from __future__ import annotations

from dataclasses import dataclass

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


__all__ = ["PersonSnapshot", "snapshot"]
