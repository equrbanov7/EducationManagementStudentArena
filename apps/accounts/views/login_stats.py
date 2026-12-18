"""«Giriş statistikası» kabinet bölməsi — panel çərçivəsi + Excel ixracı (sahib 2026-12-19).

Sahib: «sayta daxil olanların statistikasını RİM tərəfindən ancaq görünəcək bir hissəyə yerləşdir … izləmək mümkün
olsun». Data :mod:`apps.accounts.services.login_stats`-dadır (audit jurnalının giriş/çıxış sətirləri).

Qapı «Jurnaldan çıxarılmalar» ilə EYNİDİR — YALNIZ RİM rəhbəri (``ikt_rehber``) və superadmin
(:func:`apps.accounts.views.journal_hygiene.policy.resolve_actor`; menyu qapısı ``_helpers/rbac_sections.py``).
Panel yalnız oxudur; ixrac «başqasının adından» rejimində BAĞLIDIR və hər ixrac audit jurnalına yazılır
(``AuditAction.EXPORT``, ``resource_type="accounts.login_stats"``).
"""

from __future__ import annotations

from datetime import datetime
from io import BytesIO
from urllib.parse import urlencode

from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from core.count_page import count_page

from ..services import login_stats as stats
from .journal_hygiene.policy import resolve_actor

SECTION = "login-stats"
CTX = stats.CTX
AUDIT_RESOURCE = "accounts.login_stats"
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _select(name, label, options, value, *, every=True, searchable=False, secondary=False):
    choices = [{"value": "", "label": pgettext(CTX, "Hamısı")}, *options] if every else options
    field = {"name": f"{stats.PREFIX}{name}", "label": label, "kind": "select", "options": choices, "value": value}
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
        _select("event", pgettext(CTX, "Hadisə"), stats.event_options(), filters.event, every=False),
        _select("kind", pgettext(CTX, "İstifadəçi növü"), stats.kind_options(), filters.kind),
        _select("zone", pgettext(CTX, "Yer (şəbəkə)"), stats.zone_options(), filters.zone),
        _select(
            "role",
            pgettext(CTX, "Rol"),
            stats.role_options(organization),
            filters.role,
            searchable=True,
            secondary=True,
        ),
        _select("browser", pgettext(CTX, "Brauzer"), stats.browser_options(), filters.browser, secondary=True),
        _select("os", pgettext(CTX, "Əməliyyat sistemi"), stats.system_options(), filters.system, secondary=True),
        _select("device", pgettext(CTX, "Cihaz"), stats.device_options(), filters.device, secondary=True),
        {
            "name": f"{prefix}ip",
            "label": pgettext(CTX, "IP ünvanı"),
            "kind": "search",
            "value": filters.ip,
            "placeholder": pgettext(CTX, "məs. 10.1.2 və ya tam IP"),
        },
        {
            "name": f"{prefix}q",
            "label": pgettext(CTX, "İstifadəçi"),
            "kind": "search",
            "value": filters.q,
            "placeholder": pgettext(CTX, "Ad, soyad və ya istifadəçi adı"),
            "wide": True,
        },
    ]


def _section_url(params) -> str:
    return f"{reverse('accounts:profile')}?{urlencode({'section': SECTION, **params})}"


def _export_url(filters) -> str:
    url = reverse("accounts:login_stats_export")
    params = filters.as_params(page=1)
    return f"{url}?{urlencode(params)}" if params else url


def _track_links(filters, result, summary) -> None:
    """«İzlə»: istifadəçi / IP üzərinə klik bölməni həmin istifadəçi və ya IP üzrə süzür (tarix saxlanılır)."""
    base = filters.as_params(page=1)

    def by_user(username):
        return _section_url({**base, f"{stats.PREFIX}q": f"@{username}"}) if username else ""

    def by_ip(ip):
        return _section_url({**base, f"{stats.PREFIX}ip": ip}) if ip else ""

    for row in result["rows"]:
        row["user_url"], row["ip_url"] = by_user(row["username"]), by_ip(row["ip"])
    for item in summary.get("top_ips", ()):
        item["url"] = by_ip(item["key"])
    for item in summary.get("top_users", ()):
        item["url"] = by_user(item["username"])


