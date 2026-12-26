"""İmzalanmış nüsxələr: DB qoruyucuları, təcrid, tarixçə yoxlaması, istinadsız fayllar."""

import os
import time
from contextlib import contextmanager

from django.core.exceptions import ValidationError
from django.core.files.storage import default_storage
from django.db import DatabaseError, connection, transaction

import pytest

from apps.esd.constants import CopyKind, EventKind
from apps.esd.models import SignedCopy
from apps.esd.services import orphans, signed_copies, workflow
from apps.esd.services.history import record_event, verify_chain

from .factories import EsdTestCase, make_org
from .test_db_guards import guard_off

pytestmark = pytest.mark.postgres
_COLUMNS = "(id, organization_id, version_id, step_id, kind, sequence, storage_name, sha256, size, created_at)"


class SignedCopyTest(EsdTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.submitted((1, "sign", self.signer), (1, "sign", self.second))
        self.version = self.document.current_version

    def add(self, user=None, data=b"%PDF-1", **options):
        step = self.step(self.document, user) if user else None
        kind = CopyKind.SIGNATURE if user else CopyKind.SEAL
        return signed_copies.add(self.version, document=self.document, data=data, kind=kind, step=step, **options)

    def record(self, copy):
        """Möhür hadisəsi (imza hadisələri ``test_personal_signature``-dadır)."""
        payload = {"version": self.version.number, "signed_copy": signed_copies.describe(copy)}
        record_event(self.document, EventKind.SEALED, payload=payload)

    @contextmanager
    def refused(self):
        with self.assertRaises(DatabaseError), transaction.atomic(), connection.cursor() as cursor:
            yield cursor

    def insert(self, cursor, *, organization=None, version=None, step=None, kind="seal", sequence=1):
        cursor.execute(
            f"INSERT INTO esd_signedcopy {_COLUMNS} VALUES "
            "(gen_random_uuid(), %s, %s, %s, %s, %s, 'esd/x', repeat('a', 64), 1, now())",
            [organization or self.org.pk, version or self.version.pk, step, kind, sequence],
        )

    def test_next_input_is_the_latest_copy(self):
        self.assertEqual(signed_copies.current_input(self.version).sha256, self.version.sha256)
        first = self.add(self.signer, b"%PDF-1")
        second = self.add(self.second, b"%PDF-2")
        self.assertEqual((first.sequence, second.sequence), (1, 2))
        source = signed_copies.current_input(self.version)
        self.assertEqual((source.sha256, source.data), (second.sha256, b"%PDF-2"))

    def test_rows_never_change(self):
        copy = self.add(self.signer)
        for sql in ("UPDATE esd_signedcopy SET size = 9 WHERE id = %s", "DELETE FROM esd_signedcopy WHERE id = %s"):
            with self.subTest(sql=sql), self.refused() as cursor:
                cursor.execute(sql, [copy.pk])
        for function in (copy.save, copy.delete):
            with self.assertRaises(ValidationError):
                function()

    def test_order_and_seal_are_enforced_by_the_database(self):
        step = self.step(self.document, self.signer).pk
        for options in (
            {"sequence": 2},
            {"kind": "signature"},  # addımsız imza
            {"kind": "seal", "step": step},
        ):
            with self.subTest(options=options), self.refused() as cursor:
                self.insert(cursor, **options)
        self.add()
        with self.refused() as cursor:  # möhürdən sonra heç nə
            self.insert(cursor, kind="signature", step=step, sequence=2)

    def test_only_a_frozen_version_of_the_same_organization(self):
        draft = self.draft().current_version
        other = make_org("esd-copy")
        foreign_step = self.submitted((1, "sign", self.signer)).current_version.steps.get()
        for options in (
            {"version": draft.pk},
            {"organization": other.pk},
            {"kind": "signature", "step": foreign_step.pk},
        ):
            with self.subTest(options=options), self.refused() as cursor:
                self.insert(cursor, **options)

    def test_rls_hides_copies_of_another_organization(self):
        self.add(self.signer)
        other = make_org("esd-copy-b")
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.bypass_rls', 'off', true)")
            cursor.execute("SET LOCAL ROLE rls_app_role")
            for organization, count in ((self.org.pk, 1), (other.pk, 0), ("", 0)):
                cursor.execute("SELECT set_config('app.current_org_id', %s, true)", [str(organization)])
                cursor.execute("SELECT count(*) FROM esd_signedcopy")
                self.assertEqual(cursor.fetchone()[0], count)
            cursor.execute("RESET ROLE")
            cursor.execute("SELECT set_config('app.bypass_rls', 'on', true)")

    def test_verification_compares_events_rows_and_files(self):
        copy = self.add()
        self.assertEqual(verify_chain(self.document).reason, "signed")  # hadisəsi olmayan nüsxə
        self.record(copy)
        self.assertTrue(verify_chain(self.document).ok)
        with transaction.atomic():
            with guard_off("esd_signedcopy", "esd_signed_copy_guard") as cursor:
                cursor.execute("UPDATE esd_signedcopy SET sha256 = repeat('b', 64)")
            self.assertEqual(verify_chain(self.document).reason, "signed")
            transaction.set_rollback(True)
        with transaction.atomic():
            with guard_off("esd_signedcopy", "esd_signed_copy_guard") as cursor:
                cursor.execute("DELETE FROM esd_signedcopy")
            self.assertEqual(verify_chain(self.document).reason, "signed")
            transaction.set_rollback(True)
        with open(default_storage.path(copy.storage_name), "r+b") as handle:
            handle.seek(-1, os.SEEK_END)
            last = handle.read(1)
            handle.seek(-1, os.SEEK_END)
            handle.write(bytes([last[0] ^ 1]))
        self.assertEqual(verify_chain(self.document).reason, "signed")

    def test_copies_are_not_orphans(self):
        copy = self.add(self.signer)
        before = time.time() - 3 * 86400
        os.utime(default_storage.path(copy.storage_name), (before, before))
        self.assertNotIn(copy.storage_name, [row.name for row in orphans.find_orphans()])
        self.assertTrue(orphans.is_referenced(copy.storage_name))

    def test_new_version_starts_without_signatures(self):
        self.add(self.signer)
        self.decide(self.document, self.second, workflow.return_step, comment="Düzəliş lazımdır")
        self.submit(self.document)
        self.document.refresh_from_db()
        self.assertEqual(self.document.current_version.number, 2)
        self.assertFalse(self.document.current_version.signed_copies.exists())
        self.assertEqual(SignedCopy.objects.filter(version__document=self.document).count(), 1)
