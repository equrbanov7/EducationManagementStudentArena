"""Marşrut, qərarlar, versiyalar, nömrələmə və status maşını."""

import datetime
import io
import zipfile
from unittest import mock

from django.core.exceptions import ValidationError
from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import transaction
from django.test import SimpleTestCase
from django.utils import timezone

from apps.esd.constants import DocumentStatus, StepStatus
from apps.esd.errors import EsdError
from apps.esd.models import DocumentAttachment, NumberCounter
from apps.esd.services import drafts, signers, workflow
from apps.esd.services.numbering import next_registration_number
from apps.esd.services.reauth import ReauthProof
from apps.esd.state_machine import TRANSITIONS, ensure_transition
from apps.notifications.models import InAppNotification
from apps.organizations.models import Membership

from .factories import PDF, EsdTestCase, key, pdf

WORD_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def word_file():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("word/document.xml", "<w/>")
    return SimpleUploadedFile("metn.docx", buffer.getvalue(), content_type=WORD_TYPE)


class StateMachineTest(SimpleTestCase):
    def test_only_listed_transitions_pass(self):
        self.assertEqual(set(TRANSITIONS), set(DocumentStatus.values))
        for old in DocumentStatus.values:
            for new in DocumentStatus.values:
                with self.subTest(old=old, new=new):
                    if new in TRANSITIONS[old]:
                        ensure_transition(old, new)
                    else:
                        with self.assertRaises(EsdError):
                            ensure_transition(old, new)

    def test_final_statuses(self):
        for status in ("closed", "rejected", "cancelled"):
            self.assertFalse(TRANSITIONS[status])


