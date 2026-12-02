"""Ümumi sorğu nəticələrinin struktur filtrləri və bölgüsü (sahib 2026-12-03).

«Keyfiyyətə nəzarət → Sorğu nəticələri»: nəticə fakültə / ixtisas / kurs / respondent növü üzrə
süzülür və hər sual üçün ixtisas və kurs üzrə bölgü cədvəli qurulur. Mənbə — cavabın struktur
snapshot-u (``SurveySubmission.respondent_kind/program/course_year/faculty``, bax
``survey_snapshot``). Snapshot-dan ƏVVƏLKİ cavablarda bu sahələr boşdur: onlar ümumi nəticədə
sayılır, filtr seçiləndə düşür, bölgüdə «Bölgüsüz» sətrindədir (UI qeydi: «N cavab bölgüsüz»).

AÇIQLAMA NƏZARƏTİ (anonim sorğu; ``analytics_guard`` qaydaları ilə eyni ruh):

* Filtrli görünüş: süzülmüş cavab sayı ``≥ k`` VƏ ümumi saydan fərqi 0 və ya ``≥ k``
  (``complement_ok``) — əks halda bütün nəticə gizli; sual səviyyəsində də eyni qayda
  (``survey_results.question_results(filters=…)``).
* Bölgü xanası (ixtisas / kurs sətri): sualın o qrupdakı cavab sayı ``< k`` → «<k»; qardaş
  qaydası (``finalize``) tək gizli xananın «cəm − görünənlər» ilə bərpasını bağlayır. Sətrin
  sayı səbətlə (``count_bucket``), faizlər 5-ə yuvarlaq.
* Canlı (davam edən) anonim sorğuda filtr / bölgü YOXDUR — çağıran yalnız ``ready`` vəziyyətdə
  işlədir. Bütün filtr × bölgü kombinasiyalarının tam qəfəsi yoxlanmır (``analytics_guard``-ın
  sənədləşdirdiyi qalıq risk); qrup / şəxs / vaxt saxlanmadığı üçün ən incə dilim ixtisas × kursdur.
"""

from __future__ import annotations

import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass
from urllib.parse import urlencode

from django.db.models import Count
from django.utils.translation import pgettext

from .. import registrar_bridge as bridge
from ..constants import CHOICE_KINDS, TEXT_KINDS, RespondentKind
from ..models import SurveySubmission, SurveySubmissionAnswer
from .analytics_guard import count_bucket, finalize
from .audience import unit_labels
from .survey_results import choice_card, number_card

CTX = "surveys.breakdown"
PARAMS = {"faculty_id": "sv_faculty", "program_id": "sv_program", "course_year": "sv_year", "kind": "sv_kind"}
STAFF_KEY = "staff"
NONE_KEY = "none"
DIMENSIONS = ("program", "course_year")


@dataclass(frozen=True)
class SurveyFilters:
    faculty_id: uuid.UUID | None = None
    program_id: uuid.UUID | None = None
    course_year: int | None = None
    kind: str = ""

    @property
    def active(self) -> bool:
        return any(getattr(self, field) for field in PARAMS)

    def lookup(self, prefix="") -> dict:
        """ORM süzgəci — ``prefix="submission__"`` cavab sətirləri üçün."""
        result = {}
        for field in ("faculty_id", "program_id", "course_year"):
            if getattr(self, field) is not None:
                result[f"{prefix}{field}"] = getattr(self, field)
        if self.kind:
            result[f"{prefix}respondent_kind"] = self.kind
        return result

    def params(self) -> dict:
        return {name: str(getattr(self, field)) for field, name in PARAMS.items() if getattr(self, field)}

    def querystring(self) -> str:
        return urlencode(self.params())


def _uuid(raw):
    try:
        return uuid.UUID(str(raw)) if raw else None
    except (TypeError, ValueError, AttributeError):
        return None


def parse_filters(params) -> SurveyFilters:
    """``?sv_faculty&sv_program&sv_year&sv_kind`` — yanlış dəyər səssizcə atılır."""
    params = params or {}
    try:
        year = int(params.get(PARAMS["course_year"]) or 0)
    except (TypeError, ValueError):
        year = 0
    kind = params.get(PARAMS["kind"]) or ""
    return SurveyFilters(
        faculty_id=_uuid(params.get(PARAMS["faculty_id"])),
        program_id=_uuid(params.get(PARAMS["program_id"])),
        course_year=year if 1 <= year <= 10 else None,
        kind=kind if kind in RespondentKind.values else "",
    )


