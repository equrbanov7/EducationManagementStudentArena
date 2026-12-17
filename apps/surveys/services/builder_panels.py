"""Sorğu qurucusu (2026-09-30) — kabinet bölmələrinin kontekstləri (``survey_cabinet`` tag-ları).

* ``surveys-builder`` (``survey.manage``): siyahı (filtr, kartlar, yeni sorğu forması) və
  ``?survey=<id>`` ilə redaktor — «Ayarlar», «Suallar», «Nəticələr» tab-ları (``&tab=``).
  Sahib 2026-12-05: ümumi sorğu yalnız yaradana, RİM rəhbərinə və ayarlarda seçilənlərə görünür
  (``survey_access.can_see_in_builder``); seçilən (icazəli) baxıcı yalnız «Nəticələr»i oxuyur —
  ayar / sual / əməliyyat yoxdur (``can_manage_survey``). Qalan idarəçi sorğunu siyahıda belə görmür.
* ``surveys-inbox`` (hər üzv): gözləyən / tamamlanmış / bağlı sorğular.

İcazə FAIL-CLOSED yenidən yoxlanılır; GET-də yalnız özünü bərpa edən yazılar (sarğısız dəstlərin
qəbulu, vaxtı çatmış bildirişlər) olur və view-as altında onlar da yoxdur.
"""

from __future__ import annotations

import uuid

from django.db.models import Count
from django.urls import reverse
from django.utils import timezone

from .. import registrar_bridge as bridge
from ..constants import (
    MAX_DEFER_DAYS,
    MIN_GROUP_SIZE_CEIL,
    MIN_GROUP_SIZE_FLOOR,
    Audience,
    GatePolicy,
    QuestionKind,
    Section,
    SurveyKind,
    SurveyStatus,
)
from ..models import Survey, SurveyCampaign
from .access import can_manage_campaigns, can_view_live_results
from .analytics_guard import count_bucket
from .audience import normalize_filter, unit_choices
from .questions import allowed_kinds, is_locked
from .survey_access import (
    can_download_full_report,
    can_edit_viewers,
    can_manage_survey,
    can_see_in_builder,
    is_full_viewer,
    is_granted_viewer,
    is_rim,
    may_view_any,
    normalize_viewers,
    person_label,
    viewable_surveys,
    viewer_count,
    viewer_people,
    viewer_unit_choices,
)
from .survey_breakdown import breakdown_context, dimension_head, parse_filters
from .survey_builder import GENERIC_SURVEY_KINDS, default_close_date
from .survey_i18n import page_rows, question_rows
from .survey_i18n import settings_rows as language_settings_rows
from .survey_i18n import survey_languages
from .survey_identity import daily_participation, owner_panel
from .survey_participation import participation_breakdown
from .survey_results import likert_labels, participation, question_results, respondents, visible_results_state
from .survey_seal import is_identity_owner

STATUS_FILTERS = ("active", "draft", "published", "closed", "archived", "all")
TABS = ("settings", "questions", "results", "actions")


def _request_org(context):
    request = context.get("request")
    return request, getattr(request, "organization", None)


def _kind_label(kind) -> str:
    return str(dict(SurveyKind.choices).get(kind, kind))


def _choices(enum_cls, values=None):
    labels = dict(enum_cls.choices)
    return [{"value": value, "label": str(labels[value])} for value in (values or labels)]


# ── Siyahı ──────────────────────────────────────────────────────────────────


