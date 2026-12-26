"""PostgreSQL qatı: RLS təcridi, dəyişməzlik trigger-ləri, zəncir yoxlaması, paralel nömrələmə."""

import threading
from contextlib import contextmanager

from django.core.exceptions import ValidationError
from django.db import DatabaseError, connection, transaction
from django.test import TransactionTestCase
from django.utils import timezone

import pytest

from apps.esd.models import NumberCounter
from apps.esd.services import kinds, workflow
from apps.esd.services.history import daily_digest, verify_chain
from apps.esd.services.numbering import next_registration_number
from core.rls import bypass_rls

from .factories import EsdTestCase, make_org

pytestmark = pytest.mark.postgres


@contextmanager
def guard_off(table, trigger):
    """Bazaya birbaşa girişi olan pis niyyətli şəxsi təqlid edir."""
    with connection.cursor() as cursor:
        cursor.execute("SET CONSTRAINTS ALL IMMEDIATE")
        cursor.execute(f"ALTER TABLE {table} DISABLE TRIGGER {trigger}")
        try:
            yield cursor
        finally:
            cursor.execute(f"ALTER TABLE {table} ENABLE TRIGGER {trigger}")


class GuardTest(EsdTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer))
        self.decide(self.document, self.approver, workflow.approve_step)

    def refused(self, sql, params):
        with self.assertRaises(DatabaseError), transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(sql, params)

    def test_history_is_append_only(self):
        self.refused("UPDATE esd_documentevent SET kind = 'signed' WHERE document_id = %s", [self.document.pk])
        self.refused("DELETE FROM esd_documentevent WHERE document_id = %s", [self.document.pk])
        event = self.document.events.first()
        with self.assertRaises(ValidationError):
            event.save()
        with self.assertRaises(ValidationError):
            event.delete()

    def test_frozen_version_attachment_and_decided_step(self):
        version = self.document.current_version_id
        self.refused("UPDATE esd_documentversion SET original_name = 'x' WHERE id = %s", [version])
        self.refused("UPDATE esd_documentversion SET frozen_at = NULL WHERE id = %s", [version])
        self.refused("DELETE FROM esd_documentversion WHERE id = %s", [version])
        step = self.step(self.document, self.approver).pk
        self.refused("UPDATE esd_routestep SET comment = 'x' WHERE id = %s", [step])
        self.refused("DELETE FROM esd_routestep WHERE id = %s", [step])
        self.refused("DELETE FROM esd_routestep WHERE id = %s", [self.step(self.document, self.signer).pk])
        self.refused(
            "INSERT INTO esd_documentattachment (id, organization_id, version_id, storage_name, original_name, size,"
            " content_type, sha256, created_by_id, created_at) VALUES (gen_random_uuid(), %s, %s, 'a', 'a', 1, 'a',"
            " repeat('0', 64), %s, now())",
            [self.org.pk, version, self.author.pk],
        )

    def test_parent_must_be_in_the_same_organization(self):
        other = make_org("esd-c")
        kinds.seed_document_kinds(other)
        foreign = other.esd_document_kinds.first()
        self.refused("UPDATE esd_document SET kind_id = %s WHERE id = %s", [foreign.pk, self.document.pk])

    def test_chain_is_intact(self):
        report = verify_chain(self.document)
        self.assertTrue(report.ok)
        self.assertEqual(report.checked, self.document.events.count())

    def test_chain_finds_edited_row(self):
        with guard_off("esd_documentevent", "esd_event_guard") as cursor:
            cursor.execute(
                "UPDATE esd_documentevent SET actor_name = 'Başqası' WHERE document_id = %s AND sequence = 3",
                [self.document.pk],
            )
        report = verify_chain(self.document)
        self.assertEqual((report.ok, report.broken_sequence, report.reason), (False, 3, "content"))

    def test_chain_finds_removed_rows(self):
        last = self.document.event_count
        for sequence in (last, 2):
            with guard_off("esd_documentevent", "esd_event_guard") as cursor:
                cursor.execute(
                    "DELETE FROM esd_documentevent WHERE document_id = %s AND sequence = %s",
                    [self.document.pk, sequence],
                )
            report = verify_chain(self.document)
            self.assertEqual((report.ok, report.broken_sequence, report.reason), (False, sequence, "missing"))

    def test_daily_digest_is_repeatable_and_changes_with_events(self):
        today = timezone.localdate()
        first = daily_digest(self.org, today)
        self.assertEqual((first.documents, first), (1, daily_digest(self.org, today)))
        self.decide(self.document, self.signer, workflow.sign_step)
        self.assertNotEqual(daily_digest(self.org, today).digest, first.digest)

    def test_rls_isolates_organizations(self):
        other = make_org("esd-d")
        tables = ("esd_document", "esd_documentversion", "esd_routestep", "esd_documentevent", "esd_documentkind")
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.bypass_rls', 'off', true)")
            cursor.execute("SET LOCAL ROLE rls_app_role")
            for organization, visible in ((self.org.pk, True), (other.pk, False), ("", False)):
                cursor.execute("SELECT set_config('app.current_org_id', %s, true)", [str(organization)])
                for table in tables:
                    cursor.execute(f"SELECT count(*) FROM {table} WHERE organization_id = %s", [self.org.pk])
                    with self.subTest(table=table, organization=organization):
                        self.assertEqual(cursor.fetchone()[0] > 0, visible)
            cursor.execute("SELECT set_config('app.current_org_id', %s, true)", [str(other.pk)])
            with self.assertRaises(DatabaseError), transaction.atomic():
                cursor.execute(
                    "INSERT INTO esd_numbercounter (organization_id, prefix, year, last_number) VALUES (%s,'A',2026,0)",
                    [self.org.pk],
                )
            cursor.execute("RESET ROLE")
            cursor.execute("SELECT set_config('app.bypass_rls', 'on', true)")


class ParallelNumberingTest(TransactionTestCase):
    def test_parallel_registrations_get_consecutive_numbers(self):
        with bypass_rls():
            organization = make_org("esd-race")
        numbers, errors, start = [], [], threading.Barrier(6)

        def work():
            try:
                start.wait(10)
                with bypass_rls(), transaction.atomic():
                    numbers.append(next_registration_number(organization, "XY", 2026))
            except Exception as exc:  # noqa: BLE001
                errors.append(exc)
            finally:
                connection.close()

        threads = [threading.Thread(target=work) for _ in range(6)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(30)
        self.assertEqual(errors, [])
        self.assertEqual(sorted(numbers), [f"XY-2026-{index:06d}" for index in range(1, 7)])
        with bypass_rls():
            self.assertEqual(NumberCounter.objects.get(organization=organization).last_number, 6)
