"""MR-001024: ``enroll_mr1024_vergitutma_20261201`` — 2 tələbə yalnız hədəf jurnala, köhnə xanalar + Midterm surət kimi."""

from __future__ import annotations

import datetime
import io
import pathlib
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError

import pytest

from apps.audit.models import AuditLog
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit
from apps.registrar import mr1024_vergitutma_2026_12_01 as fixer
from apps.registrar.models import (
    AssessmentComponent,
    ComponentScore,
    CourseOffering,
    Curriculum,
    Enrollment,
    Lesson,
    LessonMark,
    Program,
    StudentAcademicRecord,
    Subject,
)
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType
from core.rls import bypass_rls

pytestmark = pytest.mark.django_db

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "mr1024: "
COMMAND = "enroll_mr1024_vergitutma_20261201"
User = get_user_model()


def test_workflow_wiring():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert f"          - {COMMAND}\n" in text
    assert f"            {COMMAND})\n" in text
    assert f'[ "$COMMAND" = "{COMMAND}" ]' in text
    assert "|mr1024|" in text
    assert "^mr1024-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$" in text
    assert '[ "$COMMAND" = "recover_mr230_lessons" ]; then' in text


def test_pins_are_the_mr1024_students():
    assert fixer.FIX.target_offering == "8390e6fd-e457-479b-ac27-bd519116be76"
    assert fixer.FIX.target_group == "95cd66eb-3be1-410f-a231-8d28cc7223e8"
    assert fixer.FIX.source_group == "31b35d36-ff01-4c27-ac14-e5411fa8fae5"
    assert fixer.FIX.subject == "8fb278ca-23b8-4971-a2b2-a103db124a0a"
    assert "2e45ec89-0dad-4e01-bc69-b67c1ad8fe3".startswith(fixer.FIX.source_offering_prefix)
    assert dict(fixer.FIX.students) == {
        11552: "4a321dd2-acd1-42bf-8d1d-bfbaf9419fa0",
        11551: "8d6fdd8d-93f2-4d62-b1a3-3265d359dd81",
    }


def _parse(text):
    counts, batch, mode = {}, "", ""
    for line in text.splitlines():
        if not line.startswith(PREFIX):
            continue
        body = line[len(PREFIX) :]
        if body.startswith("mode="):
            mode = body.split("=", 1)[1]
        elif body.startswith("batch="):
            batch = body.split("=", 1)[1]
        else:
            counts.update(pair.split("=", 1) for pair in body.split() if "=" in pair)
    return counts, batch, mode


def _call(case, *extra):
    out = io.StringIO()
    call_command(COMMAND, "--org", case["org"].slug, "--actor", case["admin"].username, *extra, stdout=out)
    return _parse(out.getvalue())


def _student(org, program, curriculum, group, name):
    user = User.objects.create_user(name, f"{name}@x.test", "pw")
    Membership.objects.create(
        user=user, organization=org, role=org.roles.get(name="student"), is_primary=True, is_active=True
    )
    record = StudentAcademicRecord.objects.create(
        organization=org, student=user, program=program, curriculum=curriculum, group=group, admission_year=2025
    )
    return user, record


def _lesson(org, offering, day, hour, kind, **extra):
    return Lesson.objects.create(
        organization=org,
        offering=offering,
        date=datetime.date(2025, 10, day),
        start_time=datetime.time(hour, 0),
        kind=kind,
        hours=2,
        **extra,
    )


