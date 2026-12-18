"""«Müraciət statistikası» xidməti — süzgəclər, cavabsızlıq, müddətlər, yekunlar (sahib 2026-12-19).

Sahib: «ən çox nədən şikayət gəlib, həll etmə müddəti, fakültə, kafedraya qədər, adamına qədər, müəllim, tələbə,
heyət … filterləmək olsun. cavab verməyənləri hamısını ordan göstərmək».
"""

from __future__ import annotations

import datetime as dt

from django.utils import timezone, translation

import pytest

from apps.applications.constants import ApplicationStatus, EventKind
from apps.applications.models import Application, ApplicationEvent
from apps.applications.services import statistics as stats
from apps.applications.services import statistics_summary, submit
from apps.applications.tests.factories import add_member, kind_of, make_user, make_world

pytestmark = pytest.mark.django_db

ALL = {f"{stats.PREFIX}from": ""}


def _submit(world, user, code, subject):
    return submit.submit_application(
        organization=world["organization"],
        user=user,
        kind=kind_of(world, code),
        subject=subject,
        body=f"{subject} — statistika testi üçün kifayət qədər uzun mətn.",
    )


def _event(application, actor, kind, *, internal=False):
    return ApplicationEvent.objects.create(
        organization=application.organization,
        application=application,
        kind=kind,
        actor=actor,
        actor_name=actor.get_full_name() or actor.username,
        new_status=application.status,
        text="Statistika testi",
        is_internal=internal,
    )


@pytest.fixture()
def world():
    world = make_world("ast")
    organization = world["organization"]
    student_b = make_user("ast-student-b")
    add_member(
        organization,
        student_b,
        "student",
        scope_unit=world["other_tree"]["group"],
        permissions=["application.create"],
        level=10,
    )
    world["student_b"] = student_b
    world["apps"] = {
        # tələbə (a ağacı) → koordinator
        "koordinator": _submit(world, world["student"], "diger", "Seçmə fənn bloku"),
        # müəllim (kafedra a) → kafedra müdirliyi
        "kafedra": _submit(world, world["teacher"], "teqdimat", "Kafedraya təqdimat"),
        # tələbə (b ağacı) → dekanlıq
        "dekan": _submit(world, student_b, "sikayet", "Dərs prosesi ilə bağlı şikayət"),
    }
    return world


def _ids(world, **params):
    filters = stats.parse_filters({**ALL, **{f"{stats.PREFIX}{k}": v for k, v in params.items()}})
    return {str(pk) for pk in stats.filtered_queryset(world["organization"], filters).values_list("pk", flat=True)}


def _pk(world, code):
    return str(world["apps"][code].pk)


# ── Cavabsızlıq ────────────────────────────────────────────────────────────
def test_unanswered_ignores_sender_comment_forward_and_internal_note(world):
    application = world["apps"]["koordinator"]
    _event(application, world["student"], EventKind.COMMENT)  # göndərənin öz qeydi
    _event(application, world["rim"], EventKind.FORWARDED)  # yönləndirmə cavab deyil
    _event(application, world["rim"], EventKind.COMMENT, internal=True)  # daxili qeyd
    assert _pk(world, "koordinator") in _ids(world, state=stats.STATE_UNANSWERED)

    _event(application, world["rim"], EventKind.COMMENT)
    unanswered = _ids(world, state=stats.STATE_UNANSWERED)
    assert _pk(world, "koordinator") not in unanswered
    assert unanswered == {_pk(world, "kafedra"), _pk(world, "dekan")}


@pytest.mark.parametrize("kind", [EventKind.INFO_REQUESTED, EventKind.RETURNED, EventKind.RESOLVED])
def test_every_answer_kind_counts_as_an_answer(world, kind):
    _event(world["apps"]["dekan"], world["rim"], kind)
    assert _pk(world, "dekan") not in _ids(world, state=stats.STATE_UNANSWERED)


def test_overdue_needs_open_past_deadline_and_not_waiting_for_info(world):
    yesterday = timezone.localdate() - dt.timedelta(days=1)
    Application.objects.filter(pk__in=[world["apps"]["kafedra"].pk, world["apps"]["dekan"].pk]).update(
        sla_due_on=yesterday
    )
    Application.objects.filter(pk=world["apps"]["dekan"].pk).update(status=ApplicationStatus.WAITING_INFO)
    assert _ids(world, state=stats.STATE_OVERDUE) == {_pk(world, "kafedra")}


# ── Süzgəclər ──────────────────────────────────────────────────────────────
def test_family_kind_and_unit_filters(world):
    assert _ids(world, family="teacher") == {_pk(world, "kafedra")}
    assert _ids(world, family="student") == {_pk(world, "koordinator"), _pk(world, "dekan")}
    assert _ids(world, kind=str(kind_of(world, "sikayet").pk)) == {_pk(world, "dekan")}
    assert _ids(world, unit="dekan") == {_pk(world, "dekan")}


def test_sender_unit_filter_covers_the_faculty_subtree(world):
    faculty_a = world["tree"]["faculty"]
    assert _ids(world, sender_unit=str(faculty_a.pk)) == {_pk(world, "koordinator"), _pk(world, "kafedra")}
    chair_b = world["other_tree"]["chair"]
    assert _ids(world, sender_unit=str(chair_b.pk)) == {_pk(world, "dekan")}


