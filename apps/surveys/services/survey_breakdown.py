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
from .anonymity import groups_hidden
from .audience import unit_labels
from .audience_scope import LANGUAGES, group_language, language_label
from .survey_results import choice_card, number_card

CTX = "surveys.breakdown"
PARAMS = {
    "faculty_id": "sv_faculty",
    "program_id": "sv_program",
    "course_year": "sv_year",
    "group_id": "sv_group",
    "language": "sv_lang",
    "kind": "sv_kind",
}
#: Sahib 2026-12-03: «hər cür statistikanı seçmək» — bölgü ölçüsü seçilir (``?sv_by=``); boş — ixtisas + kurs.
BY_PARAM = "sv_by"
STAFF_KEY = "staff"
NONE_KEY = "none"
DIMENSIONS = ("program", "course_year")
#: Sahib 2026-12-06: «hansı ixtisasın kursu … az / eng olaraq da» — tədris bölməsi (qrupun dili) və ixtisas × kurs.
ALL_DIMENSIONS = ("faculty", "program", "course_year", "language", "program_course", "group")


def visible_dimensions(hide_groups: bool) -> tuple:
    """«Sistem tənzimləmələri» qrupları gizlədirsə «group» bölgüsü seçilə bilməz (sahib 2026-12-11)."""
    return tuple(dim for dim in ALL_DIMENSIONS if not (hide_groups and dim == "group"))


#: Hesabatın (XLSX) bölgü vərəqləri.
REPORT_DIMENSIONS = ("faculty", "program", "course_year", "language", "program_course")
_DIM_FIELD = {"faculty": "faculty_id", "program": "program_id", "course_year": "course_year", "group": "group_id"}


@dataclass(frozen=True)
class SurveyFilters:
    faculty_id: uuid.UUID | None = None
    program_id: uuid.UUID | None = None
    course_year: int | None = None
    group_id: uuid.UUID | None = None
    language: str = ""
    kind: str = ""
    by: tuple = DIMENSIONS

    @property
    def active(self) -> bool:
        return any(getattr(self, field) for field in PARAMS)

    def lookup(self, prefix="", survey=None) -> dict:
        """ORM süzgəci — ``prefix="submission__"`` cavab sətirləri üçün.

        Tədris bölməsi (sahib 2026-12-07) cavabda saxlanmır — qrupun dilindən gəlir: cavablardakı həmin
        bölmənin qrupları ilə süzülür (``survey`` lazımdır; yoxdursa bölmə süzgəci heç nə qaytarmır)."""
        result = {}
        for field in ("faculty_id", "program_id", "course_year", "group_id"):
            if getattr(self, field) is not None:
                result[f"{prefix}{field}"] = getattr(self, field)
        if self.language:
            languages = _group_languages(survey, ("language",)) if survey is not None else {}
            result[f"{prefix}group_id__in"] = [pk for pk, code in languages.items() if code == self.language]
        if self.kind:
            result[f"{prefix}respondent_kind"] = self.kind
        return result

    def params(self) -> dict:
        result = {name: str(getattr(self, field)) for field, name in PARAMS.items() if getattr(self, field)}
        if tuple(self.by) != DIMENSIONS and len(self.by) == 1:
            result[BY_PARAM] = self.by[0]
        return result

    def querystring(self) -> str:
        return urlencode(self.params())


def _uuid(raw):
    try:
        return uuid.UUID(str(raw)) if raw else None
    except (TypeError, ValueError, AttributeError):
        return None


