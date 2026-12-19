"""``repair_reinstatement_side_effects_20261219`` — 09.12–19.12 yarımçıq qalmış bərpa əmrlərinin ardı (QA 2026-12-19).

Prod-da ``create_movement`` tranzaksiyasız idi: bərpa əmri yazılırdı, sonra ``restore_student_role`` 500 verirdi — rol
«Məzun / arxiv» qalırdı, qrup jurnalları sinxronlaşmırdı. Əmr dry-run-da heç nə yazmır, apply-da rolu qaytarır,
idempotentdir, təkrar əmri sayır və workflow-a bağlıdır.
"""

from __future__ import annotations

import pathlib
import re
from io import StringIO

from django.core.management import call_command
from django.test import SimpleTestCase

from apps.organizations.tests import test_reinstate_alumni_role_2026_12_09 as alumni_tests
from core.rls import bypass_rls

CMD = "repair_reinstatement_side_effects_20261219"
WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"


class RepairReinstatementCommandTest(alumni_tests.FixCommandTest):
    def run_cmd(self, *extra):
        out = StringIO()
        with bypass_rls():
            call_command(CMD, "--org", self.org.slug, "--since", "2026-01-01", *extra, stdout=out)
        return out.getvalue()

    # FixCommandTest-in öz testləri bu sinifdə təkrar işləməsin.
    test_dry_run_apply_and_undo = None
    test_staff_plus_alumni_is_not_a_candidate = None
    test_requires_superadmin_actor = None

    def test_dry_run_then_apply_restores_role_idempotently(self):
        self.stale_reinstatement(self.student)
        out = self.run_cmd()
        self.assertIn("reinstate_fix: dry_run", out)
        self.assertIn("role_restored=1", out)
        self.assertEqual([row[1] for row in self.memberships(self.student)], ["alumni"])  # dry-run yazmır

        out = self.run_cmd("--apply")
        self.assertIn("reinstate_fix: apply", out)
        self.assertIn("role_restored=1", out)
        self.assertEqual([row[1] for row in self.memberships(self.student)], ["student"])
        self.assertIn("role_ok=1", self.run_cmd("--apply"))  # ikinci dəfə dəyişiklik yoxdur

    def test_since_filter_and_bad_input(self):
        from django.core.management.base import CommandError

        self.stale_reinstatement(self.student)
        out = StringIO()
        with bypass_rls():
            call_command(CMD, "--org", self.org.slug, "--since", "2099-01-01", stdout=out)
        self.assertNotIn("role_restored", out.getvalue())
        with self.assertRaisesMessage(CommandError, "since_invalid"), bypass_rls():
            call_command(CMD, "--org", self.org.slug, "--since", "dünən", stdout=StringIO())


class RepairReinstatementWiringTest(SimpleTestCase):
    def test_workflow_wiring_and_summary_filter(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn(f"          - {CMD}\n", text)
        self.assertIn(f"            {CMD})\n", text)
        self.assertIn(f'[ "$COMMAND" = "{CMD}" ]', text)
        pattern = re.search(r"grep -E '(\^reinstate_fix[^']+)'", text).group(1)
        self.assertRegex("reinstate_fix: dry_run duplicate_orders=0 orders=3 records=2 role_restored=1", pattern)
        source = pathlib.Path(__file__).resolve().parents[1] / "management" / "commands" / f"{CMD}.py"
        for key in re.findall(r'counts\["([^"]+)"\]', source.read_text(encoding="utf-8")):
            self.assertRegex(key, r"^[a-z_]+$")
