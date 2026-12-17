"""Ümumi sorğunun Excel (XLSX) ixracı — «Ümumi» və «Ətraflı» (sahib 2026-12-03).

``GET /sorgu/qurucu/<id>/ixrac.xlsx?mode=summary|detail&sv_*`` — cari struktur filtrləri ilə:

* **Ümumi** (``summary``): «Məlumat», sual → variant nəticələri (faiz; şəxsli sorğuda say da),
  açıq cavablar (identifikatorsuz), iştirak ixtisas və kurs üzrə.
* **Ətraflı** (``detail``): hər sual × variant faizi ixtisas və kurs üzrə (iki vərəq); k-dan az
  cavablı xana «<k», qardaş qaydası ilə gizlədilən xana da «<k».

Sahib 2026-12-06: hesabatda fakültə, ixtisas, kurs, tədris bölməsi (az / ing / rus) və ixtisas × kurs üzrə
«Orta bal» və «İştirak» vərəqləri də var (``services/survey_report``, k-qoruması ekranla eyni); «Ətraflı»
rejim də bu beş ölçü üzrədir.

YALNIZ AQREQATLAR — şəxs, qrup, vaxt yoxdur (şəxsli sorğunun respondent sətirləri CSV ixracındadır).
İcazə ekranla EYNİDİR (``can_view_survey_results``). Bitmiş sorğu — ``ready``; DAVAM EDƏN sorğunun
**aralıq hesabatı** (sahib 2026-12-06: «RİM rəhbəri istədiyi vaxt sorğu gedərkən aralıq hesabat yükləyə bilsin»)
— yalnız canlı nəticəni görənə (``access.can_view_live_results``: RİM və superadmin; ``visible_results_state``
digərlərinə ``locked`` qaytarır → 409). Aralıq hesabat da eyni k-qaydası ilədir və «Məlumat» vərəqində
«sorğu davam edir» qeydi daşıyır.
Hər xana formula-neytrallaşdırılır (``core.export_safety.sheet_append``), ixrac audit jurnalına yazılır.
"""

from __future__ import annotations

from dataclasses import replace

from django.contrib.auth.decorators import login_required
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from ..constants import TEXT_KINDS
from ..services.analytics_guard import count_bucket
from ..services.survey_access import can_download_full_report, can_view_survey_results
from ..services.survey_breakdown import (
    DIMENSIONS,
    REPORT_DIMENSIONS,
    attach_breakdowns,
    dimension_head,
    filter_fields,
    order_keys,
    parse_filters,
    unassigned_count,
)
from ..services.survey_report import average_pivots, participation_tables
from ..services.survey_report_full import distribution_sheet, full_report
from ..services.survey_results import is_finished, question_results, visible_results_state
from .results_export import xlsx_bytes
from .survey_export import _survey
from .xlsx_styled import styled_xlsx

CTX = "surveys.export"
MODES = ("summary", "detail", "full")
XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _dimension_title(dimension) -> str:
    return pgettext(CTX, "Paylanma — %(dim)s") % {"dim": dimension_head(dimension)}


def _filter_text(survey, filters) -> str:
    if not filters.active:
        return pgettext(CTX, "Filtr yoxdur (bütün cavablar)")
    parts = []
    for field in filter_fields(survey, filters):
        if field["value"]:
            label = next((opt["label"] for opt in field["options"] if opt["value"] == field["value"]), field["value"])
            parts.append(f"{field['label']}: {label}")
    return "; ".join(parts)