@pytest.fixture
def case(monkeypatch):
    """0055 / (A) jurnalı (mənbə, ``dropped`` sətirlər + Midterm) → 533MU jurnalı (hədəf); 533MU-nun başqa fənni də var."""
    with bypass_rls():
        owner = User.objects.create_user("mr1024_owner", "mr1024_owner@x.test", "pw")
        org = Organization.objects.create(
            name="MR1024", slug="mr1024", org_type=OrganizationType.UNIVERSITY, owner=owner, status="active"
        )
        faculty = OrgUnit.objects.create(organization=org, name="F", slug="mr-f", unit_type=OrgUnitType.FACULTY)
        source_group = OrgUnit.objects.create(
            organization=org, name="0055 / (A)", slug="mr-src", unit_type=OrgUnitType.GROUP, parent=faculty
        )
        target_group = OrgUnit.objects.create(
            organization=org, name="533MU", slug="mr-tgt", unit_type=OrgUnitType.GROUP, parent=faculty
        )
        period = AcademicPeriod.objects.create(
            organization=org,
            name="2025/2026 Payız",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year="2025/2026",
            start_date="2025-09-01",
            end_date="2026-01-31",
            is_current=True,
        )
        program = Program.objects.create(organization=org, code="MU", name="Mühasibat")
        curriculum = Curriculum.objects.create(organization=org, program=program, admission_year=2025)
        subject = Subject.objects.create(organization=org, code="QKU-1410", name="Vergitutmanın auditi")
        other = Subject.objects.create(organization=org, code="QKU-9", name="Başqa fənn")
        source = CourseOffering.objects.create(organization=org, subject=subject, period=period, group=source_group)
        target = CourseOffering.objects.create(organization=org, subject=subject, period=period, group=target_group)
        other_offering = CourseOffering.objects.create(
            organization=org, subject=other, period=period, group=target_group
        )
        aziza, aziza_record = _student(org, program, curriculum, target_group, "mr1024_aziza")
        gulmira, gulmira_record = _student(org, program, curriculum, target_group, "mr1024_gulmira")
        sources = {
            user.pk: Enrollment.objects.create(organization=org, student=user, offering=source, status="dropped")
            for user in (aziza, gulmira)
        }
        src = {
            "lecture": _lesson(org, source, 6, 9, "lecture"),
            "seminar": _lesson(org, source, 8, 10, "seminar"),
            "seminar_off": _lesson(org, source, 9, 11, "seminar"),
            "seminar_sub": _lesson(org, source, 15, 12, "seminar"),
        }
        dst = {
            "lecture": _lesson(org, target, 6, 9, "lecture"),
            "seminar": _lesson(org, target, 8, 10, "seminar"),
            "seminar_other_time": _lesson(org, target, 9, 14, "seminar"),
            "seminar_sub": _lesson(org, target, 15, 12, "seminar", seminar_group=1),
        }
        mark = LessonMark.objects.create
        mark(organization=org, lesson=src["lecture"], enrollment=sources[aziza.pk], status="absent")
        mark(organization=org, lesson=src["seminar"], enrollment=sources[aziza.pk], status="present", score=8)
        mark(organization=org, lesson=src["seminar_off"], enrollment=sources[aziza.pk], status="present", score=6)
        mark(organization=org, lesson=src["seminar_sub"], enrollment=sources[aziza.pk], status="present")
        mark(organization=org, lesson=src["lecture"], enrollment=sources[gulmira.pk], status="present")
        mark(organization=org, lesson=src["seminar"], enrollment=sources[gulmira.pk], status="absent")
        src_mid = AssessmentComponent.objects.create(
            organization=org, offering=source, name="Midterm", kind="kollokvium", max_score=30
        )
        dst_mid = AssessmentComponent.objects.create(
            organization=org, offering=target, name="Midterm", kind="kollokvium", max_score=30
        )
        ComponentScore.objects.create(organization=org, component=src_mid, enrollment=sources[aziza.pk], score=19)
        ComponentScore.objects.create(organization=org, component=src_mid, enrollment=sources[gulmira.pk], score=27)
        admin = User.objects.create_user("mr1024_su", "mr1024_su@x.test", "pw", is_superuser=True)
    pin = fixer.Pin(
        target_offering=str(target.pk),
        target_group=str(target_group.pk),
        source_group=str(source_group.pk),
        source_offering_prefix=str(source.pk)[:35],
        subject=str(subject.pk),
        students=((aziza.pk, str(aziza_record.pk)), (gulmira.pk, str(gulmira_record.pk))),
    )
    monkeypatch.setattr(fixer, "FIX", pin)
    return {
        "org": org,
        "admin": admin,
        "pin": pin,
        "target": target,
        "source": source,
        "other_offering": other_offering,
        "students": (aziza, gulmira),
        "sources": sources,
        "dst": dst,
        "dst_mid": dst_mid,
        "source_group": source_group,
        "program": program,
        "curriculum": curriculum,
    }


