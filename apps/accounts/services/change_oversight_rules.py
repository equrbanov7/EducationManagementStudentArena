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
* ``exam_pass`` — dəyişiklik balı keçid həddindən (``min_final_exam_score``) aşağıdan yuxarıya qaldırıb;
* ``late_flush`` — imtahan vaxtı bitəndən sonra «oflayn idim» bayrağı ilə qəbul olunan cavablar (EXAMS-02);
* ``retake_appeal`` — 25 % təkrar imtahan nəticəsinin apellyasiya ilə dəyişməsi (səbəb + sənəd var/yox).

Sorğular ``AuditLog(organization, -created_at)`` və ``ExamScoreEntry(organization, -created_at)`` indekslərindən gedir;
pəncərə ən çox :data:`MAX_WINDOW_DAYS` gündür. ``LessonMark.updated_at`` skan edilmir (indeksi yoxdur, cədvəl böyükdür).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta

from django.db import connection
from django.utils import timezone

GRADE_PREFIX = "registrar.grade."
OVERRIDE_TYPE = "registrar.grade.full-edit"
REFUSED_TYPE = "registrar.grade.mark_refused"
IMPERSONATION_KEY = "impersonated_by"
#: ``AuditLog.reason`` dəyərləri (``apps.exams.services.offline_late_flush`` / ``apps.registrar.retake_results``).
LATE_FLUSH_REASONS = ("exam_attempt_offline_late_sync", "exam_attempt_offline_late_open")
RETAKE_APPEAL_REASON = "retake_result_appeal"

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


def _audit_events(organization, window, reasons) -> list[dict]:
    """Ayrı-ayrı audit hadisələri (qruplaşdırılmır) — ``reason`` dəqiq uyğunluğu, yeni → köhnə."""
    sql = f"""
    SELECT a.user_id, a.created_at, a.reason, a.resource_repr, a.old_values, a.new_values
      FROM audit_auditlog a
     WHERE a.organization_id = %(org)s
       AND a.created_at >= %(start)s AND a.created_at < %(end)s
       AND a.reason = ANY(%(reasons)s)
  ORDER BY a.created_at DESC
     LIMIT {ROW_LIMIT}
    """
    return _fetch(sql, {**_base_params(organization, window), "reasons": list(reasons)})


def _json(value) -> dict:
    """Xam SQL ``jsonb`` sütunu mətn kimi qaytara bilər — dict-ə çevrilir (səhv / boş → ``{}``)."""
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def _late_flush_detail(row) -> dict:
    values = _json(row.get("new_values"))
    late = values.get("late_seconds")
    return {
        "late_seconds": late if isinstance(late, int) else None,
        "attempt_closed": row.get("reason") == LATE_FLUSH_REASONS[0],
        "offline_reason": str(_json(values.get("meta")).get("offline_reason") or "")[:64],
    }


def _retake_detail(row) -> dict:
    old, new = _json(row.get("old_values")), _json(row.get("new_values"))
    return {
        "old": old.get("result_score"),
        "new": new.get("result_score"),
        "note": str(new.get("note") or "")[:500],
        "has_document": bool(new.get("has_document")),
    }


def _exam_rows(organization, window) -> tuple[list[dict], list[dict]]:
    from apps.registrar.public import exam_score_oversight

    return exam_score_oversight.change_rows(
        organization, window.start, window.end, limit=ROW_LIMIT, default_pass=DEFAULT_MIN_FINAL_EXAM_SCORE
    )


def _decorate(rows, users, offerings) -> list[dict]:
    for row in rows:
        user = users.get(row.get("user_id"))
        row["actor"] = (user.get_full_name() or user.username) if user else "—"
        row["actor_username"] = user.username if user else ""
        row["journals_list"] = [offerings[jid] for jid in (row.get("journal_ids") or []) if jid in offerings]
    return rows


def _lookups(groups):
    from django.contrib.auth import get_user_model

    from apps.registrar.public import exam_score_oversight

    user_ids, journal_ids = set(), set()
    for rows in groups:
        for row in rows:
            if row.get("user_id"):
                user_ids.add(row["user_id"])
            journal_ids.update(row.get("journal_ids") or [])
    users = {user.pk: user for user in get_user_model().objects.filter(pk__in=user_ids)}
    offerings = exam_score_oversight.offering_labels(journal_ids)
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
        "late_flush": _audit_events(organization, window, LATE_FLUSH_REASONS),
        "retake_appeal": _audit_events(organization, window, (RETAKE_APPEAL_REASON,)),
    }
    users, offerings = _lookups(groups.values())
    report = {name: _decorate(rows, users, offerings) for name, rows in groups.items()}
    for row in report["late_flush"]:
        row.update(_late_flush_detail(row))
    for row in report["retake_appeal"]:
        row.update(_retake_detail(row))
    report["exam_change"], report["exam_pass"] = _exam_rows(organization, window)
    report["counts"] = {name: len(rows) for name, rows in report.items() if isinstance(rows, list)}
    return report


__all__ = ["DEFAULT_WINDOW_DAYS", "MAX_WINDOW_DAYS", "THRESHOLDS", "Window", "build_report", "window_for"]
