"""«Sorğu nəticələri» bölməsində BİTMİŞ ümumi sorğuların nəticəsi (sahib 2026-12-02).

«Sorğu keçirilibsə onun nəticələrini görmək icazəsi olan hər kəs görə bilsin»: əvvəl ümumi (qurucu)
sorğuların nəticəsi yalnız «Sorğu qurucusu»nda idi — ora yalnız ``survey.manage`` daxil olur. İndi
nəticəyə baxmaq icazəsi (``can_view_results``) olan hər kəs bitmiş sorğunu bu bölmədə yalnız-oxu
görür. Qaydalar qurucudakı ilə eynidir (``visible_results_state`` + ``question_results``):

* bitməmiş sorğu → yalnız RİM rəhbəri (canlı), digərlərinə ``locked``;
* anonim sorğu → k-həddi, yalnız faiz; şəxsli sorğuda respondent siyahısı və şəxsli cavab YALNIZ idarəçiyə;
* CSV / XLSX ixracı — ixrac view-unun öz qaydası (idarəçi və ya təşkilat miqyaslı nəticə icazəsi);
* struktur filtrləri (fakültə / ixtisas / kurs / respondent) və bölgü — ``?sv_*`` (sahib 2026-12-03).
"""

from __future__ import annotations

import uuid

from .. import public
from ..constants import SurveyKind, SurveyStatus
from ..models import Survey

PARAM = "er_survey"


def can_see(request, organization) -> bool:
    user = getattr(request, "user", None)
    if organization is None or user is None:
        return False
    return public.can_view_results(user, organization, request=request) or public.can_view_live_results(
        user, organization, request=request
    )


def finished_survey_links(request, organization, base_url) -> list:
    if not can_see(request, organization):
        return []
    from ..services.survey_results import finished_general_surveys

    return [
        {
            "title": survey.title,
            "closes_on": survey.closes_on,
            "url": f"{base_url}?section=evaluation-results&{PARAM}={survey.pk}",
        }
        for survey in finished_general_surveys(organization)
    ]


def _survey(organization, raw):
    try:
        pk = uuid.UUID(str(raw))
    except (TypeError, ValueError):
        return None
    return (
        Survey.objects.filter(organization=organization, pk=pk)
        .exclude(status=SurveyStatus.DRAFT)
        .exclude(kind=SurveyKind.TEACHER_EVALUATION)
        .select_related("template", "organization")
        .first()
    )


def survey_result_context(request, organization, base_url) -> dict | None:
    """``?er_survey=<id>`` — icazə və sorğu varsa ``state="survey"`` konteksti, əks halda ``None``."""
    raw = request.GET.get(PARAM) if request is not None else None
    if not raw or not can_see(request, organization):
        return None
    survey = _survey(organization, raw)
    if survey is None:
        return None
    from ..services.builder_panels import results_context

    user = request.user
    manage = public.can_manage_campaigns(user, organization, request=request)
    res = results_context(request, survey, manage, section="evaluation-results")
    if not (manage or public.results_scope(user, organization, request=request).is_org_wide):
        res["export_url"] = res["xlsx_summary_url"] = res["xlsx_detail_url"] = ""
    return {
        "state": "survey",
        "bp": {"survey": survey},
        "res": res,
        "survey": survey,
        "back_url": f"{base_url}?section=evaluation-results",
    }
