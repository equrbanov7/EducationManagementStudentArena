"""``create_quiz_test_accounts_w_20261212`` (sahib 2026-12-12): 25 müvəqqəti test hesabı — testuserw1..25, testqrupw."""

from __future__ import annotations

import io
import pathlib

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import SimpleTestCase, TestCase

from apps.accounts import profile_completion
from apps.accounts import quiz_test_accounts as first_set
from apps.accounts import quiz_test_accounts_w as spec
from apps.organizations.models import Organization, OrgUnit
from apps.registrar.models import StudentAcademicRecord
from core.constants import OrganizationType, OrgUnitType
from core.rls import bypass_rls

User = get_user_model()
CMD = "create_quiz_test_accounts_w_20261212"
WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"


def run(*args) -> str:
    out = io.StringIO()
    with bypass_rls():
        call_command(CMD, "--org", "qw-univ", "--actor", "qw_admin", *args, stdout=out)
    return out.getvalue()


class SpecTest(SimpleTestCase):
    def test_constants_and_workflow(self):
        self.assertEqual(spec.USERNAMES[0], "testuserw1")
        self.assertEqual(spec.USERNAMES[-1], "testuserw25")
        self.assertEqual(spec.GROUP_NAME, "testqrupw")
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn("          - create_quiz_test_accounts_w_20261212\n", text)
        self.assertIn("            create_quiz_test_accounts_w_20261212)\n", text)
        self.assertIn('[ "$COMMAND" = "create_quiz_test_accounts_w_20261212" ]', text)


class QuizTestAccountsWTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_superuser("qw_admin", "qw_admin@example.test", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="QW Univ",
                slug="qw-univ",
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
        self.assertIn("quiz_test_w: mode=dry_run", out)
        self.assertIn("users_created=25", out)
        self.assertNotIn(spec.PASSWORD, out)
        self.assertEqual(self._users(), [])

    def test_apply_creates_ready_accounts_and_undo_removes_them(self):
        out = run("--apply")
        self.assertIn("quiz_test_w: mode=apply", out)
        self.assertRegex(out, r"quiz_test_w: batch=quiztestw-\d{8}-\d{6}-[0-9a-f]{4}")
        self.assertNotIn(spec.PASSWORD, out)
        users = self._users()
        self.assertEqual(sorted(u.username for u in users), sorted(spec.USERNAMES))
        group = self._group()
        self.assertIsNotNone(group)
        with bypass_rls():
            self.assertEqual(
                StudentAcademicRecord.objects.filter(group=group, status="enrolled", is_active=True).count(), 25
            )
            for user in users:
                user.refresh_from_db()
                self.assertTrue(user.check_password(spec.PASSWORD))
                self.assertFalse(user.profile.password_change_required)
                self.assertTrue(profile_completion.is_exempt_user(user))
            # Birinci dəstə toxunulmayıb.
            self.assertFalse(User.objects.filter(username__in=first_set.USERNAMES).exists())
        undo = run("--undo", "--apply")
        self.assertIn("quiz_test_w: mode=", undo)
        self.assertEqual(self._users(), [])
