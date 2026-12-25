"""«Akademik qeydlər» tələbə səhifəsinin registrar oxuları (sahib 2026-12-25) — ``accounts`` modellərə birbaşa toxunmur."""

from __future__ import annotations

from .exam_score_roster import file_url
from .models import (
    AssessmentComponent,
    ComponentKind,
    Enrollment,
    EnrollmentKind,
    RecordsCorrectionEntry,
    StudentAcademicRecord,
    Subject,
)


def primary_record(organization, student):
    """Tələbənin əsas akademik qeydi (aktiv, sonra ən yeni) və ya ``None``."""
    return (
        StudentAcademicRecord.objects.filter(organization=organization, student=student)
        .select_related("group", "program")
        .order_by("-is_active", "-created_at")
        .first()
    )


def organization_ids_with_students():
    """Aktiv tələbə qeydi olan təşkilatların id sorğusu."""
    return StudentAcademicRecord.objects.filter(is_active=True).order_by().values("organization_id")


def enrollment_places(organization, enrollment_ids) -> dict:
    """``{enrollment_id: {...}}`` — balın yığıldığı qrup (BİR sorğu)."""
    rows = Enrollment.objects.filter(organization=organization, pk__in=[pk for pk in enrollment_ids if pk]).values(
        "pk", "kind", "offering_id", "offering__group_id", "offering__group__name", "source_group__name"
    )
    return {
        row["pk"]: {
            "offering_id": row["offering_id"],
            "group_id": row["offering__group_id"],
            "group_name": row["offering__group__name"] or "",
            "source_name": row["source_group__name"] or "",
            "is_retake": row["kind"] == EnrollmentKind.RETAKE,
        }
        for row in rows
    }


def corrections(organization, enrollment_ids) -> dict:
    """``{enrollment_id: [düzəliş, …]}`` — «Düzəlt» ilə edilmiş dəyişikliklər, yenidən köhnəyə (BİR sorğu)."""
    found: dict = {}
    rows = RecordsCorrectionEntry.objects.filter(
        organization=organization, enrollment_id__in=[pk for pk in enrollment_ids if pk]
    ).order_by("-created_at")
    for row in rows:
        found.setdefault(row.enrollment_id, []).append(
            {
                "cell": row.get_cell_display(),
                "old": row.old_score,
                "new": row.new_score,
                "reason": row.reason,
                "at": row.created_at,
                "document_url": file_url(row.document),
            }
        )
    return found


def entry_open_offerings(organization, offering_ids) -> set:
    """Giriş balı arxiv komponentindən gələn açılışlar — dəqiq bir rubriksiz GENERIC komponent (BİR sorğu)."""
    counts: dict = {}
    rows = AssessmentComponent.objects.filter(
        organization=organization, offering_id__in=[pk for pk in offering_ids if pk], kind=ComponentKind.GENERIC
    ).values_list("offering_id", "rubric_id")
    for offering_id, rubric_id in rows:
        counts.setdefault(offering_id, []).append(rubric_id)
    return {offering_id for offering_id, rubrics in counts.items() if rubrics == [None]}


def belongs_to_student(organization, student, enrollment_id) -> bool:
    return Enrollment.objects.filter(organization=organization, student=student, pk=enrollment_id).exists()


def subjects(organization, *, student_ids=None):
    """Təşkilatın fənləri; ``student_ids`` verilibsə yalnız həmin tələbələrin götürdükləri."""
    query = Subject.objects.filter(organization=organization)
    if student_ids is None:
        return query
    taken = Enrollment.objects.filter(organization=organization, student_id__in=student_ids).exclude(
        status=Enrollment.Status.DROPPED
    )
    return query.filter(pk__in=taken.order_by().values("offering__subject_id"))


__all__ = [
    "belongs_to_student",
    "corrections",
    "enrollment_places",
    "entry_open_offerings",
    "organization_ids_with_students",
    "primary_record",
    "subjects",
]
