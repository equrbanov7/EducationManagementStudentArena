"""Qeydiyyat (marşrutdan kənar), möhürün təkrarı, bağlama, ləğv və bütövlük yoxlaması."""

from __future__ import annotations

from django.utils import timezone
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from ... import access
from ...errors import EsdError
from ...services import university_seal, workflow
from ...services.history import daily_digest, verify_chain
from ..shared._base import body, date_value, ok, read_endpoint, visible_or_404, write_endpoint
from ..shared.payloads import document_detail


def _detail(request, organization, document_id):
    return ok({"document": document_detail(visible_or_404(request, organization, document_id), request)})


@write_endpoint
def document_register(request, document_id, *, organization):
    visible_or_404(request, organization, document_id)
    workflow.register_document(
        document_id=document_id,
        organization=organization,
        actor=request.user,
        idempotency_key=body(request).get("idempotency_key"),
    )
    return _detail(request, organization, document_id)


@write_endpoint
def document_seal(request, document_id, *, organization):
    """Qeydiyyatda alınmamış möhürün yenidən vurulması."""
    visible_or_404(request, organization, document_id)
    university_seal.retry(document_id=document_id, organization=organization, actor=request.user)
    return _detail(request, organization, document_id)


@write_endpoint
def document_close(request, document_id, *, organization):
    visible_or_404(request, organization, document_id)
    workflow.close_document(document_id=document_id, organization=organization, actor=request.user)
    return _detail(request, organization, document_id)


@write_endpoint
def document_cancel(request, document_id, *, organization):
    """Müəllif də (qaralama / qaytarılmış) bu ünvandan ləğv edir — səlahiyyəti servis yoxlayır."""
    visible_or_404(request, organization, document_id)
    workflow.cancel_document(
        document_id=document_id,
        organization=organization,
        actor=request.user,
        reason=body(request).get("reason", ""),
    )
    return _detail(request, organization, document_id)


def _require_manage(request, organization):
    if not access.can_manage(request.user, organization, request):
        raise EsdError("permission.denied", pgettext("esd.error", "Bu əməl üçün səlahiyyətiniz yoxdur."))


@read_endpoint
def document_verify(request, document_id, *, organization):
    document = visible_or_404(request, organization, document_id)
    _require_manage(request, organization)
    report = verify_chain(document)
    log_action(
        AuditAction.VERIFY,
        user=request.user,
        organization=organization,
        obj=document,
        request=request,
        changes={"ok": report.ok, "checked": report.checked},
    )
    return ok({"chain": vars(report)})


@read_endpoint
def digest_view(request, *, organization):
    _require_manage(request, organization)
    day = date_value(request.GET.get("day")) or timezone.localdate()
    result = daily_digest(organization, day)
    return ok({"day": day.isoformat(), "documents": result.documents, "digest": result.digest})


__all__ = ["digest_view", "document_cancel", "document_close", "document_register", "document_seal", "document_verify"]