def _kpi_tiles(filters, summary) -> list:
    if not summary.get("total"):
        return []
    total_label = pgettext(CTX, "Çıxış sayı") if filters.event == stats.EVENT_LOGOUT else pgettext(CTX, "Giriş sayı")
    return [
        {"label": total_label, "value": summary["total"], "tone": "accent-primary"},
        {"label": pgettext(CTX, "İstifadəçi"), "value": summary["users"]},
        {"label": pgettext(CTX, "Fərqli IP"), "value": summary["ips"]},
        {"label": pgettext(CTX, "Universitet daxili"), "value": summary["internal_share"], "unit": "%"},
        {"label": pgettext(CTX, "Mobil cihaz"), "value": summary["mobile_share"], "unit": "%"},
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
    summary = stats.summary(organization, filters)
    _track_links(filters, result, summary)
    panel.update(
        filters=filters,
        filter_fields=_filter_fields(organization, filters),
        filter_more_count=sum(bool(v) for v in (filters.role, filters.browser, filters.system, filters.device)),
        filter_count_label=pgettext(CTX, "Nəticə: %(n)s qeyd") % {"n": result["total"]},
        summary=summary,
        kpi_tiles=_kpi_tiles(filters, summary),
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
        ("created_at", pgettext(CTX, "Vaxt"), 17),
        ("user", pgettext(CTX, "İstifadəçi"), 28),
        ("username", pgettext(CTX, "İstifadəçi adı"), 22),
        ("kind_label", pgettext(CTX, "İstifadəçi növü"), 16),
        ("roles", pgettext(CTX, "Rol"), 28),
        ("ip", pgettext(CTX, "IP ünvanı"), 16),
        ("zone_label", pgettext(CTX, "Yer (şəbəkə)"), 18),
        ("browser", pgettext(CTX, "Brauzer"), 14),
        ("system", pgettext(CTX, "Əməliyyat sistemi"), 16),
        ("device", pgettext(CTX, "Cihaz"), 18),
        ("user_agent", pgettext(CTX, "Brauzerin tam sətri (User-Agent)"), 60),
    ]


def build_xlsx(rows, *, truncated=False) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    from core.export_safety import sheet_cell

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Logins"
    columns = _columns()
    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill("solid", fgColor="2563EB")
    wrap = Alignment(vertical="center", wrap_text=True)
    for column, (_key, header, width) in enumerate(columns, start=1):
        cell = sheet_cell(sheet, row=1, column=column, value=header)
        cell.font, cell.fill, cell.alignment = header_font, header_fill, wrap
        sheet.column_dimensions[get_column_letter(column)].width = width
    for row_index, row in enumerate(rows, start=2):
        values = {**row, "index": row_index - 1}
        for column, (key, _header, _width) in enumerate(columns, start=1):
            value = values.get(key)
            if isinstance(value, datetime):
                value = (timezone.localtime(value) if timezone.is_aware(value) else value).replace(tzinfo=None)
            cell = sheet_cell(sheet, row=row_index, column=column, value="" if value is None else value)
            if isinstance(value, datetime):
                cell.number_format = "DD.MM.YYYY HH:MM"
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
        reason=pgettext(CTX, "Giriş statistikasının ixracı"),
        new_values={"format": "xlsx", "filters": filters.as_params(page=1), "rows": rows},
    )


@never_cache
@login_required
@require_GET
def login_stats_export(request):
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
    response["Content-Disposition"] = f'attachment; filename="giris-statistikasi-{stamp}.xlsx"'
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response


__all__ = ["SECTION", "build_panel_context", "build_xlsx", "login_stats_export"]
