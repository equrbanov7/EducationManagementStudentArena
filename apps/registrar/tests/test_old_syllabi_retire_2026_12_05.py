"""MR-001175: ``retire_old_syllabi_20261205`` — müəllimin köhnə illərinin sillabusları passiv; aktiv jurnalınkı qalır."""

from __future__ import annotations

import pathlib
from io import StringIO

from django.apps import apps
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase

import pytest

from apps.organizations.models import AcademicPeriod
from apps.registrar import old_syllabi_retire_2026_12_05 as retire
from apps.syllabus.models import Syllabus
from apps.syllabus.tests.reuse_fixtures import build_world
from core.constants import AcademicPeriodType

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "syllabus_retire: "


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
        self.assertEqual(retire.TEACHER_ID, 8143)
        self.assertEqual(retire.YEARS, ("2024/2025", "2025/2026"))

    def test_workflow_wiring(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - retire_old_syllabi_20261205\n", text)
        self.assertIn("            retire_old_syllabi_20261205)\n", text)
        self.assertIn('[ "$COMMAND" = "retire_old_syllabi_20261205" ]', text)
        self.assertIn("|syllabus_retire|", text)
        self.assertIn("^sylold-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$", text)


def _period(org, year, start):
    return AcademicPeriod.objects.create(
        organization=org,
        name="Payız",
        period_type=AcademicPeriodType.SEMESTER,
        academic_year=year,
        start_date=f"{start}-09-01",
        end_date=f"{start + 1}-01-31",
    )


@pytest.fixture
def world(monkeypatch):
    value = build_world("old-syl-retire")
    org, teacher, chair = value["org"], value["teacher"], value["chair"]
    Subject = apps.get_model("registrar", "Subject")
    free_subject = Subject.objects.create(organization=org, code="FLS-1", name="Fəlsəfə")
    older = _period(org, "2024-2025", 2024)  # yazılış fərqi: format_year → 2024/2025
    newer = _period(org, "2026/2027", 2026)
    offerings = value["offerings"]

    def dossier(**kwargs):
        kwargs.setdefault("author", teacher)
        kwargs.setdefault("subject", free_subject)
        return Syllabus.objects.create(organization=org, chair_unit=chair, **kwargs)

    rows = {
        # Jurnalsız 2025/2026 dosyesi (fənnin aktiv açılışı yoxdur) → passiv.
        "free": dossier(period=value["period"]),
        # 2024/2025 dövrlü, amma CARİ açılışa bağlı dosye — jurnal onu seçmir (dövr uyğun deyil) → passiv.
        "misyear": dossier(subject=value["subject"], period=older, offering=offerings["o2"]),
        # Aktiv jurnalın öz sillabusu → QALIR.
        "bound": dossier(subject=value["subject"], period=value["period"], offering=offerings["o1"]),
        # Aktiv jurnala paylaşılıb → QALIR.
        "shared": dossier(subject=value["subject"], period=older),
        # Passiv jurnala bağlı — siyahıda onsuz da görünmür → toxunulmur.
        "hidden": dossier(subject=value["subject"], period=value["period"], offering=offerings["o4"]),
        # Cari il və başqa müəllim — seçilmir.
        "current": dossier(period=newer),
        "foreign": dossier(period=older, author=value["teacher2"]),
    }
    apps.get_model("syllabus", "SyllabusShare").objects.create(
        organization=org, syllabus=rows["shared"], offering=offerings["o3"]
    )
    type(offerings["o4"]).objects.filter(pk=offerings["o4"].pk).update(is_active=False)
    admin = get_user_model().objects.create_superuser("oldsyl_admin", "oldsyl_admin@x.test", "pw")
    monkeypatch.setattr(retire, "TEACHER_ID", teacher.pk)
    value.update(rows=rows, admin=admin)
    return value


def _call(world, *extra):
    out = StringIO()
    call_command(
        "retire_old_syllabi_20261205",
        "--org",
        world["org"].slug,
        "--actor",
        world["admin"].username,
        *extra,
        stdout=out,
    )
    return _parse(out.getvalue())


def _active(world):
    return {key for key, row in world["rows"].items() if Syllabus.objects.get(pk=row.pk).is_active}


ALL = {"free", "misyear", "bound", "shared", "hidden", "current", "foreign"}


@pytest.mark.django_db
def test_dry_run_counts_and_writes_nothing(world):
    counts, batch = _call(world)
    assert counts["matched"] == "5"
    assert counts["syllabi_retired"] == "2"
    assert counts["kept_active_journal"] == "1"
    assert counts["kept_shared_journal"] == "1"
    assert counts["skipped_hidden_journal"] == "1"
    assert batch == ""
    assert _active(world) == ALL


@pytest.mark.django_db
def test_apply_keeps_live_journals_then_is_idempotent_then_undo_restores(world):
    counts, batch = _call(world, "--apply")
    assert counts["syllabi_retired"] == "2"
    assert counts["retired_unapproved"] == "2"
    assert batch.startswith("sylold-")
    assert _active(world) == ALL - {"free", "misyear"}
    # Aktiv jurnal öz sillabusunu itirmir.
    from apps.syllabus import public as syllabus_public

    assert syllabus_public.syllabus_for_offering_obj(world["offerings"]["o1"]).pk == world["rows"]["bound"].pk
    again, _ = _call(world, "--apply")
    assert again["already_retired"] == "2"
    assert again["nothing_to_retire"] == "1"
    undone, _ = _call(world, "--apply", "--undo", f"--batch={batch}")
    assert undone["undo_syllabi_reactivated"] == "2"
    assert _active(world) == ALL


@pytest.mark.django_db
def test_period_level_dossier_used_by_active_journal_is_kept(world):
    # Fənnin həmin dövrdə aktiv açılışı yaranırsa açılışsız dosye onun sillabusu olur → qalmalıdır.
    CourseOffering = apps.get_model("registrar", "CourseOffering")
    CourseOffering.objects.create(
        organization=world["org"],
        subject=world["rows"]["free"].subject,
        period=world["period"],
        group=world["groups"]["g5"],
        instructor=world["teacher"],
        lesson_hours=30,
    )
    counts, _ = _call(world, "--apply")
    assert counts["kept_active_journal"] == "2"
    assert "free" in _active(world)


@pytest.mark.django_db
def test_reuse_source_is_kept(world):
    Syllabus.objects.create(
        organization=world["org"],
        subject=world["rows"]["free"].subject,
        offering=None,
        period=None,
        author=world["teacher2"],
        reused_from=world["rows"]["free"],
    )
    counts, _ = _call(world, "--apply")
    assert counts["kept_reuse_source"] == "1"
    assert "free" in _active(world)


@pytest.mark.django_db
def test_undo_requires_valid_batch(world):
    with pytest.raises(CommandError):
        _call(world, "--undo")
    with pytest.raises(CommandError):
        _call(world, "--undo", "--batch=bad")
    counts, _ = _call(world, "--apply", "--undo", "--batch=sylold-20261205-000000-abcd")
    assert counts["undo_batch_unknown"] == "1"
