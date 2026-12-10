"""MR-001401 (sahib 2026-12-10): «Müəssisənin iqtisadiyyatı» sillabusu 30 mühazirə + 15 seminar.

Hal: təsdiqlənmiş versiyada 15 sətir × (2 mühazirə + 2 seminar) = 60 saat; düzəlişdən sonra mühazirə 30 qalır,
seminar 2-2-…-1 (15 saat), mövzular və status toxunulmur.
"""

from __future__ import annotations

import io
import pathlib
import re

from django.core.management import call_command

import pytest

from apps.registrar import syllabus_hours_mr1401_2026_12_10 as fixer
from apps.syllabus.models import SyllabusSection, SyllabusVersion
from apps.syllabus.tests.reuse_fixtures import approved_syllabus, build_world

pytestmark = pytest.mark.django_db

WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"
PREFIX = "syl1401: "


def _rows():
    return [{"topic": f"Mövzu {i}", "outcome": "", "lecture": 2, "seminar": 2, "lab": 0} for i in range(1, 16)]


@pytest.fixture()
def world(settings):
    settings.ACADEMIC_SELFWORK_ENABLED = True
    from django.contrib.auth import get_user_model

    data = build_world("syl1401")
    data["owner"] = get_user_model().objects.create_user("syl1401_su", "syl1401_su@x.test", "pw", is_superuser=True)
    return data


def _week(version):
    return SyllabusSection.objects.get(version=version, section_id="week").data["rows"]


def _call(world, *extra):
    out = io.StringIO()
    call_command(
        "fix_syllabus_hours_mr1401_20261210",
        "--org",
        world["org"].slug,
        "--actor",
        world["owner"].username,
        *extra,
        stdout=out,
    )
    counts, batch = {}, ""
    for line in out.getvalue().splitlines():
        if not line.startswith(PREFIX) or "mode=" in line:
            continue
        body = line[len(PREFIX) :]
        if body.startswith("batch="):
            batch = body.split("=", 1)[1]
            continue
        counts.update(pair.split("=", 1) for pair in body.split())
    return counts, batch


def test_workflow_wiring():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "          - fix_syllabus_hours_mr1401_20261210\n" in text
    assert '[ "$COMMAND" = "fix_syllabus_hours_mr1401_20261210" ]' in text
    assert "|syl1401|" in text
    assert "^syl1401-[0-9]{8}-[0-9]{6}-[0-9a-f]{4}$" in text


def test_pinned_scope():
    assert fixer.PLAN == {"lecture": 30, "seminar": 15}
    assert len(set(fixer.OFFERINGS)) == 3


def test_dry_run_apply_undo(world, monkeypatch):
    syllabus, version = approved_syllabus(world, "o1")
    SyllabusSection.objects.filter(version=version, section_id="week").update(data={"rows": _rows()})
    SyllabusVersion.objects.filter(pk=version.pk).update(plan_hours={"lecture": 30, "seminar": 30})
    _other, untouched = approved_syllabus(world, "o2")
    before_other = _week(untouched)
    monkeypatch.setattr(fixer, "OFFERINGS", (str(syllabus.offering_id),))

    def call(*extra):
        return _call(world, *extra)

    dry, batch = call()
    assert dry["syllabi"] == "1" and dry["fix_approved"] == "1" and dry["offerings_without_syllabus"] == "0"
    assert all(re.fullmatch(r"[a-z_]+", key) and value.isdigit() for key, value in dry.items())
    assert batch == ""
    assert _week(version) == _rows()

    applied, batch = call("--apply")
    assert applied["fix_approved"] == "1"
    assert re.match(r"^syl1401-\d{8}-\d{6}-[0-9a-f]{4}$", batch)
    rows = _week(version)
    assert [row["topic"] for row in rows] == [row["topic"] for row in _rows()]
    assert sum(row["lecture"] for row in rows) == 30
    assert [row["seminar"] for row in rows] == [2] * 7 + [1] + [0] * 7
    version.refresh_from_db()
    assert version.status == "approved" and version.plan_hours == {"lecture": 30, "seminar": 15}
    assert _week(untouched) == before_other

    again, _batch = call("--apply")
    assert again.get("fix_approved") is None and again["already_approved"] == "1"

    undone, _batch = call("--apply", "--undo", "--batch", batch)
    assert undone["undone"] == "1"
    assert _week(version) == _rows()
    version.refresh_from_db()
    assert version.plan_hours == {"lecture": 30, "seminar": 30}