def _info_table(survey, results, filters, mode, interim=False, exact=False) -> dict:
    old = unassigned_count(survey)
    rows = [
        [pgettext(CTX, "Sorğu"), survey.title],
        [
            pgettext(CTX, "Vəziyyət"),
            (
                pgettext(CTX, "ARALIQ HESABAT — sorğu davam edir, rəqəmlər dəyişə bilər (bağlanma: %(day)s)")
                % {"day": survey.closes_on.strftime("%d.%m.%Y") if survey.closes_on else "—"}
                if interim
                else pgettext(CTX, "Yekun nəticə")
            ),
        ],
        [pgettext(CTX, "Hesabat"), pgettext(CTX, "Ətraflı") if mode == "detail" else pgettext(CTX, "Ümumi")],
        [pgettext(CTX, "Filtrlər"), _filter_text(survey, filters)],
        [pgettext(CTX, "Cavab sayı"), results["n"] if results["n"] is not None else results["n_label"]],
        [
            pgettext(CTX, "Bölgüsüz (köhnə) cavablar"),
            count_bucket(old) if survey.anonymous and not exact else old,
        ],
        [pgettext(CTX, "Tarix"), timezone.localtime().strftime("%d.%m.%Y %H:%M")],
    ]
    if survey.anonymous and exact:
        rows.append([pgettext(CTX, "Anonimlik həddi (k)"), results["k"]])
        rows.append(
            [
                pgettext(CTX, "Qeyd"),
                pgettext(CTX, "Dəqiq saylar və faizlər; k-dan az cavablı xana «<k» kimi gizlidir."),
            ]
        )
    elif survey.anonymous:
        rows.append([pgettext(CTX, "Anonimlik həddi (k)"), results["k"]])
        rows.append(
            [
                pgettext(CTX, "Qeyd"),
                pgettext(
                    CTX,
                    "Anonim sorğu: yalnız faizlər (5-ə yuvarlaq), saylar səbətlə; k-dan az cavablı xana «<k» kimi gizlidir.",
                ),
            ]
        )
    return {"title": pgettext(CTX, "Məlumat"), "header": [pgettext(CTX, "Sahə"), pgettext(CTX, "Dəyər")], "rows": rows}


def _hidden_message() -> list:
    return [[pgettext(CTX, "Cavab sayı k-həddindən azdır (və ya filtr kiçik qrup yaradır) — nəticələr gizlidir.")]]


def _matrix_rows(card, text, anonymous, answered) -> list:
    """Cədvəl sualı (sahib 2026-12-03): hər meyar ayrıca sətir — orta və «İstifadə etmirəm» payı."""
    rows = []
    for item in card.get("matrix") or []:
        label = f"{text} → {item['label']}"
        if item["hidden"]:
            rows.append([label, pgettext(CTX, "gizli (k-dan az cavab)")] + ([] if anonymous else [""]) + ["", answered])
            continue
        spread = ", ".join(f"{cell['score']}: {cell['pct']}%" for cell in item["cells"])
        if card.get("matrix_na") and item["na_pct"] is not None:
            spread += f"; {pgettext('surveys.respond', 'İstifadə etmirəm')}: {item['na_pct']}%"
        rows.append(
            [label, spread, ""]
            + ([] if anonymous else [item["scored"]])
            + [item["avg"] if item["avg"] is not None else "", answered]
        )
    return rows