def test_handler_filter_matches_responder_or_assignee_by_exact_username(world):
    _event(world["apps"]["koordinator"], world["rim"], EventKind.COMMENT)
    Application.objects.filter(pk=world["apps"]["dekan"].pk).update(assigned_to=world["dean"])
    assert _ids(world, handler=f"@{world['rim'].username}") == {_pk(world, "koordinator")}
    assert _ids(world, handler=f"@{world['dean'].username}") == {_pk(world, "dekan")}
    # Göndərənin öz qeydi onu «icraçı» etmir.
    _event(world["apps"]["kafedra"], world["teacher"], EventKind.COMMENT)
    assert _ids(world, handler=f"@{world['teacher'].username}") == set()


def test_default_window_is_the_current_academic_year_and_empty_from_means_unbounded():
    assert stats.academic_year_start(dt.date(2026, 8, 31)) == dt.date(2025, 9, 1)
    assert stats.academic_year_start(dt.date(2026, 9, 1)) == dt.date(2026, 9, 1)
    assert stats.parse_filters({}).date_from == stats.academic_year_start(timezone.localdate())
    unbounded = stats.parse_filters({f"{stats.PREFIX}from": ""})
    assert unbounded.date_from is None
    # Boş «Tarixdən» səhifələmə linklərində də qalır — yoxsa default geri qayıdardı.
    assert f"{stats.PREFIX}from" in unbounded.as_params(page=2)


def test_invalid_filter_values_are_dropped():
    filters = stats.parse_filters(
        {f"{stats.PREFIX}state": "x", f"{stats.PREFIX}kind": "nope", f"{stats.PREFIX}page": "z"}
    )
    assert (filters.state, filters.kind, filters.page) == ("", "", 1)


def test_duration_labels():
    with translation.override("az"):
        assert stats.duration_label(None) == "—"
        assert stats.duration_label(0.4) == "1 saatdan az"
        assert stats.duration_label(5.2) == "5 saat"
        assert stats.duration_label(72) == "3,0 gün"


# ── Yekunlar ───────────────────────────────────────────────────────────────
def test_summary_counts_breakdowns_and_responders(world):
    now = timezone.now()
    koordinator = world["apps"]["koordinator"]
    Application.objects.filter(pk=koordinator.pk).update(submitted_at=now - dt.timedelta(hours=5))
    _event(koordinator, world["rim"], EventKind.COMMENT)
    _event(koordinator, world["student"], EventKind.COMMENT)  # göndərən «cavab verən» sayılmır
    Application.objects.filter(pk=world["apps"]["dekan"].pk).update(assigned_to=world["dean"])

    with translation.override("az"):
        data = statistics_summary.summary(world["organization"], stats.parse_filters(ALL))

    assert (data["total"], data["open"], data["closed"], data["unanswered"]) == (3, 3, 0, 2)
    assert data["response_label"] == "5 saat"
    assert {row["key"]: row["count"] for row in data["by_family"]} == {"student": 2, "teacher": 1}
    faculties = {row["label"]: row["count"] for row in data["by_faculty"]}
    assert faculties == {world["tree"]["faculty"].name: 2, world["other_tree"]["faculty"].name: 1}
    assert {row["key"] for row in data["waiting_units"]} == {"kafedra", "dekan"}
    assert [row["username"] for row in data["waiting_people"]] == [world["dean"].username]
    assert [(row["username"], row["count"]) for row in data["responders"]] == [(world["rim"].username, 1)]
    assert statistics_summary.kpi_note_unanswered(data) == "açıqların 67%-i"


def test_summary_resolution_time_uses_finished_applications_only(world):
    now = timezone.now()
    dekan = world["apps"]["dekan"]
    Application.objects.filter(pk=dekan.pk).update(
        status=ApplicationStatus.RESOLVED,
        submitted_at=now - dt.timedelta(days=3),
        resolved_at=now,
        sla_due_on=timezone.localdate() + dt.timedelta(days=1),
    )
    _event(dekan, world["rim"], EventKind.RESOLVED)
    with translation.override("az"):
        data = statistics_summary.summary(world["organization"], stats.parse_filters(ALL))
    assert (data["open"], data["closed"]) == (2, 1)
    assert data["resolution_label"] == "3,0 gün"
    assert data["on_time_share"] == 100
    assert _ids(world, state=stats.STATE_CLOSED) == {_pk(world, "dekan")}


def test_empty_summary_and_page_rows(world):
    filters = stats.parse_filters({**ALL, f"{stats.PREFIX}q": "heç-bir-şey-tapılmasın"})
    assert statistics_summary.summary(world["organization"], filters) == {"total": 0}

    result = stats.page(world["organization"], stats.parse_filters(ALL))
    assert result["total"] == 3
    row = next(item for item in result["rows"] if item["id"] == _pk(world, "kafedra"))
    assert (row["family"], row["faculty"], row["chair"]) == (
        "teacher",
        world["tree"]["faculty"].name,
        world["tree"]["chair"].name,
    )
    assert row["url"].endswith(f"?section=applications&application={row['id']}")
    assert row["is_open"] and not row["is_answered"]


def test_statistics_never_mix_organizations(world):
    other = make_world("ast-other")
    _submit(other, other["student"], "diger", "Başqa təşkilatın müraciəti")
    assert _ids(world) == {_pk(world, code) for code in world["apps"]}
