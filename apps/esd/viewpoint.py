"""Bir baxanın sənəddə gördükləri: versiyalar, addımlar, tarixçə və rekvizitlər.

Yalnız ``access.visible_documents(..., shown=True)`` nəticəsi ilə işləyir — annotasiyasız sənəd ``AttributeError``
verir, səssizcə artıq məlumat açmır.
"""

from __future__ import annotations

from django.db.models import Exists, OuterRef
from django.utils.dateparse import parse_date

from . import access
from .constants import CONTENT_FIELDS, DRAFTING_EVENTS, SUBMISSION_EVENTS

_DATES = ("external_date", "due_date")


def fields(document) -> dict:
    """Baxana göstərilən rekvizitlər; müəllif sətrin özünü, qalanlar göndərilmiş surəti görür."""
    sent = document.esd_shown
    if document.esd_own:
        return {name: getattr(document, name) for name in CONTENT_FIELDS}
    values = {name: (sent or {}).get(name) or "" for name in CONTENT_FIELDS}
    return {**values, **{name: parse_date(values[name]) if values[name] else None for name in _DATES}}


def versions(document, user):
    rows = document.versions.order_by("number")
    if document.esd_own:
        return rows
    rows = rows.filter(frozen_at__isnull=False)
    if document.esd_whole:
        return rows
    return rows.filter(Exists(access.earned_steps(user).filter(version=OuterRef("pk"))))


def current_version(document, user):
    """Baxanın gördüyü son versiya."""
    return versions(document, user).last()


def steps(document, user):
    return document.steps.filter(version__in=versions(document, user)).order_by(
        "version__number", "order", "created_at"
    )


def events(document, user) -> list:
    rows = list(document.events.order_by("sequence"))
    if document.esd_own:
        return rows
    submissions = [row.sequence for row in rows if row.kind in SUBMISSION_EVENTS]
    if document.esd_whole:
        last = max(submissions, default=0)
        return [row for row in rows if row.sequence <= last or row.kind not in DRAFTING_EVENTS]
    numbers, period, seen = set(versions(document, user).values_list("number", flat=True)), None, []
    for row in rows:
        if row.kind in SUBMISSION_EVENTS:
            period = row.payload.get("version")
        if period in numbers and row.kind not in DRAFTING_EVENTS:
            seen.append(row)
    return seen


__all__ = ["current_version", "events", "fields", "steps", "versions"]
