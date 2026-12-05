"""MR-001175 davamı: ``switch_felsefe_syllabus_20261205`` — Fəlsəfə jurnalları yeni ilin sillabusuna (hamısı/heç biri)."""

from __future__ import annotations

import pathlib
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase
from django.utils import timezone

import pytest

from apps.organizations.models import AcademicPeriod
from apps.registrar import felsefe_syllabus_switch_2026_12_05 as switch
from apps.registrar.models import CourseOffering
from apps.syllabus.constants import SyllabusStatus
from apps.syllabus.models import ApprovalSource, Syllabus, SyllabusShare, SyllabusVersion
from apps.syllabus.public import student_syllabus_map, syllabus_for_offering
from apps.syllabus.tests.reuse_fixtures import build_world
from core.constants import AcademicPeriodType

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "syllabus_switch: "


def _parse(text: str) -> tuple[dict, str]:
    counts, batch = {}, ""
    for line in text.splitlines():
        if not line.startswith(PREFIX) or "mode=" in line:
            continue
        body = line[len(PREFIX) :]
        if body.startswith("batch="):
            batch = body.split("=", 1)[1]
            continue
        counts.update(pair.split("=", 1) for pair in body.split())
    return counts, batch


class SpecTest(SimpleTestCase):
    def test_constants(self):
        self.assertEqual(switch.TEACHER_ID, 8143)
        self.assertEqual((switch.OLD_YEAR, switch.NEW_YEAR), ("2025/2026", "2026/2027"))

    def test_workflow_wiring(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - switch_felsefe_syllabus_20261205\n", text)
        self.assertIn("            switch_felsefe_syllabus_20261205)\n", text)
        self.assertIn('[ "$COMMAND" = "switch_felsefe_syllabus_20261205" ]', text)
        self.assertIn("|syllabus_switch|", text)
        self.assertIn("^sylsw-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$", text)


def _approved(world, *, period, offering):
    syllabus = Syllabus.objects.create(
        organization=world["org"],
        chair_unit=world["chair"],
        author=world["teacher"],
        subject=world["subject"],
        period=period,
        offering=offering,
    )
    version = SyllabusVersion.objects.create(
        organization=world["org"],
        syllabus=syllabus,
        major=1,
        minor=0,
        status=SyllabusStatus.APPROVED,
        locked_at=timezone.now(),
        approved_at=timezone.now(),
        approved_by=world["head"],
        approval_source=ApprovalSource.HUMAN,
    )
    syllabus.approved_version = version
    syllabus.current_version = version
    syllabus.save(update_fields=["approved_version", "current_version"])
    return syllabus


@pytest.fixture
def world(monkeypatch):
    value = build_world("fls-switch")
    org, teacher = value["org"], value["teacher"]
    groups, subject = value["groups"], value["subject"]
    newer = AcademicPeriod.objects.create(
        organization=org,
        name="Payız",
        period_type=AcademicPeriodType.SEMESTER,
        academic_year="2026/2027",
        start_date="2026-09-01",
        end_date="2027-01-31",
    )

    def offering(group):
        return CourseOffering.objects.create(
            organization=org, subject=subject, period=newer, group=group, instructor=teacher, lesson_hours=60
        )

    current = {"n1": offering(groups["g1"]), "n2": offering(groups["g2"]), "n5": offering(groups["g5"])}
    new = _approved(value, period=newer, offering=current["n1"])
    admin = get_user_model().objects.create_superuser("flssw_admin", "flssw_admin@x.test", "pw")
    monkeypatch.setattr(switch, "TEACHER_ID", teacher.pk)
    monkeypatch.setattr(switch, "NEW_ID", str(new.pk))
    value.update(newer=newer, current=current, new=new, admin=admin)
    return value


def _old(world, *, own, shared):
    old = Syllabus.objects.create(
        organization=world["org"],
        chair_unit=world["chair"],
        author=world["teacher"],
        subject=world["subject"],
        period=world["period"],
        offering=own,
    )
    for target in shared:
        SyllabusShare.objects.create(organization=world["org"], syllabus=old, offering=target)
    switch.OLD_ID = str(old.pk)
    return old


@pytest.fixture(autouse=True)
def _restore_old_id():
    original = switch.OLD_ID
    yield
    switch.OLD_ID = original


def _call(world, *extra):
    out = StringIO()
    call_command(
        "switch_felsefe_syllabus_20261205",
        "--org",
        world["org"].slug,
        "--actor",
        world["admin"].username,
        *extra,
        stdout=out,
    )
    return _parse(out.getvalue())


def _resolved(world, offering):
    teacher = syllabus_for_offering(
        organization=world["org"],
        offering_id=offering.pk,
        subject_id=offering.subject_id,
        period_id=offering.period_id,
        instructor_id=offering.instructor_id,
    )
    student = student_syllabus_map(world["org"], [offering]).get(offering.pk)
    return getattr(teacher, "pk", None), student


@pytest.mark.django_db
def test_old_year_journals_are_blocked_and_nothing_written(world):
    """Jurnallar köhnə semestrdədirsə yeni ilin sillabusu onlara paylaşıla bilməz — heç nə yazılmır."""
    offerings = world["offerings"]
    old = _old(world, own=offerings["o2"], shared=[offerings["o3"]])
    for mode in ((), ("--apply",)):
        counts, batch = _call(world, *mode)
        assert counts["blocked"] == "1"
        assert counts["skipped_period_mismatch"] == "2"
        assert counts["target_old_year"] == "2"
        assert counts["target_period_current"] == "2"
        assert counts["target_twin_in_new_period"] == "1"  # o2 (g2) ↔ n2 (g2, 2026/2027)
        assert batch == ""
    assert Syllabus.objects.get(pk=old.pk).is_active
    assert set(SyllabusShare.objects.filter(syllabus=old).values_list("offering_id", flat=True)) == {offerings["o3"].pk}


@pytest.mark.django_db
def test_same_period_journals_switch_then_idempotent_then_undo(world):
    current, new = world["current"], world["new"]
    old = _old(world, own=current["n2"], shared=[current["n5"]])

    counts, _ = _call(world)
    assert counts["targets"] == "2"
    assert counts["target_same_period_as_new"] == "2"
    assert counts["journals_verified"] == "2"
    assert Syllabus.objects.get(pk=old.pk).is_active  # dry-run geri qaytarıldı

    counts, batch = _call(world, "--apply")
    assert counts["old_retired"] == "1"
    assert counts["shares_moved"] == "1"
    assert counts["own_journal_linked"] == "1"
    assert batch.startswith("sylsw-")
    assert not Syllabus.objects.get(pk=old.pk).is_active
    for key in ("n2", "n5"):
        assert _resolved(world, current[key]) == (new.pk, new.pk)

    counts, _ = _call(world, "--apply")
    assert counts["already_switched"] == "1"

    counts, _ = _call(world, "--apply", "--undo", f"--batch={batch}")
    assert counts["undo_rows"] == "3"
    assert Syllabus.objects.get(pk=old.pk).is_active
    assert set(SyllabusShare.objects.filter(syllabus=old).values_list("offering_id", flat=True)) == {current["n5"].pk}
    assert not SyllabusShare.objects.filter(syllabus=new).exists()


@pytest.mark.django_db
def test_other_teacher_journal_blocks(world):
    current = world["current"]
    CourseOffering.objects.filter(pk=current["n5"].pk).update(instructor=world["teacher2"])
    old = _old(world, own=current["n2"], shared=[current["n5"]])
    counts, _ = _call(world, "--apply")
    assert counts["blocked"] == "1"
    assert counts["skipped_other_teacher"] == "1"
    assert Syllabus.objects.get(pk=old.pk).is_active


@pytest.mark.django_db
def test_guard_rejects_wrong_years(world):
    Syllabus.objects.filter(pk=world["new"].pk).update(period=world["period"])
    _old(world, own=world["current"]["n2"], shared=[])
    counts, _ = _call(world, "--apply")
    assert counts["guard_years"] == "1"
