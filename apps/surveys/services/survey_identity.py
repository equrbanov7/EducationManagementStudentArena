"""Gündəlik iştirak və sahibin «kim cavab verib» paneli (sahib 2026-12-03).

* :func:`daily_participation` — hər gün neçə nəfər doldurub, yığılan cəm və auditoriyaya görə faiz
  (mənbə — iştirak qəbzi ``SurveyParticipation.completed_on``; cavabın MƏZMUNU oxunmur). Nəticəyə baxan
  hər kəs görür; anonim sorğuda sahibdən başqasına saylar səbətlə, faiz 5-ə yuvarlaq.
* :func:`owner_panel` — YALNIZ ``survey_seal.is_identity_owner`` (çağıran yoxlayır, burada da FAIL-CLOSED
  təkrar yoxlanılır): iştirakçıların adları (fakültə / ixtisas / kurs / qrup, tarix) və «gizlilik keçidi»
  açıq olanda hər cavabın sahibi — məxfi sorğuda möhür açılır, şəxsli sorğuda ``respondent``-dən.
  Hələ buferdə olan (partiyası yığılmamış) cavablar da göstərilir. Heç bir audit / log yazılmır.
"""

from __future__ import annotations

import datetime
from collections import Counter

from django.contrib.auth import get_user_model
from django.db.models import Q
from django.utils import timezone

from core.person_names import person_label_from_parts

from .. import registrar_bridge as bridge
from ..models import SurveyParticipation, SurveyPendingSubmission, SurveySubmission, SurveySubmissionAnswer
from .analytics_guard import count_bucket, round5
from .anonymity import test_answers_counted
from .audience import audience_user_ids, unit_labels
from .audience_scope import test_account_q
from .survey_breakdown import program_labels, year_label
from .survey_seal import is_identity_owner, unseal
from .survey_snapshot import from_payload

MAX_DAYS = 180
MAX_PEOPLE = 5000


def _test_filter():
    """Test hesablarını çıxaran şərt; «test cavabları hesabata düşsün» yanılıdırsa heç kəsi çıxarmır."""
    return Q(pk__in=[]) if test_answers_counted() else test_account_q("user__")


def daily_participation(survey, *, exact=False, expected=None, today=None) -> dict:
    """``{"rows": [{"day", "count", "total", "rate", "pct_of_max"}], "peak", "expected", "days"}``."""
    today = today or timezone.localdate()
    counts = Counter(
        SurveyParticipation.objects.filter(survey=survey)
        .exclude(_test_filter())
        .values_list("completed_on", flat=True)
        .iterator()
    )
    if expected is None:
        expected = len(audience_user_ids(survey))
    start = survey.opens_on or (min(counts) if counts else None)
    end = min(today, survey.closes_on) if survey.closes_on else today
    if counts:
        end = max(end, max(counts))
    if start is None or end < start:
        return {"rows": [], "peak": 0, "expected": expected, "days": 0}
    if (end - start).days >= MAX_DAYS:
        start = end - datetime.timedelta(days=MAX_DAYS - 1)
    anonymous = survey.anonymous and not exact
    rows, total = [], sum(count for day, count in counts.items() if day < start)
    peak = max([counts.get(start + datetime.timedelta(days=i), 0) for i in range((end - start).days + 1)] or [0])
    day = start
    while day <= end:
        count = counts.get(day, 0)
        total += count
        rate = (total / expected) if expected else None
        rows.append(
            {
                "day": day,
                "count": count_bucket(count) if anonymous and count else count,
                "total": count_bucket(total) if anonymous else total,
                "rate": (round5(rate) if anonymous else round(100.0 * rate, 1)) if rate is not None else None,
                "bar": count if not anonymous else 0,
                "is_today": day == today,
            }
        )
        day += datetime.timedelta(days=1)
    rows.reverse()  # ən yeni gün yuxarıda
    return {
        "rows": rows,
        "peak": peak if not anonymous else 0,
        "expected": count_bucket(expected) if anonymous else expected,
        "days": len(rows),
        "exact": not anonymous,
    }


# ── Sahib paneli ────────────────────────────────────────────────────────────


def _people(user_ids) -> dict:
    user_model = get_user_model()
    rows = user_model.objects.filter(pk__in=list(user_ids)).values_list(
        "pk", "last_name", "first_name", "profile__patronymic", user_model.USERNAME_FIELD
    )
    return {
        pk: {"name": person_label_from_parts(last, first, patronymic or "", username), "username": username}
        for pk, last, first, patronymic, username in rows
    }


def _places(organization_id, user_ids) -> dict:
    """``{user_id: {"faculty", "program", "course", "group"}}`` — aktiv akademik qeyddən (etiketlərlə)."""
    rows = {}
    for row in bridge.active_student_rows(organization_id, list(user_ids)):
        rows.setdefault(row["student_id"], row)
    group_ids = {row["group_id"] for row in rows.values() if row["group_id"]}
    faculty_of = bridge.faculties_for_units(group_ids) if group_ids else {}
    units = unit_labels(organization_id, [str(pk) for pk in group_ids | {pk for pk in faculty_of.values() if pk}])
    programs = program_labels(organization_id, {row["program_id"] for row in rows.values() if row["program_id"]})
    result = {}
    for user_id, row in rows.items():
        faculty = faculty_of.get(row["group_id"]) if row["group_id"] else None
        result[user_id] = {
            "faculty": units.get(str(faculty), "") if faculty else "",
            "program": programs.get(str(row["program_id"]), "") if row["program_id"] else "",
            "course": year_label(row["course_year"]) if row["course_year"] else "",
            "group": units.get(str(row["group_id"]), "") if row["group_id"] else "",
        }
    return result


