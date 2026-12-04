"""Sahib 2026-12-05 — dekanlıqlara «Qrupların kursunun dəqiqləşdirilməsi» müraciəti + Word cədvəli."""

from __future__ import annotations

import io
from datetime import date

from django.core.management import call_command

import pytest

from apps.applications import group_course_check_20261205 as check
from apps.applications.models import Application
from apps.applications.services import access
from apps.applications.tests.factories import make_unit, make_world
from apps.registrar.models import Curriculum, Program, StudentAcademicRecord
from core.constants import OrgUnitType

pytestmark = pytest.mark.django_db

COMMAND = "send_group_course_check_20261205"


def _cohort(course: int) -> str:
    today = date.today()
    start = today.year if today.month >= 9 else today.year - 1
    return f"23{(start - course + 1) % 10}"


@pytest.fixture
def world():
    world = make_world("course-check")
    org = world["organization"]
    program = Program.objects.create(organization=org, code="P-cc", name="İnformatika")
    curriculum = Curriculum.objects.create(organization=org, program=program, admission_year=2024)
    world["tree"]["group"].name = f"{_cohort(2)} İ"
    world["tree"]["group"].save()
    college = make_unit(org, "Kollec", OrgUnitType.FACULTY)
    college_group = make_unit(org, "726A", OrgUnitType.GROUP, parent=college)
    junk = make_unit(org, "test1543", OrgUnitType.GROUP, parent=world["tree"]["faculty"])
    groups = [world["tree"]["group"], world["tree"]["group"], world["other_tree"]["group"], college_group, junk]
    for index, group in enumerate(groups):
        student = world["student"] if index == 0 else _student(org, index)
        StudentAcademicRecord.objects.create(
            organization=org, student=student, program=program, curriculum=curriculum, group=group, admission_year=1950
        )
    return world


def _student(org, index):
    from apps.applications.tests.factories import add_member, make_user

    user = make_user(f"course-check-s{index}")
    add_member(org, user, "student", level=10)
    return user


def _run(world, *extra):
    out = io.StringIO()
    call_command(COMMAND, "--org", world["organization"].slug, "--actor", world["rim"].username, *extra, stdout=out)
    return out.getvalue()


def test_master_group_pattern():
    assert check.MASTER_GROUP.match("632/5 İ")
    assert check.MASTER_GROUP.match("209/6KP")
    assert not check.MASTER_GROUP.match("3/336F1")
    assert not check.MASTER_GROUP.match("233 İ az")


def test_collect_groups_by_school_skips_college_and_junk(world):
    schools, skipped = check.collect(world["organization"], academic_year=str(date.today().year))
    assert set(schools) == {world["tree"]["faculty"].name, world["other_tree"]["faculty"].name}
    rows = schools[world["tree"]["faculty"].name][1]
    assert [(row.group, row.students) for row in rows] == [(world["tree"]["group"].name, 2)]
    assert skipped["skipped_school"] == 1 and skipped["junk_group"] == 1
    other = schools[world["other_tree"]["faculty"].name][1]
    assert other[0].course is None and other[0].status == "unknown"


def test_docx_is_a_word_file(world):
    rows = [check.Row(group="233 İ", program="İnformatika", form="Əyani", students=3, course=4, master=False)]
    assert check.build_docx("Fakültə a", rows, date_label="05.12.2026")[:2] == b"PK"


def test_dry_run_sends_nothing_and_reports_missing_handlers(world):
    output = _run(world)
    assert "mode=dry_run" in output
    assert f"name={world['tree']['faculty'].name} " in output and "status=ready" in output
    assert "status=no_handler" in output  # «Fakültə b»-də dekanlıq emalçısı yoxdur → göndərilmir
    assert not Application.objects.exists()


def test_apply_sends_one_dean_office_application_with_word_file_once(world):
    _run(world, "--apply")
    application = Application.objects.get()
    assert application.created_by_id == world["rim"].pk
    assert application.current_unit.code == "dekan"
    assert application.current_scope_unit_id == world["tree"]["faculty"].pk
    assert application.subject == check.SUBJECT.format(school=world["tree"]["faculty"].name)
    assert "12.12.2026" in application.body and "QKU E-Universitet" in application.body
    attachment = application.attachments.get()
    assert attachment.original_name.endswith(".docx")
    assert access.can_view(world["dean"], application)
    assert not access.can_view(world["chair_head"], application)  # kafedra görmür

    output = _run(world, "--apply")  # təkrar — ikinci müraciət yaranmır
    assert "status=already_sent" in output
    assert Application.objects.count() == 1
