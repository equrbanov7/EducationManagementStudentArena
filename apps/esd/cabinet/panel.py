"""Panelin məlumatı: sorğunun ``esd_…`` parametrlərinə görə siyahı.

Hər şey serverdə qurulur — brauzer icazə və ya status barədə heç nə təxmin etmir.
"""

from __future__ import annotations

import dataclasses

from django.core.paginator import Paginator
from django.utils.translation import pgettext

from .. import access, viewpoint
from ..constants import PAGE_SIZE, Direction, DocumentStatus
from ..models import DocumentKind
from ..services import listing
from . import document as document_page
from . import form, links
from .panel_common import STATUS_TONES, is_overdue
from .params import filters_from, uuid_value

PREFIX = "esd_"
SEARCH_SESSION_KEY = "esd_search"


def _labels() -> dict[str, str]:
    return {
        listing.WAITING: pgettext("esd.ui", "Məndən gözlənilən"),
        listing.MINE: pgettext("esd.ui", "Mənim sənədlərim"),
        listing.DRAFTS: pgettext("esd.ui", "Qaralamalar"),
        listing.REGISTRY: pgettext("esd.ui", "Reyestr"),
        listing.FINISHED: pgettext("esd.ui", "Bitmiş"),
    }


def _empty_text(tab) -> str:
    return {
        listing.WAITING: pgettext("esd.ui", "Hazırda sizdən heç nə gözlənilmir."),
        listing.MINE: pgettext("esd.ui", "Hələ göndərdiyiniz sənəd yoxdur."),
        listing.DRAFTS: pgettext("esd.ui", "Qaralamanız yoxdur."),
        listing.REGISTRY: pgettext("esd.ui", "Reyestrdə sənəd yoxdur."),
        listing.FINISHED: pgettext("esd.ui", "Bitmiş sənəd yoxdur."),
    }[tab]


def _default_tab(counts) -> str:
    for tab in (listing.WAITING, listing.MINE, listing.REGISTRY, listing.FINISHED):
        if counts.get(tab):
            return tab
    return listing.WAITING


def _options(choices, title) -> list[dict]:
    return [{"value": "", "label": title}, *({"value": value, "label": label} for value, label in choices)]


def _filter_fields(tab, filters, organization) -> list[dict]:
    if tab != listing.REGISTRY:
        return []
    kinds = DocumentKind.objects.filter(organization=organization).values_list("pk", "name")
    statuses = [choice for choice in DocumentStatus.choices if choice[0] != DocumentStatus.DRAFT]
    selects = (
        ("kind", pgettext("esd.ui", "Növ"), kinds, filters.kind or ""),
        ("direction", pgettext("esd.ui", "İstiqamət"), Direction.choices, filters.direction),
        ("status", pgettext("esd.ui", "Status"), statuses, filters.status),
    )
    everything = pgettext("esd.ui", "Hamısı")
    fields = [
        {
            "name": f"{PREFIX}{name}",
            "label": label,
            "kind": "select",
            "value": str(value),
            "options": _options(choices, everything),
        }
        for name, label, choices, value in selects
    ]
    fields += [
        {"name": f"{PREFIX}{name}", "label": label, "kind": "date", "value": value.isoformat() if value else ""}
        for name, label, value in (
            ("from", pgettext("esd.ui", "Tarixdən"), filters.date_from),
            ("to", pgettext("esd.ui", "Tarixədək"), filters.date_to),
        )
    ]
    return fields


def _filter_params(filters) -> dict:
    return {
        "s": "1" if filters.q else "",
        "kind": filters.kind or "",
        "direction": filters.direction,
        "status": filters.status,
        "from": filters.date_from.isoformat() if filters.date_from else "",
        "to": filters.date_to.isoformat() if filters.date_to else "",
    }


def _search_text(request) -> str:
    """Mətn ünvanda DEYİL, sessiyadadır: mövzu və ya ad səhifə ünvanına düşməsin (ünvanda yalnız ``esd_s=1``)."""
    return str(request.session.get(SEARCH_SESSION_KEY, "")) if request.GET.get(f"{PREFIX}s") == "1" else ""


def _row(document, tab, action) -> dict:
    shown = viewpoint.fields(document)
    return {
        "document": document,
        "shown": shown,
        "url": links.cabinet_url(doc=str(document.pk), tab=tab),
        "tone": STATUS_TONES[document.status],
        "action": action,
        "overdue": is_overdue(shown["due_date"], document.status),
    }


def list_panel(request, organization) -> dict:
    user = request.user
    counts = listing.tab_counts(user, organization, request)
    tab = request.GET.get(f"{PREFIX}tab", "")
    if tab not in counts:
        tab = _default_tab(counts)
    filters = dataclasses.replace(filters_from(request.GET, PREFIX), q=_search_text(request))
    rows = listing.documents(user, organization, tab=tab, filters=filters, request=request)
    page = Paginator(rows, PAGE_SIZE).get_page(request.GET.get(f"{PREFIX}page"))
    actions = listing.my_active_actions(user, [row.pk for row in page])
    labels = _labels()
    applied = _filter_params(filters)
    return {
        "view": "list",
        "tab": tab,
        "tabs": [
            {
                "key": key,
                "label": labels[key],
                "count": counts[key],
                "current": key == tab,
                "url": links.cabinet_url(tab=key),
            }
            for key in counts
        ],
        "rows": [_row(document, tab, actions.get(document.pk, "")) for document in page],
        "page": page,
        "page_param": f"{PREFIX}page",
        "pager_query": links.query(tab=tab, **applied),
        "filtered": any(applied.values()),
        "search": filters.q,
        "search_url": links.cabinet_url(tab=tab, **{**applied, "s": ""}),
        "filter_fields": _filter_fields(tab, filters, organization),
        "empty_text": _empty_text(tab),
        "can_create": access.can_create(user, organization) and not access.is_read_only(request),
        "new_url": links.cabinet_url(new="1"),
    }


def build(request) -> dict:
    """``has_access`` olmadan panel yalnız «giriş yoxdur» vəziyyətini göstərir."""
    organization = getattr(request, "organization", None)
    if organization is None or not request.user.is_authenticated:
        return {"has_access": False}
    base = {"has_access": True, "section": links.SECTION, "view_as": access.is_read_only(request)}
    return {**base, **_view(request, organization)}


def _view(request, organization) -> dict:
    """``esd_doc`` — sənəd (``esd_edit=1`` ilə redaktəsi), ``esd_new=1`` — yeni sənəd, qalan hər şey — siyahı."""
    wanted = request.GET.get(f"{PREFIX}doc", "")
    if wanted:
        document_id = uuid_value(wanted)
        document = document_page.find(request, organization, document_id) if document_id else None
        if document is None:
            return {"view": "missing", "back_url": links.cabinet_url()}
        if request.GET.get(f"{PREFIX}edit") == "1" and form.can_open(request, organization, document):
            return form.form_panel(request, organization, document)
        tab = request.GET.get(f"{PREFIX}tab", "")
        return document_page.document_panel(request, organization, document, tab=tab if tab in listing.TABS else "")
    if request.GET.get(f"{PREFIX}new") == "1" and form.can_open(request, organization):
        return form.form_panel(request, organization)
    return list_panel(request, organization)


__all__ = ["build", "list_panel"]
