"""MR-001010: ``fix_level_cohort_hours_20261201`` — səviyyə jurnalı + səviyyə qrupu 210 → 105 (sabit id, geri qaytarıla
bilən, gözlənilməyən vəziyyətdə yazmır)."""

from __future__ import annotations

import datetime
import io
import pathlib
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.db import IntegrityError, connection, transaction

import pytest

from apps.audit.models import AuditLog
from apps.organizations.models import OrgUnit
from apps.registrar import level_cohort_hours_2026_12_01 as fixer
from apps.registrar.models import CourseOffering, LanguageLevelCohort, Lesson
from apps.workload.tests.factories import make_org, make_structure
from core.constants import OrgUnitType
from core.rls import bypass_rls

pytestmark = pytest.mark.django_db

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "level_hours: "


def test_workflow_wiring():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "          - fix_level_cohort_hours_20261201\n" in text
    assert '[ "$COMMAND" = "fix_level_cohort_hours_20261201" ]' in text
    assert "|level_hours|" in text
    assert "^lvlhrs-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$" in text


def test_pinned_ids_are_full_uuids():
    import uuid

    for offering_id, cohort_id, old, new in fixer.FIXES:
        assert str(uuid.UUID(offering_id)) == offering_id and str(uuid.UUID(cohort_id)) == cohort_id
        assert (old, new) == (210, 105)


def test_fixed_journal_does_not_block_the_next_pair(monkeypatch):
    """MR-001809: siyahıda artıq 105 olan jurnal (P-11) ``already`` sayılır, yeni cüt (P-6) düzəlir."""
    done = _world("lvlhrs10", hours=105)
    with bypass_rls():
        group = OrgUnit.objects.create(
            organization=done["org"],
            name="P-6 · pre-intermediate",
            slug="lvlhrs10-level-2",
            unit_type=OrgUnitType.GROUP,
            parent=done["cohort"].department,
            settings={"language_level_cohort": True},
        )
        offering = CourseOffering.objects.create(
            organization=done["org"],
            subject=done["offering"].subject,
            group=group,
            period=done["offering"].period,
            lesson_hours=210,
        )
        cohort = LanguageLevelCohort.objects.create(
            organization=done["org"],
            department=done["cohort"].department,
            group=group,
            offering=offering,
            period=done["offering"].period,
            name="P-6",
            family=done["cohort"].family,
            level="pre-intermediate",
            created_by=done["admin"],
            seminar_hours=210,
        )
    fixes = (
        (str(done["offering"].pk), str(done["cohort"].pk), 210, 105),
        (str(offering.pk), str(cohort.pk), 210, 105),
    )
    monkeypatch.setattr(fixer, "FIXES", fixes)
    counts, _ = _call(done, "--apply")
    assert counts == {"already": "1", "cohort_fixed": "1", "offering_fixed": "1"}
    assert _hours(done) == (105, 105)
    assert _hours({"offering": offering, "cohort": cohort}) == (105, 105)


def _parse(text):
    counts, batch = {}, ""
    for line in text.splitlines():
        if not line.startswith(PREFIX) or "mode=" in line:
            continue
        body = line[len(PREFIX) :]
        if body.startswith("batch="):
            batch = body.split("=", 1)[1]
            continue
        counts.update(pair.split("=", 1) for pair in body.split() if "=" in pair)
    return counts, batch


def _world(slug, *, hours=210):
    with bypass_rls():
        org = make_org(slug)
        stack = make_structure(org, code=slug.upper()[:6])
        admin = get_user_model().objects.create_user(f"{slug}_su", f"{slug}_su@x.test", "pw", is_superuser=True)
        group = OrgUnit.objects.create(
            organization=org,
            name="P-11 · pre-intermediate",
            slug=f"{slug}-level",
            unit_type=OrgUnitType.GROUP,
            parent=stack["chair"],
            settings={"language_level_cohort": True},
        )
        offering = CourseOffering.objects.create(
            organization=org, subject=stack["subject"], group=group, period=stack["period"], lesson_hours=hours
        )
        cohort = LanguageLevelCohort.objects.create(
            organization=org,
            department=stack["chair"],
            group=group,
            offering=offering,
            period=stack["period"],
            name="P-11",
            family="xarici dildə işgüzar və akademik kommunikasiya-1",
            level="pre-intermediate",
            created_by=admin,
            seminar_hours=hours,
        )
        plain = CourseOffering.objects.create(
            organization=org, subject=stack["subject"], group=stack["group"], period=stack["period"], lesson_hours=210
        )
    return {"org": org, "admin": admin, "offering": offering, "cohort": cohort, "plain": plain}


def _call(world, *extra):
    out = io.StringIO()
    call_command(
        "fix_level_cohort_hours_20261201",
        "--org",
        world["org"].slug,
        "--actor",
        world["admin"].username,
        *extra,
        stdout=out,
    )
    return _parse(out.getvalue())


def _pin(monkeypatch, world):
    fixes = ((str(world["offering"].pk), str(world["cohort"].pk), 210, 105),)
    monkeypatch.setattr(fixer, "FIXES", fixes)


def _hours(world):
    with bypass_rls():
        return (
            LanguageLevelCohort.objects.get(pk=world["cohort"].pk).seminar_hours,
            CourseOffering.objects.get(pk=world["offering"].pk).lesson_hours,
        )


