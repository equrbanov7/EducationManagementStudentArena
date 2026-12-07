"""Jurnalın növləri: keçirilmiş/cədvəl dərsləri və dəqiq qrupun dərs yükü planı.

İntensiv kurs (sahib 2026-12-07: «intensivlərdə boş göstərir») qrupsuzdur — planı YALNIZ öz yük sətrindəndir
(``TeachingTaskRow.intensive_offering``, bax :func:`plan_hours_load._offering_rows`); başqa qrupun yükü alınmır.
"""

from collections import defaultdict

from django.apps import apps
from django.db import models
from django.db.models import Exists, OuterRef, Q

from .models import Lesson, ScheduleSlot
from .plan_hours_load import INTENSIVE_ROW_KIND, is_intensive, workload_hours_by_offering, workload_hours_for_offering

KINDS = ("lecture", "seminar", "lab")


def _has_own_plan(offering) -> bool:
    """Qrup açılışı (qrupun sətirləri) və ya intensiv kurs (öz sətri); adi qrupsuz açılışın planı yoxdur."""
    return bool(offering.group_id) or is_intensive(offering)


def planned_kinds_by_offering(offerings):
    """Hər tenantın səhifə diliminə iki sorğu; qrupsuz açılış başqa qrupların yükünü almır."""
    by_org = defaultdict(list)
    for offering in offerings:
        if _has_own_plan(offering):
            by_org[offering.organization_id].append(offering)
    result = {}
    for batch in by_org.values():
        result.update({key: set(hours) for key, hours in workload_hours_by_offering(batch).items()})
    return result


def available_kinds(offering):
    """Yazılmamış, amma planlaşdırılmış növ də seçilə bilər; heç bir dərs yaradılmır."""
    kinds = set(Lesson.objects.filter(offering=offering).values_list("kind", flat=True))
    kinds.update(ScheduleSlot.objects.filter(offering=offering).values_list("kind", flat=True))
    if _has_own_plan(offering):
        kinds.update(workload_hours_for_offering(offering))
    return kinds.intersection(KINDS)


def apply_kind_filter(queryset, kind):
    """Exact organization/subject/period/group korrelyasiyası; join fan-out yoxdur."""
    if kind not in KINDS:
        return queryset.none()
    TaskRow = apps.get_model("workload", "TeachingTaskRow")
    rows = (
        TaskRow.objects.filter(
            organization_id=OuterRef("organization_id"),
            subject_id=OuterRef("subject_id"),
            period_id=OuterRef("period_id"),
        )
        .exclude(task__status="cancelled")
        .filter(Q(**{f"{kind}_plan__gt": 0}) | Q(**{f"{kind}_total__gt": 0}))
    )
    planned = rows.filter(groups=OuterRef("group_id"))
    intensive = rows.filter(row_kind=INTENSIVE_ROW_KIND, intensive_offering_id=OuterRef("pk"))
    return queryset.alias(_journal_planned_kind=Exists(planned), _journal_intensive_kind=Exists(intensive)).filter(
        Q(pk__in=ScheduleSlot.objects.filter(kind=kind).values("offering_id"))
        | Q(pk__in=Lesson.objects.filter(kind=kind).values("offering_id"))
        | Q(_journal_planned_kind=True)
        | Q(course_format=INTENSIVE_ROW_KIND, _journal_intensive_kind=True)
        | Q(language_cohort__organization_id=models.F("organization_id"), **{f"language_cohort__{kind}_hours__gt": 0})
    )
