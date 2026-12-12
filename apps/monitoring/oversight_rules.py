"""«Dəyişikliklərə nəzarət» — bal / davamiyyət / imtahan balı dəyişikliklərində qeyri-adi hallar (təhlükəsizlik auditi 2026-12-12).

Sahib: «nəzarətçilər və s. nələrsə olsun baxa bilək» — jurnalda i/e, q/b, bal və imtahan nəticələrinin dəyişdirilməsini
izləmək. Bu modul YALNIZ OXUYUR: mövcud izlərdən (``AuditLog`` ``registrar.grade.*`` sətirləri, ``ExamScoreEntry``
tarixçəsi) qaydalara uyğun halları toplayır. Heç bir bal / xana dəyişmir, heç kəsə avtomatik tədbir görmür — qərarı insan verir.

Qaydalar (hədlər :data:`THRESHOLDS`):

* ``bulk`` — bir şəxs bir saat ərzində çoxlu YAZILMIŞ xananı dəyişib (ilk daxiletmə sayılmır);
* ``many_journals`` — bir şəxs bir gündə çoxlu jurnalda xana dəyişib;
* ``after_hours`` — gecə (22:00–07:00) və ya bazar günü edilən dəyişiklik;
* ``override`` — RİM-in «Data bərpası» ilə kilidli xananı dəyişməsi (hamısı göstərilir, səbəblə);
* ``refused`` — müəllimin kilidli xananı dəyişmək cəhdləri (sistem rədd edib);
* ``view_as`` — «başqasının adından» rejimində yazılmış bal sətri;
* ``exam_change`` — imtahan / Midterm balında ilk daxiletmədən sonrakı dəyişiklik (düzəliş, apellyasiya, 15 dəq., güzəşt);
* ``exam_pass`` — dəyişiklik balı keçid həddindən (``min_final_exam_score``) aşağıdan yuxarıya qaldırıb.

Sorğular ``AuditLog(organization, -created_at)`` və ``ExamScoreEntry(organization, -created_at)`` indekslərindən gedir;
pəncərə ən çox :data:`MAX_WINDOW_DAYS` gündür. ``LessonMark.updated_at`` skan edilmir (indeksi yoxdur, cədvəl böyükdür).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db import connection
from django.utils import timezone

GRADE_PREFIX = "registrar.grade."
OVERRIDE_TYPE = "registrar.grade.full-edit"
REFUSED_TYPE = "registrar.grade.mark_refused"
IMPERSONATION_KEY = "impersonated_by"

#: Hədlər — konservativ başlanğıc; yalan siqnal çox olarsa artırılır.
THRESHOLDS = {
    "bulk_cells_per_hour": 40,
    "journals_per_day": 8,
    "refused_cells_per_day": 10,
    "after_hours_start": 22,
    "after_hours_end": 7,
}
DEFAULT_WINDOW_DAYS = 2
MAX_WINDOW_DAYS = 31
#: Hər qayda üzrə göstərilən sətir tavanı (ekran şişməsin).
ROW_LIMIT = 200
#: Bir tapıntıda göstərilən jurnal keçidlərinin tavanı.
JOURNAL_LIMIT = 12
#: ``AssessmentScheme.min_final_exam_score`` defoltu — sxemi olmayan jurnal üçün.
DEFAULT_MIN_FINAL_EXAM_SCORE = 17


@dataclass(frozen=True)
class Window:
    start: datetime
    end: datetime
    date_from: date
    date_to: date


def window_for(date_from: date | None, date_to: date | None, *, today: date | None = None) -> Window:
    """``[date_from 00:00, date_to+1 00:00)`` yerli vaxtla; boşdursa son :data:`DEFAULT_WINDOW_DAYS` gün."""
    today = today or timezone.localdate()
    date_to = min(date_to or today, today)
    date_from = date_from or (date_to - timedelta(days=DEFAULT_WINDOW_DAYS - 1))
    if date_from > date_to:
        date_from, date_to = date_to, date_from
    if (date_to - date_from).days >= MAX_WINDOW_DAYS:
        date_from = date_to - timedelta(days=MAX_WINDOW_DAYS - 1)
    tz = timezone.get_current_timezone()
    start = timezone.make_aware(datetime.combine(date_from, time.min), tz)
    end = timezone.make_aware(datetime.combine(date_to + timedelta(days=1), time.min), tz)
    return Window(start=start, end=end, date_from=date_from, date_to=date_to)


def _tz_name() -> str:
    return str(timezone.get_current_timezone())


def _fetch(sql: str, params) -> list[dict]:
    with connection.cursor() as cursor:
        cursor.execute(sql, params)
        columns = [col[0] for col in cursor.description]
        return [dict(zip(columns, row)) for row in cursor.fetchall()]


#: Dəyişdirilmiş (ilk daxiletmə olmayan) xanalar — ``changes`` siyahısının hər elementi bir xanadır.
_CORRECTED_CELLS = """
WITH g AS (
    SELECT a.user_id, a.resource_id, a.created_at, a.changes
      FROM audit_auditlog a
     WHERE a.organization_id = %(org)s
       AND a.created_at >= %(start)s AND a.created_at < %(end)s
       AND a.resource_type LIKE %(prefix)s
       AND a.resource_type NOT IN (%(override)s, %(refused)s)
       AND a.user_id IS NOT NULL
       AND jsonb_typeof(a.changes) = 'array'
)
SELECT g.user_id, g.resource_id, g.created_at
  FROM g, jsonb_array_elements(g.changes) AS e
 WHERE jsonb_typeof(e) = 'object'
   AND e ? 'old'
   AND COALESCE(e->>'old', '') NOT IN ('', '—')
   AND (e->>'old') IS DISTINCT FROM (e->>'new')
