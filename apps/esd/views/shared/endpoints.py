"""Hamı üçün oxu: siyahı, sənəd, növlər, əməkdaş axtarışı."""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.core.paginator import Paginator
from django.db.models import Q
from django.utils.translation import pgettext

from apps.organizations.models import Membership
from core.audit import log_action
from core.constants import AuditAction

from ... import access
from ...constants import PAGE_SIZE, DocumentStatus, StepStatus
from ...models import RouteStep
from ...services.kinds import active_kinds
from ...services.people import snapshot
from ._base import error, ok, read_endpoint, visible_or_404
from .payloads import document_detail, document_row, kind_row

_PEOPLE_LIMIT = 20


@read_endpoint
def document_list(request, *, organization):
    """``tab``: ``all`` (görünən hər şey) / ``mine`` (müəllifi mənəm) / ``waiting`` (növbəm çatıb)."""
    rows = access.visible_documents(request.user, organization, request)
    tab = request.GET.get("tab", "all")
    if tab == "mine":
        rows = rows.filter(author=request.user)
    elif tab == "waiting":
        rows = rows.filter(
            pk__in=RouteStep.objects.filter(assignee=request.user, status=StepStatus.ACTIVE).values("document_id")
        )
    status = request.GET.get("status", "")
    if status in DocumentStatus.values:
        rows = rows.filter(status=status)
    query = request.GET.get("q", "").strip()[:100]
    if query:
        rows = rows.filter(
            Q(subject__icontains=query) | Q(registration_number__icontains=query) | Q(correspondent__icontains=query)
        )
    page = Paginator(rows.select_related("kind", "author_unit"), PAGE_SIZE).get_page(request.GET.get("page"))
    return ok(
        {
            "documents": [document_row(row) for row in page],
            "page": page.number,
            "pages": page.paginator.num_pages,
            "total": page.paginator.count,
            "can_create": access.can_create(request.user, organization) and not access.is_read_only(request),
        }
    )


@read_endpoint
def document_view(request, document_id, *, organization):
    document = visible_or_404(request, organization, document_id)
    log_action(AuditAction.VIEW, user=request.user, organization=organization, obj=document, request=request)
    return ok({"document": document_detail(document, request)})


@read_endpoint
def kind_list(request, *, organization):
    return ok({"kinds": [kind_row(row) for row in active_kinds(organization)]})


@read_endpoint
def people_search(request, *, organization):
    """Marşrut üçün əməkdaş axtarışı — sənəd yaradan və ya qeydiyyat aparan şəxsə, yalnız heyət üzvləri."""
    if not (access.can_create(request.user, organization) or access.is_registrar(request.user, organization)):
        return error(pgettext("esd.error", "Bu əməl üçün səlahiyyətiniz yoxdur."), status=403, code="permission.denied")
    words = request.GET.get("q", "").split()[:4]
    if len("".join(words)) < 2:
        return ok({"people": []})
    staff = Membership.objects.filter(
        organization=organization,
        is_active=True,
        role__is_active=True,
        role__level__gte=access.MIN_STAFF_LEVEL,
    )
    people = get_user_model().objects.filter(is_active=True, pk__in=staff.values("user_id"))
    for word in words:
        people = people.filter(Q(first_name__icontains=word) | Q(last_name__icontains=word))
    found = [(person, snapshot(person, organization)) for person in people.order_by("last_name", "id")[:_PEOPLE_LIMIT]]
    return ok({"people": [{"id": str(user.pk), "name": who.name, "position": who.position} for user, who in found]})


__all__ = ["document_list", "document_view", "kind_list", "people_search"]