def _list_context(request, organization, status_filter) -> dict:
    from .survey_notify import notify_due
    from .templates import adopt_templates

    if not getattr(request, "is_view_as", False):
        adopt_templates(organization)
        notify_due(organization)
    today = timezone.localdate()
    queryset = Survey.objects.filter(organization=organization).select_related("template")
    if status_filter == "active":
        queryset = queryset.exclude(status=SurveyStatus.ARCHIVED)
    elif status_filter != "all":
        queryset = queryset.filter(status=status_filter)
    surveys = _visible_surveys(request, queryset.annotate(done=Count("participations")).order_by("-created_at"))
    template_ids = [survey.template_id for survey in surveys if survey.is_teacher_evaluation]
    used = dict(
        SurveyCampaign.objects.filter(template_id__in=template_ids)
        .values("template_id")
        .annotate(c=Count("id"))
        .values_list("template_id", "c")
    )
    user = getattr(request, "user", None)
    rows = []
    for survey in surveys:
        editable = can_manage_survey(survey, user, request=request)
        rows.append(
            {
                "survey": survey,
                "editable": editable,
                "kind_label": _kind_label(survey.kind),
                "status": survey.effective_status(today),
                "audience_label": str(dict(Audience.choices).get(survey.audience, "")),
                "narrowed": bool(any(normalize_filter(survey.audience_filter).values())),
                "done_label": count_bucket(survey.done) if survey.anonymous else survey.done,
                "is_default": survey.is_teacher_evaluation and survey.template.is_default,
                "campaigns": used.get(survey.template_id, 0),
                "edit_url": _editor_url(survey) if editable else "",
                "results_url": _editor_url(survey, "results"),
            }
        )
    return {
        "mode": "list",
        "rows": rows,
        "status_filter": status_filter,
        "status_filters": [
            {"value": value, "url": f"{_list_url()}&status={value}", "active": value == status_filter}
            for value in STATUS_FILTERS
        ],
        "kinds": _choices(SurveyKind),
        "audiences": _choices(Audience),
        "create_url": reverse("surveys:builder_create"),
    }


def _visible_surveys(request, queryset, limit=200) -> list:
    """Sahib 2026-12-05: qurucu siyahısında yalnız görə bildiyiniz sorğular — müəllim qiymətləndirmə dəstləri
    (idarəçinin işi) + ümumi sorğulardan yaratdığınız, RİM rəhbəri olaraq hamısı, ya da ayarlarda sizə
    (şöbənizə) açılanlar. Seçilməmiş idarəçi sorğunun adını belə görmür."""
    from django.db.models import Q

    user = getattr(request, "user", None)
    organization = getattr(request, "organization", None)
    if not (is_rim(user, organization, request=request) or is_identity_owner(user, request)):
        queryset = queryset.filter(
            Q(kind=SurveyKind.TEACHER_EVALUATION) | Q(created_by_id=getattr(user, "pk", None)) | ~Q(results_viewers={})
        )
    surveys = list(queryset[: limit * 2])
    visible = set(survey.pk for survey in viewable_surveys(surveys, user, request=request))
    return [survey for survey in surveys if survey.is_teacher_evaluation or survey.pk in visible][:limit]


def _list_url() -> str:
    return reverse("accounts:profile") + "?section=surveys-builder"


def _editor_url(survey, tab="") -> str:
    url = f"{_list_url()}&survey={survey.pk}"
    return f"{url}&tab={tab}" if tab else url


# ── Redaktor ────────────────────────────────────────────────────────────────


def _options_text(question) -> str:
    options = question.options if isinstance(question.options, dict) else {}
    return "\n".join(item.get("label", "") for item in options.get("choices") or [])


def _question_row(question, locked, languages=()) -> dict:
    options = question.options if isinstance(question.options, dict) else {}
    labels = options.get("labels") or []
    anchors = options.get("anchors") or []
    return {
        "q": question,
        "kind_label": str(dict(QuestionKind.choices).get(question.kind, question.kind)),
        "choices_text": _options_text(question),
        "choices": [item.get("label", "") for item in options.get("choices") or []],
        "rows_text": "\n".join(item.get("label", "") for item in options.get("rows") or []),
        "rows": [item.get("label", "") for item in options.get("rows") or []],
        "matrix_na": bool(options.get("na")) if question.kind == QuestionKind.MATRIX else True,
        "labels": [labels[index] if index < len(labels) else "" for index in range(5)],
        "label_defaults": likert_labels(question) if question.kind == QuestionKind.LIKERT5 else [],
        "anchors": [anchors[index] if index < len(anchors) else "" for index in range(2)],
        "min": options.get("min"),
        "max": options.get("max"),
        "revisions": len(question.history or []),
        "metric": question.code in ("overall", "recommend", "satisfaction", "facilities"),
        "locked": locked,
        "langs": question_rows(question, languages),
    }


