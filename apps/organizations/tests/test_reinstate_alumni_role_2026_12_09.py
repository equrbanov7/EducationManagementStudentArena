"""Bərpa əmri rolu da qaytarır: «Məzun / arxiv» (``alumni``) → «Tələbə» (``student``) (2026-12-09).

Hal (prod): bərpa girişi açırdı, amma köhnə idxaldan arxivlənmiş tələbənin yeganə üzvlüyü ``alumni`` qalırdı — tələbə
bölmələri görünmürdü. Bu fayl xidməti (``services/reinstate_role.py``), dekan/RİM axınını (eyni tranzaksiya + audit),
staff üzvlüyünün toxunulmazlığını, idempotentliyi, ``rls_app_role`` altında axını və
``fix_reinstated_alumni_roles_20261209`` əmrini (dry-run / apply / undo + workflow bağlantısı) yoxlayır.
"""

from __future__ import annotations

import datetime
import pathlib
import re
from io import StringIO

from django.core.management import call_command
from django.db import connection, transaction
from django.test import SimpleTestCase

import pytest

from apps.accounts.management.commands import fix_reinstated_alumni_roles_20261209 as command_module
from apps.accounts.models import UserProfile
from apps.accounts.services import reinstate_role
from apps.accounts.services.identity_reinstate import reinstate_student_access
from apps.accounts.services.people import movements as movement_service
from apps.accounts.services.people.permissions import PeopleActor
from apps.audit.models import AuditLog
from apps.organizations.models import Membership
from apps.organizations.tests.test_dean_reinstate_reopen_access_2026_11_27 import OrglessBase
from apps.registrar.public import movements as domain
from core.rls import apply_rls_request_context, bypass_rls

CMD = "fix_reinstated_alumni_roles_20261209"
WORKFLOW = pathlib.Path(__file__).resolve().parents[3] / ".github" / "workflows" / "prod-data-ops.yml"


class AlumniBase(OrglessBase):
    PREFIX = "ral"

    def memberships(self, user):
        with bypass_rls():
            return list(
                Membership.objects.filter(user=user, organization=self.org)
                .select_related("role")
                .order_by("pk")
                .values_list("pk", "role__name", "is_active", "is_primary")
            )

    def make_alumni(self, user):
        """Köhnə idxal forması: tələbənin üzvlüyü ``alumni`` rolundadır."""
        with bypass_rls():
            Membership.objects.filter(user=user, organization=self.org, role__name="student").update(
                role=self.org.roles.get(name="alumni")
            )

    def role_audits(self, user):
        with bypass_rls():
            return AuditLog.objects.filter(reason=reinstate_role.AUDIT_REASON, changes__user_id=str(user.pk)).count()


