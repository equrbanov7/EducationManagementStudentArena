"""Tələbənin aktiv akademik qrupu — başqa tətbiqlər üçün oxu müqaviləsi (laboratoriya yarışı, 2026-12-25)."""

from __future__ import annotations

from .models import StudentAcademicRecord


def active_student_group(user, organization):
    """Aktiv (``enrolled``) qeydin qrupu, valideyn vahidləri ilə birgə; yoxdursa ``None``. İlk qeyd ev qrupudur."""
    record = (
        StudentAcademicRecord.objects.filter(
            organization=organization, student=user, is_active=True, status="enrolled", group__isnull=False
        )
        .select_related("group__parent__parent")
        .order_by("created_at")
        .first()
    )
    return record.group if record else None


__all__ = ["active_student_group"]