class FullRouteTest(EsdTestCase):
    def test_document_goes_from_draft_to_closed(self):
        document = self.submitted(
            (1, "approve", self.approver),
            (2, "sign", self.signer),
            (3, "register", self.registrar),
            (4, "execute", self.executor),
        )
        self.assertEqual(document.status, "in_route")
        self.assertIsNotNone(document.current_version.frozen_at)
        self.decide(document, self.approver, workflow.approve_step)
        self.assertEqual(document.status, "in_route")
        self.decide(document, self.signer, workflow.sign_step)
        self.assertEqual(document.status, "signed")
        self.assertIsNone(self.step(document, self.signer).signature_ref)
        self.decide(document, self.registrar, workflow.register_step)
        self.assertEqual(document.status, "in_execution")
        self.assertEqual(document.registration_number, f"XY-{timezone.localdate().year}-000001")
        self.decide(document, self.executor, workflow.execute_step)
        self.assertEqual(document.status, "closed")

    def test_parallel_steps_wait_for_each_other(self):
        document = self.submitted((1, "approve", self.approver), (1, "approve", self.second), (5, "sign", self.signer))
        self.decide(document, self.approver, workflow.approve_step)
        signing = self.step(document, self.signer)
        self.assertEqual((signing.order, signing.status), (2, StepStatus.PENDING))
        self.fails(
            "conflict.not_active",
            workflow.sign_step,
            step_id=signing.pk,
            organization=self.org,
            actor=self.signer,
            idempotency_key=key(),
            proof=self.proof(self.signer, signing),
        )
        self.decide(document, self.second, workflow.approve_step)
        self.assertEqual(self.step(document, self.signer).status, StepStatus.ACTIVE)

    def test_registration_without_route_step_and_manual_close(self):
        document = self.submitted((1, "sign", self.signer))
        call = {"document_id": document.pk, "organization": self.org, "actor": self.registrar}
        self.fails("conflict.route_open", workflow.register_document, **call, idempotency_key=key())
        self.decide(document, self.signer, workflow.sign_step)
        self.fails(
            "permission.denied", workflow.register_document, **{**call, "actor": self.author}, idempotency_key=key()
        )
        same = key()
        first = workflow.register_document(**call, idempotency_key=same)
        self.assertEqual(
            workflow.register_document(**call, idempotency_key=same).registration_number, first.registration_number
        )
        self.fails("conflict.registered", workflow.register_document, **call, idempotency_key=key())
        self.assertEqual(workflow.close_document(**call).status, "closed")
        self.fails("conflict.transition", workflow.cancel_document, **call, reason="Artıq lazım deyil")

    def test_assignee_is_notified_without_confidential_subject(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.submitted((1, "sign", self.signer), subject="Gizli mövzu", confidentiality="confidential")
        note = InAppNotification.objects.get(recipient=self.signer)
        self.assertNotIn("Gizli", note.title + note.message)


class DecisionTest(EsdTestCase):
    def test_only_the_assignee_decides(self):
        document = self.submitted((1, "sign", self.signer))
        step = self.step(document, self.signer)
        for stranger in (self.author, self.approver, self.registrar, self.org.owner):
            self.fails(
                "permission.denied",
                workflow.sign_step,
                step_id=step.pk,
                organization=self.org,
                actor=stranger,
                idempotency_key=key(),
                proof=self.proof(stranger, step),
            )

    def test_assignee_who_left_cannot_decide(self):
        document = self.submitted((1, "sign", self.signer))
        Membership.objects.filter(user=self.signer).update(is_active=False)
        self.fails("permission.denied", self.decide, document, self.signer, workflow.sign_step)

    def test_wrong_action_is_refused(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer))
        self.fails("step.action", self.decide, document, self.approver, workflow.sign_step)

    def test_repeat_with_same_key_returns_first_result(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer))
        same = key()
        first = self.decide(document, self.approver, workflow.approve_step, idempotency_key=same)
        events = document.event_count
        again = self.decide(document, self.approver, workflow.approve_step, idempotency_key=same)
        self.assertEqual((again.pk, again.decided_at), (first.pk, first.decided_at))
        self.assertEqual(document.event_count, events)
        self.fails("conflict.decided", self.decide, document, self.approver, workflow.approve_step)
        self.fails(
            "conflict.decided",
            self.decide,
            document,
            self.approver,
            workflow.reject_step,
            idempotency_key=same,
            comment="Razı deyiləm",
        )

    def test_key_is_mandatory(self):
        document = self.submitted((1, "sign", self.signer))
        self.fails("idempotency.required", self.decide, document, self.signer, workflow.sign_step, idempotency_key="")

    def test_sign_needs_a_fresh_proof_for_this_person_and_step(self):
        document = self.submitted((1, "sign", self.signer))
        step = self.step(document, self.signer)
        old = timezone.now() - datetime.timedelta(minutes=3)
        for proof in (
            None,
            self.proof(self.author, step),
            ReauthProof(str(self.signer.pk), "another-step", "password", timezone.now()),
            ReauthProof(str(self.signer.pk), str(step.pk), "password", old),
        ):
            with self.subTest(proof=proof):
                self.fails("permission.reauth", self.decide, document, self.signer, workflow.sign_step, proof=proof)
        self.assertEqual(self.step(document, self.signer).status, StepStatus.ACTIVE)

    def test_registered_signer_gives_the_reference(self):
        self.addCleanup(signers.register_document_signer, None)
        document = self.submitted((1, "sign", self.signer))
        signers.register_document_signer(mock.Mock(side_effect=RuntimeError))
        with self.assertRaises(RuntimeError), transaction.atomic():
            self.decide(document, self.signer, workflow.sign_step)
        self.assertEqual(self.step(document, self.signer).status, StepStatus.ACTIVE)
        seen = []
        signers.register_document_signer(lambda request: seen.append(request.read_file()) or "sig-1")
        self.assertEqual(self.decide(document, self.signer, workflow.sign_step).signature_ref, "sig-1")
        self.assertEqual(seen, [PDF])

    def test_refusal_needs_a_reason(self):
        document = self.submitted((1, "sign", self.signer))
        for function in (workflow.return_step, workflow.reject_step):
            self.fails("comment.required", self.decide, document, self.signer, function, comment="  ")

    def test_acknowledge_step_cannot_refuse(self):
        document = self.submitted((1, "sign", self.signer), (2, "acknowledge", self.executor))
        self.decide(document, self.signer, workflow.sign_step)
        self.fails("step.action", self.decide, document, self.executor, workflow.reject_step, comment="Səbəb var")

    def test_reject_is_final(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer))
        self.decide(document, self.approver, workflow.reject_step, comment="Əsassızdır")
        self.assertEqual(document.status, "rejected")
        self.assertEqual(self.step(document, self.signer).status, StepStatus.SKIPPED)
        self.fails("conflict.locked", self.submit, document)


