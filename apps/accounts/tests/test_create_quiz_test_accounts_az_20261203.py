"""``create_quiz_test_accounts_az_20261203`` (sahib 2026-12-03): 20 müvəqqəti test hesabı — testuseraz1..20, testqrupaz."""

from __future__ import annotations

import io
import pathlib

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase

from apps.accounts import profile_completion
from apps.accounts import quiz_test_accounts as first_set
from apps.accounts import quiz_test_accounts_az as spec
from apps.organizations.models import Organization, OrgUnit
from apps.registrar.models import StudentAcademicRecord
from core.constants import OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()
CMD = "create_quiz_test_accounts_az_20261203"
WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"


def run(*args) -> str:
    out = io.StringIO()
    with bypass_rls():
        call_command(CMD, "--org", "qaz-univ", "--actor", "qaz_admin", *args, stdout=out)
    return out.getvalue()


class SpecTest(SimpleTestCase):
    def test_constants_and_workflow(self):
        self.assertEqual(spec.USERNAMES[0], "testuseraz1")
        self.assertEqual(spec.USERNAMES[-1], "testuseraz20")
        self.assertEqual(spec.GROUP_NAME, "testqrupaz")
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - create_quiz_test_accounts_az_20261203\n", text)
        self.assertIn("            create_quiz_test_accounts_az_20261203)\n", text)
        self.assertIn('[ "$COMMAND" = "create_quiz_test_accounts_az_20261203" ]', text)


class QuizTestAccountsAzTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_superuser("qaz_admin", "qaz_admin@example.test", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="QAZ Univ",
                slug="qaz-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.admin,
                status="active",
                is_active=True,
            )

    def _users(self):
        with bypass_rls():
            return list(User.objects.filter(username__in=spec.USERNAMES))

    def _group(self):
        with bypass_rls():
            return OrgUnit.objects.filter(
                organization=self.org, unit_type=OrgUnitType.GROUP, name=spec.GROUP_NAME
            ).first()

    def test_dry_run_writes_nothing(self):
        out = run()
        self.assertIn("quiz_test_az: mode=dry_run", out)
        self.assertIn("users_created=20", out)
        self.assertNotIn(spec.PASSWORD, out)
        self.assertEqual(self._users(), [])

    def test_apply_creates_ready_accounts_and_undo_removes_them(self):
        out = run("--apply")
        self.assertIn("quiz_test_az: mode=apply", out)
        self.assertRegex(out, r"quiz_test_az: batch=quiztestaz-\d{8}-\d{6}-[0-9a-f]{4}")
        self.assertNotIn(spec.PASSWORD, out)
        users = self._users()
        self.assertEqual(sorted(u.username for u in users), sorted(spec.USERNAMES))
        group = self._group()
        self.assertIsNotNone(group)
        with bypass_rls():
            self.assertEqual(
                StudentAcademicRecord.objects.filter(group=group, status="enrolled", is_active=True).count(), 20
            )
            for user in users:
                user.refresh_from_db()
                self.assertTrue(user.check_password(spec.PASSWORD))
                self.assertFalse(user.profile.password_change_required)
                self.assertTrue(profile_completion.is_exempt_user(user))
            # Birinci dəstə toxunulmayıb.
            self.assertFalse(User.objects.filter(username__in=first_set.USERNAMES).exists())
        undo = run("--undo", "--apply")
        self.assertIn("quiz_test_az: mode=", undo)
        self.assertEqual(self._users(), [])
