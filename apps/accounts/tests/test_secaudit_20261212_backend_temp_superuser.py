"""SECAUDIT 2026-12-12 (backend, BACKEND-01) — REGRESSION: ``grant_temporary_superuser`` can no longer grant.

Before the fix the prod-data-ops.yml command made ANY active username a superuser, and ``--days`` was only a note
(the bit stayed after expiry). The owner dropped temporary superadmin on 2026-10-27; granting is now disabled
(``TEMPORARY_SUPERUSER_GRANT_ENABLED`` defaults to False) and the workflow only passes ``--revoke``.
"""

from __future__ import annotations

from io import StringIO
from pathlib import Path

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

User = get_user_model()


def _run(*args):
    out = StringIO()
    call_command("grant_temporary_superuser", *args, stdout=out)
    return out.getvalue()


class TemporarySuperuserGrantDisabledTest(TestCase):
    def test_grant_is_refused_and_user_unchanged(self):
        student = User.objects.create_user("secaudit.student", "secaudit.student@x.test", "pw")
        with self.assertRaisesMessage(CommandError, "temporary_superuser_grant_disabled"):
            _run("--username", "secaudit.student", "--days", "1", "--apply")
        student.refresh_from_db()
        self.assertFalse(student.is_superuser or student.is_staff)

    def test_revoke_of_earlier_grant_still_works(self):
        user = User.objects.create_user("secaudit.owner", "secaudit.owner@x.test", "pw")
        with override_settings(TEMPORARY_SUPERUSER_GRANT_ENABLED=True):
            self.assertIn("state=granted", _run("--username", "secaudit.owner", "--days", "1", "--apply"))
        self.assertIn("state=revoked", _run("--username", "secaudit.owner", "--revoke", "--apply"))
        user.refresh_from_db()
        self.assertFalse(user.is_superuser)

    def test_workflow_only_passes_revoke(self):
        workflow = (Path(settings.BASE_DIR) / ".github/workflows/prod-data-ops.yml").read_text(encoding="utf-8")
        start = workflow.index("            grant_temporary_superuser)")
        branch = workflow[start : workflow.index(";;", start)]
        self.assertIn('args=("--username=$TEACHER" --revoke)', branch)
        self.assertNotIn("--days", branch)