class VersionTest(EsdTestCase):
    def _returned(self):
        document = self.submitted((1, "approve", self.approver), (2, "sign", self.signer))
        self.decide(document, self.approver, workflow.approve_step)
        self.decide(document, self.signer, workflow.return_step, comment="Məbləği düzəldin")
        self.assertEqual(document.status, "returned")
        return document

    def test_new_file_after_return_resets_approvals(self):
        document = self._returned()
        old = document.current_version
        drafts.replace_main_file(
            document_id=document.pk, organization=self.org, actor=self.author, uploaded=pdf(extra=b"v2")
        )
        self.submit(document)
        document.refresh_from_db()
        self.assertEqual(document.current_version.number, 2)
        self.assertNotEqual(document.current_version.sha256, old.sha256)
        self.assertEqual(self.step(document, self.approver).status, StepStatus.ACTIVE)
        self.assertEqual(self.step(document, self.signer).status, StepStatus.PENDING)
        self.assertEqual(old.steps.get(assignee=self.approver).status, StepStatus.DONE)
        self.fails(
            "conflict.decided",
            workflow.approve_step,
            step_id=old.steps.get(assignee=self.approver).pk,
            organization=self.org,
            actor=self.approver,
            idempotency_key=key(),
        )

    def test_resubmit_without_changes_also_opens_a_version(self):
        document = self._returned()
        self.submit(document)
        document.refresh_from_db()
        self.assertEqual((document.current_version.number, document.status), (2, "in_route"))
        self.assertEqual(self.step(document, self.approver).status, StepStatus.ACTIVE)

    def test_frozen_version_does_not_change(self):
        document = self.submitted((1, "sign", self.signer))
        version = document.current_version
        version.original_name = "basqa.pdf"
        with self.assertRaises(ValidationError):
            version.save()
        for call in (
            lambda: drafts.replace_main_file(
                document_id=document.pk, organization=self.org, actor=self.author, uploaded=pdf()
            ),
            lambda: drafts.add_attachment(
                document_id=document.pk, organization=self.org, actor=self.author, uploaded=pdf()
            ),
            lambda: drafts.update_draft(
                document_id=document.pk, organization=self.org, actor=self.author, subject="Yeni mövzu"
            ),
        ):
            self.fails("conflict.locked", call)

    def test_attachment_removed_after_return_stays_in_old_version(self):
        document = self.draft()
        self.route(document, (1, "sign", self.signer))
        call = {"document_id": document.pk, "organization": self.org, "actor": self.author}
        added = drafts.add_attachment(**call, uploaded=pdf("elave.pdf"))
        self.submit(document)
        self.decide(document, self.signer, workflow.return_step, comment="Qoşma artıqdır")
        with self.captureOnCommitCallbacks(execute=True):
            drafts.remove_attachment(**call, attachment_id=added.pk)
        document.refresh_from_db()
        self.assertEqual(document.current_version.attachments.count(), 0)
        self.assertTrue(DocumentAttachment.objects.filter(pk=added.pk).exists())
        self.assertTrue(default_storage.exists(added.storage_name))

    def test_attachment_file_is_deleted_with_the_last_reference(self):
        document = self.draft()
        call = {"document_id": document.pk, "organization": self.org, "actor": self.author}
        added = drafts.add_attachment(**call, uploaded=pdf("elave.pdf"))
        with self.captureOnCommitCallbacks(execute=True):
            drafts.remove_attachment(**call, attachment_id=added.pk)
        self.assertFalse(default_storage.exists(added.storage_name))

    def test_only_the_author_edits(self):
        document = self.draft()
        self.fails(
            "permission.denied",
            drafts.update_draft,
            document_id=document.pk,
            organization=self.org,
            actor=self.registrar,
            subject="Başqa mövzu",
        )

    def test_failed_save_leaves_no_file(self):
        document = self.draft()
        folder = f"esd/{self.org.pk}/{document.pk}"
        before = default_storage.listdir(folder)[1]
        with mock.patch.object(drafts, "_add_version", side_effect=RuntimeError), self.assertRaises(RuntimeError):
            drafts.replace_main_file(document_id=document.pk, organization=self.org, actor=self.author, uploaded=pdf())
        self.assertEqual(default_storage.listdir(folder)[1], before)


