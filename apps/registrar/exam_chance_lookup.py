"""«Yenidən imtahan cəhdi» bölməsinin jurnal sorğuları (sahib 2026-12-23).

Bölmə ``accounts``-dadır, jurnal modellərinə isə yalnız bu xidmətdən keçir (``apps.registrar.public``) — kontekst qapısı
``scripts/context_map.py``. Hamısı YALNIZ OXU-dur.
"""

from __future__ import annotations

from collections import defaultdict

from .models import CourseOffering, Enrollment, ExamChanceGrant


def journals(organization):
    """Təşkilatın jurnalları (fənn və semestrlə)."""
    return CourseOffering.objects.select_related("subject", "period").filter(organization=organization)


def enrolled_by_student(offering, students) -> dict:
    """``student_id`` → jurnalın aktiv qeydiyyatı."""
    rows = Enrollment.objects.filter(
        offering=offering, student__in=students, status=Enrollment.Status.ENROLLED
    ).select_related("student", "offering", "offering__subject", "organization")
    return {enrollment.student_id: enrollment for enrollment in rows}


def student_group_rows(organization, student_ids):
    """``(student_id, period_id, group_id)`` — tələbələrin aktiv jurnalları, qrup adı ilə sıralı."""
    return (
        Enrollment.objects.filter(
            organization=organization,
            student_id__in=student_ids,
            status=Enrollment.Status.ENROLLED,
            offering__is_active=True,
            offering__group__isnull=False,
        )
        .order_by("offering__group__name")
        .values_list("student_id", "offering__period_id", "offering__group_id")
        .distinct()
    )


def subject_journals(organization, subject_id, *, student_ids=(), group_name=""):
    """Fənnin aktiv qrup jurnalları; tələbələr verilibsə — onların oxuduğu, yoxsa adı uyğun gələn qrup."""
    offerings = CourseOffering.objects.filter(
        organization=organization, is_active=True, group__isnull=False, subject_id=subject_id
    )
    if student_ids:
        offerings = offerings.filter(
            enrollments__student_id__in=student_ids, enrollments__status=Enrollment.Status.ENROLLED
        ).distinct()
    elif group_name:
        offerings = offerings.filter(group__name__iexact=group_name)
    return offerings.select_related("period")


def granted_chances(organization, offering, student_ids, assessment) -> dict:
    """``student_id`` → bu fənn və növ üzrə verilmiş rəsmi şanslar (yenidən köhnəyə)."""
    found = defaultdict(list)
    for grant in (
        ExamChanceGrant.objects.filter(
            organization=organization,
            student_id__in=student_ids,
            subject_id=offering.subject_id,
            exam_category=assessment,
        )
        .select_related("application")
        .order_by("-created_at")
    ):
        found[grant.student_id].append(grant)
    return found


__all__ = ["enrolled_by_student", "granted_chances", "journals", "student_group_rows", "subject_journals"]
