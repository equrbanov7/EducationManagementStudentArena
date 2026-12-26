"""Qaralamanın hazırlanması: sənəd, əsas fayl, qoşmalar və marşrut (yalnız müəllif, qaralama / qaytarılmış status).

Dondurulmuş versiya heç vaxt dəyişmir: qaytarılmış sənəddə ilk dəyişiklik yeni versiya açır (:func:`editable_version`),
qoşmalar və marşrut planı ora köçür, qərarlar köçmür.
"""

from __future__ import annotations

import datetime
from dataclasses import dataclass

from django.db import transaction
from django.utils.translation import pgettext

from .. import access
from ..constants import (
    MAX_ATTACHMENTS_PER_VERSION,
    MAX_ROUTE_STEPS,
    MAX_SUBJECT_LENGTH,
    MAX_SUMMARY_LENGTH,
    MIN_SUBJECT_LENGTH,
    Confidentiality,
    Direction,
    EventKind,
    StepAction,
    StepStatus,
)
from ..errors import EsdError
from ..models import Document, DocumentAttachment, DocumentKind, DocumentVersion, RouteStep
from ._base import content_fields, denied, lock_for_author, readable
from .files import save_upload
from .history import record_event
from .people import snapshot
from .vault import delete_after_commit, discard_on_error

_TEXT_LIMITS = {"correspondent": 255, "external_number": 64}
_DATES = ("due_date", "external_date")
_FIELDS = ("subject", "summary", "confidentiality", *_TEXT_LIMITS, *_DATES)


@dataclass(frozen=True)
class StepPlan:
    """Marşrutun bir sətri; eyni ``order`` — paralel."""

    order: int
    action: str
    assignee: object
    due_date: datetime.date | None = None


def _clean_fields(fields: dict) -> dict:
    unknown = set(fields) - set(_FIELDS)
    if unknown:
        raise EsdError("field.unknown", pgettext("esd.error", "Naməlum sahə göndərilib."))
    cleaned = {}
    for name, value in fields.items():
        if name in _DATES:
            if value is not None and not isinstance(value, datetime.date):
                raise EsdError("field.date", pgettext("esd.error", "Tarix düzgün deyil."))
            cleaned[name] = value
            continue
        value = readable(value).strip()
        if name == "subject":
            value = " ".join(value.split())
            if not MIN_SUBJECT_LENGTH <= len(value) <= MAX_SUBJECT_LENGTH:
                raise EsdError("field.subject", pgettext("esd.error", "Mövzu 3–255 simvol olmalıdır."))
        elif name == "confidentiality":
            if value not in Confidentiality.values:
                raise EsdError("field.confidentiality", pgettext("esd.error", "Məxfilik dərəcəsi düzgün deyil."))
        elif len(value) > _TEXT_LIMITS.get(name, MAX_SUMMARY_LENGTH):
            raise EsdError("field.too_long", pgettext("esd.error", "Mətn çox uzundur."))
        cleaned[name] = value
    return cleaned


@transaction.atomic
def create_draft(*, organization, actor, kind_id, subject, direction="", **fields) -> Document:
    if not access.can_create(actor, organization):
        raise denied()
    kind = DocumentKind.objects.filter(pk=kind_id, organization=organization, is_active=True).first()
    if kind is None:
        raise EsdError("field.kind", pgettext("esd.error", "Sənəd növü tapılmadı."))
    direction = direction or kind.direction
    if direction not in Direction.values:
        raise EsdError("field.direction", pgettext("esd.error", "Sənədin istiqaməti düzgün deyil."))
    values = _clean_fields({"subject": subject, **fields})
    person = snapshot(actor, organization)
    document = Document.objects.create(
        organization=organization,
        kind=kind,
        direction=direction,
        author=actor,
        author_name=person.name,
        author_unit=person.unit,
        scope_path=person.unit.path if person.unit else "",
        **values,
    )
    record_event(
        document,
        EventKind.CREATED,
        actor=actor,
        payload={
            "kind": kind.code,
            "kind_id": str(kind.pk),
            "direction": direction,
            "fields": content_fields(document),
        },
    )
    return document


@transaction.atomic
def update_draft(*, document_id, organization, actor, **fields) -> Document:
    """Rekvizitləri dəyişir (növ və istiqamət yaradılandan sonra dəyişmir)."""
    document = lock_for_author(document_id, organization, actor)
    changed = {name: value for name, value in _clean_fields(fields).items() if getattr(document, name) != value}
    if not changed:
        return document
    before = {name: getattr(document, name) for name in changed}
    for name, value in changed.items():
        setattr(document, name, value)
    document.save(update_fields=[*changed, "updated_at"])
    record_event(document, EventKind.UPDATED, actor=actor, payload={"before": before, "after": changed})
    return document


