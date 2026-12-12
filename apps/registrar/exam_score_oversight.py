"""İmtahan balı dəyişikliklərinin oxu sorğusu — «Dəyişikliklərə nəzarət» üçün (təhlükəsizlik auditi 2026-12-12).

Registrar modelləri yalnız burada oxunur; kabinet ``apps.registrar.public.exam_score_oversight`` fasadından çağırır.
YALNIZ OXU: ``ExamScoreEntry(organization, created_at)`` indeksi üzərindən, ilk daxiletmə (``initial``) istisna.
"""

from __future__ import annotations

from decimal import Decimal
from uuid import UUID


def _entries(organization, start, end):
    from .models import ExamScoreEntry
    from .models.exam_score_entry import ExamScoreEntryKind

    return (
        ExamScoreEntry.objects.filter(organization=organization, created_at__gte=start, created_at__lt=end)
        .exclude(kind=ExamScoreEntryKind.INITIAL)
        .select_related(
            "enrollment__student",
            "enrollment__offering__subject",
            "enrollment__offering__assessment_scheme",
            "entered_by",
        )
        .order_by("-created_at")
    )


def _pass_threshold(entry, default_pass) -> Decimal:
    scheme = getattr(entry.enrollment.offering, "assessment_scheme", None)
    value = getattr(scheme, "min_final_exam_score", None)
    return Decimal(str(default_pass if value is None else value))


def change_rows(organization, start, end, *, limit, default_pass) -> tuple[list[dict], list[dict]]:
    """``(dəyişikliklər, keçid həddini aşanlar)`` — ekran sətirləri (dict)."""
    from .models.exam_score_entry import ExamAssessment

    changes, crossings = [], []
    for entry in _entries(organization, start, end)[: limit * 2]:
        offering = entry.enrollment.offering
        student = entry.enrollment.student
        row = {
            "created_at": entry.created_at,
            "kind": entry.kind,
            "kind_label": entry.get_kind_display(),
            "assessment_label": entry.get_assessment_display(),
            "old": entry.old_score,
            "new": entry.new_score,
            "actor": entry.entered_by_name or (entry.entered_by.get_full_name() if entry.entered_by else ""),
            "student": (student.get_full_name() or student.username) if student else "",
            "subject": f"{offering.subject.code} — {offering.subject.name}",
            "offering_id": offering.pk,
            "has_evidence": bool(entry.evidence),
            "note": (entry.note or "")[:300],
        }
        if len(changes) < limit:
            changes.append(row)
        threshold = _pass_threshold(entry, default_pass) if entry.assessment == ExamAssessment.FINAL else None
        if (
            threshold is not None
            and entry.old_score is not None
            and entry.new_score is not None
            and entry.old_score < threshold <= entry.new_score
        ):
            crossings.append({**row, "threshold": threshold})
    return changes, crossings


def offering_labels(values) -> dict:
    """Jurnal id-ləri (mətn) → ``{"id", "label"}``; UUID olmayan dəyər atılır."""
    from .models import CourseOffering

    valid = []
    for value in values:
        try:
            valid.append(str(UUID(str(value))))
        except ValueError:
            continue
    labels = {}
    for offering in CourseOffering.objects.filter(pk__in=valid).select_related("subject", "group"):
        labels[str(offering.pk)] = {
            "id": offering.pk,
            "label": f"{offering.subject.code} — {getattr(offering.group, 'name', '') or offering.subject.name}",
        }
    return labels


__all__ = ["change_rows", "offering_labels"]
