"""Ümumi sorğunun iştirakı ixtisas və kurs üzrə (sahib 2026-12-03).

Mənbə — iştirak qəbzi (``SurveyParticipation``, «kim doldurdu») və auditoriya; cavabın MƏZMUNU
oxunmur. Ona görə bölgü BÜTÜN respondentlər üçündür (snapshot-dan əvvəlki köhnə göndərişlər də
daxil): tələbə — aktiv akademik qeydinin ixtisası / kursu, müəllim və heyət — «Əməkdaş» sətri,
akademik qeydi olmayan tələbə — «Bölgüsüz». Anonim sorğuda saylar səbətlə, faiz 5-ə yuvarlaq
(``survey_results.rate_row`` ilə eyni qayda).
"""

from __future__ import annotations

from collections import defaultdict

from .. import registrar_bridge as bridge
from ..models import SurveyParticipation
from .audience import FAMILY_STUDENTS, audience_user_ids, user_families
from .survey_breakdown import (
    DIMENSIONS,
    NONE_KEY,
    STAFF_KEY,
    group_label,
    order_keys,
    program_course_key,
    program_labels,
    split_program_course,
)
from .survey_results import rate_row

PARTICIPATION_DIMENSIONS = ("program", "course_year", "language", "program_course")


def _keys_by_user(survey, user_ids) -> dict:
    """``{user_id: {ölçü: açar}}`` — ``program`` / ``course_year`` / ``language`` / ``program_course``."""
    organization = survey.organization_id
    records = {}
    for row in bridge.active_student_rows(organization, user_ids if len(user_ids) <= 500 else None):
        if row["student_id"] in user_ids:
            records.setdefault(row["student_id"], row)
    others = set(user_ids) - set(records)
    families = user_families(organization, others) if others else {}
    result = {}
    for user_id in user_ids:
        row = records.get(user_id)
        if row is not None:
            result[user_id] = {
                "program": row["program_id"] or NONE_KEY,
                "course_year": row["course_year"] or NONE_KEY,
                "language": row["language"] or NONE_KEY,
                "program_course": program_course_key(row["program_id"], row["course_year"]) or NONE_KEY,
            }
            continue
        family = families.get(user_id, set())
        key = STAFF_KEY if family - {FAMILY_STUDENTS} else NONE_KEY
        result[user_id] = dict.fromkeys(PARTICIPATION_DIMENSIONS, key)
    return result


def participation_breakdown(survey, dimensions=DIMENSIONS, *, exact=False) -> dict:
    """``{ölçü: [rows]}`` — hər sətir ``rate_row`` forması; ölçülər ``PARTICIPATION_DIMENSIONS``-dən."""
    dimensions = tuple(dim for dim in dimensions if dim in PARTICIPATION_DIMENSIONS)
    audience = audience_user_ids(survey)
    if not audience:
        return {dim: [] for dim in dimensions}
    done = set(SurveyParticipation.objects.filter(survey=survey).values_list("user_id", flat=True)) & audience
    keys = _keys_by_user(survey, audience)
    counts = {dim: defaultdict(lambda: [0, 0]) for dim in dimensions}
    for user_id, by_dim in keys.items():
        for dimension in dimensions:
            counts[dimension][by_dim[dimension]][0] += 1
            counts[dimension][by_dim[dimension]][1] += 1 if user_id in done else 0
    wanted = set()
    for dimension in ("program", "program_course"):
        for key in counts.get(dimension, {}):
            if key not in (STAFF_KEY, NONE_KEY):
                wanted.add(key if dimension == "program" else split_program_course(key)[0])
    labels = program_labels(survey.organization_id, list(wanted))
    result = {}
    for dimension, groups in counts.items():
        rows = []
        for key in order_keys(dimension, list(groups), labels):
            expected, completed = groups[key]
            label = group_label(dimension, key, labels)
            rows.append(rate_row(label, expected, completed, survey.anonymous and not exact, exact=exact))
        result[dimension] = rows
    return result
