"""Qeydiyyatda universitetin möhürü: son nüsxənin üzərinə, commit-dən sonra; alınmasa qeydiyyat qalır, təkrar mümkündür."""

from unittest import mock

from django.db import connection
from django.test import override_settings

import pytest

from apps.audit.models import AuditLog
from apps.digital_signatures.models import SigningCertificate
from apps.digital_signatures.public import PdfInspection, SealingError, Verdict, inspect_pdf
from apps.digital_signatures.services import authority
from apps.digital_signatures.tests.world import edit_pdf
from apps.esd.constants import EventKind
from apps.esd.services import signed_copies, university_seal, workflow
from apps.esd.services.history import verify_chain

from .factories import key
from .signers import REVOKED, Signers
from .test_api import ApiTestCase
from .test_workflow import word_file

pytestmark = pytest.mark.postgres


@override_settings(ESD_PDF_SEAL_ENABLED=True)
class UniversitySealTest(Signers, ApiTestCase):
    def setUp(self):
        super().setUp()
        self.open_centre()
        self.document = self.real_document((1, "approve", self.approver), code="daxil-olan-mektub")
        self.decide(self.document, self.approver, workflow.approve_step)

    def register(self, document=None):
        document = document or self.document
        with self.captureOnCommitCallbacks(execute=True):
            self.json(self.call(self.registrar, "register", document.pk, data={"idempotency_key": key()}))
        document.refresh_from_db()
        self.assertTrue(document.registration_number)
        return signed_copies.latest(document.current_version)

    def retry(self, user=None, status=200, **options):
        return self.json(self.call(user or self.registrar, "seal", self.document.pk, **options), status)

    def failures(self):
        return AuditLog.objects.filter(reason="esd_seal_failed", object_id=str(self.document.pk))

    def test_seal_goes_over_the_personal_signatures(self):
        self.give_signature(self.signer, self.second)
        document = self.real_document(
            (1, "sign", self.signer),
            (2, "sign", self.second),
            (3, "register", self.registrar),
            (4, "execute", self.executor),
        )
        self.sign(document, self.signer)
        self.sign(document, self.second)
        with self.captureOnCommitCallbacks(execute=True):
            self.decide(document, self.registrar, workflow.register_step)
        copy = signed_copies.latest(document.current_version)
        self.assertEqual((copy.kind, copy.sequence, copy.step_id), ("seal", 3, None))
        report = inspect_pdf(signed_copies.current_input(document.current_version).data, organization=self.org)
        self.assertTrue(report.is_valid)
        self.assertEqual([row.kind for row in report.signatures], ["person", "person", "org_seal"])
        event = document.events.get(kind=EventKind.SEALED)
        self.assertEqual(event.payload["signed_copy"]["sha256"], copy.sha256)
        self.assertEqual(event.payload["number"], document.registration_number)
        use = AuditLog.objects.filter(resource_type="digital_signatures.seal_use").latest("created_at")
        self.assertIn(document.registration_number, use.reason)
        self.assertTrue(verify_chain(document).ok)

    def test_document_without_signatures_is_sealed_too(self):
        self.assertEqual(self.register().sequence, 1)

    def test_nothing_happens_when_sealing_is_off_or_the_file_is_not_a_pdf(self):
        word = self.submitted((1, "acknowledge", self.approver), code="daxil-olan-mektub", upload=word_file())
        self.decide(word, self.approver, workflow.acknowledge_step)
        self.assertIsNone(self.register(word))
        with override_settings(ESD_PDF_SEAL_ENABLED=False):
            self.assertIsNone(self.register())
            self.retry(status=409)

    def test_slow_part_runs_after_the_number_is_committed(self):
        with mock.patch.object(university_seal, "_attempt") as attempt:
            with self.captureOnCommitCallbacks() as callbacks:
                self.call(self.registrar, "register", self.document.pk, data={"idempotency_key": key()})
            attempt.assert_not_called()
            for callback in callbacks:
                callback()
            attempt.assert_called_once()

    def test_failure_keeps_the_registration_and_can_be_repeated(self):
        for problem in (SealingError("x"), RuntimeError("y")):
            with mock.patch.object(university_seal, "seal_pdf", side_effect=problem):
                if not self.document.registration_number:
                    self.assertIsNone(self.register())
                else:
                    self.retry(status=400)
        self.assertEqual(self.failures().count(), 2)
        self.assertTrue(verify_chain(self.document).ok)
        document = self.retry()["document"]
        self.assertEqual(document["seal"], "sealed")
        self.retry()
        self.assertEqual(self.document.events.filter(kind=EventKind.SEALED).count(), 1)

    def test_no_active_seal(self):
        serial = SigningCertificate.objects.get(organization=self.org, kind="org_seal").serial
        authority.revoke_certificate(organization=self.org, serial=serial, reason=REVOKED)
        self.assertIsNone(self.register())
        reply = self.retry(status=400)
        self.assertIn("işlək elektron möhürü yoxdur", reply["errors"]["__all__"][0])

    def test_unverified_or_busy_file_is_not_sealed(self):
        with mock.patch.object(university_seal, "inspect_pdf", return_value=PdfInspection(Verdict.BUSY)):
            self.assertIsNone(self.register())
        self.assertIsNone(signed_copies.latest(self.document.current_version))
        with (
            mock.patch.object(university_seal, "inspect_pdf", return_value=PdfInspection(Verdict.UNKNOWN_SIGNER)),
            mock.patch.object(university_seal, "seal_pdf") as seal,
        ):
            self.retry(status=400)
        seal.assert_not_called()

    def test_only_register_permission_and_never_in_view_as(self):
        with mock.patch.object(university_seal, "seal_pdf", side_effect=SealingError("x")):
            self.register()
        self.retry(self.author, status=403)
        self.retry(self.executor, status=404)
        self.retry(view_as=True, status=403)
        self.assertIsNone(signed_copies.latest(self.document.current_version))

    def test_file_changed_while_sealing_is_not_stored(self):
        self.register_without_seal()
        real = university_seal.seal_pdf

        def other_copy(data, **options):
            result = real(data, **options)
            with mock.patch.object(university_seal, "expected", return_value=True):
                signed_copies.add(self.document.current_version, document=self.document, data=result, kind="seal")
            return result

        with mock.patch.object(university_seal, "seal_pdf", side_effect=other_copy):
            self.retry()
        self.assertEqual(self.document.current_version.signed_copies.count(), 1)

    def register_without_seal(self):
        self.call(self.registrar, "register", self.document.pk, data={"idempotency_key": key()})
        self.document.refresh_from_db()

    def test_seal_works_under_row_level_security(self):
        """Commit-dən sonra təşkilat konteksti sorğudan qalmır — iş onu özü qurur."""
        self.register_without_seal()
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_org_id', '', true)"
            )
            cursor.execute("SET LOCAL ROLE rls_app_role")
            try:
                fresh = university_seal._fresh(self.document.pk, self.org)
                cursor.execute("SELECT set_config('app.current_org_id', '', true)")
                problem = university_seal._attempt(fresh, self.registrar)
            finally:
                cursor.execute("RESET ROLE")
                cursor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
        self.assertIsNone(problem)
        self.assertEqual(signed_copies.latest(self.document.current_version).kind, "seal")

    def test_changed_file_after_the_seal_is_reported(self):
        self.register()
        data = signed_copies.current_input(self.document.current_version).data
        self.assertFalse(inspect_pdf(edit_pdf(data), organization=self.org).is_valid)
