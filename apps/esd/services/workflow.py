"""Marşrut: göndərmə, addım qərarları, qeydiyyat, ləğv və bağlanma.

Hər funksiya səlahiyyəti özü yoxlayır, sənəd sətrini kilidləyir və hadisəni tarixçəyə yazır. Qərarı yalnız addımın
təyin olunmuş şəxsi, yalnız növbədə olan addımda və yalnız cari dondurulmuş versiya üzərində verir.
"""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from .. import access
from ..constants import DONE_EVENT, EDITABLE_STATUSES, DocumentStatus, EventKind, StepAction, StepStatus
from ..errors import EsdError
from ..models import Document, RouteStep
from ..state_machine import ensure_transition, transition
from . import notify, personal_signature, signers, university_seal, vault
from ._base import clean_comment, clean_key, content_fields, denied, lock_document, lock_for_author, lock_whole
from .drafts import StepPlan, editable_version, route_payload, validate_route
from .files import is_pdf, max_signable_mb
from .history import record_event
from .numbering import next_registration_number
from .replay import stamp

#: Qaytarma / rədd yalnız qərar xarakterli addımlarda mümkündür.
REFUSABLE = frozenset({StepAction.APPROVE.value, StepAction.SIGN.value, StepAction.REGISTER.value})
_UNFINISHED = (StepStatus.PENDING, StepStatus.ACTIVE)


@transaction.atomic
def submit(*, document_id, organization, actor) -> Document:
    """Qaralamanı göndərir və ya düzəlişdən sonra yenidən göndərir: versiya dondurulur, marşrut 1-ci addımdan başlayır."""
    document = lock_for_author(document_id, organization, actor)
    if not access.can_create(actor, organization):
        raise denied()
    again = document.status == DocumentStatus.RETURNED
    version = editable_version(document, actor)
    steps = list(version.steps.select_related("assignee"))
    # Şəxslərin icazəsi plan qurulandan sonra dəyişə bilər — qaydalar göndəriləndə yenidən yoxlanılır.
    validate_route(document, [StepPlan(s.order, s.action, s.assignee, s.due_date) for s in steps])
    if any(step.action == StepAction.SIGN for step in steps) and not is_pdf(version):
        raise EsdError("file.not_pdf", pgettext("esd.error", "İmzaya gedən sənədin əsas faylı PDF olmalıdır."))
    limit = max_signable_mb()
    if any(step.action == StepAction.SIGN for step in steps) and version.size > limit * 1024 * 1024:
        raise EsdError(
            "file.too_large",
            pgettext("esd.error", "İmzaya gedən PDF {limit} MB-dan böyük olmamalıdır.").format(limit=limit),
        )
    version.frozen_at = timezone.now()
    version.submitted_fields = content_fields(document)
    version.save(update_fields=["frozen_at", "submitted_fields"])
    transition(document, DocumentStatus.IN_ROUTE)
    document.save(update_fields=["status", "updated_at"])
    record_event(
        document,
        EventKind.RESUBMITTED if again else EventKind.SUBMITTED,
        actor=actor,
        payload={
            "version": version.number,
            "sha256": version.sha256,
            "attachments": sorted(version.attachments.values_list("sha256", flat=True)),
            "fields": version.submitted_fields,
            "steps": route_payload(steps),
        },
    )
    _advance(document)
    return document


def _set_status(document, status) -> None:
    transition(document, status)
    document.save(update_fields=["status", "updated_at"])


def _advance(document) -> None:
    """Növbəti sıranı açır; paralel addımların hamısı bitməyincə heç nə dəyişmir."""
    steps = list(document.current_version.steps.select_related("assignee").order_by("order", "created_at", "id"))
    if any(step.status == StepStatus.ACTIVE for step in steps):
        return
    pending = [step for step in steps if step.status == StepStatus.PENDING]
    if not pending:
        registration = next((step.order for step in steps if step.action == StepAction.REGISTER), None)
        after = registration is not None and any(step.order > registration for step in steps)
        if after and document.status in (DocumentStatus.REGISTERED, DocumentStatus.IN_EXECUTION):
            _set_status(document, DocumentStatus.CLOSED)
            record_event(document, EventKind.CLOSED, payload={"automatic": True})
            notify.author_informed(document)
        return
    now = timezone.now()
    for step in [item for item in pending if item.order == pending[0].order]:
        step.status = StepStatus.ACTIVE
        step.activated_at = now
        step.save(update_fields=["status", "activated_at", "updated_at"])
        if step.action == StepAction.EXECUTE and document.status == DocumentStatus.REGISTERED:
            _set_status(document, DocumentStatus.IN_EXECUTION)
        record_event(
            document,
            EventKind.STEP_ACTIVATED,
            payload={
                "step": str(step.pk),
                "order": step.order,
                "action": step.action,
                "assignee": str(step.assignee_id),
                "name": step.assignee_name,
            },
        )
        notify.step_activated(document, step)


