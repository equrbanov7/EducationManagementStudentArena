"""Tarixçəni təkrar oynadıb sənədin olmalı vəziyyətini qurur və bazadakı sətirlərlə tutuşdurur.

Həş zənciri yalnız tarixçənin özünü qoruyur; bazaya birbaşa yazan şəxs sənəd sətrini və ya addımı dəyişsə, bunu bu
modul göstərir: hadisələrin yazdığı ilə sətirlər fərqlənirsə — ``document`` / ``files`` / ``steps`` / ``signed``.
"""

from __future__ import annotations

import datetime
from dataclasses import dataclass, field

from ..constants import DONE_EVENT, SUBMISSION_EVENTS, EventKind, StepStatus
from ..models import SignedCopy
from ._base import content_fields
from .signed_copies import describe

_DECIDED = {
    **{str(kind): StepStatus.DONE.value for kind in DONE_EVENT.values()},
    EventKind.RETURNED.value: StepStatus.RETURNED.value,
    EventKind.REJECTED.value: StepStatus.REJECTED.value,
}
_STOPS = frozenset({EventKind.RETURNED.value, EventKind.REJECTED.value, EventKind.CANCELLED.value})
_OPEN = frozenset({StepStatus.PENDING.value, StepStatus.ACTIVE.value})


def stamp(value) -> str | None:
    """Vaxtın tarixçədəki yazılışı (UTC, mikrosaniyə ilə)."""
    return value.astimezone(datetime.UTC).isoformat(timespec="microseconds") if value else None


@dataclass
class _Expected:
    document: dict = field(default_factory=dict)
    versions: dict = field(default_factory=dict)
    steps: dict = field(default_factory=dict)
    copies: dict = field(default_factory=dict)

    def apply(self, event) -> None:
        kind, data = event.kind, event.payload
        self.document["status"] = data["status"]
        if kind == EventKind.CREATED:
            self.document.update(
                data["fields"],
                author=event.actor_ref,
                author_name=event.actor_name,
                kind=data["kind_id"],
                direction=data["direction"],
                number=None,
                registered_at=None,
                registered_by=None,
                version=None,
            )
        elif kind == EventKind.UPDATED:
            self.document.update(data["after"])
        elif kind == EventKind.VERSION_ADDED:
            self.versions[data["version"]] = {"sha256": data["sha256"], "name": data["name"], "fields": None}
            self.document["version"] = data["version"]
        elif kind in SUBMISSION_EVENTS:
            version = self.versions[data["version"]]
            version.update(fields=data["fields"], attachments=data["attachments"])
            for step in data["steps"]:
                self.steps[step["step"]] = {
                    **{name: step[name] for name in ("order", "action", "assignee", "name", "position", "due_date")},
                    "version": data["version"],
                    "status": StepStatus.PENDING.value,
                    "comment": "",
                    "decided_at": None,
                    "signature_ref": None,
                }
        elif kind == EventKind.STEP_ACTIVATED:
            self.steps[data["step"]]["status"] = StepStatus.ACTIVE.value
        elif kind == EventKind.STEP_REASSIGNED:
            new = data["to"]
            self.steps[data["step"]].update(assignee=new["id"], name=new["name"], position=new["position"])
        if "step" in data and kind in _DECIDED:
            self.steps[data["step"]].update(
                status=_DECIDED[kind],
                comment=data["comment"],
                decided_at=data["decided_at"],
                signature_ref=data.get("signature_ref"),
            )
        if "signed_copy" in data:
            copy = data["signed_copy"]
            self.copies[(data["version"], copy["sequence"])] = {**copy, "step": data.get("step")}
        if kind == EventKind.REGISTERED:
            self.document.update(
                number=data["number"], registered_at=data["registered_at"], registered_by=event.actor_ref
            )
        if kind in _STOPS:
            for step in self.steps.values():
                if step["status"] in _OPEN:
                    step["status"] = StepStatus.SKIPPED.value


def _document_now(document) -> dict:
    return {
        **content_fields(document),
        "status": document.status,
        "author": str(document.author_id),
        "author_name": document.author_name,
        "kind": str(document.kind_id),
        "direction": document.direction,
        "number": document.registration_number,
        "registered_at": stamp(document.registered_at),
        "registered_by": str(document.registered_by_id) if document.registered_by_id else None,
        "version": document.current_version.number if document.current_version_id else None,
    }


def _versions_now(document) -> dict:
    found = {}
    for row in document.versions.prefetch_related("attachments"):
        found[row.number] = {"sha256": row.sha256, "name": row.original_name, "fields": None}
        if row.frozen_at is not None:
            attachments = sorted(item.sha256 for item in row.attachments.all())
            found[row.number].update(fields=row.submitted_fields, attachments=attachments)
    return found


def _steps_now(document) -> dict:
    rows = document.steps.filter(version__frozen_at__isnull=False).select_related("version")
    return {
        str(row.pk): {
            "order": row.order,
            "action": row.action,
            "assignee": str(row.assignee_id),
            "name": row.assignee_name,
            "position": row.assignee_position,
            "due_date": row.due_date.isoformat() if row.due_date else None,
            "version": row.version.number,
            "status": row.status,
            "comment": row.comment,
            "decided_at": stamp(row.decided_at),
            "signature_ref": row.signature_ref,
        }
        for row in rows
    }


def _copies_now(document) -> dict:
    return {
        (row.version.number, row.sequence): {
            **describe(row),
            "step": str(row.step_id) if row.step_id else None,
        }
        for row in SignedCopy.objects.filter(version__document=document).select_related("version")
    }


def mismatch(document, events) -> str:
    """Boş mətn — sətirlər tarixçə ilə üst-üstə düşür. ``document`` bazadan təzə oxunmuş olmalıdır."""
    expected = _Expected()
    try:
        for event in events:
            expected.apply(event)
    except KeyError:  # tarixçədə olmayan versiya və ya addıma istinad
        return "steps"
    if expected.document != _document_now(document):
        return "document"
    if expected.versions != _versions_now(document):
        return "files"
    if expected.steps != _steps_now(document):
        return "steps"
    return "" if expected.copies == _copies_now(document) else "signed"


__all__ = ["mismatch", "stamp"]
