"""MR-000987: ``fix_syllabus_subject_20261201`` — dosyenin fənni jurnalın fənninə (sabit id, geri qaytarıla bilən)."""

from __future__ import annotations

import io
import pathlib

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError

import pytest

from apps.audit.models import AuditLog
from apps.legacy_import.services import legacy_syllabi_20261107_state as state
from apps.registrar import syllabus_subject_2026_12_01 as fixer
from apps.registrar.models import Subject
from apps.syllabus.models import Syllabus, SyllabusShare, SyllabusVersion
from apps.syllabus.tests.reuse_fixtures import approved_syllabus, build_world

pytestmark = pytest.mark.django_db

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "syllabus_subject: "
COMMAND = "fix_syllabus_subject_20261201"


def test_workflow_wiring():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert f"          - {COMMAND}\n" in text
    assert f"            {COMMAND})\n" in text
    assert f'[ "$COMMAND" = "{COMMAND}" ]' in text
    assert "|syllabus_subject|" in text
    assert "^sysubj-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$" in text


def test_pins_are_the_mr987_dossier():
    assert fixer.FIX == fixer.Pin(
        dossier="b5bc28a0-5e88-4e43-a014-6699a69c7405",
        offering="cde93699-da10-4015-b18e-758370d79a3d",
        wrong_code="QKU-2673",
        target_subject="0660a18e-4228-4891-b1aa-f9c4cd68daa0",
        author=9510,
    )


def _parse(text):
    counts, batch, mode = {}, "", ""
    for line in text.splitlines():
        if not line.startswith(PREFIX):
            continue
        body = line[len(PREFIX) :]
        if body.startswith("mode="):
            mode = body.split("=", 1)[1]
            continue
        if body.startswith("batch="):
            batch = body.split("=", 1)[1]
            continue
        counts.update(pair.split("=", 1) for pair in body.split() if "=" in pair)
    return counts, batch, mode


def _call(world, admin, *extra):
    out = io.StringIO()
    call_command(COMMAND, "--org", world["org"].slug, "--actor", admin.username, *extra, stdout=out)
    return _parse(out.getvalue())


@pytest.fixture
def case(settings, monkeypatch):
    """Jurnal o1-in öz təsdiqli dosyesi səhv fənnə («WRONG-2673») bağlanıb — prod vəziyyətinin kiçik nüsxəsi."""
    settings.ACADEMIC_SELFWORK_ENABLED = True
    slug = "sysubj"
    world = build_world(slug)
    admin = get_user_model().objects.create_user(f"{slug}_su", f"{slug}_su@x.test", "pw", is_superuser=True)
    syllabus, _ = approved_syllabus(world, "o1")
    wrong = Subject.objects.create(organization=world["org"], code="WRONG-2673", name="Bioekologiya")
    Syllabus.objects.filter(pk=syllabus.pk).update(subject=wrong)
    offering = world["offerings"]["o1"]
    pin = fixer.Pin(
        dossier=str(syllabus.pk),
        offering=str(offering.pk),
        wrong_code="WRONG-2673",
        target_subject=str(world["subject"].pk),
        author=world["teacher"].pk,
    )
    monkeypatch.setattr(fixer, "FIX", pin)
    return {"world": world, "admin": admin, "syllabus": syllabus, "wrong": wrong, "offering": offering, "pin": pin}


def _subject_of(syllabus):
    return Syllabus.objects.get(pk=syllabus.pk).subject_id


def test_dry_run_writes_nothing(case):
    counts, batch, mode = _call(case["world"], case["admin"])
    assert mode == "dry_run"
    assert counts == {"subject_fixed": "1"}
    assert batch == ""
    assert _subject_of(case["syllabus"]) == case["wrong"].pk
    assert not AuditLog.objects.filter(resource_type=fixer.RESOURCE).exists()


def test_apply_idempotent_and_undo(case):
    world, admin, syllabus = case["world"], case["admin"], case["syllabus"]
    before = Syllabus.objects.get(pk=syllabus.pk)

    applied, batch, mode = _call(world, admin, "--apply")
    assert mode == "apply"
    assert applied == {"subject_fixed": "1"}
    assert batch.startswith("sysubj-")
    after = Syllabus.objects.get(pk=syllabus.pk)
    assert after.subject_id == world["subject"].pk
    # Yalnız fənn: kafedra, müəllif, versiyalar, jurnal bağı toxunulmur.
    assert (after.chair_unit_id, after.author_id, after.offering_id, after.approved_version_id) == (
        before.chair_unit_id,
        before.author_id,
        before.offering_id,
        before.approved_version_id,
    )
    entry = AuditLog.objects.get(resource_type=fixer.RESOURCE, resource_id=str(syllabus.pk))
    assert entry.old_values["subject"] == str(case["wrong"].pk)
    assert entry.new_values == {"batch": batch, "subject": str(world["subject"].pk), "subject_code": "RSE101"}

    again, _, _ = _call(world, admin, "--apply")
    assert again == {"already": "1"}
    assert AuditLog.objects.filter(resource_type=fixer.RESOURCE).count() == 1

    undone, _, _ = _call(world, admin, "--apply", "--undo", f"--batch={batch}")
    assert undone == {"undone": "1"}
    assert _subject_of(syllabus) == case["wrong"].pk
    assert AuditLog.objects.filter(resource_type=f"{fixer.RESOURCE}.undo").count() == 1


