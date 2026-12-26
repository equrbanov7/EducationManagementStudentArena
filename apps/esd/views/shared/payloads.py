"""JSON təsvirləri. Saxlama yolu və həş zəncirinin daxili sahələri xaricə verilmir."""

from __future__ import annotations

from django.urls import reverse

from ... import viewpoint
from ...constants import Confidentiality, StepAction, StepStatus
from ...services import signed_copies, university_seal
from ...services.actions import Actions


def _stamp(value):
    return value.isoformat() if value else None


def _choice(row, field) -> dict:
    return {"value": getattr(row, field), "label": str(getattr(row, f"get_{field}_display")())}


def kind_row(kind) -> dict:
    return {
        "id": str(kind.pk),
        "code": kind.code,
        "name": kind.name,
        "direction": kind.direction,
        "requires_signature": kind.requires_signature,
    }


def document_row(document) -> dict:
    shown = viewpoint.fields(document)
    return {
        "id": str(document.pk),
        "number": document.registration_number,
        "kind": document.kind.name,
        "direction": _choice(document, "direction"),
        "subject": shown["subject"],
        "status": _choice(document, "status"),
        "confidentiality": {
            "value": shown["confidentiality"],
            "label": str(dict(Confidentiality.choices).get(shown["confidentiality"], "")),
        },
        "author": document.author_name,
        "unit": document.author_unit.name if document.author_unit else "",
        "due_date": _stamp(shown["due_date"]),
        "created_at": _stamp(document.created_at),
        "registered_at": _stamp(document.registered_at),
    }


def _file(row, url) -> dict:
    return {
        "id": str(row.pk),
        "name": row.original_name,
        "size": row.size,
        "content_type": row.content_type,
        "sha256": row.sha256,
        "created_at": _stamp(row.created_at),
        "download_url": url,
    }


def copy_row(copy, document_id) -> dict:
    return {
        "id": str(copy.pk),
        "kind": _choice(copy, "kind"),
        "sequence": copy.sequence,
        "step": str(copy.step_id) if copy.step_id else None,
        "size": copy.size,
        "sha256": copy.sha256,
        "created_at": _stamp(copy.created_at),
        "download_url": reverse("esd:signed_download", args=[document_id, copy.pk]),
    }


def _method(value) -> dict | None:
    return {"value": value.value, "label": str(value.label)} if value else None


def version_row(version) -> dict:
    document_id = version.document_id
    return {
        **_file(version, reverse("esd:version_download", args=[document_id, version.pk])),
        "number": version.number,
        "frozen_at": _stamp(version.frozen_at),
        "attachments": [
            _file(item, reverse("esd:attachment_download", args=[document_id, item.pk]))
            for item in version.attachments.all()
        ],
        # Sonuncu — əsas yüklənən fayldır; orijinal yuxarıdakı ``download_url``-dadır.
        "signed_copies": [copy_row(copy, document_id) for copy in version.signed_copies.all()],
    }


def step_row(step, user) -> dict:
    return {
        "id": str(step.pk),
        "version": str(step.version_id),
        "order": step.order,
        "action": _choice(step, "action"),
        "status": _choice(step, "status"),
        "assignee": {"id": str(step.assignee_id), "name": step.assignee_name, "position": step.assignee_position},
        "due_date": _stamp(step.due_date),
        "activated_at": _stamp(step.activated_at),
        "decided_at": _stamp(step.decided_at),
        "comment": step.comment,
        "signature_ref": step.signature_ref,
        "signature": _method(signed_copies.method_of_step(step)),
        "mine": step.assignee_id == user.pk and step.status == StepStatus.ACTIVE,
    }


def _change(payload) -> dict | None:
    """Əvəz olunmada köhnə və yeni şəxsin adı."""
    if not isinstance(payload.get("from"), dict) or not isinstance(payload.get("to"), dict):
        return None
    return {"from": payload["from"].get("name", ""), "to": payload["to"].get("name", "")}


def event_row(event) -> dict:
    return {
        "sequence": event.sequence,
        "kind": _choice(event, "kind"),
        "actor": event.actor_name,
        "role": event.actor_role,
        "created_at": _stamp(event.created_at),
        "comment": event.payload.get("comment") or event.payload.get("reason") or "",
        "change": _change(event.payload),
        "signature": _method(signed_copies.method_of_event(event)),
        "hash": event.hash,
    }


def document_detail(document, request) -> dict:
    user, shown = request.user, viewpoint.fields(document)
    actions = Actions(document, user, request)
    versions = list(viewpoint.versions(document, user).prefetch_related("attachments", "signed_copies"))
    steps = list(viewpoint.steps(document, user))
    decisions = {step.pk: actions.decisions(step) for step in steps}
    signing = any(StepAction.SIGN in names for names in decisions.values())
    current = versions[-1] if versions else None
    return {
        **document_row(document),
        "summary": shown["summary"],
        "correspondent": shown["correspondent"],
        "external_number": shown["external_number"],
        "external_date": _stamp(shown["external_date"]),
        "current_version": str(current.pk) if current else None,
        "seal": university_seal.state(document, current, current.signed_copies.all()) if current else "",
        "sign_method": actions.sign_method() if signing else None,
        "versions": [version_row(row) for row in versions],
        "steps": [
            {
                **step_row(step, user),
                "decisions": decisions[step.pk],
                "can_reassign": actions.may_reassign(step),
            }
            for step in steps
        ],
        "events": [event_row(row) for row in viewpoint.events(document, user)],
        "can": actions.for_document(steps),
    }


__all__ = ["copy_row", "document_detail", "document_row", "kind_row", "step_row", "version_row"]