def editor_questions_context(request, survey) -> dict:
    locked = is_locked(survey)
    langs = survey_languages(survey)
    questions = list(survey.template.questions.select_related("page").order_by("order", "code"))
    groups = []
    if survey.is_teacher_evaluation:
        for value, label in Section.choices:
            rows = [_question_row(q, locked, langs) for q in questions if q.section == value]
            groups.append({"key": value, "title": str(label), "rows": rows, "page": None})
    else:
        pages = list(survey.template.pages.order_by("order", "id"))
        for index, page in enumerate(pages):
            rows = [_question_row(q, locked, langs) for q in questions if q.page_id == page.pk]
            groups.append(
                {
                    "key": str(page.pk),
                    "title": page.title,
                    "rows": rows,
                    "page": page,
                    "langs": page_rows(page, langs),
                    "first": index == 0,
                    "last": index == len(pages) - 1,
                }
            )
        orphans = [_question_row(q, locked, langs) for q in questions if q.page_id is None]
        if orphans:
            groups.append({"key": "", "title": "", "rows": orphans, "page": None})
    kind_labels = dict(QuestionKind.choices)
    return {
        "survey": survey,
        "locked": locked,
        "groups": groups,
        "count": len(questions),
        "kinds": [{"value": kind, "label": str(kind_labels[kind])} for kind in allowed_kinds(survey)],
        "sections": _choices(Section),
        "post_url": reverse("surveys:builder_questions", args=[survey.pk]),
        "next_url": _editor_url(survey, "questions"),
        "teacher": survey.is_teacher_evaluation,
        "languages": langs,
    }


def _settings_context(request, survey) -> dict:
    organization = survey.organization
    flt = normalize_filter(survey.audience_filter)
    draft = survey.status == SurveyStatus.DRAFT
    today = timezone.localdate()
    units = unit_choices(organization) if not survey.is_teacher_evaluation else []
    programs = bridge.program_choices(organization) if not survey.is_teacher_evaluation else []
    return {
        "post_url": reverse("surveys:builder_update", args=[survey.pk]),
        "frozen": not draft,
        "opens_frozen": not draft and bool(survey.opens_on and survey.opens_on <= today),
        "k_frozen": bool(survey.results_published_at),
        "kinds": _choices(SurveyKind, GENERIC_SURVEY_KINDS),
        "audiences": _choices(Audience),
        "policies": _choices(GatePolicy),
        "units": [{**unit, "checked": unit["id"] in flt["units"]} for unit in units],
        "programs": [{**program, "checked": program["id"] in flt["programs"]} for program in programs],
        "years": [{"value": year, "checked": year in flt["course_years"]} for year in range(1, 7)],
        "selected_units": len(flt["units"]),
        "selected_programs": len(flt["programs"]),
        "k_floor": MIN_GROUP_SIZE_FLOOR,
        "k_ceil": MIN_GROUP_SIZE_CEIL,
        "defer_max": MAX_DEFER_DAYS,
        "suggested_close": default_close_date(today),
        "identity_owner": is_identity_owner(getattr(request, "user", None), request),
        "today": today,
        "viewers": _viewers_context(request, survey) if not survey.is_teacher_evaluation else None,
        "languages": language_settings_rows(survey),
        "share": _share_context(request, survey, today),
    }


#: «Ayarlar»dakı link blokunun qeydi: effektiv vəziyyət → ``draft`` / ``scheduled`` / ``closed`` / ``open``.
_SHARE_STATES = {
    SurveyStatus.DRAFT: "draft",
    "scheduled": "scheduled",
    SurveyStatus.CLOSED: "closed",
    SurveyStatus.ARCHIVED: "closed",
}


def _share_context(request, survey, today) -> dict | None:
    """Sahib 2026-12-08: «Ayarlar»ın yuxarısında respondentin açacağı link + «Kopyala».

    Link ``surveys:take``-dir (tam URL serverdə qurulur); qaralamada da göstərilir, açılmasını isə
    ``can_take`` həll edir. Müəllim qiymətləndirməsi kampaniya ilə gedir — onun linki yoxdur."""
    if survey.is_teacher_evaluation:
        return None
    path = reverse("surveys:take", args=[survey.pk])
    url = request.build_absolute_uri(path) if request is not None else path
    state = _SHARE_STATES.get(survey.effective_status(today), "open")
    return {"url": url, "state": state, "opens_on": survey.opens_on}