def _result_table(results, anonymous) -> dict:
    header = [pgettext(CTX, "Sual"), pgettext(CTX, "Variant"), pgettext(CTX, "Faiz (%)")]
    header += [] if anonymous else [pgettext(CTX, "Say")]
    header += [pgettext(CTX, "Orta"), pgettext(CTX, "Cavab sayı")]
    rows = []
    for card in results["questions"]:
        text = card["question"].display_text
        answered = card["answered_label"] if anonymous else card["answered"]
        if card["hidden"]:
            rows.append([text, pgettext(CTX, "gizli (k-dan az cavab)")] + [""] * (len(header) - 3) + [answered])
            continue
        if card["kind"] in TEXT_KINDS:
            continue
        matrix = "matrix" in card
        for bucket in card["buckets"]:
            # Sahib 2026-12-17: cədvəl sualının ümumi sətirləri bütün meyarların QİYMƏTLƏRİDİR (say ≠ «Cavab sayı»).
            label = (
                pgettext(CTX, "Bütün meyarlar — %(label)s") % {"label": bucket["label"]} if matrix else bucket["label"]
            )
            row = [text, label, bucket["pct"]] + ([] if anonymous else [bucket["count"]])
            rows.append(row + [card.get("avg") if card.get("avg") is not None else "", answered])
        if matrix and card.get("matrix_total") is not None and not anonymous:
            total_label = pgettext(CTX, "Bütün meyarlar üzrə cəmi qiymət (%(n)s meyar)") % {
                "n": card["matrix_criteria"]
            }
            rows.append([text, total_label, "", card["matrix_total"], "", answered])
        if card.get("nps"):
            rows.append([text, "NPS", card["nps"]["score"]] + ([] if anonymous else [""]) + ["", answered])
        rows.extend(_matrix_rows(card, text, anonymous, answered))
    return {
        "title": pgettext(CTX, "Nəticələr"),
        "header": header,
        "rows": rows if not results["suppressed"] else _hidden_message(),
    }


def _text_table(results) -> dict:
    rows = [
        [card["question"].display_text, item["text"]]
        for card in results["questions"]
        if card["kind"] in TEXT_KINDS and not card["hidden"]
        for item in card["texts"]
    ]
    return {
        "title": pgettext(CTX, "Açıq cavablar"),
        "header": [pgettext(CTX, "Sual"), pgettext(CTX, "Cavab")],
        "rows": rows,
    }


def _detail_table(results, dimension) -> dict:
    key = f"by_{dimension}"
    groups: dict = {}
    for card in results["questions"]:
        for row in (card.get(key) or {}).get("rows", []):
            groups.setdefault(row["key"], row["label"])
    order = order_keys(dimension, list(groups), groups)
    header = [pgettext(CTX, "Sual"), pgettext(CTX, "Variant"), pgettext(CTX, "Ümumi")] + [groups[g] for g in order]
    rows = []
    for card in results["questions"]:
        table = card.get(key)
        if not table:
            continue
        text, by_key = card["question"].display_text, {row["key"]: row for row in table["rows"]}

        def cells(pick, by_key=by_key, table=table):
            values = []
            for group in order:
                row = by_key.get(group)
                values.append("" if row is None else (table["k_label"] if row["suppressed"] else pick(row)))
            return values

        for index, bucket in enumerate(card["buckets"]):
            rows.append([text, bucket["label"], bucket["pct"], *cells(lambda row, i=index: row["cells"][i]["pct"])])
        if table["has_avg"]:
            rows.append([text, pgettext(CTX, "Orta"), card["avg"], *cells(lambda row: row["avg"])])
        if table["has_nps"]:
            rows.append([text, "NPS", card["nps"]["score"], *cells(lambda row: row["nps"])])
        answered = card["answered_label"] if card["answered"] is None else card["answered"]
        rows.append([text, pgettext(CTX, "Cavab sayı"), answered, *cells(lambda row: row["n_label"])])
    return {"title": _dimension_title(dimension), "header": header, "rows": rows or _hidden_message()}


def _plain(sheet) -> dict:
    """Rəngli vərəq təsvirini (``survey_report_full``) sadə cədvələ çevirir (``xlsx_bytes`` üçün)."""
    block = sheet["blocks"][0]
    rows = [[cell.get("v") if isinstance(cell, dict) else cell for cell in row] for row in block["rows"]]
    return {"title": sheet["title"], "header": block["header"], "rows": rows, "max_width": 14, "header_height": 110}


