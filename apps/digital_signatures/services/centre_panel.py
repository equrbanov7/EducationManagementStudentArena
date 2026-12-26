"""«Elektron imza mərkəzi» bölməsinin siyahıları. Qapı: ``esign.*`` açarlarından biri, bütün təşkilat üzrə."""

from __future__ import annotations

from urllib.parse import urlencode

from django.core.paginator import Paginator
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import pgettext, pgettext_lazy

from ..models import (
    OPEN_STATUSES,
    CertificateKind,
    CertificateStatus,
    EnrolmentStatus,
    PersonalSignatureRequest,
    SigningCertificate,
)
from . import access
from .approval import ORDINARY_CAUSES
from .cabinet import certificate_view
from .enrolment import RENEW_BEFORE, centre_is_ready
from .labels import CAUSES, cause_label
from .tenant import organization_context

SECTION = "esign-centre"
PAGE_SIZE = 25
JOURNAL_LIMIT = 200
TABS = {
    "waiting": pgettext_lazy("esign.centre", "Gözləyənlər"),
    "suspended": pgettext_lazy("esign.centre", "Dayandırılanlar"),
    "active": pgettext_lazy("esign.centre", "Qüvvədə olanlar"),
    "expiring": pgettext_lazy("esign.centre", "30 günə bitənlər"),
    "revoked": pgettext_lazy("esign.centre", "Ləğv edilənlər və bitənlər"),
    "journal": pgettext_lazy("esign.centre", "Jurnal"),
}


def _querysets(organization, now) -> dict:
    """Yalnız açıq vəziyyətlər; tenant konteksti çağırandadır."""
    certificates = SigningCertificate.objects.filter(
        organization=organization, kind=CertificateKind.PERSON
    ).select_related("issuer", "enrolment", "revoked_by")
    in_force = certificates.filter(status=CertificateStatus.ACTIVE, not_after__gt=now).order_by("not_after")
    return {
        "waiting": PersonalSignatureRequest.objects.filter(
            organization=organization, status__in=OPEN_STATUSES
        ).order_by("created_at"),
        "suspended": certificates.filter(status=CertificateStatus.SUSPENDED).order_by("suspended_at"),
        "active": in_force,
        "expiring": in_force.filter(not_after__lte=now + RENEW_BEFORE),
        "revoked": certificates.filter(
            Q(status=CertificateStatus.REVOKED) | Q(status=CertificateStatus.ACTIVE, not_after__lte=now)
        ).order_by("-revoked_at", "-not_after"),
    }


def _search(queryset, tab: str, query: str):
    if not query:
        return queryset
    if tab == "waiting":
        return queryset.filter(Q(full_name__icontains=query) | Q(position__icontains=query))
    return queryset.filter(
        Q(enrolment__full_name__icontains=query)
        | Q(enrolment__position__icontains=query)
        | Q(serial__istartswith=query)
    )


def _request_view(row, user, granted) -> dict:
    own = row.applicant_id == user.pk
    checked = row.status == EnrolmentStatus.ID_CHECKED
    same_person = checked and row.id_checked_by_id == user.pk
    return {
        "row": row,
        "checked": checked,
        "own": own,
        "same_person": same_person,
        "can_check": not checked and not own and access.PERM_ISSUE in granted,
        "can_approve": checked and not own and not same_person and access.PERM_APPROVE in granted,
        "can_refuse": not own and bool(granted & {access.PERM_ISSUE, access.PERM_APPROVE}),
    }


