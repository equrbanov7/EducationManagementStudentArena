"""«Video izləmə» kabinet bölməsi — siyahı, Excel ixracı, azad etmə (sahib 2026-12-21).

Qapı «Giriş statistikası» ilə EYNİDİR — yalnız RİM rəhbəri və superadmin (``journal_hygiene.policy.resolve_actor``;
menyu qapısı ``_helpers/rbac_sections.py``). «Başqasının adından» rejimində bölmə yalnız oxunur. Azad etmə, azadlığın
ləğvi və ixrac audit jurnalına yazılır.
"""

from __future__ import annotations

from datetime import date, datetime
from io import BytesIO
from urllib.parse import urlencode

from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from core import runtime_settings_cabinet_film as config
from core.audit import log_action
from core.constants import AuditAction
from core.count_page import count_page

from ..services import cabinet_film_watch as watch
from .journal_hygiene.policy import resolve_actor

SECTION = "film-watch"
CTX = "accounts.cabinet_film_watch"
AUDIT_RESOURCE = "accounts.cabinet_film"
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _select(name, label, options, value, **extra):
    choices = [{"value": "", "label": pgettext(CTX, "Hamısı")}, *options]
    return {
        "name": watch.PREFIX + name,
        "label": label,
        "kind": "select",
        "options": choices,
        "value": value,
        **extra,
    }


def _filter_fields(rows, filters) -> list:
    return [
        _select("status", pgettext(CTX, "Vəziyyət"), watch.status_options(), filters.status),
        _select("role", pgettext(CTX, "Rol"), watch.role_options(rows), filters.role, searchable=True),
        _select("faculty", pgettext(CTX, "Fakültə"), watch.faculty_options(rows), filters.faculty, searchable=True),
        {
            "name": f"{watch.PREFIX}q",
            "label": pgettext(CTX, "Ad və ya istifadəçi adı"),
            "kind": "search",
            "value": filters.q,
            "placeholder": pgettext(CTX, "Ad, soyad və ya istifadəçi adı"),
            "wide": True,
        },
    ]


def _kpi_tiles(totals) -> list:
    return [
        {"label": pgettext(CTX, "Baxmalı olan"), "value": totals["total"], "tone": "accent-primary"},
        {"label": pgettext(CTX, "Baxıb"), "value": totals[watch.DONE]},
        {"label": pgettext(CTX, "Tamamlanma"), "value": totals["share"], "unit": "%"},
        {"label": pgettext(CTX, "Kabineti bağlıdır"), "value": totals[watch.BLOCKED]},
        {"label": pgettext(CTX, "Kabinetə girməyib"), "value": totals[watch.ABSENT]},
    ]


def _export_url(filters) -> str:
    params = filters.as_params(page=1)
    url = reverse("accounts:cabinet_film_export")
    return f"{url}?{urlencode(params)}" if params else url


def build_panel_context(request) -> dict:
    actor = resolve_actor(request)
    panel = {
        "has_access": actor.has_access,
        "access_denied_message": pgettext(CTX, "Bu bölmə yalnız RİM rəhbəri və superadmin üçündür."),
    }
    if not actor.has_access:
        return panel
    filters = watch.parse_filters(request.GET)
    everyone = watch.dataset(actor.organization)
    rows = watch.apply(everyone, filters)
    page_obj = count_page(len(rows), watch.PAGE_SIZE, filters.page)
    start = max(page_obj.start_index() - 1, 0)
    panel.update(
        enabled=config.enabled(),
        days=config.days(),
        settings_url=f"{reverse('accounts:profile')}?section=system-settings&ss_group={config.GROUP[0]}",
        filter_fields=_filter_fields(everyone, filters),
        filter_count_label=pgettext(CTX, "Nəticə: %(n)s nəfər") % {"n": len(rows)},
        kpi_tiles=_kpi_tiles(watch.counts(rows)) if rows else [],
        by_role=watch.breakdown(rows, "role", "role_label"),
        by_faculty=watch.breakdown(rows, "faculty", "faculty_label", watch.missing_unit()),
        rows=rows[start : start + watch.PAGE_SIZE],
        total=len(rows),
        first_index=start + 1,
        last_index=min(start + watch.PAGE_SIZE, len(rows)),
        view_as=actor.view_as,
        export_url="" if actor.view_as else _export_url(filters),
        action_url="" if actor.view_as else reverse("accounts:cabinet_film_exempt"),
        page_obj=page_obj,
        page_param=f"{watch.PREFIX}page",
        pagination_query=urlencode({"section": SECTION, **filters.as_params(page=1)}),
        pager_base_url=reverse("accounts:profile"),
    )
    return panel


# ── Azad etmə ────────────────────────────────────────────────────────────────


def _error(message, status=400):
    return JsonResponse({"ok": False, "message": message}, status=status)