def _viewers_context(request, survey) -> dict:
    """Sahib 2026-12-05: «Nəticələri görə bilənlər» — ayarlar tab-ı yalnız yaradana / RİM rəhbərinə açılır."""
    viewers = normalize_viewers(survey.results_viewers)
    editable = can_edit_viewers(survey, getattr(request, "user", None), request=request)
    people = viewer_people(survey.organization_id, viewers["users"])
    creator = survey.created_by
    data = {
        "editable": editable,
        "creator": person_label(creator) if creator is not None else "",
        "people": people,
        "excluded": viewer_people(survey.organization_id, viewers["excluded"]),
        "selected_units": len(viewers["units"]),
        "will_see": viewer_count(survey.organization_id, viewers),
    }
    if editable:
        data["units"] = [
            {**unit, "checked": unit["id"] in viewers["units"]} for unit in viewer_unit_choices(survey.organization)
        ]
        data["candidates_url"] = reverse("surveys:builder_viewer_candidates", args=[survey.pk])
    return data


def _results_context(request, survey, manage, section="surveys-builder") -> dict:
    if survey.is_teacher_evaluation:
        return {"teacher": True, "results_url": reverse("accounts:profile") + "?section=evaluation-results"}
    user = getattr(request, "user", None)
    # Sahib 2026-12-02: bitməmiş sorğunun nəticəsi yalnız RİM rəhbərinə (``visible_results_state``).
    state = visible_results_state(survey, user, request=request)
    # Sahib 2026-12-05: nəticəni yalnız yaradan, RİM rəhbəri və ayarlarda icazə verilənlər görür; digər
    # idarəçiyə yalnız iştirak (``denied``). Respondent adları (şəxsli sorğu) yalnız tam baxıcıya.
    full = is_full_viewer(survey, user, request=request)
    allowed = full or is_granted_viewer(survey, user, request=request)
    if state in ("ready", "live") and not allowed:
        state = "denied"
    if state == "denied":
        # Sahib 2026-12-05: seçilməyən heç nə görmür — iştirak, gündəlik say, adlar da yox.
        return {"teacher": False, "state": state, "participation": None}
    # Sahib 2026-12-07: «təqribi yox, tam konkret» — ekranda dəqiq say və 0,1-lik faiz (iştirak, nəticə, bölgü).
    # Sahib 2026-12-17: «məndə necə olursa onlarda da olsun, 3800+ deyil konkret» — nəticəni görməyə icazəsi olan
    # HƏR KƏS (yaradan, ayarlarda seçilən şəxs / vahid) RİM rəhbəri ilə eyni dəqiq rəqəmləri görür. Kimin
    # gördüyü dəyişmir; k-gizlətmə və qardaş qaydası qalır. «Tam hesabat» (bütün açıq cavablar) RİM-dədir.
    rim = state != "draft" and can_view_live_results(user, survey.organization, request=request)
    exact = state != "draft" and (allowed or rim)
    data = {
        "teacher": False,
        "state": state,
        "exact": exact,
        "participation": participation(survey, exact=exact) if state != "draft" else None,
    }
    if state != "draft":
        # Sahib 2026-12-03: iştirak ixtisas / kurs üzrə — qəbzdən, bütün respondentlər üçün.
        # Sahib 2026-12-07: tədris bölməsi və ixtisas × kurs üzrə iştirak da (2026-12-17: hər icazəli baxıcıya).
        dims = ("program", "course_year", "language", "program_course") if exact else ("program", "course_year")
        data["participation_by"] = [
            {"dimension": dim, "head": dimension_head(dim), "rows": rows}
            for dim, rows in participation_breakdown(survey, dims, exact=exact).items()
            if rows
        ]
        # Sahib 2026-12-03: gündəlik iştirak (hamıya; anonim sorğuda sahibdən başqasına səbətlə) və
        # YALNIZ sahib hesabına: iştirakçı adları + «gizlilik keçidi» (başqalarında bu açar heç yaranmır).
        owner = is_identity_owner(getattr(request, "user", None), request)
        data["daily"] = daily_participation(survey, exact=owner or exact)
        if owner:
            data["owner"] = owner_panel(survey, request, reveal=request.GET.get("sv_reveal") == "1")
    if state == "ready":
        # Sahib 2026-12-03: struktur filtrləri + ixtisas / kurs bölgüsü (k-həddi ilə) + XLSX ixracı.
        filters = parse_filters(getattr(request, "GET", {}))
        identity = full and not survey.anonymous
        data["results"] = question_results(survey, with_identity=identity, filters=filters, exact=exact)
        data["respondents"] = respondents(survey) if identity else []
        data["export_url"] = reverse("surveys:builder_export", args=[survey.pk])
        data["breakdown"] = breakdown_context(
            survey, data["results"], filters, section=section, base_url=reverse("accounts:profile"), exact=exact
        )
        xlsx = reverse("surveys:builder_export_xlsx", args=[survey.pk])
        extra = f"&{filters.querystring()}" if filters.active else ""
        data["xlsx_summary_url"] = f"{xlsx}?mode=summary{extra}"
        data["xlsx_detail_url"] = f"{xlsx}?mode=detail{extra}"
        # Sahib 2026-12-07: «Tam hesabat» (dəqiq saylar, bütün açıq cavablar, rəngli) — RİM rəhbəri / superadmin;
        # 2026-12-18: + ``survey.report_full`` açarı verilən baxıcı (``survey_access.can_download_full_report``).
        if rim or can_download_full_report(survey, user, request=request):
            data["xlsx_full_url"] = f"{xlsx}?mode=full{extra}"
    elif state == "live":
        # Sahib 2026-12-02: davam edən anonim sorğu — ≥ live_min cavabda YALNIZ ümumi aqreqat
        # (respondentlər, ekranda bölgü yoxdur); həddən az olanda ``suppressed`` → köhnə mesaj.
        data["results"] = question_results(survey, live=True)
        # Sahib 2026-12-06: «live» yalnız RİM / superadminə qayıdır — sorğu gedərkən aralıq Excel hesabatı
        # (fakültə / ixtisas / kurs / bölmə / ixtisas × kurs bölgüləri, k-qoruması ilə; ``survey_xlsx``).
        xlsx = reverse("surveys:builder_export_xlsx", args=[survey.pk])
        data["xlsx_interim_url"] = f"{xlsx}?mode=summary"
        data["xlsx_interim_detail_url"] = f"{xlsx}?mode=detail"
        if rim:  # «Tam hesabat» yalnız RİM / superadmin (``survey_xlsx``); icazəli baxıcıda 403 verməsin.
            data["xlsx_full_url"] = f"{xlsx}?mode=full"
    return data