# ── Etiketlər və filtr seçimləri ────────────────────────────────────────────


_ROMAN = ("I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X")


def year_label(year) -> str:
    """«II kurs» — fərdi plan ilə eyni yazılış (Roma rəqəmi)."""
    roman = _ROMAN[year - 1] if 1 <= int(year) <= len(_ROMAN) else str(year)
    return pgettext(CTX, "%(roman)s kurs") % {"roman": roman}


def special_label(key) -> str:
    if key == STAFF_KEY:
        return pgettext(CTX, "Əməkdaş")
    return pgettext(CTX, "Bölgüsüz")


def program_labels(organization_id, program_ids) -> dict:
    return bridge.program_display_labels(organization_id, program_ids)


def unassigned_count(survey) -> int:
    """Snapshot-suz (köhnə) cavabların sayı."""
    return SurveySubmission.objects.filter(survey=survey, respondent_kind="").count()


def _present(survey, field) -> list:
    return list(
        SurveySubmission.objects.filter(survey=survey)
        .exclude(**{f"{field}__isnull": True})
        .order_by()
        .values_list(field, flat=True)
        .distinct()
    )


def _select(name, label, value, options, *, searchable=False) -> dict:
    return {
        "kind": "select",
        "name": name,
        "label": label,
        "value": value,
        "searchable": searchable,
        "options": [{"value": "", "label": pgettext(CTX, "Hamısı")}, *options],
    }


def filter_fields(survey, filters) -> list:
    """Filtr paneli: yalnız cavablarda olan fakültə / ixtisas / kurs / növ dəyərləri (4 sorğu)."""
    org = survey.organization_id
    faculties = unit_labels(org, [str(pk) for pk in _present(survey, "faculty_id")])
    programs = program_labels(org, _present(survey, "program_id"))
    years = sorted(_present(survey, "course_year"))
    kinds = set(_present(survey, "respondent_kind")) - {""}
    kind_labels = dict(RespondentKind.choices)
    value = filters.params()
    return [
        _select(
            PARAMS["faculty_id"],
            pgettext(CTX, "Fakültə"),
            value.get(PARAMS["faculty_id"], ""),
            [{"value": pk, "label": name} for pk, name in sorted(faculties.items(), key=lambda item: item[1])],
        ),
        _select(
            PARAMS["program_id"],
            pgettext(CTX, "İxtisas"),
            value.get(PARAMS["program_id"], ""),
            [{"value": pk, "label": name} for pk, name in sorted(programs.items(), key=lambda item: item[1])],
            searchable=len(programs) > 8,
        ),
        _select(
            PARAMS["course_year"],
            pgettext(CTX, "Kurs"),
            value.get(PARAMS["course_year"], ""),
            [{"value": str(year), "label": year_label(year)} for year in years],
        ),
        _select(
            PARAMS["kind"],
            pgettext(CTX, "Respondent"),
            value.get(PARAMS["kind"], ""),
            [{"value": kind, "label": str(kind_labels[kind])} for kind in RespondentKind.values if kind in kinds],
        ),
    ]


# ── Sual × qrup bölgüsü ─────────────────────────────────────────────────────


def group_label(dimension, key, labels) -> str:
    if key in (STAFF_KEY, NONE_KEY):
        return special_label(key)
    if dimension == "course_year":
        return year_label(key)
    return labels.get(str(key)) or pgettext(CTX, "Naməlum ixtisas")


def group_key(dimension, kind, program_id, course_year):
    value = program_id if dimension == "program" else course_year
    if value is not None:
        return value
    return STAFF_KEY if kind == RespondentKind.STAFF else NONE_KEY


