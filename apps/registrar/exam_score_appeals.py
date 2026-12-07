"""Kağız imtahan apellyasiyaları — «Apellyasiya statistikası» üçün oxu qatı (sahib 2026-12-07).

Sahib: «sağdakı apellyasiya balı ilə bal yazılıbsa deməli apellyasiya verilib o fənn — apellyasiyaya düşsün,
onlar da dəyər kimi götürülsün»; «apellyasiya ilə düzəldilmiş hər şey həmin müəllimə yazılsın statistik olaraq,
onun fənninə — həmin müəllim düzəldib kimi».

Yazılı / praktiki imtahan kağızdadır: sistemdə ``Appeal`` yoxdur, imtahan mərkəzi «İmtahan balının daxil edilməsi»
ekranında sağdakı «Apellyasiya balı» xanasını doldurduqda ``ExamScoreEntry(kind="appeal")`` yazılır. Burada hər
(qeydiyyat, mərhələ) cütü — ən azı bir apellyasiya sətri varsa — BİR apellyasiya sayılır:

* köhnə bal = İLK apellyasiya sətrinin ``old_score``-u (apellyasiyadan əvvəlki bal);
* yeni bal / tarix = SON apellyasiya sətrindən;
* müəllim = açılışın müəllimi (``offering.instructor``) — balı yazan mərkəz işçisi YOX;
* imtahan növü = həmin cütün vərəqinin növü (köhnə / vərəqsiz = yazılı).

Kənar modullar (``apps.appeals``) bunu ``apps.registrar.public.exam_score_appeals`` kimi oxuyur; nəticə sadə
lüğətlərdir — ORM modeli sərhəddən keçmir.
"""

from __future__ import annotations

from django.db.models import Exists, OuterRef, Q, Subquery

from core.search_text import tolerant_q

from .models import ExamAssessment, ExamScoreEntry, ExamScoreEntryKind, ExamScoreSheetKind, StudentAcademicRecord
from .student_group_names import current_group_names

#: Vərəqsiz / köhnə sətirlərin növü (migrasiya defoltu ilə eyni).
DEFAULT_KIND = ExamScoreSheetKind.WRITTEN.value


def _descendant_unit_pks(organization, ancestor_ids):
    """Vahidlər + alt-ağacları (``OrgUnit.path`` prefiksi) — yalnız təşkilatın öz vahidləri."""
    from apps.organizations.models import OrgUnit

    ids = [str(value) for value in ancestor_ids if value]
    paths = list(OrgUnit.objects.filter(organization=organization, pk__in=ids).values_list("path", flat=True))
    condition = Q(pk__in=ids)
    for path in paths:
        if path:
            condition |= Q(path__startswith=f"{path}/")
    return OrgUnit.objects.filter(organization=organization).filter(condition).values("pk")


def _student_group_in(group_pks):
    """Tələbənin CARİ reyestr qrupu verilmiş qruplardandır (aktiv akademik qeyd)."""
    return Exists(
        StudentAcademicRecord.objects.filter(
            student_id=OuterRef("enrollment__student_id"), is_active=True, group_id__in=group_pks
        )
    )


def _sheet_kind(organization):
    """Cütün (qeydiyyat, mərhələ) ən son vərəqinin növü — alt-sorğu."""
    return Subquery(
        ExamScoreEntry.objects.filter(
            organization=organization,
            enrollment_id=OuterRef("enrollment_id"),
            assessment=OuterRef("assessment"),
            sheet__isnull=False,
        )
        .order_by("-created_at")
        .values("sheet__exam_kind")[:1]
    )


def score_entries(organization):
    """Təşkilatın bütün kağız bal sətirləri — kənar oxu səthləri üçün («Dəyərləndirilmiş nəticələr»)."""
    return ExamScoreEntry.objects.filter(organization=organization)


def appeal_entries(organization):
    """Təşkilatın bütün kağız apellyasiya sətirləri (subquery / ``pk__in`` üçün)."""
    return score_entries(organization).filter(kind=ExamScoreEntryKind.APPEAL)


def appeal_instructor_ids(organization):
    """Kağız apellyasiyası olan açılışların müəllimləri — ``values`` subquery-si."""
    return (
        appeal_entries(organization)
        .filter(enrollment__offering__instructor__isnull=False)
        .values("enrollment__offering__instructor_id")
    )