def results_context(request, survey, manage, section="surveys-builder") -> dict:
    """Sorğunun «Nəticələr» məzmunu — qurucu tab-ı və «Sorğu nəticələri» bölməsinin yalnız-oxu görünüşü."""
    return _results_context(request, survey, manage, section)


def _editor_context(request, organization, survey, tab, manage) -> dict:
    today = timezone.localdate()
    # Sahib 2026-12-05: ayarlarda seçilən (icazəli) baxıcı yalnız «Nəticələr»i oxuyur.
    editable = can_manage_survey(survey, getattr(request, "user", None), request=request)
    tabs = TABS if editable else ("results",)
    if survey.is_teacher_evaluation:
        tabs = tuple(value for value in tabs if value != "actions")  # tədbirlər yalnız ümumi sorğuya
    tab = tab if tab in tabs else tabs[0]
    context = {
        "mode": "editor",
        "survey": survey,
        "tab": tab,
        "manage": manage,
        "editable": editable,
        "status": survey.effective_status(today),
        "kind_label": _kind_label(survey.kind),
        "tabs": [{"value": value, "url": _editor_url(survey, value), "active": value == tab} for value in tabs],
        "list_url": _list_url(),
        "action_url": reverse("surveys:builder_action", args=[survey.pk]),
        "next_url": _editor_url(survey, tab),
        "locked": is_locked(survey),
        "question_count": survey.template.questions.count(),
        # Sahib 2026-12-04: «Formaya bax» — idarəçi önbaxışı (qaralama da açılır, cavab göndərilmir).
        "take_url": reverse("surveys:preview", args=[survey.pk]) if not survey.is_teacher_evaluation else "",
        "grace_until": survey.grace_until,
        "is_default": survey.is_teacher_evaluation and survey.template.is_default,
    }
    if tab == "settings":
        context["settings"] = _settings_context(request, survey)
    elif tab == "questions":
        context["ed"] = editor_questions_context(request, survey)
    elif tab == "actions":
        from .survey_actions import builder_context

        context["acts"] = builder_context(survey)
    else:
        context["res"] = _results_context(request, survey, manage)
    return context


