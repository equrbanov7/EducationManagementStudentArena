"""Hamı üçün oxu: siyahı, sənəd, növlər, əməkdaş axtarışı."""

from __future__ import annotations

from django.core.paginator import Paginator
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from ... import access
from ...cabinet.panel import SEARCH_SESSION_KEY
from ...cabinet.params import filters_from
from ...constants import PAGE_SIZE
from ...services import listing
from ...services.kinds import active_kinds
from ...services.people import person_label, search_staff
from ._base import body, error, ok, read_endpoint, session_endpoint, visible_or_404
from .payloads import document_detail, document_row, kind_row

_PEOPLE_LIMIT = 20


@read_endpoint
def document_list(request, *, organization):
    """``tab``: ``all`` və ya ``listing.TABS``; süzgəclər: ``q``, ``kind``, ``direction``, ``status``, ``from``, ``to``."""
    tab = request.GET.get("tab", listing.ALL)
    filters = filters_from(request.GET)
    rows = listing.documents(request.user, organization, tab=tab, filters=filters, request=request)
    page = Paginator(rows, PAGE_SIZE).get_page(request.GET.get("page"))
    return ok(
        {
            "documents": [document_row(row) for row in page],
            "page": page.number,
            "pages": page.paginator.num_pages,
            "total": page.paginator.count,
            "can_create": access.can_create(request.user, organization) and not access.is_read_only(request),
        }
    )


@session_endpoint
def search_remember(request, *, organization):
    """Kabinet axtarışının mətni sessiyada saxlanılır — səhifə ünvanına sənədin mövzusu və ya ad düşmür."""
    text = str(body(request).get("q") or "").strip()[:100]
    request.session[SEARCH_SESSION_KEY] = text
    return ok({"active": bool(text)})


@read_endpoint
def document_view(request, document_id, *, organization):
    document = visible_or_404(request, organization, document_id)
    log_action(AuditAction.VIEW, user=request.user, organization=organization, obj=document, request=request)
    return ok({"document": document_detail(document, request)})


@read_endpoint
def kind_list(request, *, organization):
    return ok({"kinds": [kind_row(row) for row in active_kinds(organization)]})


def _number(value) -> int:
    text = str(value or "")
    return int(text) if text.isascii() and text.isdigit() and len(text) < 6 else 0


@read_endpoint
def people_search(request, *, organization):
    """Marşrut üçün əməkdaş axtarışı — sənəd yaradan və ya qeydiyyat aparan şəxsə, yalnız heyət üzvləri."""
    if not (access.can_create(request.user, organization) or access.is_registrar(request.user, organization)):
        return error(pgettext("esd.error", "Bu əməl üçün səlahiyyətiniz yoxdur."), status=403, code="permission.denied")
    words = request.GET.get("q", "").split()[:4]
    if len("".join(words)) < 2:
        return ok({"people": [], "results": [], "has_more": False})
    limit = min(_number(request.GET.get("limit")) or _PEOPLE_LIMIT, _PEOPLE_LIMIT)
    found, more = search_staff(organization, words, offset=_number(request.GET.get("offset")), limit=limit)
    return ok(
        {
            "people": [{"id": str(user.pk), "name": who.name, "position": who.position} for user, who in found],
            # `EMSSearchableSelect`-in gözlədiyi forma.
            "results": [
                {
                    "id": str(user.pk),
                    "text": person_label(who.name, who.position),
                    "label": who.name,
                    "meta": who.position,
                }
                for user, who in found
            ],
            "has_more": more,
        }
    )


__all__ = ["document_list", "document_view", "kind_list", "people_search", "search_remember"]