class RouteRulesTest(EsdTestCase):
    def test_route_rules(self):
        document = self.draft()
        student = self.person("student", ["esd.create"], level=10)
        for steps in (
            [],
            [(1, "approve", self.approver)],  # imza tələb olunan növ
            [(1, "sign", self.signer), (1, "sign", self.signer)],
            [(1, "sign", student)],
            [(1, "sign", self.signer), (2, "register", self.approver)],
            [(1, "register", self.registrar), (2, "sign", self.signer)],
            [(1, "sign", self.signer), (2, "execute", self.executor)],
            [(1, "sign", self.signer), (2, "register", self.registrar), (2, "execute", self.executor)],
            [(1, "sign", self.signer), (2, "delete", self.executor)],
            [(0, "sign", self.signer)],
        ):
            with self.subTest(steps=steps):
                self.fails("route.invalid", self.route, document, *steps)

    def test_non_pdf_is_refused_for_signature(self):
        word = word_file()
        document = self.draft(upload=word)
        self.route(document, (1, "sign", self.signer))
        self.fails("file.not_pdf", self.submit, document)
        document.refresh_from_db()
        self.assertEqual(document.status, "draft")

    def test_pdf_is_recognised_by_first_bytes(self):
        fake = SimpleUploadedFile("saxta.pdf", b"xx" + PDF, content_type="application/pdf")
        self.fails("file.not_pdf", self.draft, upload=fake)

    def test_document_without_signature_may_be_any_office_file(self):
        word = word_file()
        document = self.submitted((1, "acknowledge", self.approver), code="daxil-olan-mektub", upload=word)
        self.decide(document, self.approver, workflow.acknowledge_step)
        self.assertEqual(document.status, "in_route")

    def test_create_needs_the_permission(self):
        self.fails(
            "permission.denied",
            drafts.create_draft,
            organization=self.org,
            actor=self.approver,
            kind_id=self.kind().pk,
            subject="Mövzu",
        )


class CancelTest(EsdTestCase):
    def test_author_cancels_only_before_submission(self):
        draft = self.draft()
        call = {"organization": self.org, "actor": self.author}
        self.assertEqual(workflow.cancel_document(document_id=draft.pk, **call).status, "cancelled")
        sent = self.submitted((1, "sign", self.signer))
        self.fails(
            "permission.denied", workflow.cancel_document, document_id=sent.pk, **call, reason="Fikrimi dəyişdim"
        )

    def test_registrar_cancels_with_a_reason(self):
        sent = self.submitted((1, "sign", self.signer))
        call = {"document_id": sent.pk, "organization": self.org, "actor": self.registrar}
        self.fails("comment.required", workflow.cancel_document, **call)
        self.assertEqual(workflow.cancel_document(**call, reason="Səhv sənəddir").status, "cancelled")
        self.assertEqual(self.step(sent, self.signer).status, StepStatus.SKIPPED)
        # Başqasının qaralaması qeydiyyatçı üçün mövcud deyil (2026-12-27: servis görünüşü özü yoxlayır).
        self.fails("not_found", workflow.cancel_document, **{**call, "document_id": self.draft().pk}, reason="Səbəb")


class NumberingTest(EsdTestCase):
    def test_numbers_are_separate_per_prefix_and_year(self):
        self.assertEqual(next_registration_number(self.org, "XY", 2026), "XY-2026-000001")
        self.assertEqual(next_registration_number(self.org, "XY", 2026), "XY-2026-000002")
        self.assertEqual(next_registration_number(self.org, "TQ", 2026), "TQ-2026-000001")
        self.assertEqual(next_registration_number(self.org, "XY", 2027), "XY-2027-000001")

    def test_failed_registration_leaves_no_gap(self):
        document = self.submitted((1, "sign", self.signer), (2, "register", self.registrar))
        self.decide(document, self.signer, workflow.sign_step)
        with (
            mock.patch.object(workflow, "_close_step", side_effect=RuntimeError),
            self.assertRaises(RuntimeError),
            transaction.atomic(),
        ):
            self.decide(document, self.registrar, workflow.register_step)
        self.assertFalse(NumberCounter.objects.filter(last_number__gt=0).exists())
        self.decide(document, self.registrar, workflow.register_step)
        self.assertTrue(document.registration_number.endswith("-000001"))