def participants(survey) -> list:
    """Sorğunu dolduranlar (ad, istifadəçi adı, fakültə / ixtisas / kurs / qrup, tarix) — ən yeni yuxarıda."""
    rows = list(
        SurveyParticipation.objects.filter(survey=survey)
        .exclude(_test_filter())
        .order_by("-completed_on", "user_id")
        .values_list("user_id", "completed_on")[:MAX_PEOPLE]
    )
    ids = {user_id for user_id, _day in rows}
    people, places = _people(ids), _places(survey.organization_id, ids)
    return [
        {
            "user_id": user_id,
            "day": day,
            **people.get(user_id, {"name": "—", "username": ""}),
            **places.get(user_id, {"faculty": "", "program": "", "course": "", "group": ""}),
        }
        for user_id, day in rows
    ]


def _answers_by_submission(questions, submission_ids) -> dict:
    from .answer_labels import answer_label

    by_id = {question.pk: question for question in questions}
    result: dict = {}
    for submission_id, question_id, number, choices, text in SurveySubmissionAnswer.objects.filter(
        submission_id__in=submission_ids
    ).values_list("submission_id", "question_id", "number", "choices", "text"):
        question = by_id.get(question_id)
        if question is not None:
            result.setdefault(submission_id, {})[question_id] = answer_label(
                question, number, choices, text, compact=True
            )
    return result


def _pending_answers(questions, payload_rows) -> dict:
    from .answer_labels import answer_label

    by_id = {str(question.pk): question for question in questions}
    result = {}
    for index, rows in enumerate(payload_rows):
        given = {}
        for item in rows or []:
            if not isinstance(item, (list, tuple)) or len(item) != 4:
                continue
            question = by_id.get(str(item[0]))
            if question is not None:
                given[question.pk] = answer_label(question, item[1], item[2], item[3], compact=True)
        result[index] = given
    return result


def revealed_answers(survey) -> dict:
    """Hər cavabın sahibi + cavabları: ``{"questions": [...], "rows": [...], "unknown": int}``."""
    questions = list(survey.template.questions.order_by("order", "code"))
    entries = []  # (user_id | None, answers dict, pending)
    if survey.anonymous:
        submissions = list(SurveySubmission.objects.filter(survey=survey).values_list("pk", "sealed"))
        answers = _answers_by_submission(questions, [pk for pk, _sealed in submissions])
        entries.extend((unseal(sealed), answers.get(pk, {}), False) for pk, sealed in submissions)
        pending = list(SurveyPendingSubmission.objects.filter(survey=survey).values_list("payload", flat=True))
        payload_answers = _pending_answers(questions, [(row or {}).get("answers") for row in pending])
        for index, row in enumerate(pending):
            profile = from_payload((row or {}).get("profile"))
            entries.append((unseal(profile.get("sealed")), payload_answers.get(index, {}), True))
    else:
        submissions = list(
            SurveySubmission.objects.filter(survey=survey).values_list("pk", "respondent_id", "submitted_at")
        )
        answers = _answers_by_submission(questions, [pk for pk, _user, _at in submissions])
        entries.extend((user_id, answers.get(pk, {}), False) for pk, user_id, _at in submissions)
    ids = {user_id for user_id, _a, _p in entries if user_id}
    people, places = _people(ids), _places(survey.organization_id, ids)
    rows = []
    for user_id, given, pending in entries[:MAX_PEOPLE]:
        person = people.get(user_id) if user_id else None
        rows.append(
            {
                "name": person["name"] if person else "",
                "username": person["username"] if person else "",
                "known": bool(person),
                "pending": pending,
                "place": places.get(user_id, {}) if user_id else {},
                "answers": [given.get(question.pk, "") for question in questions],
            }
        )
    rows.sort(key=lambda row: (not row["known"], row["name"].casefold()))
    return {
        "questions": questions,
        "rows": rows,
        "unknown": sum(1 for row in rows if not row["known"]),
    }


def owner_panel(survey, request, *, reveal=False) -> dict | None:
    """Sahib paneli — sahib deyilsə ``None`` (FAIL-CLOSED)."""
    if not is_identity_owner(getattr(request, "user", None), request):
        return None
    people = participants(survey)
    can_reveal = (survey.anonymous and survey.confidential) or not survey.anonymous
    panel = {
        "participants": people,
        "count": len(people),
        "can_reveal": can_reveal,
        "reveal": bool(reveal and can_reveal),
        "toggle_url": _toggle_url(request, not reveal),
    }
    if panel["reveal"]:
        panel["revealed"] = revealed_answers(survey)
    return panel


def _toggle_url(request, on) -> str:
    params = request.GET.copy()
    params.pop("sv_reveal", None)
    if on:
        params["sv_reveal"] = "1"
    return f"{request.path}?{params.urlencode()}#svb-owner"