class ReinstateFlowTest(AlumniBase):
    def test_reinstating_alumni_student_gives_student_role(self):
        self.expel(self.rim, self.student)
        self.make_alumni(self.student)
        response = self.reinstate(self.rim, self.student)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.profile_of(self.student).access_state, "active")
        rows = self.memberships(self.student)
        self.assertEqual([(name, active) for _pk, name, active, _primary in rows], [("student", True)])
        self.assertEqual(self.role_audits(self.student), 1)
        self.assertEqual(self.profile_of(self.student).role, "student")

    def test_dean_path_switches_role_too(self):
        self.expel(self.real_dean, self.host)
        self.make_alumni(self.host)
        self.assertEqual(self.reinstate(self.real_dean, self.host).status_code, 200)
        self.assertEqual([row[1] for row in self.memberships(self.host)], ["student"])

    def test_already_student_is_unchanged(self):
        self.expel(self.rim, self.student)
        before = self.memberships(self.student)
        self.assertEqual(self.reinstate(self.rim, self.student).status_code, 200)
        self.assertEqual(self.memberships(self.student), before)
        self.assertEqual(self.role_audits(self.student), 0)

    def test_freeze_then_reinstate_with_student_role_is_a_noop(self):
        record = self.freeze(self.real_dean, self.student)
        before = self.memberships(self.student)
        self.post(self.real_dean, record, "reinstatement", target_group=str(record.group_id))
        self.assertEqual(self.memberships(self.student), before)

    def test_staff_membership_is_never_touched(self):
        self.expel(self.rim, self.student)
        self.make_alumni(self.student)
        with bypass_rls():
            staff = Membership.objects.create(
                user=self.student,
                organization=self.org,
                role=self.org.roles.get(name="tutor"),
                scope_unit=self.faculty,
                is_active=True,
            )
        self.assertEqual(self.reinstate(self.rim, self.student).status_code, 200)
        with bypass_rls():
            staff.refresh_from_db()
        self.assertEqual((staff.role.name, staff.is_active, staff.scope_unit_id), ("tutor", True, self.faculty.pk))
        names = sorted(row[1] for row in self.memberships(self.student))
        self.assertEqual(names, ["student", "tutor"])

    def test_service_is_idempotent_and_ignores_staff_only(self):
        self.make_alumni(self.student)
        with bypass_rls(), transaction.atomic():
            first = reinstate_role.restore_student_role(user=self.student, organization=self.org, actor=self.rim)
            second = reinstate_role.restore_student_role(user=self.student, organization=self.org, actor=self.rim)
            staff_only = reinstate_role.restore_student_role(user=self.real_dean, organization=self.org, actor=self.rim)
        self.assertEqual(first.code, reinstate_role.SWITCHED)
        self.assertEqual(second.code, reinstate_role.ALREADY_STUDENT)
        self.assertEqual(staff_only.code, reinstate_role.NO_ALUMNI)
        self.assertEqual([row[1] for row in self.memberships(self.real_dean)], ["dean"])

    def test_inactive_student_twin_is_reactivated(self):
        """``unique_together`` qorunur: söndürülmüş ``student`` sətri varsa O açılır, ``alumni`` söndürülür."""
        with bypass_rls():
            Membership.objects.filter(user=self.student, organization=self.org).update(is_active=False)
            Membership.objects.create(
                user=self.student,
                organization=self.org,
                role=self.org.roles.get(name="alumni"),
                is_active=True,
                is_primary=True,
            )
            with transaction.atomic():
                result = reinstate_role.restore_student_role(user=self.student, organization=self.org, actor=self.rim)
        self.assertEqual(result.code, reinstate_role.SWITCHED)
        self.assertNotEqual(result.alumni_id, result.target_id)
        active = [row[1] for row in self.memberships(self.student) if row[2]]
        self.assertEqual(active, ["student"])


@pytest.mark.postgres
class RlsAppRoleTest(AlumniBase):
    """Dekanın kontekstində məhdud ``rls_app_role`` ilə: rol dəyişikliyi RLS-də də keçir."""

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("RLS yalnız PostgreSQL-də")

    def run_as(self, user, kind, student, **extra):
        role = Membership.objects.select_related("role").get(user=user, organization=self.org).role
        actor = PeopleActor(
            user=user, organization=self.org, permissions=frozenset(role.permissions), is_superadmin=False
        )
        record = self.record_of(student)
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SET LOCAL ROLE rls_app_role")
            apply_rls_request_context(user_id=user.pk, org_id=self.org.pk, local=True)
            row = movement_service.create_movement(
                actor,
                record_id=str(record.pk),
                kind=kind,
                order_number="9/R",
                order_date="2026-12-09",
                reason="",
                **extra,
            )
            with connection.cursor() as cursor:
                cursor.execute("RESET ROLE")
        return row

    def test_dean_under_rls_switches_alumni_to_student(self):
        self.run_as(self.real_dean, "expulsion", self.student)
        self.make_alumni(self.student)
        group = str(self.record_of(self.student).group_id)
        self.run_as(self.real_dean, "reinstatement", self.student, target_group_id=group)
        self.assertEqual([row[1] for row in self.memberships(self.student)], ["student"])
        self.assertEqual(self.profile_of(self.student).access_state, "active")


