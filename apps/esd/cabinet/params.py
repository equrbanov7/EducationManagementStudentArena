"""Siyahı süzgəcləri URL-dən; yararsız dəyər süzgəc kimi nəzərə alınmır (siyahı yenə açılır)."""

from __future__ import annotations

import uuid

from django.utils.dateparse import parse_date

from ..services.listing import Filters


def _date(value):
    try:
        return parse_date(value) if value else None
    except ValueError:
        return None


def uuid_value(value):
    try:
        return uuid.UUID(value)
    except ValueError:
        return None


def filters_from(params, prefix="") -> Filters:
    def _get(name):
        return str(params.get(f"{prefix}{name}", "") or "").strip()

    return Filters(
        q=_get("q")[:100],
        kind=uuid_value(_get("kind")),
        direction=_get("direction"),
        status=_get("status"),
        date_from=_date(_get("from")),
        date_to=_date(_get("to")),
    )


__all__ = ["filters_from", "uuid_value"]
