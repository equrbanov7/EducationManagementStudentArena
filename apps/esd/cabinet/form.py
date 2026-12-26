"""Yeni sənəd / qaralamanın redaktəsi: formanın məlumatı. Fayl və marşrut qaydalarını saxlayanda servis yoxlayır."""

from __future__ import annotations

from .. import access
from ..constants import (
    ATTACHMENT_EXTENSIONS,
    EDITABLE_STATUSES,
    MAIN_FILE_EXTENSIONS,
    MAX_ATTACHMENT_MB,
    MAX_ATTACHMENTS_PER_VERSION,
    MAX_MAIN_FILE_MB,
    MAX_ROUTE_STEPS,
    Confidentiality,
    Direction,
    StepAction,
)
from ..services.kinds import active_kinds
from ..services.people import person_label
from . import links


def can_open(request, organization, document=None) -> bool:
    """Forma yalnız sənəd yarada bilənə; redaktə — müəllifə, qaralama və ya qaytarılmış sənəddə."""
    if access.is_read_only(request) or not access.can_create(request.user, organization):
        return False
    return document is None or (document.esd_own and document.status in EDITABLE_STATUSES)


def _state(document) -> dict:
    """Brauzerdəki formanın başlanğıc vəziyyəti (``json_script``)."""
    version = document.current_version if document else None
    if version is None:
        return {"main_file": None, "attachments": [], "steps": []}
    return {
        "main_file": {"name": version.original_name, "content_type": version.content_type},
        "attachments": [{"id": str(row.pk), "name": row.original_name} for row in version.attachments.all()],
        "steps": [
            {
                "order": step.order,
                "action": step.action,
                "assignee": str(step.assignee_id),
                "person": person_label(step.assignee_name, step.assignee_position),
                "due_date": step.due_date.isoformat() if step.due_date else "",
            }
            for step in version.steps.order_by("order", "created_at", "id")
        ],
    }


def form_panel(request, organization, document=None) -> dict:
    return {
        "view": "form",
        "document": document,
        "kinds": active_kinds(organization),
        "directions": Direction.choices,
        "levels": Confidentiality.choices,
        "actions": StepAction.choices,
        "state": _state(document),
        "main_accept": ",".join(sorted(MAIN_FILE_EXTENSIONS)),
        "attachment_accept": ",".join(sorted(ATTACHMENT_EXTENSIONS)),
        "main_mb": MAX_MAIN_FILE_MB,
        "attachment_mb": MAX_ATTACHMENT_MB,
        "max_attachments": MAX_ATTACHMENTS_PER_VERSION,
        "max_steps": MAX_ROUTE_STEPS,
        "back_url": links.document_url(document.pk) if document else links.cabinet_url(),
        "document_url": links.document_url(links.PLACEHOLDER_ID),
        "placeholder_id": links.PLACEHOLDER_ID,
    }


__all__ = ["can_open", "form_panel"]
