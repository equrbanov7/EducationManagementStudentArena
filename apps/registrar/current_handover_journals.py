"""A recorded canonical handover can expose its populated current legacy journal.

This covers journals with no official workload row and (owner 2026-12-16) journals
whose live workload still names ANOTHER teacher: «Fənn təhvili» moved the journal, the
load row was not edited, so the new owner could write it but never saw it in the list.
An owner or manual share alone is not a current assignment. Existing draft/cancelled/
zero workload is never overridden, and historical lesson authors/hours stay unchanged.
"""

from django.apps import apps as django_apps
from django.db.models import CharField, Exists, OuterRef, Q
from django.db.models.fields.json import KeyTextTransform
from django.db.models.functions import Cast
from django.utils import timezone

from .models import CourseOffering, Lesson, TeachingHandover

#: Workload statuses whose assignments are in force (same set as ``workload`` journal assignments).
LIVE_TASK_STATUSES = ("approved", "distributed", "amended")
KINDS = ("lecture", "seminar", "lab")


def kind_filters(user, organization):
    """``{kind: Q}`` — evaluated to plain ids: most teachers have no handover, and the list query stays cheap."""
    received = TeachingHandover.objects.filter(to_instructor=user, reverted_at__isnull=True)
    if organization is None or not received.filter(organization=organization).exists():
        return {kind: Q(pk__in=[]) for kind in KINDS}
    try:
        task_row = django_apps.get_model("workload", "TeachingTaskRow")
    except LookupError:
        return {kind: Q(pk__in=[]) for kind in KINDS}
    rows = task_row.objects.filter(
        organization_id=OuterRef("organization_id"),
        subject_id=OuterRef("subject_id"),
        period_id=OuterRef("period_id"),
    ).annotate(_group_text=Cast("groups__pk", output_field=CharField()))
    rows = rows.filter(Q(groups=OuterRef("group_id")) | Q(_group_text=OuterRef("_handover_parent_group")))
    others = rows.filter(
        task__status__in=LIVE_TASK_STATUSES, assignments__teacher__isnull=False, assignments__hours__gt=0
    ).exclude(assignments__teacher=user)
    handovers = TeachingHandover.objects.filter(
        organization_id=OuterRef("organization_id"),
        offering_id=OuterRef("pk"),
        to_instructor=user,
        reverted_at__isnull=True,
    )
    courses = (
        CourseOffering.objects.filter(
            organization=organization,
            instructor=user,
            is_active=True,
            course_format="regular",
            group__isnull=False,
            group__is_active=True,
            group__organization=organization,
            period__is_active=True,
            period__is_current=True,
            period__organization=organization,
            period__start_date__lte=timezone.localdate(),
            period__end_date__gte=timezone.localdate(),
        )
        .annotate(_handover_parent_group=KeyTextTransform("parent_group", "group__settings"))
        .annotate(_current_handover=Exists(handovers), _has_official_row=Exists(rows), _held_by_other=Exists(others))
        .filter(Q(_has_official_row=False) | Q(_held_by_other=True), _current_handover=True)
    )
    lessons = Lesson.objects.filter(
        organization=organization,
        offering_id__in=list(courses.values_list("pk", flat=True)),
        date__lte=timezone.localdate(),
        hours__gt=0,
    )
    found = {kind: set() for kind in KINDS}
    for offering_id, kind in lessons.order_by().values_list("offering_id", "kind").distinct():
        found.setdefault(kind, set()).add(offering_id)
    return {kind: Q(pk__in=found[kind]) for kind in KINDS}
