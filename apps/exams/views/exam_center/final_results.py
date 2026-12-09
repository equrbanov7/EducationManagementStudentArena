"""İmtahan mərkəzi — «Yekun imtahan nəticələri» bölməsinin uçları (sahib 2026-12-06).

* ``center/results/data/`` — JSON: dövr seçimləri, kaskad filtr seçimləri, xülasə, ÜMG reytinqi və cədvəl
  sətirləri (``page`` — səhifələnən rejim; ``offset`` — qrup seçiləndə çərçivə daxilində tənbəl yükləmə).
* ``center/results/export/`` — eyni filtrlərlə Excel (.xlsx).

Hesablama ``apps.registrar.public.final_results`` (keşli semestr dəsti) və ``final_results_query``-dədir;
burada yalnız icazə və dövr həlli qalır (onlayn imtahan növləri — ``services.final_results_warm``).
İcazə: imtahan mərkəzi (rəhbər + işçi; RİM rəhbəri / əməkdaşı rol aliası ilə) və superadmin — statistika ilə eyni.
"""

from __future__ import annotations

import datetime
import io
from copy import copy

from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.translation import pgettext, pgettext_lazy
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from apps.exams.services.final_results_warm import online_kinds, schedule_rebuild
from apps.registrar.public import final_results, final_results_query
from core.export_safety import neutralise_cell, sheet_append

from .statistics import _stats_org

_CTX = "exams.final_results"
PAGE_SIZE = 50
LAZY_PAGE = 40
EXPORT_MAX = 60000
XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _season_label(period) -> str:
    return period.name or ""


def _period_payload(selected, items) -> dict:
    years, seasons = [], []
    for period in items:
        if period.academic_year not in years:
            years.append(period.academic_year)
        if period.academic_year == selected.academic_year:
            seasons.append({"id": str(period.pk), "text": _season_label(period)})
    return {
        "year": selected.academic_year,
        "period": str(selected.pk),
        "label": f"{selected.academic_year} — {_season_label(selected)}",
        "years": years,
        "seasons": list(reversed(seasons)),
    }


def _load(request, organization, *, missing="schedule"):
    """Seçilmiş dövr və onun dəsti — calanmamış bal yazıları yerində calanmış; tam qurulma HEÇ VAXT burada getmir
    (köhnəlmiş / olmayan dəst arxa plana verilir, ``final_results_store``). ``missing="build"`` yalnız Excel üçündür
    (dəst ümumiyyətlə yoxdursa). «Yenilə» (``refresh=1``) tam qurulmanı arxa plana verir."""
    params = request.GET
    period, items = final_results.resolve_period(
        organization, year=str(params.get("year") or "")[:16], period_id=str(params.get("period") or "")[:40]
    )
    if period is None:
        return None, None, items
    data = final_results.dataset(
        organization,
        period,
        online_kinds=online_kinds(period),
        stale_ok=True,
        missing=missing,
        on_rebuild=schedule_rebuild,
    )
    if data is not None and params.get("refresh") == "1":
        schedule_rebuild(organization, period)
    return period, data, items


def _uomg_datasets(request, organization, period, items, data):
    """ÜMG əhatəsi: ``semester`` (defolt) və ya ``year`` — seçilmiş tədris ilinin bütün semestrləri. Qaytarır
    ``(dəstlər, tam)``: hələ qurulmamış semestr arxa plana verilir və ``tam=False`` — illik reytinq bir semestrdən
    hesablanıb «illik» kimi göstərilməsin (review 2026-12-09)."""
    if request.GET.get("uomg") != "year":
        return [data], True
    sets, complete = [data], True
    for other in items:
        if other.academic_year == period.academic_year and other.pk != period.pk:
            extra = final_results.dataset(
                organization,
                other,
                online_kinds=online_kinds(other),
                stale_ok=True,
                missing="schedule",
                on_rebuild=schedule_rebuild,
            )
            if extra is None:
                complete = False
            else:
                sets.append(extra)
    return sets, complete


def _int(raw, default=0, *, low=0, high=10**6):
    try:
        value = int(raw)
    except (TypeError, ValueError):
        return default
    return max(low, min(high, value))


def _parts(request) -> frozenset:
    """``parts=table`` — cədvəl + seçimlər, ``parts=stats`` — xülasə + ÜMG (2026-12-09: brauzer ikisini PARALEL
    istəyir, yavaş ÜMG cədvəli saxlamasın); yoxdursa — hamısı bir cavabda (köhnə forma)."""
    raw = request.GET.get("parts")
    return frozenset({raw}) if raw in ("table", "stats") else frozenset({"table", "stats"})


def _filter_parts(flt) -> tuple:
    return tuple(getattr(flt, key) for key in final_results_query.FILTER_KEYS) + (flt.q,)