def builder_panel(context) -> dict:
    request, organization = _request_org(context)
    user = getattr(request, "user", None)
    manage = organization is not None and can_manage_campaigns(user, organization, request=request)
    if not manage:
        return {"has_access": False}
    raw = request.GET.get("survey") or ""
    if raw:
        try:
            survey = (
                Survey.objects.filter(organization=organization, pk=uuid.UUID(raw))
                .select_related("template", "organization", "created_by__profile")
                .first()
            )
        except (TypeError, ValueError):
            survey = None
        if survey is not None and not can_see_in_builder(survey, user, request=request):
            survey = None  # seçilməyən idarəçi — sorğu yoxmuş kimi siyahıya düşür
        if survey is not None:
            tab = request.GET.get("tab") if request.GET.get("tab") in TABS else "settings"
            return {"has_access": True, **_editor_context(request, organization, survey, tab, manage)}
    status_filter = request.GET.get("status") if request.GET.get("status") in STATUS_FILTERS else "active"
    return {"has_access": True, **_list_context(request, organization, status_filter)}


def inbox_panel(context) -> dict:
    from .inbox import build_inbox

    request, organization = _request_org(context)
    if organization is None:
        return {"available": False}
    inbox = build_inbox(request)
    data = {
        "available": True,
        **inbox,
        "count": len(inbox["pending"]) + (1 if inbox["campaign"] and inbox["campaign"]["pending"] else 0),
    }
    data.update(_inbox_results(context, request, organization))
    # Sahib 2026-12-08: «Siz dediniz — biz etdik» — blok (link) və ya ``?sv_actions=1`` ilə tam siyahı.
    from . import survey_actions

    if request.GET.get(survey_actions.PAGE_PARAM) == "1" and not data["result_view"]:
        data["actions_view"] = {"rows": survey_actions.visible_action_surveys(request), "back_url": _inbox_url()}
    else:
        data["actions_block"] = survey_actions.inbox_block(request)
    return data


def _inbox_url() -> str:
    return reverse("accounts:profile") + "?section=surveys-inbox"


INBOX_RESULT_PARAM = "sv_result"


def _inbox_results(context, request, organization) -> dict:
    """Sahib 2026-12-05: nəticəsini görə bildiyiniz bitmiş sorğular (yaradan / ayarlarda icazə verilən) —
    «Sorğu nəticələri» açarı olmayan şəxs də nəticəni burada açır (``?sv_result=<id>``, eyni qaydalar)."""
    if getattr(request, "is_view_as", False) or not may_view_any(getattr(request, "user", None), request):
        return {"result_links": [], "result_view": None}
    from ..views.results_surveys import finished_survey_links, granted_live_survey_links, survey_result_context

    base_url = context.get("profile_base_url") or reverse("accounts:profile")
    view = survey_result_context(request, organization, base_url, section="surveys-inbox", param=INBOX_RESULT_PARAM)
    if view is not None:
        return {"result_links": [], "result_view": view}
    links = granted_live_survey_links(
        request, organization, base_url, section="surveys-inbox", param=INBOX_RESULT_PARAM
    ) + finished_survey_links(request, organization, base_url, section="surveys-inbox", param=INBOX_RESULT_PARAM)
    return {"result_links": links, "result_view": None}
