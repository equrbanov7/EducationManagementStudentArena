"""«Yenidən imtahan cəhdi» — «Son verilən cəhd hüquqları» cədvəli və KPI cəmləri (2026-12-23: ``exam_chance``-dən ayrılıb).

Rəsmi append-only qeydlər (``ExamChanceGrant``) + 2026-10-18-dən əvvəlki köhnə ``StudentExamAttemptGrant`` sətirləri.
"""

from django.urls import reverse
from django.utils.translation import pgettext

from apps.accounts.views._helpers.formatting import _append_query_params

RECENT_GRANT_LIMIT = 15


def grant_value(row, key):
    return row.get(key) if isinstance(row, dict) else getattr(row, key)


def legacy_grants(organization) -> dict:
    """2026-10-18 öncəsi şanslar (rəy LOW-10): rəsmi qeydi (``ExamChanceGrant``) olmayan köhnə
    ``StudentExamAttemptGrant`` sətirləri siyahıda və KPI-də itməsin — səbəb «Köhnə qeyd» kimi göstərilir."""
    from django.apps import apps as django_apps

    from apps.exams.models import StudentExamAttemptGrant

    log_model = django_apps.get_model("registrar", "ExamChanceGrant")
    logged = set(log_model.objects.filter(organization=organization).values_list("student_id", "exam_id"))
    logged_students = {student_id for student_id, _exam in logged}
    label = pgettext("accounts.exam_chance", "Köhnə qeyd (əsas yazılmayıb)")
    rows, students, attempts = [], set(), 0
    for grant in (
        StudentExamAttemptGrant.objects.filter(exam__organization=organization)
        .select_related("exam", "student", "granted_by")
        .order_by("-updated_at")
    ):
        if (grant.student_id, grant.exam_id) in logged:
            continue
        students.add(grant.student_id)
        attempts += grant.extra_attempts or 0
        granted_by = grant.granted_by
        rows.append(
            {
                "student": grant.student,
                "exam_id": grant.exam_id,
                "exam_title": grant.exam.title,
                "exam_category": grant.exam.exam_type_extended or "",
                "get_reason_display": label,
                "is_legacy": True,
                "reference_number": "",
                "reference_date": None,
                "note": "",
                "document": None,
                "extra_attempts": grant.extra_attempts,
                "granted_by_name": (
                    ((granted_by.get_full_name() or "").strip() or granted_by.username) if granted_by else ""
                ),
                "created_at": grant.updated_at,
            }
        )
    return {
        "rows": rows[:RECENT_GRANT_LIMIT],
        "count": len(rows),
        "attempts": attempts,
        "new_students": len(students - logged_students),
    }


def recent_rows(organization):
    """Son qeydlər (rəsmi + köhnə, ən yenisi əvvəl) və köhnə qeydlərin KPI cəmləri."""
    from apps.registrar.public import retake_chance

    official = retake_chance.recent(organization=organization, limit=RECENT_GRANT_LIMIT)
    legacy = legacy_grants(organization)
    rows = sorted([*official, *legacy["rows"]], key=lambda row: grant_value(row, "created_at"), reverse=True)
    return rows[:RECENT_GRANT_LIMIT], legacy


def _set(row, key, value):
    if isinstance(row, dict):
        row[key] = value
    else:
        setattr(row, key, value)  # yalnız yaddaşda — append-only qeyd SAXLANMIR


def decorate_recent(rows, identities) -> list:
    """Hər sətrə ata adı, qrup və «Şansı ver» pəncərəsini açan keçid (tələbə + imtahan) əlavə et."""
    base = reverse("accounts:profile")
    for row in rows:
        student = grant_value(row, "student")
        info = identities.get(student.pk, {})
        _set(row, "student_patronymic", info.get("patronymic", ""))
        _set(row, "student_group", info.get("group", ""))
        _set(
            row,
            "prefill_url",
            _append_query_params(
                base,
                section="exam-chance",
                chance_student=str(student.pk),
                chance_exam=str(grant_value(row, "exam_id") or ""),
                # Kağız / silinmiş imtahan / «yalnız icazə»: jurnal fənnə görə tapılır.
                chance_subject=str((None if isinstance(row, dict) else row.subject_id) or ""),
                chance_focus="grant",
            ),
        )
    return list(rows)


__all__ = ["decorate_recent", "grant_value", "legacy_grants", "recent_rows"]
