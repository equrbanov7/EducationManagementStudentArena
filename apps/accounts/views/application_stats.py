"""«Müraciət statistikası» kabinet bölməsi — panel çərçivəsi + Excel ixracı (sahib 2026-12-19).

Sahib: «müraciət statistikası … ancaq RİM görəcək … ən çox nədən şikayət gəlib, həll etmə müddəti, fakültə, kafedraya
qədər, adamına qədər, müəllim, tələbə, heyət … filterləmək olsun. cavab verməyənləri hamısını ordan göstərmək».
Data :mod:`apps.applications.services.statistics` (+ ``statistics_summary``)-dadır, ``applications.public`` ilə.

Qapı «Giriş statistikası» ilə EYNİDİR — YALNIZ RİM rəhbəri (``ikt_rehber``) və superadmin
(:func:`apps.accounts.views.journal_hygiene.policy.resolve_actor`; menyu qapısı ``_helpers/rbac_sections.py``).
Panel yalnız oxudur; ixrac «başqasının adından» rejimində BAĞLIDIR və hər ixrac audit jurnalına yazılır.
"""

from __future__ import annotations

from datetime import date, datetime
from io import BytesIO
from urllib.parse import urlencode

from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from apps.applications.public import statistics as stats
from apps.applications.public import statistics_summary
from core.count_page import count_page

from .journal_hygiene.policy import resolve_actor

SECTION = "application-stats"
#: Literal (stats.CTX ilə eyni) — i18n mənbə skaneri idxal olunan sabiti həll edə bilmir.
CTX = "applications.statistics"
AUDIT_RESOURCE = "applications.statistics"
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _select(name, label, options, value, *, searchable=False, secondary=False):
    field = {
        "name": f"{stats.PREFIX}{name}",
        "label": label,
        "kind": "select",
        "options": [{"value": "", "label": pgettext(CTX, "Hamısı")}, *options],
        "value": value,
    }
    if searchable:
        field["searchable"] = True
    if secondary:
        field["secondary"] = True  # «Daha çox süzgəc» blokunda
    return field


def _filter_fields(organization, filters) -> list:
    prefix = stats.PREFIX
    return [
        {
            "name": f"{prefix}from",
            "label": pgettext(CTX, "Tarixdən"),
            "kind": "date",
            "value": filters.date_from.isoformat() if filters.date_from else "",
        },
        {
            "name": f"{prefix}to",
            "label": pgettext(CTX, "Tarixədək"),
            "kind": "date",
            "value": filters.date_to.isoformat() if filters.date_to else "",
        },
        _select("state", pgettext(CTX, "Vəziyyət"), stats.state_options(), filters.state),
        _select("family", pgettext(CTX, "Kim göndərib"), stats.family_options(), filters.family),
        _select(
            "kind", pgettext(CTX, "Müraciət növü"), stats.kind_options(organization), filters.kind, searchable=True
        ),
        _select(
            "sender_unit",
            pgettext(CTX, "Göndərənin fakültəsi / kafedrası"),
            stats.sender_unit_options(organization),
            filters.sender_unit,
            searchable=True,
            secondary=True,
        ),
        _select(
            "unit",
            pgettext(CTX, "Şöbə (hazırda kimdədir)"),
            stats.unit_options(organization),
            filters.unit,
            searchable=True,
            secondary=True,
        ),
        {
            "name": f"{prefix}handler",
            "label": pgettext(CTX, "İcraçı"),
            "kind": "search",
            "value": filters.handler,
            "placeholder": pgettext(CTX, "Cavab verən və ya təyin olunan şəxs"),
            "secondary": True,
        },
        {
            "name": f"{prefix}q",
            "label": pgettext(CTX, "Axtarış"),
            "kind": "search",
            "value": filters.q,
            "placeholder": pgettext(CTX, "Nömrə, mövzu və ya göndərənin adı"),
            "wide": True,
        },
    ]


def _section_url(params) -> str:
    return f"{reverse('accounts:profile')}?{urlencode({'section': SECTION, **params})}"


def _export_url(filters) -> str:
    return f"{reverse('accounts:application_stats_export')}?{urlencode(filters.as_params(page=1))}"