def _ordered_rows(data, flt) -> list:
    """Süzülmüş + sıralanmış sətirlər — indekslər ``(dəstin möhürü, filtrlər, sıra)`` ilə qısa keşlənir."""
    stamp = final_results.stamp_of(data)
    order = final_results.remember(
        "order",
        (stamp,),
        _filter_parts(flt) + (flt.sort, flt.desc),
        lambda: final_results_query.ordered_indices(data, flt),
    )
    rows = data["rows"]
    return [rows[index] for index in order]


def _stats(request, organization, period, items, data, flt, rows=None) -> dict:
    """Xülasə + ÜMG reytinqi — ``(dəstlərin möhürləri, filtrlər, əhatə)`` ilə qısa keşlənir. İllik ÜMG-nin semestri
    hələ qurulmayıbsa: xülasə gedir, reytinq YOX (``top_pending`` — brauzer «hazırlanır» göstərib yenidən soruşur);
    natamam nəticə keşə yazılmır."""
    datasets, complete = _uomg_datasets(request, organization, period, items, data)

    def summary():
        picked = rows if rows is not None else final_results_query.filter_rows(data, flt)
        return final_results_query.summary(picked)

    if not complete:
        return {"summary": summary(), "top": [], "top_pending": True}

    def compute():
        return {"summary": summary(), "top": final_results_query.top_uomg(datasets, flt)}

    stamps = tuple(final_results.stamp_of(item) for item in datasets)
    return final_results.remember("stats", stamps, _filter_parts(flt) + (len(datasets),), compute)