def appeal_pairs(
    organization,
    *,
    subject_ids=(),
    teacher_ids=(),
    assessments=None,
    sheet_kinds=None,
    group_ids=(),
    unit_filters=(),
    search="",
    with_groups=True,
) -> list[dict]:
    """Hər (qeydiyyat, mərhələ) üçün bir apellyasiya lüğəti — süzgəclər DB-də, iki sorğu.

    ``assessments`` / ``sheet_kinds`` — ``None`` süzgəcsiz deməkdir; ``unit_filters`` — hər biri ayrıca (AND)
    tətbiq olunan vahid id siyahıları (fakültə, kafedra, ...): tələbənin cari qrupu həmin alt-ağacdadır.
    """
    qs = appeal_entries(organization)
    if subject_ids:
        qs = qs.filter(enrollment__offering__subject_id__in=list(subject_ids))
    if teacher_ids:
        qs = qs.filter(enrollment__offering__instructor_id__in=list(teacher_ids))
    if assessments is not None:
        qs = qs.filter(assessment__in=list(assessments))
    if group_ids:
        qs = qs.filter(_student_group_in(list(group_ids)))
    for unit_ids in unit_filters:
        qs = qs.filter(_student_group_in(_descendant_unit_pks(organization, unit_ids)))
    search_q = tolerant_q(
        search,
        (
            "enrollment__student__first_name",
            "enrollment__student__last_name",
            "enrollment__student__username",
            "enrollment__offering__subject__name",
            "enrollment__offering__subject__code",
        ),
    )
    if search_q is not None:
        qs = qs.filter(search_q)
    qs = qs.annotate(sheet_kind=_sheet_kind(organization))
    if sheet_kinds is not None:
        condition = Q(sheet_kind__in=list(sheet_kinds))
        if DEFAULT_KIND in sheet_kinds:
            condition |= Q(sheet_kind__isnull=True) | Q(sheet_kind="")
        qs = qs.filter(condition)
    rows = qs.order_by("enrollment_id", "assessment", "created_at", "pk").values_list(
        "enrollment_id",
        "assessment",
        "old_score",
        "new_score",
        "created_at",
        "sheet_kind",
        "enrollment__offering_id",
        "enrollment__offering__subject_id",
        "enrollment__offering__subject__code",
        "enrollment__offering__subject__name",
        "enrollment__offering__instructor_id",
        "enrollment__offering__instructor__first_name",
        "enrollment__offering__instructor__last_name",
        "enrollment__offering__instructor__username",
        "enrollment__student_id",
        "enrollment__student__first_name",
        "enrollment__student__last_name",
        "enrollment__student__username",
    )
    pairs: dict = {}
    for row in rows.iterator():
        key = (row[0], row[1])
        item = pairs.get(key)
        if item is None:
            pairs[key] = item = _pair(row)
        item["new_score"] = row[3]
        item["created_at"] = row[4]
        item["entries"] += 1
    items = list(pairs.values())
    groups = current_group_names(item["student_id"] for item in items) if with_groups else {}
    for item in items:
        item["changed"] = item["old_score"] != item["new_score"]
        item["group"] = groups.get(item["student_id"], "")
    return items


def _pair(row) -> dict:
    enrollment_id, assessment, old_score, _new, first_at, sheet_kind, offering_id, subject_id, code, name = row[:10]
    teacher_id, t_first, t_last, t_username, student_id, s_first, s_last, s_username = row[10:]
    kind = sheet_kind or DEFAULT_KIND
    return {
        "key": f"{enrollment_id}:{assessment}",
        "enrollment_id": enrollment_id,
        "offering_id": offering_id,
        "assessment": assessment,
        "assessment_label": str(ExamAssessment(assessment).label) if assessment in ExamAssessment.values else "",
        "exam_kind": kind,
        "exam_kind_label": str(ExamScoreSheetKind(kind).label) if kind in ExamScoreSheetKind.values else "",
        "subject_id": subject_id,
        "subject_code": code or "",
        "subject_name": name or "",
        "teacher_id": teacher_id,
        "teacher_name": (f"{t_first or ''} {t_last or ''}".strip() or t_username or "") if teacher_id else "",
        "student_id": student_id,
        "student_first_name": s_first or "",
        "student_last_name": s_last or "",
        "student_username": s_username or "",
        "old_score": old_score,
        "new_score": None,
        "first_at": first_at,
        "created_at": first_at,
        "entries": 0,
    }


__all__ = ["appeal_entries", "appeal_instructor_ids", "appeal_pairs", "score_entries"]
