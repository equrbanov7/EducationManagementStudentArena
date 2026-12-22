"""``archive_test_accounts_20261222`` (sahib 2026-12-22): test hesablarını arxivlə, testuser1/2 + testteacher qalsın.

Hesablar REAL yaradıcı əmrlərlə (dörd quiz dəsti) qurulur; önizləmə heç nə yazmır və tam siyahını verir; apply
«Hesabı dayandır» ilə bloklayır (real giriş view-u + backend girişi rədd edir, açıq sessiya ölür, data qalır), üç
hesaba və real şəxsə toxunmur; undo əvvəlki vəziyyəti qaytarır; prod-data-ops budağı düzgün bayraqları ötürür.
"""

from __future__ import annotations

import io
import os
import re
import subprocess
from pathlib import Path

from django.contrib.auth import authenticate, get_user_model
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import Client, TestCase
from django.urls import reverse

import yaml

from apps.accounts import quiz_test_accounts as spec
from apps.accounts.models import UserProfile
from apps.accounts.services.account_deletion import block_account
from apps.accounts.services.test_account_archive import KEEP_USERNAMES, QUIZ_SETS
from apps.organizations.models import Membership, Organization
from apps.registrar.models import StudentAcademicRecord
from core.constants import OrganizationType
from core.rls import bypass_rls

User = get_user_model()
CMD = "archive_test_accounts_20261222"
ORG = "atest-univ"
ROOT = Path(__file__).resolve().parents[3]
QUIZ_TOTAL = sum(module.COUNT for _key, module in QUIZ_SETS)
# Dörd quiz dəsti (testuser1/2 çıxılır) + bir QA hesabı.
EXPECTED_ARCHIVE = QUIZ_TOTAL - 2 + 1


def run(*args) -> str:
    out = io.StringIO()
    with bypass_rls():
        call_command(CMD, "--org", ORG, "--actor", "atest_admin", *args, stdout=out)
    return out.getvalue()


def lines(output: str, kind: str) -> list[str]:
    return [line for line in output.splitlines() if f" kind={kind} " in f"{line} "]


def batch_of(output: str) -> str:
    match = re.search(r"test_archive: batch=(testarch-\d{8}-\d{6}-[0-9a-f]{4})", output)
    assert match, output
    return match.group(1)


class ArchiveTestAccountsTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = User.objects.create_superuser("atest_admin", "atest_admin@example.test", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="ATest Univ",
                slug=ORG,
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.admin,
                status="active",
                is_active=True,
            )
            for command in (
                "create_quiz_test_accounts_20261120",
                "create_quiz_test_accounts_az_20261203",
                "create_quiz_test_accounts_w_20261212",
                "create_quiz_test_accounts_u_20261212",
            ):
                call_command(command, "--org", ORG, "--actor", "atest_admin", "--apply", stdout=io.StringIO())
            teacher_role = cls.org.roles.get(name="teacher")
            cls.teacher = User.objects.create_user("testteacher", "testteacher@example.test", "teach-pass-1")
            Membership.objects.create(user=cls.teacher, organization=cls.org, role=teacher_role, is_active=True)
            cls.qa = User.objects.create_user("qa.dean", "qa.dean@qa.local", "qa-pass-1")
            Membership.objects.create(user=cls.qa, organization=cls.org, role=teacher_role, is_active=True)
            # Real şəxs, adında «test» var — yalnız «şübhəli» hesabatına düşür, toxunulmur.
            cls.real = User.objects.create_user("testova.aynur", "aynur@example.test", "real-pass-1")
            # Siyahıdakı ada bənzər, amma işarəsiz hesab — dəqiq qaydaya düşmür.
            cls.lookalike = User.objects.create_user("testuseraz99", "someone@example.test", "real-pass-2")

    def _active(self, username) -> bool:
        with bypass_rls():
            return User.objects.get(username=username).is_active

    def test_preview_lists_everything_and_writes_nothing(self):
        out = run()
        self.assertIn(
            f"test_archive: mode=dry_run to_archive={EXPECTED_ARCHIVE} already_blocked=0 kept=3 suspicious=", out
        )
        self.assertIn("test_archive: set=quiz_20261120 found=30 archive=28 already_blocked=0 kept=2", out)
        self.assertIn("test_archive: set=quiz_az_20261203 found=20 archive=20 already_blocked=0 kept=0", out)
        self.assertIn("test_archive: set=qa_accounts found=1 archive=1 already_blocked=0 kept=0", out)
        archived = {line.split(" user=")[1] for line in lines(out, "archive")}
        self.assertEqual(len(archived), EXPECTED_ARCHIVE)
        self.assertTrue({"testuser3", "testuseraz20", "testuserw1", "testuseru30", "qa.dean"} <= archived)
        self.assertFalse(archived & set(KEEP_USERNAMES))
        self.assertFalse({"testova.aynur", "testuseraz99"} & archived)
        for username in KEEP_USERNAMES:
            self.assertIn(f"test_archive: kind=kept user={username} exists=1 active=1 blocked=0", out)
        suspicious = {line.split(" user=")[1].split(" ")[0] for line in lines(out, "suspicious")}
        self.assertTrue({"testova.aynur", "testuseraz99"} <= suspicious)
        self.assertNotIn("batch=", out)
        self.assertNotIn(spec.PASSWORD, out)
        with bypass_rls():
            self.assertFalse(User.objects.filter(username__in=archived, is_active=False).exists())

    def test_apply_blocks_login_revokes_sessions_and_keeps_three(self):
        with bypass_rls():
            records_before = StudentAcademicRecord.objects.filter(organization=self.org).count()
        live = Client()
        live.post(reverse("accounts:student_login"), {"username": "testuser4", "password": spec.PASSWORD})
        self.assertIn("_auth_user_id", live.session)

        out = run("--apply")
        self.assertIn(f"archived={EXPECTED_ARCHIVE}", out)
        self.assertRegex(out, r"sessions_ended=[1-9]")
        batch = batch_of(out)

        for username in ("testuser3", "testuser4", "testuseraz7", "testuserw25", "testuseru1", "qa.dean"):
            self.assertFalse(self._active(username), username)
        with bypass_rls():
            profile = UserProfile.objects.get(user__username="testuser3")
            self.assertEqual(profile.block_reason_code, "other")
            self.assertEqual(profile.block_contact_code, "rim")
            self.assertTrue(profile.block_reason.endswith(f"[{batch}]"))
            # Data qalır: heç bir hesab / qeyd / üzvlük silinmir.
            self.assertEqual(StudentAcademicRecord.objects.filter(organization=self.org).count(), records_before)
            self.assertTrue(Membership.objects.filter(user__username="testuser3").exists())
            self.assertEqual(User.objects.filter(username__startswith="testuser").count(), QUIZ_TOTAL + 1)

        # Real giriş view-u və backend rədd edir; açıq sessiya ölüb.
        blocked = Client()
        response = blocked.post(reverse("accounts:student_login"), {"username": "testuser3", "password": spec.PASSWORD})
        self.assertNotEqual(response.status_code, 302)
        self.assertNotIn("_auth_user_id", blocked.session)
        self.assertIsNone(authenticate(username="testuser3", password=spec.PASSWORD))
        self.assertIsNone(authenticate(username="qa.dean", password="qa-pass-1"))
        self.assertEqual(live.get(reverse("accounts:profile")).status_code, 302)
        self.assertNotIn("_auth_user_id", live.session)

        # Saxlanılan üç hesab + real şəxs toxunulmayıb, giriş işləyir.
        for username in (*KEEP_USERNAMES, "testova.aynur", "testuseraz99"):
            self.assertTrue(self._active(username), username)
        ok = Client().post(reverse("accounts:student_login"), {"username": "testuser1", "password": spec.PASSWORD})
        self.assertEqual(ok.status_code, 302)
        self.assertEqual(authenticate(username="testteacher", password="teach-pass-1"), self.teacher)

        # Təkrar önizləmə: hamısı artıq bloklanıb, yeni arxiv yoxdur.
        again = run()
        self.assertIn(f"to_archive=0 already_blocked={EXPECTED_ARCHIVE} kept=3", again)

    def test_undo_restores_previous_state_exactly(self):
        with bypass_rls():
            block_account(User.objects.get(username="testuser5"), actor=self.admin, reason="Əvvəlki blok")
        preview = run()
        self.assertIn("test_archive: kind=already_blocked set=quiz_20261120", preview)
        self.assertIn(f"to_archive={EXPECTED_ARCHIVE - 1} already_blocked=1", preview)

        batch = batch_of(run("--apply"))
        with bypass_rls():
            # Arxivdən sonra kimsə bir hesabı əl ilə açıb — undo ona toxunmamalıdır.
            reopened = User.objects.get(username="testuser6")
            reopened.is_active = True
            reopened.save(update_fields=["is_active"])

        dry = run("--undo")
        self.assertIn(f"test_archive: mode=undo_dry_run batch={batch} restore={EXPECTED_ARCHIVE - 2}", dry)
        self.assertIn("skipped_already_active=1", dry)
        self.assertFalse(self._active("testuser3"))

        done = run("--undo", "--batch", batch, "--apply")
        self.assertIn(f"restored={EXPECTED_ARCHIVE - 2}", done)
        for username in ("testuser3", "testuseraz7", "testuserw25", "testuseru1", "qa.dean"):
            self.assertTrue(self._active(username), username)
        with bypass_rls():
            profile = UserProfile.objects.get(user__username="testuser3")
            self.assertEqual(
                (profile.block_reason, profile.block_reason_code, profile.block_contact_code, profile.blocked_at),
                ("", "", "", None),
            )
            # Əvvəldən bloklanmış hesab bloklu qalır (öz səbəbi ilə).
            kept_block = User.objects.select_related("profile").get(username="testuser5")
            self.assertFalse(kept_block.is_active)
            self.assertEqual(kept_block.profile.block_reason, "Əvvəlki blok")
        self.assertIsNotNone(authenticate(username="testuser3", password=spec.PASSWORD))

        with self.assertRaisesMessage(CommandError, "batch_already_undone"):
            run("--undo", "--batch", batch, "--apply")
        with self.assertRaisesMessage(CommandError, "batch_not_found"):
            run("--undo", "--apply")
        with self.assertRaisesMessage(CommandError, "batch_requires_undo"):
            run("--batch", batch)