def test_custom_reason_goes_to_audit(case):
    _call(case["world"], case["admin"], "--apply", "--reason", "MR-000987 test")
    assert AuditLog.objects.get(resource_type=fixer.RESOURCE).reason == "MR-000987 test"


@pytest.mark.parametrize(
    "mutate, code",
    [
        (lambda c: Syllabus.objects.filter(pk=c["syllabus"].pk).update(is_active=False), "dossier_inactive"),
        (lambda c: Syllabus.objects.filter(pk=c["syllabus"].pk).update(offering=None), "dossier_not_bound"),
        (
            lambda c: Syllabus.objects.filter(pk=c["syllabus"].pk).update(author=c["world"]["teacher2"]),
            "dossier_author",
        ),
        (
            lambda c: Syllabus.objects.filter(pk=c["syllabus"].pk).update(
                subject=Subject.objects.create(organization=c["world"]["org"], code="OTHER-1", name="Başqa")
            ),
            "dossier_subject_unexpected",
        ),
        (
            lambda c: SyllabusShare.objects.create(
                organization=c["world"]["org"], syllabus=c["syllabus"], offering=c["world"]["offerings"]["o2"]
            ),
            "dossier_shared",
        ),
    ],
    ids=["inactive", "not_bound", "author", "subject", "shared"],
)
def test_guards_refuse_without_writing(case, mutate, code):
    mutate(case)
    subject_before = _subject_of(case["syllabus"])
    with pytest.raises(CommandError, match=f"^syllabus_subject_refused_{code}$"):
        _call(case["world"], case["admin"], "--apply")
    assert _subject_of(case["syllabus"]) == subject_before
    assert not AuditLog.objects.filter(resource_type=fixer.RESOURCE).exists()


def test_reused_dossier_is_refused(case):
    world = case["world"]
    Syllabus.objects.create(
        organization=world["org"],
        subject=case["wrong"],
        period=world["period"],
        offering=world["offerings"]["o2"],
        author=world["teacher"],
        reused_from=case["syllabus"],
    )
    with pytest.raises(CommandError, match="^syllabus_subject_refused_dossier_shared$"):
        _call(world, case["admin"], "--apply")
    assert _subject_of(case["syllabus"]) == case["wrong"].pk


def test_bad_batch_and_undo_without_batch(case):
    with pytest.raises(CommandError, match="^syllabus_subject_batch_invalid$"):
        _call(case["world"], case["admin"], "--undo", "--batch=nope")
    with pytest.raises(CommandError, match="^syllabus_subject_undo_needs_batch$"):
        _call(case["world"], case["admin"], "--undo")


def test_unexpected_exception_becomes_failure_code(case, monkeypatch):
    def boom(**kwargs):
        raise RuntimeError("Boom here")

    monkeypatch.setattr(fixer, "run", boom)
    with pytest.raises(CommandError, match="^syllabus_subject_failed_runtimeerror_boom_here$"):
        _call(case["world"], case["admin"])


def test_restore_planner_no_longer_skips_dossier_scope(case):
    """Düzəlişdən sonra ``recover_legacy_syllabi_20261107`` planlayıcısı dosyeni ``dossier_scope`` ilə keçmir."""
    world, offering = case["world"], case["offering"]
    # Prod-dakı kimi: dosyenin təsdiqli versiyası köçürmədən gəlib (approval_source=migration).
    SyllabusVersion.objects.filter(syllabus=case["syllabus"], status="approved").update(approval_source="migration")
    target = {"teacher": world["teacher"].pk, "plan": {"lecture": 30, "seminar": 16, "lab": 14}}
    source = {"content_sha256": "0" * 64}

    with pytest.raises(state.Skip) as before:
        state.restore_plan(world["org"], target, source, offering)
    assert before.value.code == "dossier_scope"

    _call(world, case["admin"], "--apply")
    offering.refresh_from_db()
    action, dossier, retire, _ = state.restore_plan(world["org"], target, source, offering)
    assert action == "replace"
    assert dossier.pk == case["syllabus"].pk
    assert [kind for _, kind in retire] == ["approved"]