def _rows_payload(request, data, rows, flt) -> dict:
    if request.GET.get("offset") is not None:
        offset = _int(request.GET.get("offset"))
        chunk = rows[offset : offset + LAZY_PAGE]
        return {"rows": final_results_query.serialize(data, chunk), "has_more": offset + len(chunk) < len(rows)}
    if flt.group:
        return {"rows": final_results_query.serialize(data, rows[:LAZY_PAGE]), "has_more": len(rows) > LAZY_PAGE}
    pages = max(1, -(-len(rows) // PAGE_SIZE))
    page = _int(request.GET.get("page"), 1, low=1, high=pages)
    start = (page - 1) * PAGE_SIZE
    return {
        "rows": final_results_query.serialize(data, rows[start : start + PAGE_SIZE]),
        "page": page,
        "pages": pages,
        "first": start + 1 if rows else 0,
        "last": min(start + PAGE_SIZE, len(rows)),
    }


@never_cache
@login_required
@require_GET
def exam_center_results_data(request):
    organization = _stats_org(request)
    period, data, items = _load(request, organization)
    if period is None:
        return JsonResponse({"empty": True, "message": pgettext(_CTX, "Tədris dövrü tapılmadı.")})
    if data is None:  # semestr heç qurulmayıb — arxa planda qurulur, brauzer bir azdan yenidən soruşur
        return JsonResponse({"pending": True, "period": _period_payload(period, items)})
    flt = final_results_query.Filters.from_params(request.GET)
    parts = _parts(request)
    rows_only = request.GET.get("rows_only") == "1"
    payload = {
        "period": _period_payload(period, items),
        "built_at": timezone.localtime(
            datetime.datetime.fromtimestamp(data["built_at"], tz=datetime.timezone.utc)
        ).strftime("%H:%M"),
        # Köhnəlmiş dəst göstərilir, arxa planda yenilənir (``final_results.dataset(stale_ok=True)``).
        "stale": final_results.updating(organization, period, data),
        "lazy": bool(flt.group),
    }
    rows = None
    if "table" in parts or rows_only:
        rows = _ordered_rows(data, flt)
        payload["total"] = len(rows)
        payload.update(_rows_payload(request, data, rows, flt))
        if not rows_only:
            payload["options"] = final_results_query.options(data, flt)
            payload["group_sheets"] = final_results_query.group_sheets(data, flt)
    if "stats" in parts and not rows_only:
        payload.update(_stats(request, organization, period, items, data, flt, rows))
        payload.setdefault("total", payload["summary"]["count"])
    return JsonResponse(payload)


_COLUMNS = (
    (pgettext_lazy(_CTX, "Soyad Ad Ata adı"), "name", 34),
    (pgettext_lazy(_CTX, "İstifadəçi adı"), "username", 18),
    (pgettext_lazy(_CTX, "FİN"), "fin", 10),
    (pgettext_lazy(_CTX, "Qrup"), "group", 14),
    (pgettext_lazy(_CTX, "Kurs"), "course", 6),
    (pgettext_lazy(_CTX, "Fənn"), "subject", 36),
    (pgettext_lazy(_CTX, "İmtahan növü"), "kind_label", 12),
    # 2026-12-08: giriş / imtahan güzəştdən və təkrar imtahandan ƏVVƏL (xanalar toplansın — bal vərəqi qaydası).
    (pgettext_lazy(_CTX, "Giriş balı"), "entry_base", 10),
    (pgettext_lazy(_CTX, "İmtahan balı"), "main_exam", 12),
    (pgettext_lazy(_CTX, "Apellyasiya balı"), "appeal", 14),
    (pgettext_lazy(_CTX, "Dəyişiklik"), "appeal_delta", 11),
    (pgettext_lazy(_CTX, "Yekun bal"), "total", 10),
    (pgettext_lazy(_CTX, "Qiymət"), "letter", 8),
    (pgettext_lazy(_CTX, "Nəticə"), "status_label", 34),
    # 2026-12-08 (sahib): güzəşt və 25 % təkrar imtahan — SONA əlavə olunub (köhnə sütun sırası dəyişmir).
    (pgettext_lazy(_CTX, "Güzəşt (giriş)"), "con_entry", 10),
    (pgettext_lazy(_CTX, "Güzəşt (imtahan)"), "con_exam", 10),
    (pgettext_lazy(_CTX, "Təkrar imtahandan əvvəl yekun"), "total_before", 12),
    (pgettext_lazy(_CTX, "Təkrar imtahan (25%)"), "resit_score", 12),
    (pgettext_lazy(_CTX, "Təkrar imtahanın apellyasiyası"), "resit_appeal", 14),
)


def build_results_xlsx(data, rows, *, title) -> bytes:
    """Excel — ``write_only`` rejimində (2026-12-09: bütün semestr, 36 000 sətir, 5,2 san → ~2,9 san); xanalar və
    görünüş əvvəlki kimi (başlıq, rəngli sütun başlıqları, kəsilənlər qırmızı fonda, dondurulmuş panel, süzgəc)."""
    from openpyxl import Workbook
    from openpyxl.cell import WriteOnlyCell
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    workbook = Workbook(write_only=True)
    sheet = workbook.create_sheet(pgettext(_CTX, "Yekun nəticələr"))
    for col, (_label, _key, width) in enumerate(_COLUMNS, start=1):
        sheet.column_dimensions[get_column_letter(col)].width = width
    sheet.freeze_panes = "B4"
    sheet.auto_filter.ref = f"A3:{get_column_letter(len(_COLUMNS))}{max(3, len(rows) + 3)}"

    def cell(value, **style):
        item = WriteOnlyCell(sheet, value=neutralise_cell(value))
        for name, setting in style.items():
            setattr(item, name, setting)
        return item

    sheet_append(sheet, [cell(title, font=Font(bold=True, size=13))])
    sheet_append(sheet, [])
    header_font, header_fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="1E3A8A")
    header_align = Alignment(vertical="center", wrap_text=True)
    sheet_append(
        sheet, [cell(str(label), font=header_font, fill=header_fill, alignment=header_align) for label, *_ in _COLUMNS]
    )
    # Kəsilən sətrin stili BİR dəfə qurulur, xanalara surəti verilir (hər xanada stil cədvəlində axtarış ~2 san idi).
    fail_style = cell("", fill=PatternFill("solid", fgColor="FEE2E2"))._style
    keys = [key for _label, key, _width in _COLUMNS]
    for item in final_results_query.serialize(data, rows):
        values = ["" if item.get(key) is None else item.get(key) for key in keys]
        if item["status"] == "failed":
            styled = []
            for value in values:
                failed = WriteOnlyCell(sheet, value=neutralise_cell(value))
                failed._style = copy(fail_style)
                styled.append(failed)
            sheet_append(sheet, styled)
        else:  # boş xana yazılmır (oxuyanda yenə boşdur) — ~35 % az xana
            sheet_append(sheet, [None if value == "" else value for value in values])
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


@never_cache
@login_required
@require_GET
def exam_center_results_export(request):
    organization = _stats_org(request)
    period, data, _items = _load(request, organization, missing="build")
    if period is None:
        return HttpResponse(pgettext(_CTX, "Tədris dövrü tapılmadı."), status=404, content_type="text/plain")
    flt = final_results_query.Filters.from_params(request.GET)
    rows = final_results_query.sort_rows(data, final_results_query.filter_rows(data, flt), flt)[:EXPORT_MAX]
    title = pgettext(_CTX, "Yekun imtahan nəticələri — %(period)s") % {"period": data["period"]["label"]}
    content = build_results_xlsx(data, rows, title=title)
    response = HttpResponse(content, content_type=XLSX_CONTENT_TYPE)
    stamp = timezone.localtime().strftime("%Y%m%d-%H%M")
    response["Content-Disposition"] = f'attachment; filename="yekun-neticeler-{stamp}.xlsx"'
    return response


__all__ = ["exam_center_results_data", "exam_center_results_export", "build_results_xlsx"]
