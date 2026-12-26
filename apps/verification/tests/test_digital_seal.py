"""Rəqəmsal möhür: rəsmi sənədin möhürlənməsi (``ESD_PDF_SEAL_ENABLED``) və publik fayl yoxlaması."""

from __future__ import annotations

import datetime as dt
import time
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.digital_signatures.public import (
    SealingError,
    Verdict,
    complete_person_signature,
    inspect_pdf,
    prepare_person_signature,
    seal_pdf,
)
from apps.digital_signatures.services import authority
from apps.digital_signatures.services.pdf_sandbox import SandboxBusy
from apps.digital_signatures.tests.people import add_member, issue_signature, proof_for
from apps.digital_signatures.tests.world import BASE_URL, REASON, edit_pdf, endless_pdf, make_centre, make_pdf
from apps.verification import services
from apps.verification.models import DocType, DocumentSeal
from core.rate_limit import _rate_limit_cache
from core.rls import bypass_rls

from .world import build_world, download_transcript, latest_seal


def _seal_count(organization):
    with bypass_rls():
        return DocumentSeal.objects.filter(organization=organization).count()


class IssueTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("qkuds")

    def _issue(self, doc_type=DocType.TRANSCRIPT, render=None):
        self.marks = getattr(self, "marks", [])

        def default_render(mark):
            self.marks.append(mark)
            return make_pdf(mark.code)

        with bypass_rls():
            return services.issue_sealed_document(
                organization=self.w["org"],
                doc_type=doc_type,
                subject_user=self.w["student"],
                title="Sınaq sənədi",
                payload={"k": 1},
                issued_by=self.w["owner"],
                render=render or default_render,
            )

    def test_flag_off_leaves_the_bytes_untouched_even_with_a_centre(self):
        make_centre(self.w["org"])
        with patch("apps.verification.services.seal_pdf") as sealer:
            data, seal = self._issue()
        sealer.assert_not_called()
        self.assertEqual(data, make_pdf(seal.code))
        self.assertEqual(seal.file_sha256, services.sha256_hex(data))

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_without_a_centre_the_document_is_issued_as_before(self):
        data, seal = self._issue()
        self.assertEqual(data, make_pdf(seal.code))

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_transcript_is_sealed_and_reused_within_the_day(self):
        make_centre(self.w["org"])
        first = download_transcript(self.w)
        self.assertEqual(first.status_code, 200)
        self.assertTrue(inspect_pdf(first.content, organization=self.w["org"]).is_valid)
        seal = latest_seal(organization=self.w["org"])
        self.assertEqual(seal.file_sha256, services.sha256_hex(first.content))
        second = download_transcript(self.w)
        self.assertEqual(second.content, first.content)
        self.assertEqual(_seal_count(self.w["org"]), 1)

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_document_issued_before_the_centre_is_not_reused_unsealed(self):
        _data, before = self._issue()
        with bypass_rls():
            make_centre(self.w["org"])
        later = timezone.now() + dt.timedelta(hours=1)
        with patch.object(services, "_reusable", return_value=before):
            with patch.object(before, "issued_at", timezone.now() - dt.timedelta(days=3)):
                data, after = self._issue()
        self.assertNotEqual(before.code, after.code)
        self.assertTrue(inspect_pdf(data, organization=self.w["org"]).is_valid)
        self.assertLess(after.issued_at, later)

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_renewed_seal_gives_a_new_document(self):
        make_centre(self.w["org"])
        _data, first = self._issue()
        authority.renew_seal(organization=self.w["org"], base_url=BASE_URL)
        data, second = self._issue()
        self.assertNotEqual(first.code, second.code)
        self.assertTrue(inspect_pdf(data, organization=self.w["org"]).is_valid)

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_sealing_failure_does_not_stop_the_document(self):
        make_centre(self.w["org"])
        with patch("apps.verification.services.seal_pdf", side_effect=SealingError("x")):
            with self.assertLogs("verification", "ERROR"):
                data, first = self._issue()
                _again, second = self._issue()
        self.assertEqual(data, make_pdf(first.code))
        self.assertEqual(first.pk, second.pk)

    def _unsealed_records(self, seal):
        with bypass_rls():
            rows = AuditLog.objects.filter(resource_type=services.AUDIT_SEAL, resource_id=seal.code)
            return [row.new_values["seal_problem"] for row in rows if "seal_problem" in (row.new_values or {})]

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_an_expired_or_revoked_seal_is_reported(self):
        """Möhür işləməyəndə sənəd verilir, amma bu, log və audit-də görünür."""
        centre, _key = make_centre(self.w["org"])
        later = timezone.now() + dt.timedelta(days=400)
        with patch("django.utils.timezone.now", return_value=later):
            with self.assertLogs("verification", "ERROR"):
                data, expired = self._issue()
        self.assertEqual(data, make_pdf(expired.code))
        self.assertEqual(self._unsealed_records(expired), ["no_active_seal"])
        authority.revoke_certificate(organization=self.w["org"], serial=centre.seal.serial, reason=REASON)
        with self.assertLogs("verification", "ERROR"):
            data, revoked = self._issue()
        self.assertEqual(data, make_pdf(revoked.code))
        self.assertEqual(self._unsealed_records(revoked), ["no_active_seal"])

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_an_unloadable_seal_key_is_reported(self):
        make_centre(self.w["org"])
        with patch("apps.digital_signatures.services.keyvault.load_private_key", side_effect=KeyError):
            with self.assertLogs("verification", "ERROR"):
                data, seal = self._issue()
        self.assertEqual(data, make_pdf(seal.code))
        self.assertEqual(self._unsealed_records(seal), ["sealing_failed"])

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_nothing_is_reported_when_all_is_well_or_there_is_no_centre(self):
        with self.assertNoLogs("verification", "ERROR"):
            _data, without_centre = self._issue()
            make_centre(self.w["org"])
            _data, sealed = self._issue()
        self.assertNotEqual(without_centre.pk, sealed.pk)
        self.assertEqual(self._unsealed_records(without_centre) + self._unsealed_records(sealed), [])

    @override_settings(ESD_PDF_SEAL_ENABLED=True)
    def test_course_certificate_is_not_sealed(self):
        """Sertifikatı ``courses`` hər yükləmədə özü qurur — möhürlənsəydi həş uyğun gəlməzdi."""
        make_centre(self.w["org"])
        data, seal = self._issue(doc_type=DocType.COURSE_CERTIFICATE)
        self.assertEqual(data, make_pdf(seal.code))