def _carry_over(old, new) -> None:
    """Qoşmalar (eyni blob) və marşrut PLANI yeni versiyaya keçir; qərarlar yox."""
    for item in old.attachments.all():
        DocumentAttachment.objects.create(
            organization_id=item.organization_id,
            version=new,
            storage_name=item.storage_name,
            original_name=item.original_name,
            size=item.size,
            content_type=item.content_type,
            sha256=item.sha256,
            created_by_id=item.created_by_id,
        )
    steps = list(old.steps.select_related("assignee"))
    if old.frozen_at is None:
        old.steps.all().delete()
    _write_steps(new, [StepPlan(step.order, step.action, step.assignee, step.due_date) for step in steps])


def _write_steps(version, plans) -> None:
    people = {plan.assignee.pk: snapshot(plan.assignee, version.organization) for plan in plans}
    for plan in plans:
        person = people[plan.assignee.pk]
        RouteStep.objects.create(
            organization_id=version.organization_id,
            document_id=version.document_id,
            version=version,
            order=plan.order,
            action=plan.action,
            assignee=plan.assignee,
            assignee_name=person.name,
            assignee_position=person.position,
            due_date=plan.due_date,
        )


def _add_version(document, actor, file_fields: dict, *, reused: bool) -> DocumentVersion:
    old = document.current_version
    number = (document.versions.order_by("-number").values_list("number", flat=True).first() or 0) + 1
    version = DocumentVersion.objects.create(
        organization_id=document.organization_id, document=document, number=number, created_by=actor, **file_fields
    )
    if old is not None:
        _carry_over(old, version)
    document.current_version = version
    document.save(update_fields=["current_version", "updated_at"])
    record_event(
        document,
        EventKind.VERSION_ADDED,
        actor=actor,
        payload={
            "version": number,
            "sha256": version.sha256,
            "size": version.size,
            "name": version.original_name,
            "same_file": reused,
        },
    )
    return version


def editable_version(document, actor) -> DocumentVersion:
    """Dəyişdirilə bilən cari versiya. Kilidlənmiş sənəd üçün çağırılır."""
    version = document.current_version
    if version is None:
        raise EsdError("file.required", pgettext("esd.error", "Əvvəlcə əsas faylı yükləyin."))
    if version.frozen_at is None:
        return version
    same = {
        name: getattr(version, name) for name in ("storage_name", "original_name", "size", "content_type", "sha256")
    }
    return _add_version(document, actor, same, reused=True)


def replace_main_file(*, document_id, organization, actor, uploaded) -> DocumentVersion:
    with discard_on_error(), transaction.atomic():
        document = lock_for_author(document_id, organization, actor)
        saved = save_upload(uploaded, document=document, main=True)
        return _add_version(document, actor, vars(saved), reused=False)


def add_attachment(*, document_id, organization, actor, uploaded) -> DocumentAttachment:
    with discard_on_error(), transaction.atomic():
        document = lock_for_author(document_id, organization, actor)
        version = editable_version(document, actor)
        if version.attachments.count() >= MAX_ATTACHMENTS_PER_VERSION:
            raise EsdError("attachment.limit", pgettext("esd.error", "Qoşmaların sayı həddi keçir."))
        saved = save_upload(uploaded, document=document, main=False)
        attachment = DocumentAttachment.objects.create(
            organization=organization, version=version, created_by=actor, **vars(saved)
        )
        record_event(
            document,
            EventKind.ATTACHMENT_ADDED,
            actor=actor,
            payload={"version": version.number, "name": attachment.original_name, "sha256": attachment.sha256},
        )
        return attachment


@transaction.atomic
def remove_attachment(*, document_id, organization, actor, attachment_id) -> None:
    document = lock_for_author(document_id, organization, actor)
    source = DocumentAttachment.objects.filter(pk=attachment_id, version_id=document.current_version_id).first()
    if source is None:
        raise EsdError("not_found", pgettext("esd.error", "Qoşma tapılmadı."))
    version = editable_version(document, actor)
    # Yeni versiya açılıbsa, silinən onun surətidir — dondurulmuş versiyanın qoşması yerində qalır.
    target = version.attachments.filter(storage_name=source.storage_name).get()
    storage_name = target.storage_name
    target.delete()
    if not DocumentAttachment.objects.filter(storage_name=storage_name).exists():
        delete_after_commit(storage_name)
    record_event(
        document,
        EventKind.ATTACHMENT_REMOVED,
        actor=actor,
        payload={"version": version.number, "name": source.original_name, "sha256": source.sha256},
    )