def _drill_links(filters, summary) -> None:
    """Kart sətirinə klik bölməni həmin növ / fakültə / şöbə / şəxs üzrə süzür (tarix aralığı saxlanılır)."""
    base = filters.as_params(page=1)

    def link(**changes):
        return _section_url({**base, **{f"{stats.PREFIX}{key}": value for key, value in changes.items()}})

    for item in summary.get("by_kind", ()):
        item["url"] = link(kind=item["key"])
    for item in summary.get("by_family", ()):
        item["url"] = link(family=item["key"])
    for key in ("by_faculty", "by_chair"):
        for item in summary.get(key, ()):
            item["url"] = link(sender_unit=item["key"])
    for item in summary.get("by_unit", ()):
        item["url"] = link(unit=item["key"])
    for item in summary.get("waiting_units", ()):
        item["url"] = link(unit=item["key"], state=stats.STATE_UNANSWERED)
    for item in summary.get("waiting_people", ()):
        item["url"] = link(handler=f"@{item['username']}", state=stats.STATE_UNANSWERED)
    for item in summary.get("responders", ()):
        item["url"] = link(handler=f"@{item['username']}")


def _kpi_tiles(summary) -> list:
    if not summary.get("total"):
        return []
    on_time = summary.get("on_time_share")
    return [
        {"label": pgettext(CTX, "Müraciət"), "value": summary["total"], "tone": "accent-primary"},
        {"label": pgettext(CTX, "Açıq"), "value": summary["open"]},
        {
            "label": pgettext(CTX, "Cavabsız"),
            "value": summary["unanswered"],
            "tone": "accent-danger" if summary["unanswered"] else "",
            "note": statistics_summary.kpi_note_unanswered(summary),
        },
        {
            "label": pgettext(CTX, "Müddəti keçmiş"),
            "value": summary["overdue"],
            "tone": "accent-warning" if summary["overdue"] else "",
        },
        {"label": pgettext(CTX, "İlk cavab (median)"), "value": summary["response_label"]},
        {
            "label": pgettext(CTX, "Həll müddəti (median)"),
            "value": summary["resolution_label"],
            "note": (pgettext(CTX, "vaxtında həll: %(n)s%%") % {"n": on_time} if on_time is not None else ""),
        },
    ]


def build_panel_context(request) -> dict:
    actor = resolve_actor(request)
    panel = {
        "has_access": actor.has_access,
        "access_denied_message": pgettext(CTX, "Bu bölmə yalnız RİM rəhbəri və superadmin üçündür."),
    }
    if not actor.has_access:
        return panel
    organization = actor.organization
    filters = stats.parse_filters(request.GET)
    result = stats.page(organization, filters)
    summary = statistics_summary.summary(organization, filters)
    _drill_links(filters, summary)
    unanswered_url = _section_url({**filters.as_params(page=1), f"{stats.PREFIX}state": stats.STATE_UNANSWERED})
    panel.update(
        filters=filters,
        filter_fields=_filter_fields(organization, filters),
        filter_more_count=sum(bool(v) for v in (filters.sender_unit, filters.unit, filters.handler)),
        filter_count_label=pgettext(CTX, "Nəticə: %(n)s müraciət") % {"n": result["total"]},
        summary=summary,
        kpi_tiles=_kpi_tiles(summary),
        unanswered_url=unanswered_url,
        is_filtered=filters.is_filtered,
        view_as=actor.view_as,
        export_url="" if actor.view_as else _export_url(filters),
        page_obj=count_page(result["total"], stats.PAGE_SIZE, result["page"]),
        page_param=f"{stats.PREFIX}page",
        pagination_query=urlencode({"section": SECTION, **filters.as_params(page=1)}),
        pager_base_url=reverse("accounts:profile"),
        **result,
    )
    return panel


# ── Excel ixracı ─────────────────────────────────────────────────────────────


