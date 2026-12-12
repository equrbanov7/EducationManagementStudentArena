"""``setup_quiz_test_groups_20261212`` (sahib 2026-12-12): TestQrup 3, testqrupaz 4, testqrupw 2-ci kurs; testqrupw
Filologiyaya; undo geri qaytarır."""

from __future__ import annotations

import io

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase

from apps.accounts import quiz_test_accounts as spec_en
from apps.accounts import quiz_test_accounts_az as spec_az
from apps.accounts import quiz_test_accounts_w as spec_w
from apps.organizations.models import Organization, OrgUnit
from apps.organizations.public import holiday_current_academic_year as current_academic_year_start
from apps.registrar.models import StudentAcademicRecord
from apps.registrar.services import group_course_year
from apps.surveys.services.audience_scope import is_test_account
from core.constants import OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()
ORG = "qsetup"
CREATE = (
    "create_quiz_test_accounts_20261120",
    "create_quiz_test_accounts_az_20261203",
    "create_quiz_test_accounts_w_20261212",
)


def run(cmd, *args) -> str:
    out = io.StringIO()
    with bypass_rls():
        call_command(cmd, "--org", ORG, *args, stdout=out)
    return out.getvalue()


class SetupQuizTestGroupsTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        admin = User.objects.create_superuser("qsetup_admin", "qsetup@example.test", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="QSetup", slug=ORG, org_type=OrganizationType.UNIVERSITY, owner=admin, status="active"
            )
            philology = OrgUnit.objects.create(
                organization=cls.org, name="Filologiya fakültəsi", slug="fil", unit_type=OrgUnitType.FACULTY
            )
            cls.philology_spec = OrgUnit.objects.create(
                organization=cls.org,
                name="Filologiya (ingilis)",
                slug="fil-s",
                unit_type=OrgUnitType.SPECIALTY,
                parent=philology,
            )
        for cmd in CREATE:
            run(cmd, "--actor", "qsetup_admin", "--apply")

    def _group(self, spec):
        with bypass_rls():
            return OrgUnit.objects.get(organization=self.org, settings__has_key=spec.GROUP_MARKER_KEY)

    def _cohorts(self, spec):
        with bypass_rls():
            return set(
                StudentAcademicRecord.objects.filter(group=self._group(spec)).values_list("admission_year", flat=True)
            )

    def test_w_accounts_are_survey_test_accounts(self):
        with bypass_rls():
            user = User.objects.get(username="testuserw7")
        self.assertTrue(is_test_account(user))
        self.assertEqual(len(spec_w.USERNAMES), 25)

    def test_dry_run_changes_nothing(self):
        out = run("setup_quiz_test_groups_20261212")
        self.assertIn("quiz_setup: dry_run", out)
        self.assertNotIn("course_year", self._group(spec_en).settings)
        self.assertIsNone(self._group(spec_w).parent_id)

    def test_apply_sets_courses_places_w_and_undo_restores(self):
        start = current_academic_year_start()
        out = run("setup_quiz_test_groups_20261212", "--apply")
        self.assertIn("quiz_setup: apply", out)
        # testqrupw artıq 2025 qəbulu ilə yaranır — yalnız digər 30 + 20 qeyd dəyişir.
        self.assertIn("records_updated=50", out)
        year = f"{start}/{start + 1}"
        for spec, course in ((spec_en, 3), (spec_az, 4), (spec_w, 2)):
            group = self._group(spec)
            self.assertEqual(group_course_year(group, year), course, spec.GROUP_NAME)
            self.assertEqual(self._cohorts(spec), {start - course + 1})
        self.assertEqual(self._group(spec_w).parent_id, self.philology_spec.pk)
        # Təkrar apply heç nə dəyişmir.
        again = run("setup_quiz_test_groups_20261212", "--apply")
        self.assertNotIn("records_updated=7", again)
        self.assertNotIn("course_set_", again)

        undo = run("setup_quiz_test_groups_20261212", "--undo", "--apply")
        self.assertIn("course_restored=3", undo)
        for spec in (spec_en, spec_az, spec_w):
            group = self._group(spec)
            self.assertNotIn("course_year", group.settings)
            self.assertNotIn("admission_year", group.settings)
            self.assertEqual(self._cohorts(spec), {spec.ADMISSION_YEAR})
        self.assertIsNone(self._group(spec_w).parent_id)