def _invalid_route(message) -> EsdError:
    return EsdError("route.invalid", message)


def not_staff() -> EsdError:
    """Heyətdən olmayan və ümumiyyətlə mövcud olmayan şəxs üçün eyni cavab — hesabın varlığı bilinməsin."""
    return _invalid_route(pgettext("esd.error", "Marşruta yalnız universitetin aktiv əməkdaşı əlavə olunur."))


def validate_assignee(document, action, person) -> None:
    """Bir addımın şəxsi: aktiv heyət üzvü; qeydiyyat addımında üstəlik həmin sənədi qeydiyyata ala bilən."""
    if not access.is_staff_member(person, document.organization):
        raise not_staff()
    if action == StepAction.REGISTER and not access.can_register(person, document):
        raise _invalid_route(pgettext("esd.error", "Qeydiyyat addımına təyin olunan şəxsin qeydiyyat icazəsi yoxdur."))


def validate_route(document, plans) -> list[StepPlan]:
    """Marşrutun qaydaları; sıra nömrələri 1..n şəklinə salınır."""
    if not plans or len(plans) > MAX_ROUTE_STEPS:
        raise _invalid_route(
            pgettext("esd.error", "Marşrutda 1–{count} addım olmalıdır.").format(count=MAX_ROUTE_STEPS)
        )
    seen = set()
    for plan in plans:
        if plan.action not in StepAction.values or not isinstance(plan.order, int) or plan.order < 1:
            raise _invalid_route(pgettext("esd.error", "Marşrut addımı düzgün deyil."))
        validate_assignee(document, plan.action, plan.assignee)
        key = (plan.order, plan.action, plan.assignee.pk)
        if key in seen:
            raise _invalid_route(pgettext("esd.error", "Eyni şəxs eyni addımda təkrarlanır."))
        seen.add(key)
    register = [plan for plan in plans if plan.action == StepAction.REGISTER]
    if len(register) > 1:
        raise _invalid_route(pgettext("esd.error", "Marşrutda yalnız bir qeydiyyat addımı ola bilər."))
    if register:
        if any(p.order >= register[0].order for p in plans if p.action in (StepAction.APPROVE, StepAction.SIGN)):
            raise _invalid_route(pgettext("esd.error", "Razılaşdırma və imza qeydiyyatdan əvvəl olmalıdır."))
    if any(not register or p.order <= register[0].order for p in plans if p.action == StepAction.EXECUTE):
        raise _invalid_route(pgettext("esd.error", "İcra addımı qeydiyyatdan sonra olmalıdır."))
    if document.kind.requires_signature and not any(p.action == StepAction.SIGN for p in plans):
        raise _invalid_route(pgettext("esd.error", "Bu sənəd növü üçün marşrutda imza addımı olmalıdır."))
    ranks = {order: index for index, order in enumerate(sorted({plan.order for plan in plans}), start=1)}
    return [
        StepPlan(ranks[plan.order], str(plan.action), plan.assignee, plan.due_date)
        for plan in sorted(plans, key=lambda item: item.order)
    ]


@transaction.atomic
def set_route(*, document_id, organization, actor, steps: list[StepPlan]) -> list[RouteStep]:
    document = lock_for_author(document_id, organization, actor)
    plans = validate_route(document, steps)
    version = editable_version(document, actor)
    version.steps.filter(status=StepStatus.PENDING).delete()
    _write_steps(version, plans)
    rows = list(version.steps.all())
    record_event(
        document, EventKind.ROUTE_SET, actor=actor, payload={"version": version.number, "steps": route_payload(rows)}
    )
    return rows


def route_payload(steps) -> list[dict]:
    return [
        {
            "step": str(step.pk),
            "order": step.order,
            "action": step.action,
            "assignee": str(step.assignee_id),
            "name": step.assignee_name,
            "position": step.assignee_position,
            "due_date": step.due_date.isoformat() if step.due_date else None,
        }
        for step in steps
    ]


__all__ = [
    "StepPlan",
    "add_attachment",
    "create_draft",
    "editable_version",
    "not_staff",
    "remove_attachment",
    "replace_main_file",
    "route_payload",
    "set_route",
    "update_draft",
    "validate_assignee",
    "validate_route",
]