def _collect(survey, filters, questions):
    """``{(dimension, question_id, key): {"n", "numbers": Counter, "choices": Counter}}`` (3 sorğu)."""
    answers = SurveySubmissionAnswer.objects.filter(
        submission__survey=survey, question_id__in=[q.pk for q in questions], **filters.lookup("submission__")
    )
    fields = ("question_id", "submission__respondent_kind", "submission__program_id", "submission__course_year")
    data: dict = defaultdict(lambda: {"n": 0, "numbers": Counter(), "choices": Counter()})

    def keys(question_id, kind, program_id, year):
        return [(dim, question_id, group_key(dim, kind, program_id, year)) for dim in DIMENSIONS]

    for row in answers.values(*fields).annotate(c=Count("id")).values_list(*fields, "c"):
        for key in keys(*row[:4]):
            data[key]["n"] += row[4]
    for row in (
        answers.filter(number__isnull=False)
        .values(*fields, "number")
        .annotate(c=Count("id"))
        .values_list(*fields, "number", "c")
    ):
        for key in keys(*row[:4]):
            data[key]["numbers"][row[4]] += row[5]
    choice_ids = [q.pk for q in questions if q.kind in CHOICE_KINDS]
    for row in answers.filter(question_id__in=choice_ids).values_list(*fields, "choices"):
        for key in keys(*row[:4]):
            data[key]["choices"].update(row[4] or [])
    return data


def order_keys(dimension, keys, labels):
    def sort_key(key):
        if key == STAFF_KEY:
            return (1, "")
        if key == NONE_KEY:
            return (2, "")
        return (0, f"{int(key):03d}" if dimension == "course_year" else str(labels.get(str(key), "")).lower())

    return sorted(keys, key=sort_key)


def _row(question, label, entry, anonymous, k):
    n = entry["n"]
    if question.kind in CHOICE_KINDS:
        card = choice_card(question, entry["choices"], n, anonymous)
    else:
        card = number_card(question, entry["numbers"], n, anonymous)
    return {
        "label": label,
        "n": n,
        "n_label": count_bucket(n) if anonymous else n,
        "suppressed": anonymous and n < k,
        "cells": [{"pct": bucket["pct"], "count": bucket["count"]} for bucket in card["buckets"]],
        "avg": card.get("avg"),
        "nps": (card.get("nps") or {}).get("score"),
    }


def _table(question, dimension, rows_by_key, labels, overall, anonymous, k):
    keys = order_keys(dimension, list(rows_by_key), labels)
    rows = [
        {**_row(question, group_label(dimension, key, labels), rows_by_key[key], anonymous, k), "key": str(key)}
        for key in keys
    ]
    if anonymous:
        finalize(rows, k=k, total_n=sum(row["n"] for row in rows))
    for row in rows:
        if row["suppressed"]:
            row["cells"], row["nps"], row["n_label"] = [], None, f"<{k}"
    return {
        "dimension": dimension,
        "columns": [bucket["label"] for bucket in overall.get("buckets", [])],
        "has_avg": overall.get("avg") is not None,
        "has_nps": bool(overall.get("nps")),
        "rows": rows,
        "k_label": f"<{k}",
    }


def attach_breakdowns(survey, results, filters) -> bool:
    """Görünən hər rəqəmli/seçim sualının kartına ``by_program`` / ``by_course_year`` cədvəli əlavə edir.

    Yalnız tam (``ready``) nəticədə çağırılır; gizli və ya canlı nəticədə heç nə etmir.
    """
    if results.get("suppressed") or results.get("live"):
        return False
    cards = [card for card in results.get("questions", []) if not card["hidden"] and card["kind"] not in TEXT_KINDS]
    if not cards:
        return False
    k, anonymous = results["k"], survey.anonymous
    data = _collect(survey, filters, [card["question"] for card in cards])
    program_ids = {key for (dim, _q, key) in data if dim == "program" and key not in (STAFF_KEY, NONE_KEY)}
    labels = program_labels(survey.organization_id, program_ids)
    for card in cards:
        question = card["question"]
        for dimension in DIMENSIONS:
            rows_by_key = {
                key: entry for (dim, qid, key), entry in data.items() if dim == dimension and qid == question.pk
            }
            card[f"by_{dimension}"] = _table(question, dimension, rows_by_key, labels, card, anonymous, k)
    return True


def breakdown_context(survey, results, filters, *, section, base_url) -> dict:
    """Şablon konteksti: filtr paneli, «bölgüsüz» qeydi, kartlara bölgü cədvəlləri."""
    old = unassigned_count(survey)
    attach_breakdowns(survey, results, filters)
    return {
        "fields": filter_fields(survey, filters),
        "active": filters.active,
        "section": section,
        "base_url": base_url,
        "unassigned": old,
        "unassigned_label": count_bucket(old) if survey.anonymous else old,
        "filter_hidden": bool(filters.active and results.get("suppressed")),
    }