"""


def _base_params(organization, window) -> dict:
    return {
        "org": str(organization.pk),
        "start": window.start,
        "end": window.end,
        "prefix": GRADE_PREFIX + "%",
        "override": OVERRIDE_TYPE,
        "refused": REFUSED_TYPE,
        "tz": _tz_name(),
    }


def _bulk(organization, window) -> list[dict]:
    sql = f"""
    WITH c AS ({_CORRECTED_CELLS})
    SELECT user_id, date_trunc('hour', created_at AT TIME ZONE %(tz)s) AS bucket,
           COUNT(*) AS cells, COUNT(DISTINCT resource_id) AS journals,
           (ARRAY_AGG(DISTINCT resource_id))[1:{JOURNAL_LIMIT}] AS journal_ids,
           MIN(created_at) AS first_at, MAX(created_at) AS last_at
      FROM c
  GROUP BY user_id, bucket
    HAVING COUNT(*) >= %(limit)s
  ORDER BY cells DESC
     LIMIT {ROW_LIMIT}
    """
    params = {**_base_params(organization, window), "limit": THRESHOLDS["bulk_cells_per_hour"]}
    return _fetch(sql, params)


def _many_journals(organization, window) -> list[dict]:
    sql = f"""
    WITH c AS ({_CORRECTED_CELLS})
    SELECT user_id, (created_at AT TIME ZONE %(tz)s)::date AS day,
           COUNT(*) AS cells, COUNT(DISTINCT resource_id) AS journals,
           (ARRAY_AGG(DISTINCT resource_id))[1:{JOURNAL_LIMIT}] AS journal_ids,
           MIN(created_at) AS first_at, MAX(created_at) AS last_at
      FROM c
  GROUP BY user_id, day
    HAVING COUNT(DISTINCT resource_id) >= %(limit)s
  ORDER BY journals DESC
     LIMIT {ROW_LIMIT}
    """
    params = {**_base_params(organization, window), "limit": THRESHOLDS["journals_per_day"]}
    return _fetch(sql, params)


def _after_hours(organization, window) -> list[dict]:
    sql = f"""
    WITH c AS ({_CORRECTED_CELLS})
    SELECT user_id, (created_at AT TIME ZONE %(tz)s)::date AS day,
           COUNT(*) AS cells, COUNT(DISTINCT resource_id) AS journals,
           (ARRAY_AGG(DISTINCT resource_id))[1:{JOURNAL_LIMIT}] AS journal_ids,
           MIN(created_at) AS first_at, MAX(created_at) AS last_at
      FROM c
     WHERE EXTRACT(HOUR FROM created_at AT TIME ZONE %(tz)s) >= %(late)s
        OR EXTRACT(HOUR FROM created_at AT TIME ZONE %(tz)s) < %(early)s
        OR EXTRACT(DOW FROM created_at AT TIME ZONE %(tz)s) = 0
  GROUP BY user_id, day
  ORDER BY cells DESC
     LIMIT {ROW_LIMIT}
    """
    params = {
        **_base_params(organization, window),
        "late": THRESHOLDS["after_hours_start"],
        "early": THRESHOLDS["after_hours_end"],
    }
    return _fetch(sql, params)


def _typed_rows(organization, window, resource_type, *, min_cells=0) -> list[dict]:
    sql = f"""
    SELECT a.user_id, (a.created_at AT TIME ZONE %(tz)s)::date AS day,
           SUM(COALESCE(NULLIF(a.new_values->>'count', '')::int,
                        CASE WHEN jsonb_typeof(a.changes) = 'array' THEN jsonb_array_length(a.changes) ELSE 1 END))
               AS cells,
           COUNT(DISTINCT a.resource_id) AS journals,
           (ARRAY_AGG(DISTINCT a.resource_id))[1:{JOURNAL_LIMIT}] AS journal_ids,
           (ARRAY_AGG(NULLIF(a.new_values->>'reason', '') ORDER BY a.created_at DESC))[1] AS sample_reason,
           MIN(a.created_at) AS first_at, MAX(a.created_at) AS last_at
      FROM audit_auditlog a
     WHERE a.organization_id = %(org)s
       AND a.created_at >= %(start)s AND a.created_at < %(end)s
       AND a.resource_type = %(rtype)s
       AND a.user_id IS NOT NULL
  GROUP BY a.user_id, day
    HAVING SUM(COALESCE(NULLIF(a.new_values->>'count', '')::int, 1)) >= %(min_cells)s
  ORDER BY cells DESC
     LIMIT {ROW_LIMIT}
    """
    params = {**_base_params(organization, window), "rtype": resource_type, "min_cells": min_cells}
    return _fetch(sql, params)


def _view_as(organization, window) -> list[dict]:
    sql = f"""
    SELECT a.user_id, (a.created_at AT TIME ZONE %(tz)s)::date AS day,
           COUNT(*) AS cells, COUNT(DISTINCT a.resource_id) AS journals,
           (ARRAY_AGG(DISTINCT a.resource_id))[1:{JOURNAL_LIMIT}] AS journal_ids,
           (ARRAY_AGG(e->%(key)s->>'username'))[1] AS real_actor,
           MIN(a.created_at) AS first_at, MAX(a.created_at) AS last_at
      FROM audit_auditlog a, jsonb_array_elements(a.changes) AS e
     WHERE a.organization_id = %(org)s
       AND a.created_at >= %(start)s AND a.created_at < %(end)s
       AND a.resource_type LIKE %(prefix)s
       AND jsonb_typeof(a.changes) = 'array'
       AND jsonb_typeof(e) = 'object' AND e ? %(key)s
  GROUP BY a.user_id, day
  ORDER BY cells DESC
     LIMIT {ROW_LIMIT}
    """
    return _fetch(sql, {**_base_params(organization, window), "key": IMPERSONATION_KEY})


def _exam_entries(organization, window):
    from apps.registrar.models import ExamScoreEntry
    from apps.registrar.models.exam_score_entry import ExamScoreEntryKind

    return (
        ExamScoreEntry.objects.filter(
            organization=organization, created_at__gte=window.start, created_at__lt=window.end
        )
        .exclude(kind=ExamScoreEntryKind.INITIAL)
        .select_related(
            "enrollment__student",
            "enrollment__offering__subject",
            "enrollment__offering__assessment_scheme",
            "entered_by",
        )
        .order_by("-created_at")
    )


def _pass_threshold(entry) -> Decimal | None:
    scheme = getattr(entry.enrollment.offering, "assessment_scheme", None)
    value = getattr(scheme, "min_final_exam_score", None)
    return Decimal(str(DEFAULT_MIN_FINAL_EXAM_SCORE if value is None else value))


def _exam_rows(organization, window) -> tuple[list[dict], list[dict]]:
    from apps.registrar.models.exam_score_entry import ExamAssessment

    changes, crossings = [], []
    for entry in _exam_entries(organization, window)[: ROW_LIMIT * 2]:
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
        }
        if len(changes) < ROW_LIMIT:
            changes.append(row)
        threshold = _pass_threshold(entry) if entry.assessment == ExamAssessment.FINAL else None
        if (
            threshold is not None
            and entry.old_score is not None
            and entry.new_score is not None
            and entry.old_score < threshold <= entry.new_score
        ):
            crossings.append({**row, "threshold": threshold})
    return changes, crossings


def _decorate(rows, users, offerings) -> list[dict]:
    for row in rows:
        user = users.get(row.get("user_id"))
        row["actor"] = (user.get_full_name() or user.username) if user else "—"
        row["actor_username"] = user.username if user else ""
        row["journals_list"] = [offerings[jid] for jid in (row.get("journal_ids") or []) if jid in offerings]
    return rows


def _lookups(groups):
    from django.contrib.auth import get_user_model

    from apps.registrar.models import CourseOffering

    user_ids, journal_ids = set(), set()
    for rows in groups:
        for row in rows:
            if row.get("user_id"):
                user_ids.add(row["user_id"])
            journal_ids.update(row.get("journal_ids") or [])
    users = {user.pk: user for user in get_user_model().objects.filter(pk__in=user_ids)}
    valid = []
    for value in journal_ids:
        try:
            from uuid import UUID

            valid.append(str(UUID(str(value))))
        except ValueError:
            continue
    offerings = {}
    for offering in CourseOffering.objects.filter(pk__in=valid).select_related("subject", "group"):
        offerings[str(offering.pk)] = {
            "id": offering.pk,
            "label": f"{offering.subject.code} — {getattr(offering.group, 'name', '') or offering.subject.name}",
        }
    return users, offerings


def build_report(organization, window: Window) -> dict:
    """Bütün qaydaların nəticəsi — ``{rule: [rows]}`` + ümumi saylar. Yalnız oxu."""
    groups = {
        "bulk": _bulk(organization, window),
        "many_journals": _many_journals(organization, window),
        "after_hours": _after_hours(organization, window),
        "override": _typed_rows(organization, window, OVERRIDE_TYPE),
        "refused": _typed_rows(organization, window, REFUSED_TYPE, min_cells=THRESHOLDS["refused_cells_per_day"]),
        "view_as": _view_as(organization, window),
    }
    users, offerings = _lookups(groups.values())
    report = {name: _decorate(rows, users, offerings) for name, rows in groups.items()}
    report["exam_change"], report["exam_pass"] = _exam_rows(organization, window)
    report["counts"] = {name: len(rows) for name, rows in report.items() if isinstance(rows, list)}
    return report


__all__ = ["DEFAULT_WINDOW_DAYS", "MAX_WINDOW_DAYS", "THRESHOLDS", "Window", "build_report", "window_for"]