def find_step(*, step_id, organization) -> RouteStep | None:
    return (
        RouteStep.objects.select_related("organization", "document", "version")
        .filter(pk=step_id, organization=organization)
        .first()
    )


def _replayed(step, *, actor, key, outcome) -> bool:
    """Eyni açarla eyni qərar artıq yazılıb; fərqli qərar və ya açar — konflikt."""
    if step.status in _UNFINISHED:
        return False
    if step.assignee_id == actor.pk and step.idempotency_key == key and step.status == outcome:
        return True
    raise EsdError("conflict.decided", pgettext("esd.error", "Bu addım artıq bağlanıb."))


def check_can_decide(step, *, actor, action, key, outcome=StepStatus.DONE) -> bool:
    """Qərardan əvvəlki yoxlama (imza üçün parol / kod istənilməzdən qabaq). ``True`` — qərar artıq yazılıb."""
    if step.assignee_id != actor.pk or not access.is_staff_member(actor, step.organization):
        raise denied()
    if action is not None and step.action != action:
        raise EsdError("step.action", pgettext("esd.error", "Bu addım başqa əməl tələb edir."))
    if _replayed(step, actor=actor, key=clean_key(key), outcome=outcome):
        return True
    if step.status != StepStatus.ACTIVE:
        raise EsdError("conflict.not_active", pgettext("esd.error", "Bu addımın növbəsi hələ çatmayıb."))
    return False


def _open_step(step_id, organization, actor, *, action, key, outcome):
    """``(sənəd, addım, təkrardır)`` — hər ikisi kilidli."""
    found = find_step(step_id=step_id, organization=organization)
    if found is None:
        raise EsdError("not_found", pgettext("esd.error", "Addım tapılmadı."))
    document = lock_document(found.document_id, organization)
    step = RouteStep.objects.select_for_update(of=("self",)).select_related("organization").get(pk=found.pk)
    if check_can_decide(step, actor=actor, action=action, key=key, outcome=outcome):
        return document, step, True
    version = document.current_version
    if version is None or step.version_id != version.pk or version.frozen_at is None:
        raise EsdError("conflict.version", pgettext("esd.error", "Sənədin versiyası dəyişib."))
    return document, step, False


def _close_step(step, *, outcome, comment, key, signature_ref=None) -> None:
    step.status = outcome
    step.decided_at = timezone.now()
    step.comment = comment
    step.idempotency_key = clean_key(key)
    step.signature_ref = signature_ref
    step.save(update_fields=["status", "decided_at", "comment", "idempotency_key", "signature_ref", "updated_at"])


def _step_payload(document, step, **extra) -> dict:
    version = document.current_version
    payload = {"step": str(step.pk), "order": step.order, "action": step.action, "comment": step.comment}
    decided = {"decided_at": stamp(step.decided_at), "signature_ref": step.signature_ref}
    return {**payload, **decided, "version": version.number, "sha256": version.sha256, **extra}


def _complete(*, step_id, organization, actor, action, idempotency_key, comment, signing=None) -> RouteStep:
    document, step, repeated = _open_step(
        step_id, organization, actor, action=action, key=idempotency_key, outcome=StepStatus.DONE
    )
    if repeated:
        return step
    extra, reference = {}, None
    if signing is not None:
        reference, extra = signing(document, step)
    if action == StepAction.REGISTER:
        if not access.can_register(actor, document):
            raise denied()
        extra = _assign_number(document, actor)
    _close_step(
        step,
        outcome=StepStatus.DONE,
        comment=clean_comment(comment, required=False),
        key=idempotency_key,
        signature_ref=reference,
    )
    notify.refresh_counter(document, actor.pk)
    if action == StepAction.SIGN and document.status == DocumentStatus.IN_ROUTE:
        if not document.current_version.steps.filter(action=StepAction.SIGN, status__in=_UNFINISHED).exists():
            _set_status(document, DocumentStatus.SIGNED)
    record_event(document, DONE_EVENT[str(action)], actor=actor, payload=_step_payload(document, step, **extra))
    if action == StepAction.REGISTER:
        notify.author_informed(document)
    _advance(document)
    return step