def _snapshot():
    with bypass_rls():
        return (
            sorted(Enrollment.objects.values_list("pk", "status", "offering_id")),
            LessonMark.objects.count(),
            ComponentScore.objects.count(),
        )


EXPECTED = {
    "students": "2",
    "enrollments_created": "2",
    "marks_copied": "4",
    "marks_skipped": "2",
    "marks_skipped_no_lesson": "1",
    "marks_skipped_subgroup": "1",
    "components_copied": "2",
}


def test_dry_run_writes_nothing(case):
    before = _snapshot()
    counts, batch, mode = _call(case)
    assert mode == "dry_run"
    assert counts == EXPECTED
    assert batch == ""
    assert _snapshot() == before
    assert not AuditLog.objects.filter(resource_type=fixer.RESOURCE).exists()


def test_apply_copies_only_into_target_then_idempotent_and_undo(case):
    before = _snapshot()
    aziza, gulmira = case["students"]
    counts, batch, mode = _call(case, "--apply")
    assert mode == "apply"
    assert counts == EXPECTED
    assert batch.startswith("mr1024-")
    with bypass_rls():
        created = Enrollment.objects.filter(offering=case["target"])
        assert sorted(created.values_list("student_id", "status", "kind")) == sorted(
            [(aziza.pk, "enrolled", "mandatory"), (gulmira.pk, "enrolled", "mandatory")]
        )
        assert not Enrollment.objects.filter(offering=case["other_offering"]).exists()
        assert Enrollment.objects.filter(student__in=case["students"]).count() == 4
        new = {row.student_id: row for row in created}
        cells = {
            (row.lesson_id, row.status, row.score)
            for row in LessonMark.objects.filter(enrollment=new[aziza.pk]).select_related("lesson")
        }
        assert cells == {
            (case["dst"]["lecture"].pk, "absent", None),
            (case["dst"]["seminar"].pk, "present", Decimal("8.00")),
        }
        assert LessonMark.objects.filter(enrollment=new[gulmira.pk], lesson=case["dst"]["seminar"]).get().status == (
            "absent"
        )
        mids = dict(
            ComponentScore.objects.filter(component=case["dst_mid"]).values_list("enrollment__student_id", "score")
        )
        assert mids == {aziza.pk: Decimal("19.00"), gulmira.pk: Decimal("27.00")}
        assert new[aziza.pk].absence_hours == 2 and new[gulmira.pk].absence_hours == 2
        assert all(row.superseded_by_id is None for row in new.values())
        # Köhnə sətirlər olduğu kimi qalır (tarixçə).
        for row in case["sources"].values():
            row.refresh_from_db()
            assert (row.status, row.superseded_by_id) == ("dropped", None)
        assert LessonMark.objects.filter(enrollment__in=case["sources"].values()).count() == 6
        assert ComponentScore.objects.filter(enrollment__in=case["sources"].values()).count() == 2
    assert AuditLog.objects.filter(resource_type=fixer.RESOURCE, new_values__batch=batch).count() == 2 + 4 + 2

    again, again_batch, _ = _call(case, "--apply")
    assert again == {"students": "2", "already": "2"}
    assert AuditLog.objects.filter(resource_type=fixer.RESOURCE).count() == 8
    assert not AuditLog.objects.filter(resource_type=fixer.RESOURCE, new_values__batch=again_batch).exists()

    undone, _, _ = _call(case, "--apply", "--undo", f"--batch={batch}")
    assert undone == {
        "undo_marks_removed": "4",
        "undo_components_removed": "2",
        "undo_enrollments_removed": "2",
    }
    assert _snapshot() == before
    assert AuditLog.objects.filter(resource_type=fixer.UNDO_RESOURCE).count() == 1


