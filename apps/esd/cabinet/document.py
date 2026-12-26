"""Sənədin səhifəsi: başlıq, fayllar, marşrut, tarixçə və bu şəxsin indi edə biləcəyi əməllər."""

from __future__ import annotations

import dataclasses

from django.urls import reverse
from django.utils.translation import pgettext

from apps.accounts.public import confirmed_device
from core.audit import log_action
from core.constants import AuditAction

from .. import access, viewpoint
from ..constants import EDITABLE_STATUSES, FINAL_STATUSES, Confidentiality, StepAction, StepStatus
from ..services.actions import Actions
from ..services.files import PDF_TYPE
from . import links
from .dialogs import catalog
from .panel_common import STATUS_TONES, is_overdue

STEP_TONES = {
    StepStatus.PENDING.value: "neutral",
    StepStatus.ACTIVE.value: "info",
    StepStatus.DONE.value: "success",
    StepStatus.RETURNED.value: "warning",
    StepStatus.REJECTED.value: "danger",
    StepStatus.SKIPPED.value: "muted",
}
_DECISION_ICONS = {
    "approve": "fa-check",
    "sign": "fa-pen-nib",
    "register": "fa-stamp",
    "acknowledge": "fa-eye",
    "execute": "fa-check-double",
    "return": "fa-rotate-left",
    "reject": "fa-xmark",
}


def _button(dialog, url, *, decision="", icon="", detail="") -> dict:
    return {
        "dialog": dialog.id,
        "url": url,
        "decision": decision,
        "label": dialog.submit,
        "tone": dialog.tone,
        "icon": icon,
        "detail": detail,
    }


def _step_buttons(step, decisions, dialogs, *, several) -> list[dict]:
    url, buttons = reverse("esd:step_decide", args=[step.pk]), []
    detail = str(step.get_action_display()) if several else ""
    for name in decisions:
        if name == StepAction.SIGN:
            sign = {"sign": True, "url": url, "label": pgettext("esd.ui", "İmzala"), "tone": "primary"}
            buttons.append({**sign, "icon": _DECISION_ICONS[name], "detail": ""})
        else:
            buttons.append(_button(dialogs[name], url, decision=name, icon=_DECISION_ICONS[name], detail=detail))
    return buttons


def _file(row, url) -> dict:
    return {
        "name": row.original_name,
        "size": row.size,
        "url": url,
        "view_url": f"{url}?view=1" if row.content_type == PDF_TYPE else "",
    }


def _version(version, steps, actions) -> dict:
    document_id = version.document_id
    stages: dict[int, list] = {}
    for step in steps:
        if step.version_id == version.pk:
            entry = {"step": step, "tone": STEP_TONES[step.status], "reassign_url": ""}
            if actions.may_reassign(step):
                entry["reassign_url"] = reverse("esd:step_reassign", args=[step.pk])
            stages.setdefault(step.order, []).append(entry)
    return {
        "version": version,
        "file": _file(version, reverse("esd:version_download", args=[document_id, version.pk])),
        "attachments": [
            _file(item, reverse("esd:attachment_download", args=[document_id, item.pk]))
            for item in version.attachments.all()
        ],
        "stages": [{"order": order, "entries": entries} for order, entries in sorted(stages.items())],
    }


def _event(event) -> dict:
    data = event.payload
    old, new = data.get("from"), data.get("to")
    changed = isinstance(old, dict) and isinstance(new, dict)
    return {
        "event": event,
        # Növbə hadisəsində əməli edən yoxdur — növbənin kimə çatdığı göstərilir.
        "who": event.actor_name or data.get("name", ""),
        "comment": data.get("comment") or data.get("reason") or "",
        "old": old.get("name", "") if changed else "",
        "new": new.get("name", "") if changed else "",
    }


def _document_buttons(document, can, dialogs) -> list[dict]:
    plan = (
        ("submit", "submit", "esd:submit", "fa-paper-plane"),
        ("register", "document-register", "esd:register", "fa-stamp"),
        ("close", "close", "esd:close", "fa-box-archive"),
        ("cancel", "cancel", "esd:cancel", "fa-ban"),
    )
    return [
        _button(dialogs[key], reverse(name, args=[document.pk]), icon=icon)
        for flag, key, name, icon in plan
        if can[flag]
    ]


def find(request, organization, document_id):
    return (
        access.visible_documents(request.user, organization, request, shown=True)
        .select_related("kind", "current_version", "author_unit", "organization")
        .filter(pk=document_id)
        .first()
    )


def document_panel(request, organization, document, *, tab="") -> dict:
    user, shown = request.user, viewpoint.fields(document)
    steps = list(viewpoint.steps(document, user))
    actions = Actions(document, user, request)
    dialogs = catalog()
    if document.esd_own and document.status in EDITABLE_STATUSES:
        dialogs["cancel"] = dataclasses.replace(dialogs["cancel"], comment="optional")
    can = actions.for_document(steps)
    mine = [(step, actions.decisions(step)) for step in steps]
    mine = [(step, decisions) for step, decisions in mine if decisions]
    buttons = [b for step, names in mine for b in _step_buttons(step, names, dialogs, several=len(mine) > 1)]
    others = _document_buttons(document, can, dialogs)
    versions = [
        _version(row, steps, actions) for row in viewpoint.versions(document, user).prefetch_related("attachments")
    ]
    used = {button["dialog"] for button in [*buttons, *others] if not button.get("sign")}
    if any(actions.may_reassign(step) for step in steps):
        used.add(dialogs["reassign"].id)
    first = [step for step in steps if step.version_id == document.current_version_id and step.order == 1]
    log_action(AuditAction.VIEW, user=user, organization=organization, obj=document, request=request)
    return {
        "view": "document",
        "document": document,
        "shown": shown,
        "confidentiality": dict(Confidentiality.choices).get(shown["confidentiality"], ""),
        "secret": shown["confidentiality"] == Confidentiality.CONFIDENTIAL,
        "tone": STATUS_TONES[document.status],
        "overdue": is_overdue(shown["due_date"], document.status),
        "finished": document.status in FINAL_STATUSES,
        "partial": not document.esd_whole,
        "current": versions[-1] if versions else None,
        "older": versions[-2::-1],
        "events": [_event(row) for row in reversed(viewpoint.events(document, user))],
        "buttons": buttons,
        "document_buttons": others,
        "expected": [str(step.get_action_display()) for step, _names in mine],
        "dialogs": [dialog for dialog in dialogs.values() if dialog.id in used],
        "reassign_dialog": dialogs["reassign"].id,
        "first_people": [f"{step.get_action_display()}: {step.assignee_name}" for step in first],
        "sign": any(button.get("sign") for button in buttons),
        "sign_code": any(button.get("sign") for button in buttons) and confirmed_device(user) is not None,
        "edit_url": links.cabinet_url(doc=str(document.pk), edit="1") if can["edit"] else "",
        "back_url": links.cabinet_url(tab=tab),
    }


__all__ = ["document_panel", "find"]
