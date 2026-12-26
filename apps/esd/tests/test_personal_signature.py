"""İmza addımı şəxsi elektron imza ilə: məcburilik, iki sorğu, paralel imzalayanlar, aradakı dəyişikliklər, təkrar."""

import threading
from unittest import mock

from django.core.files.storage import default_storage
from django.db import connection, transaction
from django.test import TransactionTestCase, override_settings

import pytest

from apps.accounts.totp_models import TOTPDevice
from apps.digital_signatures.models import PersonSignature
from apps.digital_signatures.public import PersonalSignatureError, inspect_pdf
from apps.digital_signatures.tests.people import proof_for
from apps.esd.constants import EventKind, SignatureMethod, StepStatus
from apps.esd.errors import EsdError
from apps.esd.models import SignedCopy
from apps.esd.services import personal_signature, signed_copies, vault, workflow
from apps.esd.services.history import verify_chain
from apps.esd.services.reassign import reassign_step
from core.rls import bypass_rls

from .factories import PASSWORD, Scene, key, make_org, pdf
from .signers import Signers
from .test_api import ApiTestCase

pytestmark = pytest.mark.postgres


def code_of(reply):
    return reply["errors"]["code"][0]


def text_of(reply):
    return reply["errors"]["__all__"][0]


class PersonalSignatureTest(Signers, ApiTestCase):
    def setUp(self):
        super().setUp()
        self.open_centre()
        self.give_signature(self.signer, self.second)
        self.document = self.real_document((1, "sign", self.signer), (1, "sign", self.second))

    def files(self):
        folder = f"esd/{self.org.pk}/{self.document.pk}"
        return set(default_storage.listdir(folder)[1])

    def nothing_signed(self, user=None):
        self.assertEqual(self.step(self.document, user or self.signer).status, StepStatus.ACTIVE)
        self.assertFalse(SignedCopy.objects.filter(step__assignee=user or self.signer).exists())
        self.assertTrue(verify_chain(self.document).ok)

    def test_two_people_sign_one_after_another(self):
        frozen = self.document.current_version
        before = vault.load(frozen.storage_name, sha256=frozen.sha256)
        self.sign(self.document, self.signer)
        reply = self.sign(self.document, self.second)
        self.assertEqual(self.document.status, "signed")
        copies = list(frozen.signed_copies.order_by("sequence"))
        self.assertEqual([copy.step.assignee for copy in copies], [self.signer, self.second])
        final = signed_copies.current_input(frozen)
        report = inspect_pdf(final.data, organization=self.org)
        self.assertTrue(report.is_valid)
        self.assertEqual(len(report.signatures), 2)
        frozen.refresh_from_db()
        self.assertEqual(vault.load(frozen.storage_name, sha256=frozen.sha256), before)
        steps = reply["document"]["steps"]
        self.assertEqual({step["signature"]["value"] for step in steps}, {"personal"})
        event = self.document.events.filter(kind=EventKind.SIGNED).last()
        evidence = PersonSignature.objects.get(reference=f"esd:{copies[1].step_id}")
        self.assertEqual(event.payload["signature_ref"], f"esign:{evidence.pk}")
        self.assertEqual(event.payload["method"], "personal")
        self.assertEqual(event.payload["signed_copy"]["sha256"], evidence.output_sha256)
        self.assertEqual(evidence.input_sha256, copies[0].sha256)
        self.assertTrue(verify_chain(self.document).ok)

    def test_account_confirmation_is_refused_for_a_certificate_holder(self):
        code = self.code(self.signer)
        reply = self.send(
            self.document, self.signer, {"decision": "sign", "password": PASSWORD, "code": code}, status=403
        )
        self.assertEqual(code_of(reply), "permission.personal_signature")
        self.assertEqual(TOTPDevice.objects.get(user=self.signer).last_used_step, 0)  # kod işlənməyib
        self.fails("permission.personal_signature", self.decide, self.document, self.signer, workflow.sign_step)
        self.nothing_signed()

    def test_without_a_certificate_the_account_confirmation_stays(self):
        document = self.real_document((1, "sign", self.executor))
        self.assertEqual(
            code_of(self.prepare(document, self.executor, status=409, code="1")), "conflict.no_certificate"
        )
        reply = self.send(document, self.executor, {"decision": "sign", "password": PASSWORD})
        self.assertEqual(reply["document"]["steps"][0]["signature"]["label"], "Hesab təsdiqi ilə imza")
        self.assertFalse(SignedCopy.objects.exists())
        self.assertTrue(verify_chain(document).ok)

    def test_mixed_methods_are_told_apart(self):
        document = self.real_document((1, "sign", self.executor), (2, "sign", self.signer))
        self.decide(document, self.executor, workflow.sign_step)
        self.sign(document, self.signer)
        methods = [signed_copies.method_of_event(e) for e in document.events.filter(kind=EventKind.SIGNED)]
        self.assertEqual(methods, [SignatureMethod.ACCOUNT, SignatureMethod.PERSONAL])
        self.assertTrue(verify_chain(document).ok)

    def test_someone_else_signed_between_the_two_calls(self):
        waiting = self.prepare(self.document, self.signer)["prepared"]
        self.sign(self.document, self.second)
        files = self.files()
        reply = self.send(self.document, self.signer, self.answer(waiting, self.signer), status=409)
        self.assertEqual(code_of(reply), "conflict.signed")
        self.assertIn("başqa şəxs imzaladı", text_of(reply))
        # Brauzer köhnə həşi göndərməsə də köhnə hazırlıq keçmir.
        forged = {**self.answer(waiting, self.signer), "base": ""}
        self.assertEqual(code_of(self.send(self.document, self.signer, forged, status=409)), "conflict.file")
        self.assertEqual(self.files(), files)
        self.nothing_signed()
        self.sign(self.document, self.signer)
        self.assertEqual(self.document.status, "signed")

    def test_certificate_revoked_between_the_calls(self):
        waiting = self.prepare(self.document, self.signer)["prepared"]
        self.revoke(self.signer)
        reply = self.send(self.document, self.signer, self.answer(waiting, self.signer), status=409)
        self.assertEqual(code_of(reply), "conflict.no_certificate")
        self.nothing_signed()

    def test_step_reassigned_between_the_calls(self):
        step = self.step(self.document, self.signer)
        waiting = self.prepare(self.document, self.signer)["prepared"]
        reassign_step(
            step_id=step.pk, organization=self.org, actor=self.author, assignee=self.executor, reason="Məzuniyyətdədir"
        )
        # Sənədi də artıq görmür: başqa addımı qalmayıb.
        self.send(self.document, self.signer, self.answer(waiting, self.signer), status=404, step=step)
        with self.assertRaises(EsdError) as caught:
            workflow.sign_step(
                step_id=step.pk,
                organization=self.org,
                actor=self.signer,
                idempotency_key=key(),
                personal=personal_signature.BrowserSignature(waiting["transaction"], "x"),
            )
        self.assertEqual(caught.exception.code, "permission.denied")
        self.assertFalse(SignedCopy.objects.exists())

    def test_replay_returns_the_first_result(self):
        same = key()
        prepared = self.prepare(self.document, self.signer, idempotency_key=same)["prepared"]
        data = {**self.answer(prepared, self.signer), "idempotency_key": same}
        first = self.send(self.document, self.signer, data)
        self.assertEqual(self.send(self.document, self.signer, data)["document"], first["document"])
        self.assertEqual(
            self.prepare(self.document, self.signer, idempotency_key=same, code=""), {"ok": True, "done": True}
        )
        self.assertEqual(SignedCopy.objects.count(), 1)
        reply = self.send(self.document, self.signer, self.answer(prepared, self.signer), status=409)
        self.assertEqual(code_of(reply), "conflict.decided")

    def test_wrong_signature_does_not_need_a_new_code(self):
        prepared = self.prepare(self.document, self.signer)["prepared"]
        wrong = {**self.answer(prepared, self.signer), "signature": self.answer(prepared, self.second)["signature"]}
        self.send(self.document, self.signer, wrong, status=400)
        self.nothing_signed()
        self.send(self.document, self.signer, self.answer(prepared, self.signer))
        self.assertEqual(self.step(self.document, self.signer).status, StepStatus.DONE)

    def test_wrong_password_and_wrong_code_have_their_own_messages(self):
        code = self.code(self.signer)
        password = self.prepare(self.document, self.signer, code=code, data={"password": "səhv"}, status=403)
        wrong = self.prepare(self.document, self.signer, code="000000", status=403)
        self.assertIn("parolu yanlışdır", text_of(password))
        self.assertIn("kodu yanlışdır", text_of(wrong))
        # Səhv parol kodu işlətmir — elə həmin kodla keçir.
        self.assertFalse(self.prepare(self.document, self.signer, code=code)["done"])

    def test_a_busy_moment_is_retried_without_a_new_code(self):
        real, calls = personal_signature.prepare_person_signature, []

        def busy_once(**values):
            calls.append(1)
            if len(calls) == 1:
                raise PersonalSignatureError("limit.busy", "məşğul")
            return real(**values)

        with mock.patch.object(personal_signature, "prepare_person_signature", side_effect=busy_once):
            self.assertIn("prepared", self.prepare(self.document, self.signer))

    def test_answer_is_not_cached(self):
        data = {"idempotency_key": key(), "password": PASSWORD, "code": self.code(self.signer)}
        step = self.step(self.document, self.signer)
        self.assertIn("no-store", self.call(self.signer, "step_sign_prepare", step.pk, data=data)["Cache-Control"])

    def test_view_as_other_people_and_other_organizations(self):
        step = self.step(self.document, self.signer)
        prepared = self.prepare(self.document, self.signer)["prepared"]
        self.prepare(self.document, self.signer, view_as=True, status=403)
        self.send(self.document, self.signer, self.answer(prepared, self.signer), view_as=True, status=403)
        self.prepare(self.document, self.second, step=step, status=403)  # başqasının addımı
        self.prepare(self.document, self.executor, step=step, status=404, code="1")  # sənədi görmür
        # Başqasının hazırlığı öz addımında işləmir.
        self.send(self.document, self.second, self.answer(prepared, self.second), status=409)
        home, self.org = self.org, make_org("esd-other")
        self.prepare(self.document, self.signer, step=step, status=404)
        self.send(self.document, self.signer, self.answer(prepared, self.signer), step=step, status=404)
        self.org = home
        self.nothing_signed()

    def test_return_starts_again_without_signatures(self):
        self.sign(self.document, self.signer)
        waiting = self.prepare(self.document, self.second)["prepared"]
        old = self.step(self.document, self.second)
        self.decide(self.document, self.second, workflow.return_step, comment="Düzəliş lazımdır")
        self.submit(self.document)
        self.send(self.document, self.second, self.answer(waiting, self.second), step=old, status=409)
        self.sign(self.document, self.signer)
        report = inspect_pdf(signed_copies.current_input(self.document.current_version).data, organization=self.org)
        self.assertEqual(len(report.signatures), 1)

    @override_settings(ESD_PDF_INSPECT_MAX_MB=2)
    def test_too_large_file_is_stopped_before_the_route(self):
        large = b"0" * (1024 * 1024 + 1)
        document = self.draft(upload=pdf(extra=large))
        self.route(document, (1, "sign", self.signer))
        self.fails("file.too_large", self.submit, document)
        self.submitted((1, "acknowledge", self.signer), code="daxil-olan-mektub", upload=pdf(extra=large))

    def test_file_is_discarded_when_the_step_cannot_be_closed(self):
        prepared, files = self.prepare(self.document, self.signer)["prepared"], self.files()
        with mock.patch.object(workflow, "_advance", side_effect=RuntimeError), self.assertRaises(RuntimeError):
            with transaction.atomic():
                self.send(self.document, self.signer, self.answer(prepared, self.signer))
        self.assertEqual(self.files(), files)
        self.nothing_signed()