def test_dry_run_apply_idempotent_and_undo(monkeypatch):
    world = _world("lvlhrs1")
    _pin(monkeypatch, world)

    dry, _ = _call(world)
    assert dry == {"cohort_fixed": "1", "offering_fixed": "1"}
    assert _hours(world) == (210, 210)

    applied, batch = _call(world, "--apply", "--reason", "MR-001010 test")
    assert applied == {"cohort_fixed": "1", "offering_fixed": "1"}
    assert batch.startswith("lvlhrs-")
    assert _hours(world) == (105, 105)
    with bypass_rls():
        entry = AuditLog.objects.get(resource_type=fixer.RESOURCE, new_values__batch=batch)
    assert entry.reason == "MR-001010 test"
    assert entry.old_values["seminar_hours"] == 210

    again, _ = _call(world, "--apply")
    assert again == {"already": "1"}

    undone, _ = _call(world, "--apply", "--undo", f"--batch={batch}")
    assert undone == {"undone": "1"}
    assert _hours(world) == (210, 210)


def test_unexpected_hours_are_left_alone(monkeypatch):
    world = _world("lvlhrs2", hours=120)
    _pin(monkeypatch, world)
    counts, _ = _call(world, "--apply")
    assert counts == {"skip_unexpected": "1"}
    assert _hours(world) == (120, 120)


def test_not_a_level_group_is_refused(monkeypatch):
    """Sabit qrup başqa (adi, 210 saatlıq) jurnala aid deyil — yanlış növ cütü yazılmır."""
    world = _world("lvlhrs3")
    monkeypatch.setattr(fixer, "FIXES", ((str(world["plain"].pk), str(world["cohort"].pk), 210, 105),))
    counts, _ = _call(world, "--apply")
    assert counts == {"skip_wrong_kind": "1"}
    assert _hours(world) == (210, 210)


def test_unknown_ids_are_skipped(monkeypatch):
    world = _world("lvlhrs4")
    monkeypatch.setattr(fixer, "FIXES", (("00000000-0000-0000-0000-000000000001", str(world["cohort"].pk), 210, 105),))
    counts, _ = _call(world, "--apply")
    assert counts == {"skip_not_found": "1"}
    assert _hours(world) == (210, 210)


def test_undo_keeps_values_changed_after_fix(monkeypatch):
    world = _world("lvlhrs5")
    _pin(monkeypatch, world)
    _, batch = _call(world, "--apply")
    with bypass_rls(), transaction.atomic():
        with connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.language_cohort_hours_fix', 'on', true)")
        CourseOffering.objects.filter(pk=world["offering"].pk).update(lesson_hours=90)
        LanguageLevelCohort.objects.filter(pk=world["cohort"].pk).update(seminar_hours=90)
    counts, _ = _call(world, "--apply", "--undo", f"--batch={batch}")
    assert counts == {"undo_changed_kept": "1"}
    assert _hours(world) == (90, 90)


def test_too_many_seminar_lessons_are_left_alone(monkeypatch):
    world = _world("lvlhrs7")
    _pin(monkeypatch, world)
    with bypass_rls(), transaction.atomic():
        Lesson.objects.bulk_create(
            [
                Lesson(
                    organization=world["org"],
                    offering=world["offering"],
                    kind="seminar",
                    hours=2,
                    date=datetime.date(2026, 9, 15) + datetime.timedelta(days=day),
                )
                for day in range(53)  # 106 saat > 105
            ]
        )
    counts, _ = _call(world, "--apply")
    assert counts == {"skip_lessons_over": "1"}
    assert _hours(world) == (210, 210)


def test_trigger_still_blocks_hours_change_without_the_switch():
    world = _world("lvlhrs8")
    with bypass_rls(), pytest.raises(IntegrityError, match="language cohort identity is immutable"):
        with transaction.atomic():
            LanguageLevelCohort.objects.filter(pk=world["cohort"].pk).update(seminar_hours=105)
    with bypass_rls(), pytest.raises(IntegrityError, match="contact hours mismatch"):
        with transaction.atomic():
            CourseOffering.objects.filter(pk=world["offering"].pk).update(lesson_hours=105)
    assert _hours(world) == (210, 210)


def test_switch_never_allows_a_mismatched_pair():
    """Keçid açıq olsa belə qrupun yenilənməsi jurnal = qrup cəmi olduğunu yoxlayır."""
    world = _world("lvlhrs9")
    with bypass_rls(), pytest.raises(IntegrityError, match="identity mismatch"):
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT set_config('app.language_cohort_hours_fix', 'on', true)")
            LanguageLevelCohort.objects.filter(pk=world["cohort"].pk).update(seminar_hours=105)
    assert _hours(world) == (210, 210)


def test_bad_batch_and_failure_codes(monkeypatch):
    world = _world("lvlhrs6")
    with pytest.raises(CommandError, match="level_hours_batch_invalid"):
        _call(world, "--undo", "--batch=nope")
    with pytest.raises(CommandError, match="level_hours_undo_needs_batch"):
        _call(world, "--undo")
    with mock.patch.object(fixer, "run", side_effect=ValueError("Boom 7")):
        with pytest.raises(CommandError, match="level_hours_failed_valueerror_boom_7"):
            _call(world)
