"""Planlı işlər: ləğv siyahısının yenilənməsi və möhürün bitmə xatırlatması."""

from __future__ import annotations

import base64
import datetime as dt
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import connection, transaction
from django.test import TestCase
from django.utils import timezone

import pytest

from apps.digital_signatures import tasks
from apps.digital_signatures.models import AuthorityKind, RevocationList, SigningCertificate
from apps.digital_signatures.services import authority
from apps.digital_signatures.services.errors import KeyProtectionError
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership, Role
from config.settings import base
from core.constants import RoleScopeType
from core.rls import bypass_rls

from .world import BASE_URL, REASON, make_centre, make_organization


def add_member(organization, name, permissions, *, scope_type=RoleScopeType.ORGANIZATION, active=True):
    user = get_user_model().objects.create_user(name, f"{name}@example.org", "x")
    with bypass_rls():
        role = Role.objects.create(
            organization=organization, name=name, display_name=name, permissions=permissions, scope_type=scope_type
        )
        Membership.objects.create(organization=organization, user=user, role=role, is_active=active)
    return user


def notified() -> dict:
    with bypass_rls():
        rows = InAppNotification.objects.filter(metadata__event=tasks.REMINDER_EVENT).select_related("recipient")
        return {row.recipient.username: row for row in rows}


class NoCentreTest(TestCase):
    def test_everything_is_a_no_op_without_a_centre(self):
        organization = make_organization("dsigtnone")
        add_member(organization, "dsigt_none_admin", ["esd.manage"])
        empty = {"organizations": 0, "done": 0, "failed": []}
        self.assertEqual(tasks.refresh_revocation_lists(), empty)
        self.assertEqual(tasks.remind_seal_expiry(), empty)
        self.assertEqual(tasks.remind_personal_expiry(), empty)
        with bypass_rls():
            self.assertFalse(RevocationList.objects.exists())
        self.assertEqual(notified(), {})


class RefreshTest(TestCase):
    def setUp(self):
        self.a, self.b = make_organization("dsigta"), make_organization("dsigtb", "Başqa Universitet")
        for organization in (self.a, self.b):
            make_centre(organization, days_ago=7)

    def _numbers(self, organization):
        with bypass_rls():
            rows = RevocationList.objects.filter(organization=organization, authority__kind=AuthorityKind.ISSUING)
            return list(rows.order_by("number").values_list("number", flat=True))

    def test_every_organization_gets_a_fresh_list(self):
        self.assertEqual(tasks.refresh_revocation_lists(), {"organizations": 2, "done": 2, "failed": []})
        for organization in (self.a, self.b):
            self.assertEqual(self._numbers(organization), [1, 2])
        with bypass_rls():
            newest = RevocationList.objects.filter(organization=self.a).order_by("-this_update").first()
        self.assertGreater(newest.next_update, timezone.now() + dt.timedelta(days=29))

    def test_one_failure_does_not_stop_the_others(self):
        from apps.digital_signatures.services import crl

        original = crl.issue_crl

        def flaky(authority, *, now=None):
            if authority.organization_id == self.a.pk:
                raise RuntimeError("sındı")
            return original(authority, now=now)

        with mock.patch.object(crl, "issue_crl", flaky), self.assertLogs(tasks.logger, "ERROR"):
            result = tasks.refresh_revocation_lists()
        self.assertEqual(result, {"organizations": 2, "done": 1, "failed": ["dsigta"]})
        self.assertEqual((self._numbers(self.a), self._numbers(self.b)), ([1], [1, 2]))

    def test_lost_key_of_a_replaced_centre_does_not_block_the_current_one(self):
        """Master açar itib, mərkəz oflayn kökdən yenilənib: köhnə mərkəzin açarı artıq açılmır."""
        organization = make_organization("dsigtlost")
        lost, fresh = (f"{name}:{base64.b64encode(name.encode() * 16).decode()}" for name in ("k1", "k2"))
        with self.settings(ESD_CA_KEYS=lost, ESD_CA_ACTIVE_KEY_ID="k1"):
            _centre, root_key = make_centre(organization)
        with self.settings(ESD_CA_KEYS=fresh, ESD_CA_ACTIVE_KEY_ID="k2"):
            with self.assertLogs(tasks.logger, "WARNING"), self.assertRaises(KeyProtectionError):
                tasks._refresh(organization)  # işlək mərkəzin açarı açılmır — bu, xətadır
            renewed = authority.reissue_issuing(organization=organization, root_key=root_key, base_url=BASE_URL)
            with self.assertLogs(tasks.logger, "WARNING"):
                self.assertEqual(tasks._refresh(organization), 1)
        with bypass_rls():
            numbers = RevocationList.objects.filter(authority=renewed.issuing).values_list("number", flat=True)
            self.assertEqual(sorted(numbers), [1, 2])


