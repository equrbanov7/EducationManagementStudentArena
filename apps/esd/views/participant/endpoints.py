"""Marşrut iştirakçısının qərarı. İmzada parol (və cihaz qoşulubsa Authenticator kodu) burada yoxlanılır."""

from __future__ import annotations

from django.http import Http404
from django.utils.translation import pgettext

from ...constants import StepAction
from ...errors import EsdError
from ...services import workflow
from ...services.drafts import not_staff
from ...services.people import active_person
from ...services.reassign import reassign_step
from ...services.reauth import confirm_identity
from ..shared._base import body, ok, visible_or_404, write_endpoint
from ..shared.payloads import document_detail

_SIMPLE = {
    "approve": workflow.approve_step,
    "register": workflow.register_step,
    "acknowledge": workflow.acknowledge_step,
    "execute": workflow.execute_step,
    "return": workflow.return_step,
    "reject": workflow.reject_step,
}


@write_endpoint
def step_decide(request, step_id, *, organization):
    """Gövdə: ``decision``, ``idempotency_key``, ``comment``; imzada əlavə ``password`` və ``code``."""
    step = workflow.find_step(step_id=step_id, organization=organization)
    if step is None:
        raise Http404
    visible_or_404(request, organization, step.document_id)
    data = body(request)
    decision = data.get("decision")
    call = {
        "step_id": step_id,
        "organization": organization,
        "actor": request.user,
        "idempotency_key": data.get("idempotency_key"),
        "comment": data.get("comment", ""),
    }
    if decision == "sign":
        # Əvvəl səlahiyyət və növbə: boş yerə parol / birdəfəlik kod istənilmir, təkrar sorğu ilk nəticəni alır.
        repeated = workflow.check_can_decide(
            step, actor=request.user, action=StepAction.SIGN, key=call["idempotency_key"]
        )
        proof = None
        if not repeated:
            proof = confirm_identity(
                request,
                user=request.user,
                step=step,
                password=str(data.get("password") or ""),
                code=str(data.get("code") or ""),
            )
        workflow.sign_step(**call, proof=proof)
    elif isinstance(decision, str) and decision in _SIMPLE:
        _SIMPLE[decision](**call)
    else:
        raise EsdError("step.decision", pgettext("esd.error", "Naməlum qərar."))
    document = visible_or_404(request, organization, step.document_id)
    return ok({"document": document_detail(document, request)})


@write_endpoint
def step_reassign(request, step_id, *, organization):
    """Gövdə: ``assignee`` (id) və ``reason``. Kimin edə bildiyini servis yoxlayır (müəllif / qeydiyyat icazəsi)."""
    step = workflow.find_step(step_id=step_id, organization=organization)
    if step is None:
        raise Http404
    visible_or_404(request, organization, step.document_id)
    data = body(request)
    if not data.get("assignee"):
        raise EsdError("route.invalid", pgettext("esd.error", "Yeni şəxsi seçin."))
    person = active_person(data["assignee"])
    if person is None:
        raise not_staff()
    reassign_step(
        step_id=step_id,
        organization=organization,
        actor=request.user,
        assignee=person,
        reason=data.get("reason", ""),
    )
    try:
        document = visible_or_404(request, organization, step.document_id)
    except Http404:
        # Məxfi sənədi yalnız öz addımına görə görən qeydiyyatçı onu başqasına keçirdi — əməl olub, baxış bağlanıb.
        return ok({"document": None})
    return ok({"document": document_detail(document, request)})


__all__ = ["step_decide", "step_reassign"]
