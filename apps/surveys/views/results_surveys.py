"""«Sorğu nəticələri» bölməsində BİTMİŞ ümumi sorğuların nəticəsi (sahib 2026-12-02).

«Sorğu keçirilibsə onun nəticələrini görmək icazəsi olan hər kəs görə bilsin»: əvvəl ümumi (qurucu)
sorğuların nəticəsi yalnız «Sorğu qurucusu»nda idi — ora yalnız ``survey.manage`` daxil olur. İndi
nəticəyə baxmaq icazəsi (``can_view_results``) olan hər kəs bitmiş sorğunu bu bölmədə yalnız-oxu
görür. Qaydalar qurucudakı ilə eynidir (``visible_results_state`` + ``question_results``):

* bitməmiş sorğu → yalnız RİM rəhbəri (canlı), digərlərinə ``locked``;
* anonim sorğu → k-həddi, yalnız faiz; şəxsli sorğuda respondent siyahısı və şəxsli cavab YALNIZ tam baxıcıya
  (yaradan / RİM rəhbəri — ``survey_access.is_full_viewer``);
* CSV / XLSX ixracı — ekranla eyni qayda (``survey_access.can_view_survey_results``);
* struktur filtrləri (fakültə / ixtisas / kurs / respondent) və bölgü — ``?sv_*`` (sahib 2026-12-03).

Sahib 2026-12-05: «nəticələri sorğunu quran şəxs və RİM rəhbəri görsün … ayarlarda seçilmiş şöbə və ya şəxs».
Siyahı və görünüş artıq ``survey.results.view`` açarına yox, HƏR SORĞUNUN öz qaydasına baxır
(``services/survey_access.py``): açar yalnız bölməyə girişdir. Açarı olmayan icazəli şəxs eyni görünüşü
«Sorğular» bölməsində açır (``?section=surveys-inbox&sv_result=<id>``).
"""

from __future__ import annotations

import uuid

from .. import public
from ..constants import SurveyKind, SurveyStatus
from ..models import Survey

PARAM = "er_survey"


def finished_survey_links(request, organization, base_url, section="evaluation-results", param=PARAM) -> list:
    """Bitmiş ümumi sorğulardan istifadəçinin nəticəsini görə bildikləri (yaradan / RİM rəhbəri / icazəli)."""
    user = getattr(request, "user", None)
    if organization is None or user is None:
        return []
    from ..services.survey_access import viewable_surveys
    from ..services.survey_results import finished_general_surveys

    return [
        {
            "title": survey.title,
            "closes_on": survey.closes_on,
            "url": f"{base_url}?section={section}&{param}={survey.pk}",
        }
        for survey in viewable_surveys(finished_general_surveys(organization), user, request=request)
    ]


def granted_live_survey_links(request, organization, base_url, section="surveys-inbox", param=PARAM) -> list:
    """Davam edən ümumi sorğulardan ayarlarda istifadəçiyə (və ya vahidinə) nəticə icazəsi verilənlər — sahib
    2026-12-08. RİM bunları «Sorğu qurucusu»nda canlı görür, ona görə burada yalnız icazəli baxıcı üçündür."""
    user = getattr(request, "user", None)
    if organization is None or user is None or public.can_view_live_results(user, organization, request=request):
        return []
    from ..services.survey_access import has_grants, is_granted_viewer
    from ..services.survey_results import open_general_surveys

    return [
        {
            "title": survey.title,
            "closes_on": survey.closes_on,
            "live": True,
            "url": f"{base_url}?section={section}&{param}={survey.pk}",
        }
        for survey in open_general_surveys(organization)
        if has_grants(survey) and is_granted_viewer(survey, user, request=request)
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
        .select_related("template", "organization", "created_by")
        .first()
    )


def survey_result_context(request, organization, base_url, section="evaluation-results", param=PARAM) -> dict | None:
    """``?er_survey=<id>`` (və ya ``sv_result``) — sorğu var və istifadəçi onun nəticəsini görə bilirsə
    ``state="survey"`` konteksti, əks halda ``None`` (görünüş siyahıya düşür)."""
    raw = request.GET.get(param) if request is not None else None
    if not raw or organization is None:
        return None
    survey = _survey(organization, raw)
    if survey is None:
        return None
    from ..services.builder_panels import results_context
    from ..services.survey_access import can_view_survey_results

    user = request.user
    # Bitməmiş sorğunun canlı nəticəsi (RİM rəhbəri) ayrıca yoxlanır — ``visible_results_state``.
    if not can_view_survey_results(survey, user, request=request):
        return None
    manage = public.can_manage_campaigns(user, organization, request=request)
    res = results_context(request, survey, manage, section=section)
    return {
        "state": "survey",
        "bp": {"survey": survey},
        "res": res,
        "survey": survey,
        "back_url": f"{base_url}?section={section}",
        "section": section,
    }