def _columns():
    return [
        ("index", "№", 6),
        ("number", pgettext(CTX, "Nömrə"), 12),
        ("submitted_at", pgettext(CTX, "Göndərilib"), 17),
        ("kind", pgettext(CTX, "Müraciət növü"), 26),
        ("subject", pgettext(CTX, "Mövzu"), 40),
        ("sender", pgettext(CTX, "Göndərən"), 26),
        ("family_label", pgettext(CTX, "Kim göndərib"), 12),
        ("faculty", pgettext(CTX, "Fakültə"), 26),
        ("chair", pgettext(CTX, "Kafedra"), 26),
        ("sender_unit", pgettext(CTX, "Göndərənin bölməsi"), 20),
        ("unit", pgettext(CTX, "Şöbə"), 22),
        ("assigned", pgettext(CTX, "Təyin olunan şəxs"), 24),
        ("status_label", pgettext(CTX, "Vəziyyət"), 16),
        ("answered_text", pgettext(CTX, "Cavab verilib"), 12),
        ("first_answer_at", pgettext(CTX, "İlk cavab"), 17),
        ("response_label", pgettext(CTX, "İlk cavab müddəti"), 14),
        ("sla_due_on", pgettext(CTX, "Son müddət"), 12),
        ("overdue_text", pgettext(CTX, "Müddəti keçib"), 12),
        ("finished_at", pgettext(CTX, "Həll / bağlanma"), 17),
        ("resolution_label", pgettext(CTX, "Həll müddəti"), 14),
    ]


def build_xlsx(rows, *, truncated=False) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    from core.export_safety import sheet_cell

    yes, no = pgettext(CTX, "Bəli"), pgettext(CTX, "Xeyr")
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Applications"
    columns = _columns()
    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill("solid", fgColor="2563EB")
    wrap = Alignment(vertical="center", wrap_text=True)
    for column, (_key, header, width) in enumerate(columns, start=1):
        cell = sheet_cell(sheet, row=1, column=column, value=header)
        cell.font, cell.fill, cell.alignment = header_font, header_fill, wrap
        sheet.column_dimensions[get_column_letter(column)].width = width
    for row_index, row in enumerate(rows, start=2):
        values = {
            **row,
            "index": row_index - 1,
            "answered_text": yes if row["is_answered"] else no,
            "overdue_text": yes if row["is_overdue"] else "",
        }
        for column, (key, _header, _width) in enumerate(columns, start=1):
            value = values.get(key)
            if isinstance(value, datetime):
                value = (timezone.localtime(value) if timezone.is_aware(value) else value).replace(tzinfo=None)
            cell = sheet_cell(sheet, row=row_index, column=column, value="" if value is None else value)
            if isinstance(value, datetime):
                cell.number_format = "DD.MM.YYYY HH:MM"
            elif isinstance(value, date):
                cell.number_format = "DD.MM.YYYY"
    if truncated:
        note = pgettext(CTX, "Fayl ilk %(n)s sətirlə məhdudlaşdırılıb — süzgəcləri daraldıb yenidən yükləyin.")
        cell = sheet_cell(sheet, row=len(rows) + 3, column=2, value=note % {"n": stats.MAX_EXPORT_ROWS})
        cell.font = Font(bold=True, color="B91C1C")
    sheet.freeze_panes = "A2"
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def _audit(request, organization, filters, rows: int) -> None:
    from core.audit import log_action
    from core.constants import AuditAction

    log_action(
        AuditAction.EXPORT,
        user=request.user,
        organization=organization,
        request=request,
        resource_type=AUDIT_RESOURCE,
        resource_repr=f"XLSX · {rows}",
        reason=pgettext(CTX, "Müraciət statistikasının ixracı"),
        new_values={"format": "xlsx", "filters": filters.as_params(page=1), "rows": rows},
    )


@never_cache
@login_required
@require_GET
def application_stats_export(request):
    actor = resolve_actor(request)
    if not actor.has_access:
        return JsonResponse({"ok": False, "error": "forbidden"}, status=403)
    if actor.view_as:
        return JsonResponse({"ok": False, "error": "view_as_read_only"}, status=403)
    filters = stats.parse_filters(request.GET)
    rows, truncated = stats.export_rows(actor.organization, filters)
    payload = build_xlsx(rows, truncated=truncated)
    _audit(request, actor.organization, filters, len(rows))
    stamp = timezone.localtime().strftime("%Y%m%d-%H%M")
    response = HttpResponse(payload, content_type=_XLSX)
    response["Content-Disposition"] = f'attachment; filename="muraciet-statistikasi-{stamp}.xlsx"'
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response


__all__ = ["SECTION", "application_stats_export", "build_panel_context", "build_xlsx"]
