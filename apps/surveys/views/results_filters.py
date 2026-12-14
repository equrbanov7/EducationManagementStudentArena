"""«Sorğu nəticələri» — URL parametrləri (``er_*``) ↔ ``ResultFilters`` və dövr seçimi.

Bütün filtrlər query string-dədir (paylaşıla bilən URL) və SERVERDƏ tətbiq olunur.
Ad fəzası ``er_`` — kabinetin başqa parametrləri (``section``, ``q``, ``page``) ilə
toqquşmasın deyə.

* ``er_period`` — boş: cavabı olan son kampaniya (sahib 2026-12-14); ``all``: bütün kampaniyalar; ``y:<il>``: tədris
  ilinin bütün kampaniyaları; ``<uuid>``: bir kampaniya.
* ``er_faculty`` · ``er_department`` · ``er_teacher`` · ``er_subject`` · ``er_group`` ·
  ``er_program`` · ``er_course_year`` · ``er_question`` · ``er_q`` (şərh mətnində axtarış).
* Vəziyyət (filtr deyil, ``filter_bar.js`` onlara toxunmur): ``er_tab``, ``er_sort``;
  kliyent tərəfli cədvəl vəziyyəti ``er_view`` / ``er_min`` / ``er_tq`` / ``er_page``.

Yanlış dəyər səssizcə atılır (``ResultFilters.from_params`` UUID/tam ədəd yoxlayır).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field, replace
from urllib.parse import urlencode

from django.utils.translation import pgettext

from .. import public
from ..public import ResultFilters
from ..services import analytics_guard as guard
from .results_labels import DEFAULT_SORT, SORT_KEYS, TAB_OVERVIEW, TABS

CTX = "surveys.results"

PREFIX = "er_"
PERIOD_PARAM = "er_period"
FILTER_PARAMS = ("faculty", "department", "teacher", "subject", "group", "program", "course_year", "question", "q")
STATE_PARAMS = ("tab", "sort", "view", "min", "tq", "page")


@dataclass(frozen=True)
class PeriodChoice:
    mode: str  # latest | all | year | campaign
    value: str  # URL dəyəri («son kampaniya» üçün boş)
    campaign_ids: tuple
    label: str
    is_open: bool = False
    previous_ids: tuple = ()
    previous_label: str = ""
    #: Davam edən kampaniya — nəticə YOX, yalnız iştirak (M-1).
    live: bool = False
    #: Seçilmiş dəstdə heç bir qəbz yoxdur (cavabsız kampaniya) — boş vəziyyət mətni fərqlidir.
    empty: bool = False


@dataclass(frozen=True)
class ResultsQuery:
    period: PeriodChoice
    filters: ResultFilters
    tab: str = TAB_OVERVIEW
    sort: str = DEFAULT_SORT
    params: dict = field(default_factory=dict)

    @property
    def question(self) -> str:
        return self.filters.question_code


def campaign_label(row) -> str:
    """«2026/2027 · Payız» — dövr adında il artıq varsa təkrarlanmır."""
    name, year = row.get("period_name") or "", row.get("academic_year") or ""
    return name if not year or year in name else f"{year} · {name}"


def _is_open(row) -> bool:
    return row.get("effective_status") == "open"


def _has_data(row) -> bool:
    """Kampaniyada ən azı bir qəbz var (``campaign_choices``); açar yoxdursa — var sayılır."""
    return row.get("has_responses", True) is not False


def _default_index(published):
    """Defolt dövr: cavabı olan ən yeni kampaniya (sahib 2026-12-14 — cavabsız kampaniya defolt olub
    bölməni «boş» göstərməsin); heç birində cavab yoxdursa ``None``."""
    return next((index for index, row in enumerate(published) if _has_data(row)), None)


def _option_label(row) -> str:
    label = campaign_label(row)
    if _is_open(row):
        return pgettext(CTX, "%(label)s — davam edir (canlı nəticə)") % {"label": label}
    if not _has_data(row):
        return pgettext(CTX, "%(label)s — cavab yoxdur") % {"label": label}
    return label


def _live_option_label(row) -> str:
    return pgettext(CTX, "%(label)s — davam edir (yalnız iştirak)") % {"label": campaign_label(row)}


def _sets(campaigns, live_access):
    """(nəticə dəsti, yalnız-iştirak dəsti). RİM rəhbəri (``live_access``) açıq kampaniyanın
    NƏTİCƏSİNİ də görür; digərləri üçün açıq kampaniya yalnız iştirakdır (M-1)."""
    results = guard.result_campaigns(campaigns, include_live=live_access)
    live = [row for row in guard.live_campaigns(campaigns) if row not in results]
    return results, live


def _all_label(rows) -> str:
    if any(_is_open(row) for row in rows):
        return pgettext(CTX, "Bütün dövrlər (davam edən daxil)")
    return pgettext(CTX, "Bütün bağlı dövrlər")


def period_options(campaigns, *, live_access=False) -> list:
    """Dövr select-i: son BAĞLI kampaniya (defolt), bütün bağlı dövrlər, tədris illəri,
    bağlı kampaniyalar və — ayrıca — davam edən kampaniyalar («yalnız iştirak»).

    ``live_access`` (yalnız RİM rəhbəri, sahib 2026-12-02): davam edən kampaniya da nəticə
    dəstidir — ən yeni kampaniya (açıqdırsa da) defoltdur, etiketində «davam edir (canlı nəticə)».
    """
    published, live = _sets(campaigns, live_access)
    options = []
    index = _default_index(published)
    if published and index is None and live:
        # Bağlı kampaniyaların heç birində cavab yoxdur — defolt davam edən kampaniyanın iştirakıdır.
        options.append({"value": "", "label": _live_option_label(live[0])})
        live = live[1:]
    if published:
        if index is not None:
            latest = published[index]
            if _is_open(latest):
                first = pgettext(CTX, "Davam edən kampaniya — %(label)s (canlı nəticə)") % {
                    "label": campaign_label(latest)
                }
            else:
                first = pgettext(CTX, "Son bağlı kampaniya — %(label)s") % {"label": campaign_label(latest)}
            options.append({"value": "", "label": first})
        if len(published) > 1:
            options.append({"value": "all", "label": _all_label(published)})
        years: dict = {}
        for row in published:
            years.setdefault(row.get("academic_year") or "", []).append(row)
        for year, rows in years.items():
            if year and len(rows) > 1:
                options.append({"value": f"y:{year}", "label": pgettext(CTX, "%(year)s — bütün il") % {"year": year}})
        options.extend({"value": str(row["id"]), "label": _option_label(row)} for row in published)
    for row in live:
        options.append({"value": str(row["id"]) if published else "", "label": _live_option_label(row)})
    return options


def _live_choice(row, value) -> PeriodChoice:
    return PeriodChoice(
        mode="live", value=value, campaign_ids=(row["id"],), label=campaign_label(row), is_open=True, live=True
    )


def _single(published, index, mode) -> PeriodChoice:
    row = published[index]
    later = published[index + 1 :]
    # Müqayisə üçün əvvəlki dövr — cavabı olan ən yaxın kampaniya (cavabsız dövrlə müqayisə mənasızdır).
    previous = next((item for item in later if _has_data(item)), later[0] if later else None)
    return PeriodChoice(
        mode=mode,
        value=str(row["id"]) if mode == "campaign" else "",
        campaign_ids=(row["id"],),
        label=campaign_label(row),
        is_open=_is_open(row),
        previous_ids=(previous["id"],) if previous else (),
        previous_label=campaign_label(previous) if previous else "",
        empty=not _has_data(row),
    )


def resolve_period(raw, campaigns, *, live_access=False) -> PeriodChoice:
    """``er_period`` → kampaniya dəsti (+ müqayisə üçün əvvəlki dəst).

    M-1: nəticə dəstinə YALNIZ bağlı kampaniyalar düşür; davam edən kampaniya seçiləndə
    (və ya hələ bağlı kampaniya yoxdursa) ``live=True`` — yalnız iştirak göstərilir.
    ``live_access`` (RİM rəhbəri): açıq kampaniya da nəticə dəstinə düşür (``is_open=True``).

    Sahib 2026-12-14: boş ``er_period`` cavabı olan ən yeni kampaniyanı seçir; heç birində cavab yoxdursa
    davam edən kampaniyanın iştirakı, o da yoxdursa boş dəst (``no_campaign`` — bitmiş sorğulara yönəldir).
    Cavabsız kampaniya yalnız açıq seçiləndə göstərilir (``empty=True``).
    """
    raw = str(raw or "").strip()
    published, live = _sets(campaigns, live_access)
    if not published:
        if live:
            return _live_choice(live[0], "")
        return PeriodChoice(mode="latest", value="", campaign_ids=(), label="")
    if raw == "all" and len(published) > 1:
        return PeriodChoice(
            mode="all",
            value="all",
            campaign_ids=tuple(row["id"] for row in published),
            label=_all_label(published),
            is_open=any(_is_open(row) for row in published),
            empty=not any(_has_data(row) for row in published),
        )
    if raw.startswith("y:"):
        year = raw[2:]
        rows = [row for row in published if row.get("academic_year") == year]
        if len(rows) > 1:
            older = [row.get("academic_year") for row in published[published.index(rows[-1]) + 1 :]]
            previous_year = next((value for value in older if value and value != year), None)
            previous = [row for row in published if previous_year and row.get("academic_year") == previous_year]
            return PeriodChoice(
                mode="year",
                value=raw,
                campaign_ids=tuple(row["id"] for row in rows),
                label=pgettext(CTX, "%(year)s — bütün il") % {"year": year},
                is_open=any(_is_open(row) for row in rows),
                previous_ids=tuple(row["id"] for row in previous),
                previous_label=previous_year or "",
                empty=not any(_has_data(row) for row in rows),
            )
    try:
        wanted = uuid.UUID(raw) if raw and not raw.startswith("y:") else None
    except ValueError:
        wanted = None
    if wanted is not None:
        found = next((index for index, row in enumerate(published) if row["id"] == wanted), None)
        if found is not None:
            return _single(published, found, "campaign")
        running = next((row for row in live if row["id"] == wanted), None)
        if running is not None:
            return _live_choice(running, str(running["id"]))
    index = _default_index(published)
    if index is not None:
        return _single(published, index, "latest")
    if live:
        return _live_choice(live[0], "")
    return PeriodChoice(mode="latest", value="", campaign_ids=(), label="", empty=True)


def raw_params(params) -> dict:
    """Request GET-dən yalnız ``er_*`` açarları (boş olmayan, qısaldılmış)."""
    result = {}
    for name in ("period", *FILTER_PARAMS, *STATE_PARAMS):
        value = str(params.get(PREFIX + name) or "").strip()[:120]
        if value:
            result[name] = value
    return result


def parse_query(params, campaigns, *, live_access=False) -> ResultsQuery:
    raw = raw_params(params)
    period = resolve_period(raw.get("period"), campaigns, live_access=live_access)
    filters = ResultFilters.from_params({name: raw.get(name, "") for name in FILTER_PARAMS})
    filters = replace(filters, campaign_ids=period.campaign_ids)
    tab = raw.get("tab") if raw.get("tab") in TABS else TAB_OVERVIEW
    sort = raw.get("sort", DEFAULT_SORT)
    if sort.lstrip("-") not in SORT_KEYS:
        sort = DEFAULT_SORT
    return ResultsQuery(period=period, filters=filters, tab=tab, sort=sort, params=raw)


@dataclass(frozen=True)
class Resolved:
    """Bir sorğunun həll olunmuş vəziyyəti: əhatə, kampaniyalar, URL, TƏTBİQ olunan filtrlər."""

    organization: object
    scope: object
    campaigns: list
    query: ResultsQuery
    filters: ResultFilters
    choices: dict | None = None
    teacher_name: str = ""
    #: RİM rəhbəri — davam edən kampaniyanın nəticəsini görür (``access.can_view_live_results``).
    live_access: bool = False

    @property
    def campaign_ids(self) -> list:
        return list(self.query.period.campaign_ids)

    @property
    def live(self) -> bool:
        return self.query.period.live

    @property
    def family(self) -> tuple:
        """Seçilə bilən bağlı dövr dəstləri — iç-içə dəstlər qaydası üçün (``analytics_guard``)."""
        return guard.campaign_family(self.campaigns, include_live=self.live_access)


def resolve(request, *, with_choices=False):
    """İcazə (FAIL-CLOSED) + ``er_*`` parametrləri → ``Resolved`` və ya ``None`` (əhatə yoxdur).

    Əhatədə cavabı olmayan müəllim filtri atılır; ``with_choices`` ilə kaskadlı filtr
    seçimləri hesablanır və uyğunsuz seçimlər ``effective`` filtrlərdən çıxarılır.
    """
    organization = getattr(request, "organization", None)
    user = getattr(request, "user", None)
    if organization is None or user is None:
        return None
    scope = public.results_scope(user, organization, request=request)
    if not scope.has_structure_access:
        return None
    campaigns = public.campaign_choices(organization)
    # Audit 2026-09-28 SV-2/SV-3: effektiv bağlı kampaniyanın ilk dərci (bufer köçürülür, dəst donur).
    public.publish_due(campaigns)
    live_access = public.can_view_live_results(user, organization, request=request)
    query = parse_query(request.GET, campaigns, live_access=live_access)
    filters = query.filters
    campaign_ids = list(query.period.campaign_ids)
    teacher_name = ""
    results = bool(campaign_ids) and not query.period.live
    if results and filters.teacher_id is not None:
        teacher_name = public.teacher_label(organization, scope, filters, campaign_ids, filters.teacher_id)
        if not teacher_name:
            filters = replace(filters, teacher_id=None)
    choices = None
    if results and with_choices:
        choices = public.filter_choices(organization, scope, filters, campaign_ids)
        filters = choices["effective"]
    return Resolved(organization, scope, campaigns, query, filters, choices, teacher_name, live_access)


def effective_params(query, filters=None) -> dict:
    """Serverin HƏQİQƏTƏN tətbiq etdiyi filtrlər — ``er_*`` açarları ilə (boşlar atılır)."""
    filters = filters or query.filters
    values = {
        "period": query.period.value,
        "faculty": filters.faculty_id,
        "department": filters.department_id,
        "teacher": filters.teacher_id,
        "subject": filters.subject_id,
        "group": filters.group_id,
        "program": filters.program_id,
        "course_year": filters.course_year,
        "question": filters.question_code,
        "q": filters.text_query,
    }
    return {PREFIX + key: str(value) for key, value in values.items() if value not in (None, "")}


def query_string(query, filters=None, *, state=True, **overrides) -> str:
    """Link üçün ``er_*`` query string-i; ``state=False`` — tab/sıralama daxil deyil."""
    params = effective_params(query, filters)
    if state:
        if query.tab != TAB_OVERVIEW:
            params[PREFIX + "tab"] = query.tab
        if query.sort != DEFAULT_SORT:
            params[PREFIX + "sort"] = query.sort
    for key, value in overrides.items():
        name = PREFIX + key
        if value in (None, ""):
            params.pop(name, None)
        else:
            params[name] = str(value)
    return urlencode(params)