@login_required
@require_POST
def cabinet_film_exempt(request):
    """``action=exempt`` (səbəb məcburidir) və ya ``action=restore`` (azadlığı ləğv et)."""
    from ..models import CabinetFilmProgress

    actor = resolve_actor(request)
    if not actor.has_access or actor.view_as:
        return _error(pgettext(CTX, "Bu bölmə yalnız RİM rəhbəri və superadmin üçündür."), 403)
    action, reason = request.POST.get("action"), (request.POST.get("reason") or "").strip()[:300]
    if action not in ("exempt", "restore"):
        return _error(pgettext(CTX, "Əməl tanınmadı."))
    if action == "exempt" and not reason:
        return _error(pgettext(CTX, "Səbəbi yazın."))
    person = watch.person(actor.organization, request.POST.get("user"))
    if person is None:
        return _error(pgettext(CTX, "Bu istifadəçi videoya baxmalı olanlar siyahısında deyil."), 404)
    exempting = action == "exempt"
    with transaction.atomic():
        row, _created = CabinetFilmProgress.objects.select_for_update().get_or_create(
            organization=actor.organization,
            user_id=person["user_id"],
            defaults={"film": person["film"], "started_on": timezone.localdate()},
        )
        if row.completed_at is not None:
            return _error(pgettext(CTX, "Bu istifadəçi videoya artıq tam baxıb."), 409)
        row.exempted_at = timezone.now() if exempting else None
        row.exempted_by = request.user if exempting else None
        row.exempt_reason = reason if exempting else ""
        row.save(update_fields=["exempted_at", "exempted_by", "exempt_reason"])
        log_action(
            AuditAction.UPDATE,
            user=request.user,
            organization=actor.organization,
            request=request,
            resource_type=AUDIT_RESOURCE,
            resource_id=str(row.pk),
            resource_repr=person["name"],
            reason=reason or pgettext(CTX, "Azadlıq ləğv edildi"),
            new_values={"user": person["username"], "exempt": exempting},
        )
    done = pgettext(CTX, "%(name)s videodan azad edildi.") if exempting else pgettext(CTX, "%(name)s üçün video yenidən məcburidir.")  # fmt: skip
    return JsonResponse({"ok": True, "message": done % {"name": person["name"]}})


# ── Excel ixracı ─────────────────────────────────────────────────────────────


def _columns():
    return [
        ("index", "№", 6),
        ("name", pgettext(CTX, "Ad, soyad"), 30),
        ("username", pgettext(CTX, "İstifadəçi adı"), 24),
        ("role_label", pgettext(CTX, "Rol"), 26),
        ("faculty_label", pgettext(CTX, "Fakültə"), 32),
        ("unit_label", pgettext(CTX, "Qrup / bölmə"), 28),
        ("status_label", pgettext(CTX, "Vəziyyət"), 20),
        ("percent", pgettext(CTX, "Baxılan hissə, %"), 12),
        ("started_on", pgettext(CTX, "Müddətin başlanğıcı"), 16),
        ("finished_at", pgettext(CTX, "Baxıb / azad edilib"), 18),
        ("reason", pgettext(CTX, "Azad etmə səbəbi"), 36),
    ]


def build_xlsx(rows) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    from core.export_safety import sheet_cell

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Video"
    columns = _columns()
    for column, (_key, header, width) in enumerate(columns, start=1):
        cell = sheet_cell(sheet, row=1, column=column, value=header)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="2563EB")
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        sheet.column_dimensions[get_column_letter(column)].width = width
    for row_index, row in enumerate(rows, start=2):
        values = {**row, "index": row_index - 1}
        for column, (key, _header, _width) in enumerate(columns, start=1):
            value = values[key]
            if isinstance(value, datetime):
                value = timezone.localtime(value).replace(tzinfo=None)
            elif value is not None and not isinstance(value, (int, date)):
                value = str(value)
            cell = sheet_cell(sheet, row=row_index, column=column, value="" if value is None else value)
            if isinstance(value, datetime):
                cell.number_format = "DD.MM.YYYY HH:MM"
            elif isinstance(value, date):
                cell.number_format = "DD.MM.YYYY"
    sheet.freeze_panes = "A2"
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


@never_cache
@login_required
@require_GET
def cabinet_film_export(request):
    actor = resolve_actor(request)
    if not actor.has_access or actor.view_as:
        return JsonResponse({"ok": False, "error": "forbidden"}, status=403)
    filters = watch.parse_filters(request.GET)
    rows = watch.apply(watch.dataset(actor.organization), filters)
    payload = build_xlsx(rows)
    log_action(
        AuditAction.EXPORT,
        user=request.user,
        organization=actor.organization,
        request=request,
        resource_type=AUDIT_RESOURCE,
        resource_repr=f"XLSX · {len(rows)}",
        reason=pgettext(CTX, "Video izləmə siyahısının ixracı"),
        new_values={"format": "xlsx", "filters": filters.as_params(page=1), "rows": len(rows)},
    )
    stamp = timezone.localtime().strftime("%Y%m%d-%H%M")
    response = HttpResponse(payload, content_type=_XLSX)
    response["Content-Disposition"] = f'attachment; filename="video-izleme-{stamp}.xlsx"'
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response


__all__ = ["SECTION", "build_panel_context", "build_xlsx", "cabinet_film_exempt", "cabinet_film_export"]