class FixCommandTest(AlumniBase):
    """Artıq verilmiş bərpa əmrləri (köhnə kod rolu dəyişməmişdi) — əmr onları tapır, yalnız onları düzəldir."""

    def stale_reinstatement(self, student):
        """Köhnə kodun nəticəsi: xaric → bərpa (domen) + giriş açıq, rol ``alumni`` qalır."""
        self.expel(self.real_dean, student)
        self.make_alumni(student)
        with bypass_rls():
            record = self.record_of(student)
            domain.create_movement(
                record=record,
                kind=domain.MovementKind.REINSTATEMENT,
                order_number="OLD-9",
                order_date=datetime.date(2026, 11, 17),
                reason="",
                actor=self.real_dean,
                period=self.period,
                new_group=record.group,
            )
            with transaction.atomic():  # giriş rəsmi səthlə açılır (archived → active sübut tələb edir)
                reinstate_student_access(
                    user=student, organization=self.org, actor=self.superadmin, evidence_digest="a" * 64
                )

    def call(self, *extra):
        out = StringIO()
        with bypass_rls():
            call_command(CMD, "--org", self.org.slug, "--actor", self.superadmin.username, *extra, stdout=out)
        return out.getvalue()

    def test_dry_run_apply_and_undo(self):
        self.stale_reinstatement(self.student)
        # Bərpa əmri YOX, sadəcə alumni (köhnə məzun) — toxunulmur.
        self.make_alumni(self.far_student)
        # Bərpa olunub, amma giriş hələ arxivdə — toxunulmur.
        self.stale_reinstatement(self.host)
        with bypass_rls():  # active → archived məhdudlaşdırıcıdır, trigger buraxır
            UserProfile.objects.filter(user=self.host).update(access_state=UserProfile.AccessState.ARCHIVED)

        out = self.call()
        self.assertIn("mode=dry_run", out)
        self.assertIn("candidates=1", out)
        self.assertIn("switched=1", out)
        self.assertIn("skip_no_reinstatement_order=1", out)
        self.assertIn("skip_access_archived=1", out)
        self.assertEqual([row[1] for row in self.memberships(self.student)], ["alumni"])

        out = self.call("--apply")
        self.assertIn("switched=1", out)
        batch = [line.split("batch=")[1].strip() for line in out.splitlines() if "batch=" in line][0]
        self.assertRegex(batch, command_module.BATCH_RE)
        self.assertEqual([row[1] for row in self.memberships(self.student)], ["student"])
        self.assertEqual([row[1] for row in self.memberships(self.far_student)], ["alumni"])
        self.assertEqual([row[1] for row in self.memberships(self.host)], ["alumni"])
        self.assertIn("switched=0", self.call())  # idempotent

        out = self.call("--undo", batch, "--apply")
        self.assertIn("reverted=1", out)
        self.assertEqual([row[1] for row in self.memberships(self.student)], ["alumni"])

    def test_staff_plus_alumni_is_not_a_candidate(self):
        self.stale_reinstatement(self.student)
        with bypass_rls():
            Membership.objects.create(
                user=self.student,
                organization=self.org,
                role=self.org.roles.get(name="tutor"),
                scope_unit=self.faculty,
                is_active=True,
            )
        out = self.call("--apply")
        self.assertNotIn("candidates=", out)
        self.assertEqual(sorted(row[1] for row in self.memberships(self.student)), ["alumni", "tutor"])

    def test_requires_superadmin_actor(self):
        from django.core.management.base import CommandError

        with self.assertRaisesMessage(CommandError, "actor_must_be_active_superuser"):
            with bypass_rls():
                call_command(CMD, "--org", self.org.slug, "--actor", self.real_dean.username, stdout=StringIO())


class WiringTest(SimpleTestCase):
    def test_workflow_wiring_and_summary_keys(self):
        text = WORKFLOW.read_text(encoding="utf-8")
        self.assertIn(f"          - {CMD}\n", text)
        self.assertIn(f"            {CMD})\n", text)
        self.assertIn(f'[ "$COMMAND" = "{CMD}" ]', text)
        pattern = re.search(r"grep -E '(\^\(twin_relocate[^']+)'", text).group(1)
        self.assertRegex("alumni_role: mode=dry_run alumni_enrolled=3 candidates=2 switched=2", pattern)
        self.assertRegex("alumni_role: batch=alumrole-20261209-101500-ab12", pattern)

    def test_counter_keys_pass_the_log_filter(self):
        source = pathlib.Path(command_module.__file__).read_text(encoding="utf-8")
        keys = re.findall(r'counts\["([^"]+)"\]', source)
        self.assertTrue(keys)
        self.assertTrue(all(re.fullmatch(r"[a-z_]+", key) for key in keys), keys)
        for code in (reinstate_role.ALREADY_STUDENT, reinstate_role.NO_ALUMNI, reinstate_role.NO_STUDENT_ROLE):
            self.assertRegex(f"skip_{code}", r"^[a-z_]+$")

    def test_failure_code_is_sanitized(self):
        self.assertRegex(command_module.failure_code(ValueError("Bad «thing» 42")), r"^alumni_role_failed_[a-z0-9_]+$")
