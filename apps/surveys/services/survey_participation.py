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
from .survey_breakdown import NONE_KEY, STAFF_KEY, group_label, order_keys, program_labels
from .survey_results import rate_row


def _keys_by_user(survey, user_ids) -> dict:
    """``{user_id: (program_key, year_key)}``."""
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
            result[user_id] = (row["program_id"] or NONE_KEY, row["course_year"] or NONE_KEY)
            continue
        family = families.get(user_id, set())
        key = STAFF_KEY if family - {FAMILY_STUDENTS} else NONE_KEY
        result[user_id] = (key, key)
    return result


def participation_breakdown(survey) -> dict:
    """``{"program": [rows], "course_year": [rows]}`` — hər sətir ``rate_row`` forması."""
    audience = audience_user_ids(survey)
    if not audience:
        return {"program": [], "course_year": []}
    done = set(SurveyParticipation.objects.filter(survey=survey).values_list("user_id", flat=True)) & audience
    keys = _keys_by_user(survey, audience)
    counts = {"program": defaultdict(lambda: [0, 0]), "course_year": defaultdict(lambda: [0, 0])}
    for user_id, (program_key, year_key) in keys.items():
        for dimension, key in (("program", program_key), ("course_year", year_key)):
            counts[dimension][key][0] += 1
            counts[dimension][key][1] += 1 if user_id in done else 0
    labels = program_labels(
        survey.organization_id, [key for key in counts["program"] if key not in (STAFF_KEY, NONE_KEY)]
    )
    result = {}
    for dimension, groups in counts.items():
        rows = []
        for key in order_keys(dimension, list(groups), labels):
            expected, completed = groups[key]
            rows.append(rate_row(group_label(dimension, key, labels), expected, completed, survey.anonymous))
        result[dimension] = rows
    return result