def test_undo_keeps_cells_changed_after_copy(case):
    _, batch, _ = _call(case, "--apply")
    aziza = case["students"][0]
    with bypass_rls():
        cell = LessonMark.objects.get(enrollment__offering=case["target"], enrollment__student=aziza, score=8)
        LessonMark.objects.filter(pk=cell.pk).update(score=9)
    undone, _, _ = _call(case, "--apply", "--undo", f"--batch={batch}")
    assert undone["undo_changed_kept"] == "1"
    assert undone["undo_enrollments_dropped"] == "1"
    with bypass_rls():
        row = Enrollment.objects.get(offering=case["target"], student=aziza)
        assert row.status == "dropped"
        assert LessonMark.objects.filter(enrollment=row).count() == 1


def test_dropped_target_row_is_reactivated(case):
    aziza = case["students"][0]
    with bypass_rls():
        old = Enrollment.objects.create(
            organization=case["org"], student=aziza, offering=case["target"], status="dropped"
        )
    counts, batch, _ = _call(case, "--apply")
    assert counts["enrollments_created"] == "1"
    assert counts["enrollments_reactivated"] == "1"
    old.refresh_from_db()
    assert old.status == "enrolled"
    undone, _, _ = _call(case, "--apply", "--undo", f"--batch={batch}")
    assert undone["undo_enrollments_restored"] == "1"
    old.refresh_from_db()
    assert old.status == "dropped"


def _other_group_student(case):
    with bypass_rls():
        user, record = _student(case["org"], case["program"], case["curriculum"], case["source_group"], "mr1024_x")
        Enrollment.objects.create(organization=case["org"], student=user, offering=case["source"], status="dropped")
    return ((user.pk, str(record.pk)),)


@pytest.mark.parametrize(
    "change, code",
    [
        (lambda c: {"target_offering": "00000000-0000-0000-0000-000000000000"}, "target_offering_missing"),
        (lambda c: {"subject": str(c["other_offering"].subject_id)}, "target_subject_changed"),
        (lambda c: {"target_group": str(c["source_group"].pk)}, "target_group_changed"),
        (lambda c: {"source_offering_prefix": "ffffffff"}, "source_offering_missing"),
        (
            lambda c: {"students": ((c["students"][0].pk, "00000000-0000-0000-0000-000000000000"),)},
            "student_record_missing",
        ),
        (lambda c: {"students": _other_group_student(c)}, "student_group_not_target"),
    ],
    ids=["target_missing", "subject", "target_group", "source", "record", "student_group"],
)
def test_guards_refuse_without_writing(case, monkeypatch, change, code):
    monkeypatch.setattr(fixer, "FIX", case["pin"]._replace(**change(case)))
    before = _snapshot()
    with pytest.raises(CommandError, match=f"^vergitutma_refused_{code}$"):
        _call(case, "--apply")
    assert _snapshot() == before
    assert not AuditLog.objects.filter(resource_type=fixer.RESOURCE).exists()


def test_source_row_must_be_removed_history(case):
    with bypass_rls():
        Enrollment.objects.filter(pk=case["sources"][case["students"][0].pk].pk).update(status="enrolled")
    with pytest.raises(CommandError, match="^vergitutma_refused_source_enrollment_unexpected$"):
        _call(case, "--apply")
    with bypass_rls():
        assert not Enrollment.objects.filter(offering=case["target"]).exists()


def test_bad_batch_and_undo_without_batch(case):
    with pytest.raises(CommandError, match="^vergitutma_batch_invalid$"):
        _call(case, "--undo", "--batch=nope")
    with pytest.raises(CommandError, match="^vergitutma_undo_needs_batch$"):
        _call(case, "--undo")


def test_unexpected_exception_becomes_failure_code(case, monkeypatch):
    def boom(**kwargs):
        raise RuntimeError("Boom here")

    monkeypatch.setattr(fixer, "run", boom)
    with pytest.raises(CommandError, match="^vergitutma_failed_runtimeerror_boom_here$"):
        _call(case)
