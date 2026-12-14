"""Ümumi sorğunun hesabat (XLSX) bölgüləri — sahib 2026-12-06.

«Statistik olaraq hansı ixtisasın kursu nələri cavab verib, hansı fakültənin; ixtisas, kurs olaraq da bölmək olsun,
az / eng olaraq da — hesabatda çıxaranda onlar da gəlsin.» Hər ölçü (fakültə, ixtisas, kurs, tədris bölməsi,
ixtisas × kurs) üçün iki cədvəl:

* **Orta bal** — sətir = qrup, sütun = sual (cədvəl sualında bölmə indeksi + hər meyar ayrıca), xana = orta bal;
* **İştirak** — hədəf / dolduran / faiz (qəbzdən; cavabın məzmunu oxunmur).

AÇIQLAMA NƏZARƏTİ ekrandakı bölgü ilə EYNİDİR (``survey_breakdown._table``): anonim sorğuda qrupun sual üzrə
cavabı ``< k`` olan xana «<k», qardaş qaydası (``finalize``) tək gizli xananın bərpasını bağlayır; cədvəl
sualının meyarı balla cavablanma sayı ``< k`` olanda gizlidir; saylar səbətlə, orta 0,1-ə yuvarlaq.
"""

from __future__ import annotations

from collections import Counter

from django.utils.translation import pgettext

from ..constants import MATRIX_NA, TEXT_KINDS, QuestionKind
from .analytics_guard import count_bucket
from .answers import matrix_rows
from .survey_breakdown import (
    REPORT_DIMENSIONS,
    SurveyFilters,
    _collect,
    _table,
    breakdown_labels,
    dimension_head,
    group_label,
    order_keys,
)
from .survey_participation import PARTICIPATION_DIMENSIONS, participation_breakdown
from .survey_results import participation

CTX = "surveys.export"
#: Orta bal vərəqlərinin sütun eni və başlıq hündürlüyü (``results_export.xlsx_bytes``).
PIVOT_WIDTH = 16
PIVOT_HEADER_HEIGHT = 120


def protected_label() -> str:
    """Qardaş qaydası ilə gizlənən (özü ``≥ k`` olan) qrupun xanası — «<k» deyil, çünki cavab az deyil."""
    return pgettext(CTX, "qorunur")


def protected_note() -> str:
    return pgettext(
        CTX,
        "«qorunur» — qrupda cavab çoxdur, amma kiçik qonşu qrupun (məs. «Əməkdaş») rəqəmi ümumi cəmdən "
        "çıxılıb tapılmasın deyə gizlədilib.",
    )


def _title(prefix, dimension) -> str:
    return f"{prefix} — {dimension_head(dimension)}"


def _avg(counter, anonymous):
    scored = sum(c for score, c in counter.items() if score != MATRIX_NA)
    if not scored:
        return None, 0
    total = sum(score * c for score, c in counter.items() if score != MATRIX_NA)
    return round(total / scored, 1 if anonymous else 2), scored


def _columns(cards) -> list:
    """``[(başlıq, card, meyar_açarı | None, "avg" | "nps")]``."""
    columns = []
    for card in cards:
        text = card["question"].display_text
        if card["kind"] == QuestionKind.MATRIX:
            columns.append((pgettext(CTX, "%(q)s — indeks") % {"q": text}, card, None, "avg"))
            columns.extend((item.get("label", ""), card, item["key"], "avg") for item in matrix_rows(card["question"]))
            continue
        columns.append((text, card, None, "avg"))
        if card.get("nps"):
            columns.append((f"{text} — NPS", card, None, "nps"))
    return columns


def _pivot(survey, dimension, cards, data, labels, k, exact=False) -> dict:
    anonymous = survey.anonymous
    rounded = anonymous and not exact
    tables, keys = {}, set()
    for card in cards:
        question = card["question"]
        rows_by_key = {key: entry for (dim, qid, key), entry in data.items() if dim == dimension and qid == question.pk}
        keys |= set(rows_by_key)
        table = _table(question, dimension, rows_by_key, labels, card, anonymous, k, exact)
        tables[question.pk] = ({row["key"]: row for row in table["rows"]}, rows_by_key)
    columns = _columns(cards)
    hidden = f"<{k}"
    rows = []
    for key in order_keys(dimension, list(keys), labels):
        n = max((tables[card["question"].pk][1].get(key, {"n": 0})["n"] for card in cards), default=0)
        if anonymous and n < k:
            count = hidden
        else:
            count = count_bucket(n) if rounded else n
        row = [group_label(dimension, key, labels), count]
        for _head, card, row_key, metric in columns:
            shown, raw = tables[card["question"].pk]
            cell = shown.get(str(key))
            if cell is None:
                row.append("")
            elif cell["suppressed"]:
                row.append(protected_label() if cell.get("secondary") else hidden)
            elif metric == "nps":
                row.append(cell["nps"] if cell["nps"] is not None else "")
            elif row_key is None:
                row.append(cell["avg"] if cell["avg"] is not None else "")
            else:
                value, scored = _avg(raw[key]["rows"].get(row_key, Counter()), rounded)
                row.append(hidden if anonymous and scored < k else ("" if value is None else value))
        rows.append(row)
    return {
        "title": _title(pgettext(CTX, "Orta bal"), dimension),
        "header": [dimension_head(dimension), pgettext(CTX, "Cavab sayı"), *[head for head, *_rest in columns]],
        "rows": rows,
        "max_width": PIVOT_WIDTH,
        "header_height": PIVOT_HEADER_HEIGHT,
    }


def average_pivots(survey, results, filters=None, dimensions=REPORT_DIMENSIONS, *, exact=False) -> list:
    """Hər ölçü üçün «Orta bal — …» cədvəli (nəticə gizlidirsə boş siyahı); ``filters`` — ekrandakı struktur
    süzgəci (``results`` də onunla hesablanıb)."""
    if results.get("suppressed"):
        return []
    cards = [
        card
        for card in results.get("questions", [])
        if not card["hidden"] and card["kind"] not in TEXT_KINDS and (card.get("avg") is not None or card.get("matrix"))
    ]
    if not cards:
        return []
    filters = filters if filters is not None else SurveyFilters()
    data = _collect(survey, filters, [card["question"] for card in cards], tuple(dimensions))
    labels = breakdown_labels(survey, data)
    return [_pivot(survey, dimension, cards, data, labels, results["k"], exact) for dimension in dimensions]


def _rate_table(title, head, rows) -> dict:
    return {
        "title": title,
        "header": [head, pgettext(CTX, "Hədəf"), pgettext(CTX, "Dolduran"), pgettext(CTX, "İştirak (%)")],
        "rows": [[row["label"], row["expected"], row["completed"], row["rate"]] for row in rows],
    }


def participation_tables(survey, *, exact=False) -> list:
    """«İştirak — …» cədvəlləri: fakültə (struktur vahidi), ixtisas, kurs, tədris bölməsi, ixtisas × kurs."""
    overall = participation(survey, exact=exact)
    tables = [
        _rate_table(
            _title(pgettext(CTX, "İştirak"), "faculty"),
            dimension_head("faculty"),
            [{**overall, "label": pgettext(CTX, "Cəmi")}, *overall["units"]],
        )
    ]
    data = participation_breakdown(survey, PARTICIPATION_DIMENSIONS, exact=exact)
    for dimension in PARTICIPATION_DIMENSIONS:
        tables.append(
            _rate_table(_title(pgettext(CTX, "İştirak"), dimension), dimension_head(dimension), data[dimension])
        )
    return tables
