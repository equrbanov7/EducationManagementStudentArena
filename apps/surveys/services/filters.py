"""Nəticə filtrləri + əhatəli queryset qurucusu (analitika API-sinin ortaq girişi).

``ResultFilters.from_params(request.GET)`` F2 UI-ı üçün rahatlıqdır: hər dəyər
yoxlanılır (UUID / tam ədəd), yanlış dəyər səssizcə atılır (500 yox).
"""

from __future__ import annotations

import uuid
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, replace

from django.db.models import Max

from ..constants import DEFAULT_MIN_GROUP_SIZE, Section
from ..models import SurveyCampaign, SurveyResponse
from .access import response_scope_q
from .anonymity import groups_hidden


def _uuid_or_none(raw):
    try:
        return uuid.UUID(str(raw)) if raw not in (None, "") else None
    except (TypeError, ValueError, AttributeError):
        return None


def _int_or_none(raw):
    try:
        return int(raw) if raw not in (None, "") else None
    except (TypeError, ValueError):
        return None


@dataclass(frozen=True)
class ResultFilters:
    """Bütün analitika funksiyalarının ortaq filtr dəsti (hamısı opsional)."""

    campaign_ids: tuple = ()
    faculty_id: uuid.UUID | None = None
    department_id: uuid.UUID | None = None
    teacher_id: int | None = None
    subject_id: uuid.UUID | None = None
    group_id: uuid.UUID | None = None
    program_id: uuid.UUID | None = None
    course_year: int | None = None
    question_code: str = ""
    text_query: str = ""

    #: Müəllimin/kafedranın ÜMUMİ nəticəsini daraldan filtrlər (tamamlayıcı qayda üçün).
    NARROWING = ("subject_id", "group_id", "program_id", "course_year")

    @classmethod
    def from_params(cls, params) -> "ResultFilters":
        getlist = getattr(params, "getlist", None)
        raw_campaigns = getlist("campaign") if getlist else params.get("campaign") or []
        if isinstance(raw_campaigns, (str, uuid.UUID)):
            raw_campaigns = [raw_campaigns]
        campaigns = tuple(pk for pk in (_uuid_or_none(value) for value in raw_campaigns) if pk)
        return cls(
            campaign_ids=campaigns,
            faculty_id=_uuid_or_none(params.get("faculty")),
            department_id=_uuid_or_none(params.get("department")),
            teacher_id=_int_or_none(params.get("teacher")),
            subject_id=_uuid_or_none(params.get("subject")),
            # Sahib 2026-12-11: «Sistem tənzimləmələri» qrupları gizlədirsə qrup filtri qəbul edilmir (anonimlik).
            group_id=None if groups_hidden() else _uuid_or_none(params.get("group")),
            program_id=_uuid_or_none(params.get("program")),
            course_year=_int_or_none(params.get("course_year")),
            question_code=str(params.get("question") or "")[:64],
            text_query=str(params.get("q") or "")[:120],
        )

    @property
    def is_narrowed(self) -> bool:
        return any(getattr(self, name) is not None for name in self.NARROWING)

    def without_narrowing(self) -> "ResultFilters":
        return replace(self, **{name: None for name in self.NARROWING})


# Only memoize metadata while rendering a single report. Other callers and later
# requests must observe edits to tenant membership of campaigns and anonymity limits.
_report_metadata = ContextVar("survey_report_metadata", default=None)


@contextmanager
def report_metadata():
    token = _report_metadata.set({})
    try:
        yield
    finally:
        _report_metadata.reset(token)


def campaign_ids_for(organization, filters) -> list:
    """Filtrdəki kampaniyalar (təşkilata aid olanlar); boşdursa bütün kampaniyalar."""
    memo = _report_metadata.get()
    key = ("ids", getattr(organization, "pk", organization), frozenset(filters.campaign_ids or ()))
    if memo is not None and key in memo:
        return list(memo[key])
    queryset = SurveyCampaign.objects.filter(organization=organization)
    if filters.campaign_ids:
        queryset = queryset.filter(pk__in=filters.campaign_ids)
    ids = list(queryset.values_list("pk", flat=True))
    if memo is not None:
        memo[key] = tuple(ids)
    return ids


def k_threshold(campaign_ids) -> int:
    """Birdən çox kampaniya birləşəndə ən SƏRT (böyük) k tətbiq olunur."""
    campaign_ids = frozenset(campaign_ids)
    memo = _report_metadata.get()
    key = ("threshold", campaign_ids)
    if memo is not None and key in memo:
        return memo[key]
    value = SurveyCampaign.objects.filter(pk__in=campaign_ids).aggregate(k=Max("min_group_size"))["k"]
    threshold = max(int(value or DEFAULT_MIN_GROUP_SIZE), DEFAULT_MIN_GROUP_SIZE)
    if memo is not None:
        memo[key] = threshold
    return threshold


def responses(organization, scope, filters, campaign_ids, *, section=Section.TEACHER):
    """Əhatəli + filtrli ``SurveyResponse`` queryset-i (``values``/``aggregate`` üçün baza)."""
    queryset = SurveyResponse.objects.filter(organization=organization, scope=section, campaign_id__in=campaign_ids)
    for field, value in (
        ("faculty_id", filters.faculty_id),
        ("teacher_department_id", filters.department_id),
        ("teacher_id", filters.teacher_id),
        ("subject_id", filters.subject_id),
        ("group_id", filters.group_id),
        ("program_id", filters.program_id),
        ("course_year", filters.course_year),
    ):
        if value is not None:
            queryset = queryset.filter(**{field: value})
    return queryset.filter(response_scope_q(scope))