class ParallelSignersTest(Signers, Scene, TransactionTestCase):
    def test_simultaneous_answers_leave_one_signature_at_a_time(self):
        self.open_centre()
        people = [self.signer, self.second]
        self.give_signature(*people)
        document = self.real_document(*[(1, "sign", user) for user in people])
        calls = []
        for user in people:
            step = self.step(document, user)
            step = workflow.find_step(step_id=step.pk, organization=self.org)
            with mock.patch.object(
                personal_signature, "confirm_identity", return_value=proof_for(user, f"esd:{step.pk}")
            ):
                prepared = personal_signature.prepare(None, step=step, user=user, password="", code="")
            data = self.answer(prepared, user)
            sent = personal_signature.BrowserSignature(data["transaction"], data["signature"], data["base"])
            calls.append({"step_id": step.pk, "actor": user, "personal": sent})
        results, start = [], threading.Barrier(2)

        def work(call):
            try:
                start.wait(10)
                with bypass_rls():
                    workflow.sign_step(organization=self.org, idempotency_key=key(), **call)
                results.append("done")
            except EsdError as exc:
                results.append(exc.code)
            finally:
                connection.close()

        threads = [threading.Thread(target=work, args=(call,)) for call in calls]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(60)
        self.assertEqual(sorted(results), ["conflict.signed", "done"])
        self.assertEqual(SignedCopy.objects.filter(version__document=document).count(), 1)
        self.assertTrue(verify_chain(document).ok)
