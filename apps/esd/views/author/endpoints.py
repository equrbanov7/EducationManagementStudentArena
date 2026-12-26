"""Müəllifin əməlləri: qaralama, fayllar, marşrut, göndərmə."""

from __future__ import annotations

import uuid

from django.contrib.auth import get_user_model
from django.utils.translation import pgettext

from ...errors import EsdError
from ...services import drafts, workflow
from ..shared._base import body, date_value, ok, visible_or_404, write_endpoint
from ..shared.payloads import document_detail, step_row

_TEXT_FIELDS = ("subject", "summary", "confidentiality", "correspondent", "external_number")
_DATE_FIELDS = ("due_date", "external_date")


def _fields(data) -> dict:
    values = {name: data[name] for name in _TEXT_FIELDS if name in data}
    values.update({name: date_value(data[name]) for name in _DATE_FIELDS if name in data})
    return values


def _uuid(value, message):
    try:
        return uuid.UUID(str(value))
    except ValueError as exc:
        raise EsdError("field.id", message) from exc


def _detail(request, organization, document_id, *, status=200):
    return ok({"document": document_detail(visible_or_404(request, organization, document_id), request)}, status=status)


@write_endpoint
def document_create(request, *, organization):
    data = body(request)
    values = _fields(data)
    document = drafts.create_draft(
        organization=organization,
        actor=request.user,
        kind_id=_uuid(data.get("kind"), pgettext("esd.error", "Sənəd növü tapılmadı.")),
        subject=values.pop("subject", ""),
        direction=str(data.get("direction") or ""),
        **values,
    )
    return _detail(request, organization, document.pk, status=201)


@write_endpoint
def document_update(request, document_id, *, organization):
    visible_or_404(request, organization, document_id)
    drafts.update_draft(
        document_id=document_id, organization=organization, actor=request.user, **_fields(body(request))
    )
    return _detail(request, organization, document_id)


@write_endpoint
def main_file_upload(request, document_id, *, organization):
    visible_or_404(request, organization, document_id)
    drafts.replace_main_file(
        document_id=document_id, organization=organization, actor=request.user, uploaded=request.FILES.get("file")
    )
    return _detail(request, organization, document_id)


@write_endpoint
def attachment_add(request, document_id, *, organization):
    visible_or_404(request, organization, document_id)
    drafts.add_attachment(
        document_id=document_id, organization=organization, actor=request.user, uploaded=request.FILES.get("file")
    )
    return _detail(request, organization, document_id)


@write_endpoint
def attachment_remove(request, document_id, attachment_id, *, organization):
    visible_or_404(request, organization, document_id)
    drafts.remove_attachment(
        document_id=document_id, organization=organization, actor=request.user, attachment_id=attachment_id
    )
    return _detail(request, organization, document_id)


@write_endpoint
def route_set(request, document_id, *, organization):
    """Gövdə: ``{"steps": [{"order": 1, "action": "sign", "assignee": "<id>", "due_date": "2026-12-31"}]}``."""
    visible_or_404(request, organization, document_id)
    wrong = pgettext("esd.error", "Marşrut addımı düzgün deyil.")
    rows = body(request).get("steps")
    if not isinstance(rows, list) or not all(isinstance(row, dict) for row in rows):
        raise EsdError("route.invalid", wrong)
    ids = {str(row.get("assignee", "")) for row in rows}
    if not all(value.isascii() and value.isdigit() and len(value) < 19 for value in ids):
        raise EsdError("route.invalid", wrong)
    people = {str(user.pk): user for user in get_user_model().objects.filter(pk__in=ids, is_active=True)}
    if not all(type(row.get("order")) is int for row in rows):
        raise EsdError("route.invalid", wrong)
    if set(people) != ids:
        raise drafts.not_staff()
    plans = [
        drafts.StepPlan(
            row["order"], str(row.get("action", "")), people[str(row["assignee"])], date_value(row.get("due_date"))
        )
        for row in rows
    ]
    steps = drafts.set_route(document_id=document_id, organization=organization, actor=request.user, steps=plans)
    return ok({"steps": [step_row(step, request.user) for step in steps]})


@write_endpoint
def document_submit(request, document_id, *, organization):
    visible_or_404(request, organization, document_id)
    workflow.submit(document_id=document_id, organization=organization, actor=request.user)
    return _detail(request, organization, document_id)


__all__ = [
    "attachment_add",
    "attachment_remove",
    "document_create",
    "document_submit",
    "document_update",
    "main_file_upload",
    "route_set",
]