def build_tables(survey, filters, mode, *, interim=False, exact=False) -> list:
    """``exact`` (sahib 2026-12-07, RİM rəhbəri / superadmin): dəqiq say və faiz, bütün açıq cavablar."""
    results = question_results(survey, filters=filters, exact=exact)
    tables = [_info_table(survey, results, filters, mode, interim, exact)]
    if mode == "detail":
        # ``sv_by`` verilməyibsə (ixtisas + kurs) — hesabatın bütün beş ölçüsü.
        if tuple(filters.by) == DIMENSIONS:
            filters = replace(filters, by=REPORT_DIMENSIONS)
        attach_breakdowns(survey, results, filters, exact=exact)
        if exact:  # hər qrup üçün «say» və «%» yan-yana
            tables.extend(_plain(distribution_sheet(results, dimension)) for dimension in filters.by)
        else:
            tables.extend(_detail_table(results, dimension) for dimension in filters.by)
        return tables
    tables.append(_result_table(results, survey.anonymous and not exact))
    if not results["suppressed"]:
        tables.append(_text_table(results))
    tables.extend(participation_tables(survey, exact=exact))
    tables.extend(average_pivots(survey, results, filters, exact=exact))
    return tables


def _audit(request, survey, mode, filters, rows, exact=False):
    from core.audit import log_action
    from core.constants import AuditAction

    log_action(
        AuditAction.EXPORT,
        user=request.user,
        organization=survey.organization,
        request=request,
        resource_type="surveys.survey_results",
        resource_id=str(survey.pk),
        resource_repr=f"XLSX · {mode}",
        reason=pgettext(CTX, "Sorğu nəticələrinin ixracı"),
        new_values={
            "mode": mode,
            "filters": filters.params(),
            "rows": rows,
            "anonymous": survey.anonymous,
            "exact": exact,
        },
    )


@never_cache
@login_required
@require_GET
def export_xlsx(request, survey_id):
    survey = _survey(request, survey_id)
    # Sahib 2026-12-05: ixrac ekranla eyni qaydadadır — yaradan, RİM rəhbəri, ayarlarda icazə verilən.
    if not can_view_survey_results(survey, request.user, request=request):
        return JsonResponse({"ok": False, "error": "forbidden"}, status=403)
    # «live» yalnız canlı nəticəni görənə qayıdır (RİM / superadmin) — aralıq hesabat; digərlərinə «locked» → 409.
    if visible_results_state(survey, request.user, request=request) not in ("ready", "live"):
        return JsonResponse({"ok": False, "error": "survey_open"}, status=409)
    interim = not is_finished(survey)
    mode = request.GET.get("mode") if request.GET.get("mode") in MODES else "summary"
    filters = parse_filters(request.GET)
    # Sahib 2026-12-07: dəqiq rəqəmlər; 2026-12-17 «3800+ deyil konkret» — ekranla eyni, icazəli HƏR baxıcıya
    # (yuxarıda ``can_view_survey_results`` yoxlanıb). «Tam hesabat» (bütün açıq cavablar) yalnız RİM / superadmin.
    exact = True
    if mode == "full":
        # Sahib 2026-12-18: RİM / superadmin + ``survey.report_full`` açarı verilən (nəticəni görən) şəxs.
        if not can_download_full_report(survey, request.user, request=request):
            return JsonResponse({"ok": False, "error": "forbidden"}, status=403)
        sheets = full_report(survey, filters, interim=interim)
        rows = sum(len(block["rows"]) for sheet in sheets for block in sheet["blocks"])
        payload = styled_xlsx(sheets)
    else:
        tables = build_tables(survey, filters, mode, interim=interim, exact=exact)
        rows = sum(len(t["rows"]) for t in tables)
        payload = xlsx_bytes(tables)
    _audit(request, survey, f"{mode}{'-interim' if interim else ''}", filters, rows, exact)
    response = HttpResponse(payload, content_type=XLSX_TYPE)
    stamp = timezone.localtime().strftime("%Y-%m-%d-%H%M") if interim else timezone.localdate().isoformat()
    kind = f"araliq-{mode}" if interim else mode
    response["Content-Disposition"] = f'attachment; filename="sorgu-{str(survey.pk)[:8]}-{kind}-{stamp}.xlsx"'
    response["X-Content-Type-Options"] = "nosniff"
    return response
