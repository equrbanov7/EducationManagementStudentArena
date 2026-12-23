"""«Yenidən imtahan cəhdi» — ön-doldurma: imtahan + tələbə (və ya qrup adı) → il, semestr, qrup, fənn, imtahan növü.

Çağıranlar: imtahan nəticələri səhifəsi (``exams.services.formal_retake``) və «Son verilən cəhd hüquqları» sətri
(imtahanı olmayan qeyddə — kağız imtahan, yalnız icazə — jurnal ``chance_subject`` ilə tapılır).
"""

from __future__ import annotations

from uuid import UUID

from django.utils import timezone

from .exam_chance_people import selected_student_ids


def _exam(organization, raw):
    from apps.exams.models import Exam
    from apps.exams.public import SECURE_EXAM_CATEGORIES

    if not str(raw or "").isdigit():
        return None
    return (
        Exam.objects.filter(
            pk=int(raw), organization=organization, exam_type_extended__in=SECURE_EXAM_CATEGORIES, is_deleted=False
        )
        .only("id", "subject_id", "exam_type_extended")
        .first()
    )


def _subject_id(raw):
    try:
        return UUID(str(raw or ""))
    except ValueError:
        return None


def resolve_prefill(organization, params) -> dict:
    """Süzgəc parametrləri üzərinə yazılacaq dəyərlər; istifadəçi qrupu özü seçibsə (``group``) heç nə dəyişmir."""
    if params.get("group"):
        return {}
    exam = _exam(organization, params.get("exam"))
    subject_id = exam.subject_id if exam is not None else _subject_id(params.get("subject"))
    student_ids = selected_student_ids(params.get("student"))
    if subject_id is None:
        return {}  # fənn məlum deyil — tələbənin təsadüfi jurnalı açılmasın
    from apps.registrar.models import CourseOffering, Enrollment

    offerings = CourseOffering.objects.filter(
        organization=organization, is_active=True, group__isnull=False, subject_id=subject_id
    )
    linked = set()
    if exam is not None:
        linked = set(type(exam).objects.filter(pk=exam.pk).values_list("journal_offerings", flat=True))
    group_name = ""
    if student_ids:
        offerings = offerings.filter(
            enrollments__student_id__in=student_ids, enrollments__status=Enrollment.Status.ENROLLED
        ).distinct()
    elif params.get("student_q"):
        group_name = params["student_q"]
        offerings = offerings.filter(group__name__iexact=group_name)
    today = timezone.localdate()
    best = max(
        offerings.select_related("period"),
        key=lambda o: (o.pk in linked, o.period.start_date <= today, o.period.start_date, str(o.pk)),
        default=None,
    )
    if best is None:
        return {}
    values = {
        "year": best.period.year_display,
        "period": str(best.period_id),
        "group": str(best.group_id),
        "offering": str(best.pk),
    }
    if exam is not None:
        values["assessment"] = exam.exam_type_extended
    if group_name:
        values["student_q"] = ""  # qrup tapıldı — bütün siyahısı görünsün
    return values


__all__ = ["resolve_prefill"]
