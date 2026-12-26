"""Günlük ümumi həşin audit jurnalına yazılması."""

from __future__ import annotations

import datetime as dt
from unittest import mock

from django.apps import apps as django_apps
from django.db import connection, transaction
from django.test import TestCase
from django.utils import timezone

import pytest

from apps.esd import tasks
from apps.esd.services.history import daily_digest
from config.settings import base
from core.rls import bypass_rls

from .factories import EsdTestCase, make_org


def add_centre(organization):
    """Tapşırıq yalnız mərkəzin MÖVCUDLUĞUNA baxır — sertifikatın məzmunu burada lazım deyil."""
    now = timezone.now()
    with bypass_rls():
        return django_apps.get_model("digital_signatures", "CertificateAuthority").objects.create(
            organization=organization,
            kind="root",
            certificate_pem="-",
            serial="01",
            subject="-",
            public_key_fingerprint="0" * 64,
            not_before=now,
            not_after=now + dt.timedelta(days=10),
        )


def entries(organization):
    with bypass_rls():
        rows = django_apps.get_model("audit", "AuditLog").objects.filter(
            organization=organization, resource_type=tasks.AUDIT_RESOURCE
        )
        return list(rows.order_by("resource_id"))


def at(**delta):
    return mock.patch.object(tasks.timezone, "localdate", return_value=timezone.localdate() + dt.timedelta(**delta))


class DigestTest(EsdTestCase):
    def test_nothing_is_written_without_a_centre(self):
        self.assertEqual(tasks.store_daily_digest(), {"organizations": 0, "written": 0, "failed": []})
        self.assertEqual(entries(self.org), [])

    def test_a_finished_day_is_stored_once_and_can_be_recomputed(self):
        self.draft()
        add_centre(self.org)
        today = timezone.localdate()
        with at(days=1):  # sabah: bugünkü sənədlər «dünən» olur
            self.assertEqual(tasks.store_daily_digest()["written"], 1)
            self.assertEqual(tasks.store_daily_digest()["written"], 0)
        [row] = entries(self.org)
        expected = daily_digest(self.org, today)
        self.assertEqual(row.resource_id, today.isoformat())
        self.assertEqual(
            row.new_values, {"day": today.isoformat(), "documents": expected.documents, "sha256": expected.digest}
        )
        self.assertGreaterEqual(expected.documents, 1)

    def test_missed_days_are_filled_in(self):
        add_centre(self.org)
        tasks.store_daily_digest()
        with at(days=3):
            self.assertEqual(tasks.store_daily_digest()["written"], 3)
        days = [dt.date.fromisoformat(row.resource_id) for row in entries(self.org)]
        self.assertEqual([(day - days[0]).days for day in days], [0, 1, 2, 3])

    def test_other_organizations_are_untouched_and_failures_are_isolated(self):
        other, third = make_org("esdtasksb"), make_org("esdtasksc")
        add_centre(self.org)
        add_centre(other)
        original = tasks._store

        def flaky(organization, day):
            if organization == other:
                raise RuntimeError("sındı")
            return original(organization, day)

        with mock.patch.object(tasks, "_store", flaky), self.assertLogs(tasks.logger, "ERROR"):
            result = tasks.store_daily_digest()
        self.assertEqual(result, {"organizations": 2, "written": 1, "failed": ["esdtasksb"]})
        self.assertEqual((len(entries(self.org)), entries(other), entries(third)), (1, [], []))


@pytest.mark.postgres
class RestrictedRoleTest(TestCase):
    def test_works_under_the_application_role(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL tələb olunur")
        organization = make_org("esdtasksrls")
        add_centre(organization)
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.bypass_rls', 'off', true)")
            cursor.execute("SET LOCAL ROLE rls_app_role")
            result = tasks.store_daily_digest()
            cursor.execute("RESET ROLE")
        self.assertEqual(result, {"organizations": 1, "written": 1, "failed": []})


def test_beat_stores_the_digest_every_night():
    [schedule] = [e["schedule"] for e in base.CELERY_BEAT_SCHEDULE.values() if e["task"] == "esd.store_daily_digest"]
    assert (len(schedule.day_of_week), schedule.hour) == (7, {0})