def parse_filters(params) -> SurveyFilters:
    """``?sv_faculty&sv_program&sv_year&sv_group&sv_lang&sv_kind&sv_by`` — yanlış dəyər səssizcə atılır."""
    hide_groups = groups_hidden()
    params = params or {}
    try:
        year = int(params.get(PARAMS["course_year"]) or 0)
    except (TypeError, ValueError):
        year = 0
    kind = params.get(PARAMS["kind"]) or ""
    language = params.get(PARAMS["language"]) or ""
    by = params.get(BY_PARAM) or ""
    return SurveyFilters(
        faculty_id=_uuid(params.get(PARAMS["faculty_id"])),
        program_id=_uuid(params.get(PARAMS["program_id"])),
        course_year=year if 1 <= year <= 10 else None,
        group_id=None if hide_groups else _uuid(params.get(PARAMS["group_id"])),
        language=language if language in LANGUAGES else "",
        kind=kind if kind in RespondentKind.values else "",
        by=(by,) if by in visible_dimensions(hide_groups) else DIMENSIONS,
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


def dimension_title(dimension) -> str:
    return {
        "faculty": pgettext(CTX, "Fakültə üzrə bölgü"),
        "program": pgettext(CTX, "İxtisas üzrə bölgü"),
        "course_year": pgettext(CTX, "Kurs üzrə bölgü"),
        "language": pgettext(CTX, "Tədris bölməsi üzrə bölgü"),
        "program_course": pgettext(CTX, "İxtisas və kurs üzrə bölgü"),
        "group": pgettext(CTX, "Qrup üzrə bölgü"),
    }.get(dimension, "")


def dimension_head(dimension) -> str:
    return {
        "faculty": pgettext(CTX, "Fakültə"),
        "program": pgettext(CTX, "İxtisas"),
        "course_year": pgettext(CTX, "Kurs"),
        "language": pgettext(CTX, "Tədris bölməsi"),
        "program_course": pgettext(CTX, "İxtisas və kurs"),
        "group": pgettext(CTX, "Qrup"),
    }.get(dimension, "")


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
    """Filtr paneli: yalnız cavablarda olan fakültə / ixtisas / kurs / qrup / bölmə / növ dəyərləri (5 sorğu).

    Sonuncu sahə «Bölgü» seçimidir (``"role": "by"``) — panel onu ayrıca blokda göstərir."""
    org = survey.organization_id
    faculties = unit_labels(org, [str(pk) for pk in _present(survey, "faculty_id")])
    programs = program_labels(org, _present(survey, "program_id"))
    hide_groups = groups_hidden()  # sahib 2026-12-11: anonimlik — qrup filtri / bölgüsü yox
    groups = {} if hide_groups else unit_labels(org, [str(pk) for pk in _present(survey, "group_id")])
    languages = set(_group_languages(survey, ("language",)).values())
    years = sorted(_present(survey, "course_year"))
    kinds = set(_present(survey, "respondent_kind")) - {""}
    kind_labels = dict(RespondentKind.choices)
    value = filters.params()

    def by_name(items):
        return [{"value": pk, "label": name} for pk, name in sorted(items.items(), key=lambda item: item[1])]

    return [
        _select(
            PARAMS["faculty_id"], pgettext(CTX, "Fakültə"), value.get(PARAMS["faculty_id"], ""), by_name(faculties)
        ),
        _select(
            PARAMS["program_id"],
            pgettext(CTX, "İxtisas"),
            value.get(PARAMS["program_id"], ""),
            by_name(programs),
            searchable=len(programs) > 8,
        ),
        _select(
            PARAMS["course_year"],
            pgettext(CTX, "Kurs"),
            value.get(PARAMS["course_year"], ""),
            [{"value": str(year), "label": year_label(year)} for year in years],
        ),
        _select(
            PARAMS["language"],
            pgettext(CTX, "Tədris bölməsi"),
            value.get(PARAMS["language"], ""),
            [
                {"value": code, "label": language_label(code)}
                for code in LANGUAGES
                if code in languages or code == filters.language
            ],
        ),
        *(
            []
            if hide_groups
            else [
                _select(
                    PARAMS["group_id"],
                    pgettext(CTX, "Qrup"),
                    value.get(PARAMS["group_id"], ""),
                    by_name(groups),
                    searchable=len(groups) > 8,
                )
            ]
        ),
        _select(
            PARAMS["kind"],
            pgettext(CTX, "Respondent"),
            value.get(PARAMS["kind"], ""),
            [{"value": kind, "label": str(kind_labels[kind])} for kind in RespondentKind.values if kind in kinds],
        ),
        {
            **_select(BY_PARAM, pgettext(CTX, "Bölgü"), value.get(BY_PARAM, ""), []),
            "role": "by",
            "options": [
                {"value": "", "label": pgettext(CTX, "İxtisas + kurs")},
                *[{"value": dim, "label": dimension_head(dim)} for dim in visible_dimensions(groups_hidden())],
            ],
        },
    ]


def _chips(fields) -> list:
    """Seçilmiş filtrlər — paneldə «Seçilib:» nişanları (``Bölgü`` daxil deyil)."""
    chips = []
    for field in fields:
        if field["value"]:
            label = next((opt["label"] for opt in field["options"] if opt["value"] == field["value"]), field["value"])
            chips.append({"label": field["label"], "value": label})
    return chips


# ── Sual × qrup bölgüsü ─────────────────────────────────────────────────────


def group_label(dimension, key, labels) -> str:
    if key in (STAFF_KEY, NONE_KEY):
        return special_label(key)
    if dimension == "course_year":
        return year_label(key)
    if dimension == "language":
        return language_label(key)
    if dimension == "program_course":
        program, year = split_program_course(key)
        return f"{labels.get(program) or pgettext(CTX, 'Naməlum ixtisas')} · {year_label(year)}"
    unknown = {
        "faculty": pgettext(CTX, "Naməlum fakültə"),
        "group": pgettext(CTX, "Naməlum qrup"),
    }.get(dimension, pgettext(CTX, "Naməlum ixtisas"))
    return labels.get(str(key)) or unknown


def program_course_key(program_id, course_year):
    return f"{program_id}|{course_year}" if program_id is not None and course_year is not None else None


def split_program_course(key):
    program, _sep, year = str(key).partition("|")
    return program, int(year) if year.isdigit() else 0


def group_key(dimension, kind, values):
    """``values`` — ``{"faculty_id", "program_id", "course_year", "group_id", "language"}`` snapshot dəyərləri
    (``language`` — cavabın qrupunun tədris bölməsi, :func:`_group_languages`)."""
    if dimension == "language":
        value = values.get("language") or None
    elif dimension == "program_course":
        value = program_course_key(values.get("program_id"), values.get("course_year"))
    else:
        value = values.get(_DIM_FIELD[dimension])
    if value is not None:
        return value
    return STAFF_KEY if kind == RespondentKind.STAFF else NONE_KEY


_SNAP = ("submission__faculty_id", "submission__program_id", "submission__course_year", "submission__group_id")


def _group_languages(survey, dimensions) -> dict:
    """``{group_id: dil}`` — cavablardakı qrupların tədris bölməsi (yalnız ``language`` ölçüsündə, 2 sorğu)."""
    if "language" not in dimensions:
        return {}
    from django.apps import apps as django_apps

    OrgUnit = django_apps.get_model("organizations", "OrgUnit")
    return {
        pk: group_language(settings, name)
        for pk, settings, name in OrgUnit.objects.filter(pk__in=_present(survey, "group_id")).values_list(
            "pk", "settings", "name"
        )
    }


def _collect(survey, filters, questions, dimensions=DIMENSIONS):
    """``{(dimension, question_id, key): {"n", "numbers": Counter, "choices": Counter, "rows": {row: Counter}}}``
    (3–6 sorğu).

    Cədvəl sualı (sahib 2026-12-03): bütün meyarların balları ``numbers``-ə birlikdə düşür (indeks); hər meyarın
    balları ayrıca ``rows``-dadır (hesabatın orta bal vərəqləri, sahib 2026-12-06)."""
    from ..constants import MATRIX_NA, QuestionKind
    from .answers import decode_matrix

    answers = SurveySubmissionAnswer.objects.filter(
        submission__survey=survey,
        question_id__in=[q.pk for q in questions],
        **filters.lookup("submission__", survey),
    )
    fields = ("question_id", "submission__respondent_kind", *_SNAP)
    width = len(fields)
    data: dict = defaultdict(lambda: {"n": 0, "numbers": Counter(), "choices": Counter(), "rows": defaultdict(Counter)})
    languages = _group_languages(survey, dimensions)

    def keys(row):
        question_id, kind = row[0], row[1]
        values = dict(zip(("faculty_id", "program_id", "course_year", "group_id"), row[2:width], strict=True))
        values["language"] = languages.get(values["group_id"])
        return [(dim, question_id, group_key(dim, kind, values)) for dim in dimensions]

    for row in answers.values(*fields).annotate(c=Count("id")).values_list(*fields, "c"):
        for key in keys(row):
            data[key]["n"] += row[width]
    for row in (
        answers.filter(number__isnull=False)
        .values(*fields, "number")
        .annotate(c=Count("id"))
        .values_list(*fields, "number", "c")
    ):
        for key in keys(row):
            data[key]["numbers"][row[width]] += row[width + 1]
    choice_ids = [q.pk for q in questions if q.kind in CHOICE_KINDS]
    for row in answers.filter(question_id__in=choice_ids).values_list(*fields, "choices"):
        for key in keys(row):
            data[key]["choices"].update(row[width] or [])
    matrix_ids = [q.pk for q in questions if q.kind == QuestionKind.MATRIX]
    if matrix_ids:
        for row in answers.filter(question_id__in=matrix_ids).values_list(*fields, "choices"):
            decoded = decode_matrix(row[width])
            scores = Counter(value for value in decoded.values() if value != MATRIX_NA)
            for key in keys(row):
                data[key]["numbers"].update(scores)
                for row_key, value in decoded.items():
                    data[key]["rows"][row_key][value] += 1
    return data


def order_keys(dimension, keys, labels):
    def sort_key(key):
        if key == STAFF_KEY:
            return (1, "")
        if key == NONE_KEY:
            return (2, "")
        if dimension == "course_year":
            return (0, f"{int(key):03d}")
        if dimension == "language":
            return (0, f"{LANGUAGES.index(key) if key in LANGUAGES else 9}{key}")
        if dimension == "program_course":
            program, year = split_program_course(key)
            return (0, f"{str(labels.get(program) or labels.get(str(key), '')).lower()}|{year:03d}")
        return (0, str(labels.get(str(key), "")).lower())

    return sorted(keys, key=sort_key)


def _row(question, label, entry, anonymous, k, exact=False):
    n = entry["n"]
    rounded = anonymous and not exact
    if question.kind in CHOICE_KINDS:
        card = choice_card(question, entry["choices"], n, rounded)
    else:
        card = number_card(question, entry["numbers"], n, rounded)
    return {
        "label": label,
        "n": n,
        "n_label": count_bucket(n) if rounded else n,
        "suppressed": anonymous and n < k,
        "cells": [{"pct": bucket["pct"], "count": bucket["count"]} for bucket in card["buckets"]],
        "avg": card.get("avg"),
        "nps": (card.get("nps") or {}).get("score"),
    }


def _table(question, dimension, rows_by_key, labels, overall, anonymous, k, exact=False):
    """``exact`` (RİM hesabatı, 2026-12-07): dəqiq say / faiz; ``< k`` və qardaş qaydası ilə gizlətmə qalır."""
    keys = order_keys(dimension, list(rows_by_key), labels)
    rows = [
        {
            **_row(question, group_label(dimension, key, labels), rows_by_key[key], anonymous, k, exact),
            "key": str(key),
        }
        for key in keys
    ]
    if anonymous:
        finalize(rows, k=k, total_n=sum(row["n"] for row in rows))
    for row in rows:
        if row["suppressed"]:
            row["cells"], row["nps"], row["n_label"] = [], None, f"<{k}"
    return {
        "dimension": dimension,
        "title": dimension_title(dimension),
        "head": dimension_head(dimension),
        "columns": [bucket["label"] for bucket in overall.get("buckets", [])],
        "has_avg": overall.get("avg") is not None,
        "has_nps": bool(overall.get("nps")),
        "rows": rows,
        "k_label": f"<{k}",
    }


def breakdown_labels(survey, data) -> dict:
    """``_collect`` açarlarının etiketləri: ixtisas (ixtisas × kurs daxil), fakültə və qrup adları (≤ 2 sorğu)."""

    def ids(dimension):
        return {str(key) for (dim, _q, key) in data if dim == dimension and key not in (STAFF_KEY, NONE_KEY)}

    labels = {}
    programs = ids("program") | {split_program_course(key)[0] for key in ids("program_course")}
    if programs:
        labels.update(program_labels(survey.organization_id, programs))
    units = ids("faculty") | ids("group")
    if units:
        labels.update(unit_labels(survey.organization_id, list(units)))
    return labels


def attach_breakdowns(survey, results, filters, *, exact=False) -> bool:
    """Görünən hər rəqəmli/seçim sualının kartına ``by_program`` / ``by_course_year`` cədvəli əlavə edir.

    Yalnız tam (``ready``) nəticədə çağırılır; gizli və ya canlı nəticədə heç nə etmir.
    """
    if results.get("suppressed") or results.get("live"):
        return False
    cards = [card for card in results.get("questions", []) if not card["hidden"] and card["kind"] not in TEXT_KINDS]
    if not cards:
        return False
    k, anonymous = results["k"], survey.anonymous
    dimensions = tuple(filters.by) or DIMENSIONS
    data = _collect(survey, filters, [card["question"] for card in cards], dimensions)

    labels = breakdown_labels(survey, data)
    for card in cards:
        question = card["question"]
        card["breakdowns"] = []
        for dimension in dimensions:
            rows_by_key = {
                key: entry for (dim, qid, key), entry in data.items() if dim == dimension and qid == question.pk
            }
            table = _table(question, dimension, rows_by_key, labels, card, anonymous, k, exact)
            card[f"by_{dimension}"] = table
            card["breakdowns"].append(table)
    return True


def breakdown_context(survey, results, filters, *, section, base_url, exact=False) -> dict:
    """Şablon konteksti: filtr paneli (filtrlər + «Bölgü» ayrıca), seçilmiş nişanlar, «bölgüsüz» qeydi,
    kartlara bölgü cədvəlləri. ``exact`` — RİM rəhbəri: bölgüdə dəqiq say (k-gizlətmə qalır)."""
    old = unassigned_count(survey)
    attach_breakdowns(survey, results, filters, exact=exact)
    fields = filter_fields(survey, filters)
    filters_only = [field for field in fields if field.get("role") != "by"]
    by_field = next((field for field in fields if field.get("role") == "by"), None)
    return {
        "by": tuple(filters.by),
        "by_title": dimension_head(filters.by[0]) if len(filters.by) == 1 else pgettext(CTX, "İxtisas + kurs"),
        "fields": filters_only,
        "by_field": by_field,
        "chips": _chips(filters_only),
        "active": filters.active,
        "section": section,
        "base_url": base_url,
        "unassigned": old,
        "unassigned_label": old if exact or not survey.anonymous else count_bucket(old),
        "filter_hidden": bool(filters.active and results.get("suppressed")),
    }