def _journal(organization) -> list[dict]:
    """Son hadisələr — müraciətlərin və sertifikatların öz sətirlərindən (kim, nə vaxt, nə)."""
    events = []

    def add(moment, title, person, actor, detail=""):
        if moment is not None:
            events.append({"at": moment, "title": title, "person": person, "actor": actor, "detail": detail})

    requests = PersonalSignatureRequest.objects.filter(organization=organization).order_by("-created_at")
    for row in requests[:JOURNAL_LIMIT]:
        withdrawn = row.status == EnrolmentStatus.WITHDRAWN
        note = pgettext("esign.centre", "Sonradan geri götürülüb") if withdrawn else ""
        add(row.created_at, pgettext("esign.centre", "Müraciət"), row.full_name, row.full_name, note)
        add(
            row.id_checked_at,
            pgettext("esign.centre", "Şəxsiyyət yoxlanıldı"),
            row.full_name,
            row.id_checked_by_name,
        )
        add(row.approved_at, pgettext("esign.centre", "İmza verildi"), row.full_name, row.approved_by_name)
        add(
            row.refused_at,
            pgettext("esign.centre", "İmtina"),
            row.full_name,
            row.refused_by_name,
            row.refuse_reason,
        )
    certificates = (
        SigningCertificate.objects.filter(organization=organization, kind=CertificateKind.PERSON)
        .filter(Q(suspended_at__isnull=False) | Q(revoked_at__isnull=False))
        .select_related("enrolment", "revoked_by")
        .order_by("-created_at")
    )
    for row in certificates[:JOURNAL_LIMIT]:
        name = row.enrolment.full_name if getattr(row, "enrolment", None) else row.subject
        add(
            row.suspended_at,
            pgettext("esign.centre", "Şəxs özü dayandırdı"),
            name,
            name,
            cause_label(row.suspension_cause),
        )
        detail = " — ".join(str(part) for part in (cause_label(row.revocation_cause), row.revoke_reason) if part)
        actor = access.display_name(row.revoked_by) if row.revoked_by else ""
        add(row.revoked_at, pgettext("esign.centre", "Ləğv edildi"), name, actor, detail)
    events.sort(key=lambda event: event["at"], reverse=True)
    return events[:JOURNAL_LIMIT]


def _rows(tab, queryset, query, params, user, granted, now, organization):
    if tab == "journal":
        found = _journal(organization)
        if query:
            found = [event for event in found if query.casefold() in event["person"].casefold()]
    else:
        found = _search(queryset, tab, query)
    page = Paginator(found, PAGE_SIZE).get_page(params.get("esign_page"))
    if tab == "waiting":
        rows = [_request_view(row, user, granted) for row in page]
    elif tab == "journal":
        rows = list(page)
    else:
        rows = [certificate_view(row, now) for row in page]
    return page, rows


def centre_panel(request) -> dict:
    user, organization = request.user, getattr(request, "organization", None)
    granted = access.centre_permissions(user, organization, request)
    if not granted:
        return {"has_access": False}
    read_only = access.is_read_only(request)
    usable = frozenset() if read_only else granted
    tab = request.GET.get("esign_tab", "")
    tab = tab if tab in TABS else "waiting"
    query = " ".join(request.GET.get("esign_q", "").split())[:100]
    now = timezone.now()
    if not centre_is_ready(organization):
        return {"has_access": True, "ready": False}
    with organization_context(organization):
        querysets = _querysets(organization, now)
        page, rows = _rows(tab, querysets.get(tab), query, request.GET, user, usable, now, organization)
        counts = {key: queryset.count() for key, queryset in querysets.items()}
    base = request.path
    return {
        "has_access": True,
        "ready": True,
        "read_only": read_only,
        "tab": tab,
        "query": query,
        "rows": rows,
        "page": page,
        "tabs": [
            {
                "key": key,
                "label": label,
                "count": counts.get(key),
                "url": f"{base}?{urlencode({'section': SECTION, 'esign_tab': key})}",
                "current": key == tab,
            }
            for key, label in TABS.items()
        ],
        "extra_query": urlencode({"section": SECTION, "esign_tab": tab, "esign_q": query}),
        "can_revoke": access.PERM_REVOKE in usable,
        "ordinary_causes": [(str(cause), CAUSES[str(cause)]) for cause in ORDINARY_CAUSES],
        "journal_limit": JOURNAL_LIMIT,
        "today": timezone.localdate(),
    }


__all__ = ["SECTION", "centre_panel"]