# ── prod-data-ops budağı (real Run addımı, saxta docker ilə) ─────────────────
def _workflow_run(tmp_path, *, apply="false", batch="", output="test_archive: mode=dry_run to_archive=0"):
    workflow = yaml.safe_load((ROOT / ".github/workflows/prod-data-ops.yml").read_text())
    job = workflow["jobs"]["run"]
    script = next(step["run"] for step in job["steps"] if step["name"] == "🧰 Run")
    record = tmp_path / "actual-args.txt"
    record.unlink(missing_ok=True)
    env = {
        **os.environ,
        **{key: "" for key in job["env"]},
        "ORG": "qku",
        "YEAR": "2026/2027",
        "APPLY": apply,
        "BATCH": batch,
        "COMMAND": CMD,
        "GITHUB_RUN_ID": "42",
        "RUNNER_TEMP": str(tmp_path),
        "GITHUB_STEP_SUMMARY": str(tmp_path / "step-summary.txt"),
        "APP_CONTAINER": "fixture-app",
        "BACKUP_CONTAINER": "fixture-backup",
        "ARGUMENT_RECORD": str(record),
        "FIXTURE_COMMAND_OUTPUT": output,
    }
    fake = r"""
    docker() {
      case "$*" in
        *'manage.py shell '*) printf 'fixture_admin\n' ;;
        *'/backup.sh'*) return 0 ;;
        *"manage.py $COMMAND "*) printf '%s\n' "$@" > "$ARGUMENT_RECORD"; printf '%s\n' "$FIXTURE_COMMAND_OUTPUT" ;;
        *) echo unexpected_fake_docker_call >&2; return 91 ;;
      esac
    }
    """
    script_file = tmp_path / "workflow-step.sh"
    script_file.write_text(fake + script, encoding="utf-8")
    result = subprocess.run(["bash", str(script_file)], cwd=ROOT, env=env, capture_output=True, text=True)
    return result, record.read_text().splitlines() if record.exists() else []


def test_workflow_lists_command_and_header():
    workflow = yaml.safe_load((ROOT / ".github/workflows/prod-data-ops.yml").read_text())
    assert CMD in workflow[True]["workflow_dispatch"]["inputs"]["command"]["options"]
    assert f"#   {CMD} — sahib 2026-12-22" in (ROOT / ".github/workflows/prod-data-ops.yml").read_text()


def test_workflow_branch_preview_apply_and_undo_flags(tmp_path):
    lines_out = (
        "test_archive: mode=dry_run to_archive=2\ntest_archive: kind=archive set=quiz_20261120 id=7 user=testuser3"
    )
    dry, args = _workflow_run(tmp_path, output=lines_out + "\nsecret line not passed")
    assert dry.returncode == 0, dry.stderr
    assert "--apply" not in args and "--undo" not in args and "--actor" in args
    assert "kind=archive set=quiz_20261120 id=7 user=testuser3" in dry.stdout
    assert "secret line not passed" not in dry.stdout

    applied, args = _workflow_run(tmp_path, apply="true")
    assert applied.returncode == 0, applied.stderr
    assert "--apply" in args and "--undo" not in args

    undo, args = _workflow_run(tmp_path, batch="undo")
    assert undo.returncode == 0, undo.stderr
    assert "--undo" in args and "--apply" not in args and "--batch" not in args

    exact, args = _workflow_run(tmp_path, apply="true", batch="testarch-20261222-101500-ab12")
    assert exact.returncode == 0, exact.stderr
    assert args[-4:] == ["--undo", "--batch", "testarch-20261222-101500-ab12", "--apply"]

    for bad in ("x; rm -rf /", "testarch-1", "testarch-20261222-101500-ab12\n"):
        rejected, args = _workflow_run(tmp_path, batch=bad)
        assert rejected.returncode != 0
        assert args == []
    assert not (tmp_path / "out.log").exists()