@override_settings(ESD_PDF_SEAL_ENABLED=True)
class PublicSealCheckTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("qkudp")
        cls.centre, _key = make_centre(cls.w["org"])
        make_centre(cls.w["other"])
        with override_settings(ESD_PDF_SEAL_ENABLED=True):
            cls.pdf = download_transcript(cls.w).content
        cls.seal = latest_seal(organization=cls.w["org"])

    def setUp(self):
        _rate_limit_cache().clear()

    def _upload(self, content):
        return self.client.post(
            reverse("verification:detail", args=[self.seal.code]),
            {"sened": SimpleUploadedFile("t.pdf", content, content_type="application/pdf")},
            REMOTE_ADDR="85.132.1.1",
        )

    def _check(self, content, compare, verdict, text):
        response = self._upload(content)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.context["compare_result"], compare)
        self.assertEqual(response.context["seal_check"].verdict, verdict)
        self.assertContains(response, text)
        return response

    def test_issued_file(self):
        response = self._check(self.pdf, "match", "valid", "elektron möhürü həqiqidir")
        self.assertContains(response, "tam eynidir")
        self.assertContains(response, "Möhür vurulub:")
        with bypass_rls():
            row = AuditLog.objects.filter(resource_type="verification.lookup").order_by("-created_at").first()
        self.assertEqual((row.new_values["result"], row.new_values["signature"]), ("upload_match", "valid"))

    def test_edited_file(self):
        self._check(edit_pdf(self.pdf), "mismatch", "modified", "möhürləndikdən sonra dəyişdirilib")

    def test_genuine_seal_on_another_document_is_not_presented_as_this_one(self):
        other = seal_pdf(make_pdf(), organization=self.w["org"], reason="r")
        response = self._check(other, "mismatch", "valid", "kodla verilmiş sənəd deyil")
        self.assertEqual(response.context["seal_check"].tone, "warn")

    def test_unsigned_file(self):
        self._check(make_pdf(), "mismatch", "no_signature", "elektron möhür yoxdur")

    def test_foreign_signature(self):
        foreign = seal_pdf(make_pdf(), organization=self.w["other"], reason="r")
        self._check(foreign, "mismatch", "unknown_signer", "universitetə aid olmayan imza")

    def test_revoked_seal(self):
        authority.revoke_certificate(organization=self.w["org"], serial=self.centre.seal.serial, reason=REASON)
        response = self._check(self.pdf, "match", "revoked", "möhür ləğv edilib")
        self.assertNotContains(response, REASON)

    def test_broken_pdf(self):
        self._check(b"%PDF-1.7 garbage", "mismatch", "unreadable", "yoxlamaq mümkün olmadı")

    def test_no_parsing_when_the_flag_is_off_or_there_is_no_centre(self):
        with patch("apps.digital_signatures.services.inspection.run") as parser:
            with override_settings(ESD_PDF_SEAL_ENABLED=False):
                self.assertIsNone(self._upload(self.pdf).context["seal_check"])
            with patch("apps.verification.seal_check.has_certificate_centre", return_value=False):
                response = self._upload(self.pdf)
            self.assertIsNone(response.context["seal_check"])
        self.assertEqual(response.context["compare_result"], "match")
        parser.assert_not_called()

    def test_hostile_file_is_cut_off(self):
        started = time.monotonic()
        self._check(endless_pdf(50_000_000), "mismatch", "unreadable", "yoxlamaq mümkün olmadı")
        self.assertLess(time.monotonic() - started, 15)

    def test_full_house_asks_to_come_back_later(self):
        with patch("apps.digital_signatures.services.inspection.run", side_effect=SandboxBusy):
            response = self._check(self.pdf, "match", "busy", "hazırda yoxlanılmadı")
        self.assertContains(response, "Bir az sonra yenidən")
        self.assertNotContains(response, "yoxlamaq mümkün olmadı")

    def _person(self):
        org = self.w["org"]
        users = [
            add_member(org, "qkudp_imza", level=60),
            add_member(org, "qkudp_yoxla", permissions=["esign.issue"]),
            add_member(org, "qkudp_tesdiq", permissions=["esign.approve"]),
        ]
        with bypass_rls():
            certificate, key = issue_signature(users[0], org, users[1], users[2])
        return users[0], certificate, key

    def _sign(self, data, user, key):
        org, reference = self.w["org"], "sinaq:1"
        prepared = prepare_person_signature(
            pdf_bytes=data, organization=org, user=user, reference=reference, proof=proof_for(user, reference)
        )
        return complete_person_signature(
            transaction_id=prepared.transaction_id,
            pdf_bytes=data,
            organization=org,
            user=user,
            reference=reference,
            signature=key.sign(prepared.to_sign),
        ).pdf_bytes

    def test_a_personal_signature_is_never_called_the_university_seal(self):
        """Saxta transkriptə əməkdaşın öz etibarlı imzası — səhifə onu universitetin möhürü kimi göstərməməlidir."""
        user, certificate, key = self._person()
        forged = self._sign(make_pdf("SAXTA TRANSKRIPT"), user, key)
        response = self._check(forged, "mismatch", "valid", "əməkdaşın şəxsi elektron imzası")
        self.assertNotContains(response, "elektron möhürü həqiqidir")
        self.assertNotContains(response, "Möhür vurulub:")
        self.assertContains(response, "universitetin möhürü deyil")
        self.assertEqual(response.context["seal_check"].tone, "warn")
        self._check(edit_pdf(forged), "mismatch", "modified", "əməkdaşın imzasından sonra dəyişdirilib")
        # Möhürlü faylın üstünə atılmış şəxsi imza da «möhür həqiqidir» demir: faylın hamısını möhür əhatə etmir.
        on_top = self._check(self._sign(self.pdf, user, key), "mismatch", "valid", "əməkdaşın şəxsi elektron imzası")
        self.assertNotContains(on_top, "elektron möhürü həqiqidir")
        authority.revoke_certificate(organization=self.w["org"], serial=certificate.serial, reason=REASON)
        self._check(forged, "mismatch", "revoked", "şəxsi elektron imza ləğv edilib")

    def test_the_seal_on_top_of_a_personal_signature_is_the_university_seal(self):
        user, _certificate, key = self._person()
        sealed = seal_pdf(self._sign(make_pdf(), user, key), organization=self.w["org"], reason="r")
        response = self._check(sealed, "mismatch", "valid", "elektron möhürü həqiqidir")
        self.assertContains(response, "kodla verilmiş sənəd deyil")

    def test_other_inputs_are_not_inspected(self):
        with patch("apps.verification.seal_check.inspect_pdf") as inspector:
            self.assertIsNone(self._upload(b"GIF89a fake").context["seal_check"])
            response = self.client.post(reverse("verification:detail", args=[self.seal.code]), {})
            self.assertIsNone(response.context["seal_check"])
        inspector.assert_not_called()

    def test_every_verdict_has_a_text(self):
        from apps.verification.seal_check import _TEXTS

        self.assertEqual(set(_TEXTS), set(Verdict))
