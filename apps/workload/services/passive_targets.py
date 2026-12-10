"""Jurnal (qrup açılışı) üçün passiv avto-doldurmanın hədəfləri — ``registrar.passive_autofill`` provayderi.

Sahib 2026-12-05. Açılışın (fənn + semestr + qrup) plan sətirlərindən növ üzrə BİR QRUP üçün:

* ``plan`` — müəllimin jurnal saatı (:func:`.offering_rules.per_group_hours`, sətirlər arasında maksimum — açılış
  saatı ilə eyni qayda, ``merge_hours``);
* ``official`` — fənnin rəsmi saatı (``official_*_hours``, maksimum); 0 = yazılmayıb → doldurma yoxdur;
* ``teacher_id`` — növün müəllimi (qrupa bağlı bölgü üstündür, sonra qrupsuz, sonra istənilən).

Qrup reyestr ləqəbi ilə bağlanıbsa (``core.group_identity``) kanonik qrupun sətirləri də sayılır.

İNTENSİV KURS (sahib 2026-12-06): qrupsuz açılışın hədəfi YALNIZ öz sətrindəndir (``intensive_offering``):
``plan`` = intensivin saatı (``lecture_total`` / ``seminar_total`` / ``lab_total``), ``official`` = fənnin adi saatı
(``official_*_hours``). Məs. rəsmi 45 + 30, intensiv 15 + 10 → müəllim 25 saatı yazandan sonra 30 + 20 passiv.
Laboratoriya (2026-12-10) adi sətir kimi öz növüdür: rəsmi lab saatı yazılıbsa ``lab`` hədəfi qayıdır və jurnalın lab
dərsləri ayrıca sayılır; köhnə sətirdə (rəsmi lab yoxdur) lab dərsi seminar hədəfinə sayılır
(``registrar.passive_autofill``).
"""

from __future__ import annotations

from core.group_identity import canonical_aliases

from ..constants import RowKind
from ..models import TeacherAssignment, TeachingTaskRow
from .offering_rules import per_group_hours
from .official_hours import OFFICIAL_FIELDS


def _group_ids(offering) -> set:
    group = offering.group
    ids = {group.pk}
    canonical = canonical_aliases([group]).get(group.pk)
    if canonical is not None:
        ids.add(canonical.pk)
    return ids


def _teacher(assignments, group_ids):
    ranked = sorted(
        (a for a in assignments if a.teacher_id and int(a.hours or 0) > 0),
        key=lambda a: (0 if a.group_id in group_ids else 1 if a.group_id is None else 2, a.created_at),
    )
    return ranked[0].teacher_id if ranked else None


def _intensive_targets(offering) -> dict:
    row = (
        TeachingTaskRow.objects.filter(intensive_offering_id=offering.pk, row_kind=RowKind.INTENSIVE)
        .only(
            "id",
            "lecture_total",
            "seminar_total",
            "lab_total",
            "official_lecture_hours",
            "official_seminar_hours",
            "official_lab_hours",
        )
        .first()
    )
    if row is None:
        return {}
    assignments = list(
        TeacherAssignment.objects.filter(row=row).only("activity", "teacher_id", "hours", "group_id", "created_at")
    )
    targets = {}
    for kind, official, plan in (
        ("lecture", row.official_lecture_hours, row.lecture_total),
        ("seminar", row.official_seminar_hours, row.seminar_total),
        ("lab", row.official_lab_hours, row.lab_total),
    ):
        if int(official or 0) <= 0:
            continue
        targets[kind] = {
            "official": int(official),
            "plan": int(plan or 0),
            "teacher_id": _teacher([a for a in assignments if str(a.activity) == kind], set())
            or offering.instructor_id,
        }
    return targets


def passive_targets(offering) -> dict:
    """``{növ: {"plan", "official", "teacher_id"}}`` — yalnız rəsmi saatı yazılmış növlər."""
    if getattr(offering, "is_intensive", False):
        return _intensive_targets(offering)
    if not (offering.group_id and offering.subject_id and offering.period_id):
        return {}
    group_ids = _group_ids(offering)
    rows = list(
        TeachingTaskRow.objects.filter(
            organization_id=offering.organization_id,
            subject_id=offering.subject_id,
            period_id=offering.period_id,
            groups__id__in=group_ids,
            row_kind=RowKind.TEACHING,
        )
        .distinct()
        .only(
            "id",
            "union_count",
            "subgroup_count",
            "lab_group_count",
            *(plan for _field, plan in OFFICIAL_FIELDS.values()),
            *(f.replace("_plan", "_total") for _field, f in OFFICIAL_FIELDS.values()),
            *(field for field, _plan in OFFICIAL_FIELDS.values()),
        )
    )
    if not rows:
        return {}
    assignments = list(
        TeacherAssignment.objects.filter(row__in=rows).only("activity", "teacher_id", "hours", "group_id", "created_at")
    )
    targets = {}
    for kind, (field, _plan) in OFFICIAL_FIELDS.items():
        official = max(int(getattr(row, field, 0) or 0) for row in rows)
        if official <= 0:
            continue
        targets[kind] = {
            "official": official,
            "plan": max(int(per_group_hours(row).get(kind) or 0) for row in rows),
            "teacher_id": _teacher([a for a in assignments if str(a.activity) == kind], group_ids)
            or offering.instructor_id,
        }
    return targets


def schedule_for_row(row) -> None:
    """Rəsmi / plan saatı dəyişən sətrin açılışları üçün avto-doldurma (commit-dən sonra)."""
    if not (row.subject_id and row.period_id) or row.row_kind != RowKind.TEACHING:
        return
    from django.apps import apps as django_apps

    from apps.registrar.public import schedule_passive_autofill

    CourseOffering = django_apps.get_model("registrar", "CourseOffering")
    ids = list(
        CourseOffering.objects.filter(
            organization_id=row.organization_id,
            subject_id=row.subject_id,
            period_id=row.period_id,
            group__in=row.groups.all(),
        ).values_list("pk", flat=True)
    )
    schedule_passive_autofill(ids, trigger="official_hours")


__all__ = ["passive_targets", "schedule_for_row"]