@transaction.atomic
def approve_step(*, step_id, organization, actor, idempotency_key, comment="") -> RouteStep:
    return _complete(
        step_id=step_id,
        organization=organization,
        actor=actor,
        action=StepAction.APPROVE,
        idempotency_key=idempotency_key,
        comment=comment,
    )


@transaction.atomic
def acknowledge_step(*, step_id, organization, actor, idempotency_key, comment="") -> RouteStep:
    return _complete(
        step_id=step_id,
        organization=organization,
        actor=actor,
        action=StepAction.ACKNOWLEDGE,
        idempotency_key=idempotency_key,
        comment=comment,
    )


@transaction.atomic
def execute_step(*, step_id, organization, actor, idempotency_key, comment="") -> RouteStep:
    return _complete(
        step_id=step_id,
        organization=organization,
        actor=actor,
        action=StepAction.EXECUTE,
        idempotency_key=idempotency_key,
        comment=comment,
    )


@transaction.atomic
def register_step(*, step_id, organization, actor, idempotency_key, comment="") -> RouteStep:
    return _complete(
        step_id=step_id,
        organization=organization,
        actor=actor,
        action=StepAction.REGISTER,
        idempotency_key=idempotency_key,
        comment=comment,
    )


def sign_step(*, step_id, organization, actor, idempotency_key, proof=None, personal=None, comment="") -> RouteStep:
    """İmza. ``personal`` (``personal_signature.BrowserSignature``) — şəxsi elektron imza; yoxdursa hesab təsdiqi:
    ``proof`` (``services.reauth``) bu şəxs və bu addım üçün təzə olmalı, şəxsin işlək elektron imzası OLMAMALIDIR.
    """

    def _sign(document, step):
        if personal is not None:
            return personal_signature.complete(document, step, actor=actor, sent=personal)
        personal_signature.refuse_account_only(actor, document.organization)
        if proof is None or not proof.is_valid_for(actor, step):
            raise EsdError("permission.reauth", pgettext("esd.error", "İmza üçün şəxsiyyətinizi yenidən təsdiqləyin."))
        version = document.current_version
        reference = signers.signature_for(
            signers.SignRequest(
                organization=document.organization,
                actor=actor,
                document_id=str(document.pk),
                version_id=str(version.pk),
                step_id=str(step.pk),
                sha256=version.sha256,
                original_name=version.original_name,
                read_file=lambda: vault.load(version.storage_name, sha256=version.sha256),
            )
        )
        return reference, {"method": proof.method}

    with vault.discard_on_error(), transaction.atomic():
        return _complete(
            step_id=step_id,
            organization=organization,
            actor=actor,
            action=StepAction.SIGN,
            idempotency_key=idempotency_key,
            comment=comment,
            signing=_sign,
        )


def _refuse(*, step_id, organization, actor, idempotency_key, comment, outcome, status, event) -> RouteStep:
    document, step, repeated = _open_step(
        step_id, organization, actor, action=None, key=idempotency_key, outcome=outcome
    )
    if repeated:
        return step
    if step.action not in REFUSABLE:
        raise EsdError("step.action", pgettext("esd.error", "Bu addımda qaytarma və ya rədd mümkün deyil."))
    ensure_transition(document.status, status)
    _close_step(step, outcome=outcome, comment=clean_comment(comment, required=True), key=idempotency_key)
    notify.refresh_counter(document, actor.pk)
    _skip_unfinished(document)
    _set_status(document, status)
    record_event(document, event, actor=actor, payload=_step_payload(document, step))
    notify.author_informed(document)
    return step


def _skip_unfinished(document) -> None:
    if document.current_version_id:
        steps = document.current_version.steps.filter(status__in=_UNFINISHED)
        for user_id in steps.filter(status=StepStatus.ACTIVE).values_list("assignee_id", flat=True):
            notify.refresh_counter(document, user_id)
        steps.update(status=StepStatus.SKIPPED, updated_at=timezone.now())


