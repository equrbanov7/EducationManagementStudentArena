"""Sahib 2026-12-13: test hesablarının köhnə sorğu cavablarında boş fakültə → qrupun real fakültəsi (+ kurs)."""

from __future__ import annotations

from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from apps.accounts import quiz_test_accounts as spec_en
from apps.organizations.models import OrgUnit
from apps.registrar.models import Program
from apps.surveys.models import SurveySubmission
from apps.surveys.tests.builder_world import make_survey
from apps.surveys.tests.factories import build_world
from core.rls import bypass_rls

CMD = "backfill_quiz_survey_faculty_20261213"


class BackfillQuizSurveyFacultyTest(TestCase):
    def setUp(self):
        self.w = build_world("qsf", students=1)
        with bypass_rls():
            group = self.w["group"]
            OrgUnit.objects.filter(pk=group.pk).update(
                name=spec_en.GROUP_NAME, settings={"course_year": 3, spec_en.GROUP_MARKER_KEY: "batch"}
            )
            self.quiz_program = Program.objects.get(organization=self.w["org"])
            Program.objects.filter(pk=self.quiz_program.pk).update(code=spec_en.PROGRAM_CODE)
            self.real_program = Program.objects.create(organization=self.w["org"], code="REAL-1", name="Real")
            survey = make_survey(self.w)
            self.old = SurveySubmission.objects.create(
                organization=self.w["org"], survey=survey, program=self.quiz_program, course_year=1
            )
            self.real = SurveySubmission.objects.create(
                organization=self.w["org"], survey=survey, program=self.real_program, course_year=1
            )

    def run_cmd(self, *args):
        out = StringIO()
        call_command(CMD, "--org", "qsf", *args, stdout=out)
        return out.getvalue().strip()

    def state(self, row):
        with bypass_rls():
            row.refresh_from_db()
        return row.faculty_id, row.course_year

    def test_dry_run_apply_undo(self):
        dry = self.run_cmd()
        self.assertIn("dry_run", dry)
        self.assertIn("s_updated=1", dry)
        self.assertEqual(self.state(self.old), (None, 1))

        applied = self.run_cmd("--apply")
        self.assertIn("s_faculty_was_empty=1", applied)
        self.assertEqual(self.state(self.old), (self.w["faculty"].pk, 3))
        self.assertEqual(self.state(self.real), (None, 1))  # real cavab toxunulmur
        self.assertNotIn("s_updated", self.run_cmd("--apply"))  # idempotent

        undone = self.run_cmd("--apply", "--undo")
        self.assertIn("s_restored=1", undone)
        self.assertEqual(self.state(self.old), (None, 1))
