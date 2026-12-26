"""İlişib qalmış addımın başqa şəxsə keçirilməsi (işdən çıxma, məzuniyyət, birləşdirilmiş hesab).

Yalnız göndərilmiş sənədin cari versiyasında, hələ qərar verilməmiş addım. Sənəd sətri qərar servisləri ilə EYNİ
sırada kilidlənir: qərar və əvəzetmə eyni anda gəlsə, ikinci gələn birincinin nəticəsini görür və rədd olunur.
"""

from __future__ import annotations

from django.db import transaction
from django.utils.translation import pgettext

from .. import access
from ..constants import RUNNING_STATUSES, EventKind, StepAction, StepStatus
from ..errors import EsdError
from ..models import RouteStep
from . import notify
from ._base import clean_comment, denied, lock_whole
from .drafts import validate_assignee
from .history import record_event
from .people import snapshot

_OPEN = (StepStatus.PENDING, StepStatus.ACTIVE)
#: Qərarı əvəz edənin özünə keçirmək olmaz: başqasının razılığı və imzası öz əlinə keçərdi.
_NOT_TO_SELF = frozenset({StepAction.APPROVE.value, StepAction.SIGN.value})


def can_reassign(actor, document) -> bool:
    """Müəllif (aktiv heyət üzvü) və ya əhatəsi sənədi örtən qeydiyyat icazəsi — sənəd marşrutda olduqca."""
    if document.status not in RUNNING_STATUSES:
        return False
    if document.author_id == actor.pk and access.is_staff_member(actor, document.organization):
        return True
    return access.can_register(actor, document)


@transaction.atomic
def reassign_step(*, step_id, organization, actor, assignee, reason) -> RouteStep:
    document_id = (
        RouteStep.objects.filter(pk=step_id, organization=organization).values_list("document_id", flat=True).first()
    )
    if document_id is None:
        raise EsdError("not_found", pgettext("esd.error", "Addım tapılmadı."))
    document = lock_whole(document_id, organization, actor)
    step = RouteStep.objects.select_for_update(of=("self",)).get(pk=step_id)
    if step.status not in _OPEN:
        raise EsdError("conflict.decided", pgettext("esd.error", "Bu addım artıq bağlanıb."))
    if document.status not in RUNNING_STATUSES or step.version_id != document.current_version_id:
        raise EsdError("conflict.not_running", pgettext("esd.error", "Sənəd hazırda marşrutda deyil."))
    if not can_reassign(actor, document):
        raise denied()
    reason = clean_comment(reason, required=True)
    if step.action in _NOT_TO_SELF and assignee.pk == actor.pk:
        raise EsdError(
            "permission.self", pgettext("esd.error", "Razılaşdırma və imza addımını özünüzə keçirə bilməzsiniz.")
        )
    if assignee.pk == step.assignee_id:
        raise EsdError("route.invalid", pgettext("esd.error", "Bu addım onsuz da həmin şəxsdədir."))
    validate_assignee(document, step.action, assignee)
    twins = RouteStep.objects.filter(
        version_id=step.version_id, order=step.order, action=step.action, assignee=assignee
    )
    if twins.exists():
        raise EsdError("route.invalid", pgettext("esd.error", "Eyni şəxs eyni addımda təkrarlanır."))

    before = {"id": str(step.assignee_id), "name": step.assignee_name, "position": step.assignee_position}
    previous_id = step.assignee_id
    person = snapshot(assignee, document.organization)
    step.assignee = assignee
    step.assignee_name = person.name
    step.assignee_position = person.position
    step.save(update_fields=["assignee", "assignee_name", "assignee_position", "updated_at"])
    record_event(
        document,
        EventKind.STEP_REASSIGNED,
        actor=actor,
        payload={
            "step": str(step.pk),
            "order": step.order,
            "action": step.action,
            "from": before,
            "to": {"id": str(assignee.pk), "name": person.name, "position": person.position},
            "reason": reason,
        },
    )
    notify.step_handed_over(
        document, step, previous_id=previous_id, inform_author=document.author_id not in (actor.pk, assignee.pk)
    )
    return step


__all__ = ["can_reassign", "reassign_step"]