@transaction.atomic
def return_step(*, step_id, organization, actor, idempotency_key, comment) -> RouteStep:
    return _refuse(
        step_id=step_id,
        organization=organization,
        actor=actor,
        idempotency_key=idempotency_key,
        comment=comment,
        outcome=StepStatus.RETURNED,
        status=DocumentStatus.RETURNED,
        event=EventKind.RETURNED,
    )


@transaction.atomic
def reject_step(*, step_id, organization, actor, idempotency_key, comment) -> RouteStep:
    return _refuse(
        step_id=step_id,
        organization=organization,
        actor=actor,
        idempotency_key=idempotency_key,
        comment=comment,
        outcome=StepStatus.REJECTED,
        status=DocumentStatus.REJECTED,
        event=EventKind.REJECTED,
    )


def _assign_number(document, actor) -> dict:
    """Nömrəni verir; nəticə tarixçəyə yazılan ``number`` və ``registered_at``-dır."""
    ensure_transition(document.status, DocumentStatus.REGISTERED)
    now = timezone.now()
    document.registration_number = next_registration_number(
        document.organization, document.kind.number_prefix, timezone.localtime(now).year
    )
    document.registered_at = now
    document.registered_by = actor
    document.status = DocumentStatus.REGISTERED
    document.save(update_fields=["registration_number", "registered_at", "registered_by", "status", "updated_at"])
    university_seal.seal_after_commit(document, actor)
    return {"number": document.registration_number, "registered_at": stamp(now)}


@transaction.atomic
def register_document(*, document_id, organization, actor, idempotency_key) -> Document:
    """Marşrutunda qeydiyyat addımı OLMAYAN sənədi marşrut bitəndən sonra qeydiyyata alır."""
    key = clean_key(idempotency_key)
    document = lock_whole(document_id, organization, actor)
    if not access.can_register(actor, document):
        raise denied()
    if document.registration_number:
        if document.registration_key == key and document.registered_by_id == actor.pk:
            return document
        raise EsdError("conflict.registered", pgettext("esd.error", "Sənəd artıq qeydiyyata alınıb."))
    ensure_transition(document.status, DocumentStatus.REGISTERED)
    if document.current_version.steps.filter(status__in=_UNFINISHED).exists():
        raise EsdError("conflict.route_open", pgettext("esd.error", "Marşrut hələ bitməyib."))
    registration = _assign_number(document, actor)
    document.registration_key = key
    document.save(update_fields=["registration_key"])
    record_event(document, EventKind.REGISTERED, actor=actor, payload=registration)
    notify.author_informed(document)
    return document


@transaction.atomic
def close_document(*, document_id, organization, actor) -> Document:
    """Açıq addımı qalmayan qeydiyyatlı sənədi bağlayır (qeydiyyat icazəsi)."""
    document = lock_whole(document_id, organization, actor)
    if not access.can_register(actor, document):
        raise denied()
    ensure_transition(document.status, DocumentStatus.CLOSED)
    if document.current_version.steps.filter(status__in=_UNFINISHED).exists():
        raise EsdError("conflict.route_open", pgettext("esd.error", "Marşrut hələ bitməyib."))
    _set_status(document, DocumentStatus.CLOSED)
    record_event(document, EventKind.CLOSED, actor=actor, payload={"automatic": False})
    return document


@transaction.atomic
def cancel_document(*, document_id, organization, actor, reason="") -> Document:
    """Müəllif — qaralamada / qaytarılanda; sonra yalnız qeydiyyat icazəsi olan şəxs, səbəblə. Nömrə geri verilmir."""
    document = lock_whole(document_id, organization, actor)
    own = document.author_id == actor.pk and actor.is_active and document.status in EDITABLE_STATUSES
    if not own and (document.status == DocumentStatus.DRAFT or not access.can_register(actor, document)):
        raise denied()
    reason = clean_comment(reason, required=not own)
    ensure_transition(document.status, DocumentStatus.CANCELLED)
    _skip_unfinished(document)
    _set_status(document, DocumentStatus.CANCELLED)
    record_event(document, EventKind.CANCELLED, actor=actor, payload={"reason": reason})
    if not own:
        notify.author_informed(document)
    return document


__all__ = [
    "REFUSABLE",
    "acknowledge_step",
    "approve_step",
    "cancel_document",
    "check_can_decide",
    "close_document",
    "execute_step",
    "find_step",
    "register_document",
    "register_step",
    "reject_step",
    "return_step",
    "sign_step",
    "submit",
]