class ReminderTest(TestCase):
    def setUp(self):
        self.organization = make_organization("dsigtr")

    def _centre(self, *, days_left):
        # Möhür 365 gün etibarlıdır.
        return make_centre(self.organization, days_ago=365 - days_left)

    def test_silent_while_more_than_thirty_days_remain(self):
        add_member(self.organization, "dsigt_admin", ["esd.manage"])
        self._centre(days_left=40)
        self.assertEqual(tasks.remind_seal_expiry(), {"organizations": 1, "done": 0, "failed": []})

    def test_only_administrators_are_told_once_a_day(self):
        other = make_organization("dsigto", "Başqa Universitet")
        add_member(self.organization, "dsigt_admin", ["esd.manage"])
        add_member(self.organization, "dsigt_star", ["*"])
        add_member(self.organization, "dsigt_teacher", ["esd.create"])
        add_member(self.organization, "dsigt_unit", ["esd.manage"], scope_type=RoleScopeType.UNIT)
        add_member(self.organization, "dsigt_left", ["esd.manage"], active=False)
        add_member(other, "dsigt_foreign", ["esd.manage"])
        get_user_model().objects.create_superuser("dsigt_root", "dsigt_root@example.org", "x")
        self._centre(days_left=20)

        self.assertEqual(tasks.remind_seal_expiry()["done"], 3)
        rows = notified()
        self.assertEqual(set(rows), {"dsigt_admin", "dsigt_star", "dsigt_root"})
        row = rows["dsigt_admin"]
        self.assertEqual(row.organization_id, self.organization.pk)
        with bypass_rls():
            seal = SigningCertificate.objects.get(organization=self.organization)
        self.assertIn(f"{timezone.localtime(seal.not_after):%d.%m.%Y}", row.message)
        self.assertIn("möhürü serverdə yeniləməlidir", row.message)

        self.assertEqual(tasks.remind_seal_expiry()["done"], 0)
        with mock.patch.object(tasks.timezone, "now", return_value=timezone.now() + dt.timedelta(days=1)):
            self.assertEqual(tasks.remind_seal_expiry()["done"], 3)

    def test_expired_seal_is_still_reported(self):
        add_member(self.organization, "dsigt_admin", ["esd.manage"])
        self._centre(days_left=-3)
        tasks.remind_seal_expiry()
        self.assertIn("bitib", notified()["dsigt_admin"].title)

    def test_renewal_stops_the_reminder(self):
        add_member(self.organization, "dsigt_admin", ["esd.manage"])
        self._centre(days_left=5)
        authority.renew_seal(organization=self.organization, base_url=BASE_URL)
        self.assertEqual(tasks.remind_seal_expiry()["done"], 0)

    def test_revoked_seal_is_not_an_expiring_seal(self):
        add_member(self.organization, "dsigt_admin", ["esd.manage"])
        centre, _key = self._centre(days_left=5)
        authority.revoke_certificate(organization=self.organization, serial=centre.seal.serial, reason=REASON)
        self.assertEqual(tasks.remind_seal_expiry()["done"], 0)

    def test_when_the_centre_itself_ends_the_root_key_is_mentioned(self):
        add_member(self.organization, "dsigt_admin", ["esd.manage"])
        make_centre(self.organization, days_ago=1096 - 10)
        authority.renew_seal(organization=self.organization, base_url=BASE_URL)
        tasks.remind_seal_expiry()
        self.assertIn("kök açar", notified()["dsigt_admin"].message)


@pytest.mark.postgres
class RestrictedRoleTest(TestCase):
    """Production tətbiq rolu RLS-i keçmir — tapşırıqlar konteksti özləri qurmalıdır."""

    def test_both_tasks_work_under_the_application_role(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL tələb olunur")
        organization = make_organization("dsigtrls")
        add_member(organization, "dsigt_rls", ["esd.manage"])
        make_centre(organization, days_ago=350)
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.bypass_rls', 'off', true)")
            cursor.execute("SET LOCAL ROLE rls_app_role")
            crl, reminder = tasks.refresh_revocation_lists(), tasks.remind_seal_expiry()
            cursor.execute("RESET ROLE")
        self.assertEqual(crl, {"organizations": 1, "done": 1, "failed": []})
        self.assertEqual(reminder, {"organizations": 1, "done": 1, "failed": []})


def test_beat_runs_each_task():
    entries = {entry["task"]: entry["schedule"] for entry in base.CELERY_BEAT_SCHEDULE.values()}
    weekly = entries["digital_signatures.refresh_revocation_lists"]
    assert len(weekly.day_of_week) == 1
    for name in ("remind_seal_expiry", "remind_personal_expiry"):
        daily = entries[f"digital_signatures.{name}"]
        assert (len(daily.day_of_week), len(daily.hour)) == (7, 1)
