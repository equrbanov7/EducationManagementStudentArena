"""Marşrut iştirakçısının qərarı və imzası.

Şəxsi elektron imza iki sorğudur: ``step_sign_prepare`` (hesab parolu + Authenticator kodu) → brauzer imzalayır →
``step_decide`` (``transaction`` + ``signature``). Şəxsi imzası olmayan parolunu birbaşa ``step_decide``-ə göndərir.
"""

from __future__ import annotations

from django.http import Http404
from django.utils.translation import pgettext

from ...constants import StepAction
from ...errors import EsdError
from ...services import personal_signature, workflow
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


def _step_or_404(request, organization, step_id):
    step = workflow.find_step(step_id=step_id, organization=organization)
    if step is None:
        raise Http404
    visible_or_404(request, organization, step.document_id)
    return step


def _text(data, name) -> str:
    value = data.get(name)
    return value if isinstance(value, str) else ""


@write_endpoint
def step_sign_prepare(request, step_id, *, organization):
    """Gövdə: ``idempotency_key``, ``password``, ``code``. ``done`` — bu açarla imza artıq yazılıb."""
    step, data = _step_or_404(request, organization, step_id), body(request)
    if workflow.check_can_decide(step, actor=request.user, action=StepAction.SIGN, key=data.get("idempotency_key")):
        response = ok({"done": True})
    else:
        prepared = personal_signature.prepare(
            request, step=step, user=request.user, password=_text(data, "password"), code=_text(data, "code")
        )
        response = ok({"done": False, "prepared": prepared})
    response["Cache-Control"] = "private, no-store"
    return response


def _sign(request, step, data, call) -> None:
    """Əvvəl səlahiyyət və növbə: boş yerə parol / birdəfəlik kod istənilmir, təkrar sorğu ilk nəticəni alır."""
    if workflow.check_can_decide(step, actor=request.user, action=StepAction.SIGN, key=call["idempotency_key"]):
        return
    if data.get("transaction") or data.get("signature"):
        sent = personal_signature.BrowserSignature(
            transaction=_text(data, "transaction"),
            signature=_text(data, "signature"),
            base=_text(data, "base"),
            request=request,
        )
        workflow.sign_step(**call, personal=sent)
        return
    # Parol yoxlanmazdan əvvəl: şəxsi imzası olan hesab təsdiqi ilə heç vaxt keçmir (servis kilid altında yenə baxır).
    personal_signature.refuse_account_only(request.user, step.organization)
    proof = confirm_identity(
        request, user=request.user, step=step, password=_text(data, "password"), code=_text(data, "code")
    )
    workflow.sign_step(**call, proof=proof)


@write_endpoint
def step_decide(request, step_id, *, organization):
    """Gövdə: ``decision``, ``idempotency_key``, ``comment``; imzada əlavə ``transaction``, ``signature`` və ``base``,
    şəxsi elektron imzası olmayanda isə ``password`` və ``code``."""
    step, data = _step_or_404(request, organization, step_id), body(request)
    decision = data.get("decision")
    call = {
        "step_id": step_id,
        "organization": organization,
        "actor": request.user,
        "idempotency_key": data.get("idempotency_key"),
        "comment": data.get("comment", ""),
    }
    if decision == "sign":
        _sign(request, step, data, call)
    elif isinstance(decision, str) and decision in _SIMPLE:
        _SIMPLE[decision](**call)
    else:
        raise EsdError("step.decision", pgettext("esd.error", "Naməlum qərar."))
    document = visible_or_404(request, organization, step.document_id)
    return ok({"document": document_detail(document, request)})


@write_endpoint
def step_reassign(request, step_id, *, organization):
    """Gövdə: ``assignee`` (id) və ``reason``. Kimin edə bildiyini servis yoxlayır (müəllif / qeydiyyat icazəsi)."""
    step, data = _step_or_404(request, organization, step_id), body(request)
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


__all__ = ["step_decide", "step_reassign", "step_sign_prepare"]
