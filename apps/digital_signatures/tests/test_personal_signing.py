"""Şəxsi imza: iki addımlı fasad, sonrakı imzalar, işdən ayrılanın köhnə imzaları, düşmən əlavələri."""

from __future__ import annotations

import datetime as dt
import shutil
import subprocess
import tempfile
from io import BytesIO
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from django.db import transaction
from django.utils import timezone

from pyhanko.pdf_utils import generic
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter

from apps.audit.models import AuditLog
from apps.digital_signatures.models import PersonSignature, SigningTransaction
from apps.digital_signatures.public import (
    Verdict,
    can_person_sign,
    complete_person_signature,
    inspect_pdf,
    prepare_person_signature,
    seal_pdf,
)
from apps.digital_signatures.services import authority, enrolment
from core import rate_limit

from .people import BrowserKey, add_member, issue_signature, proof_for
from .test_personal_enrolment import PersonalCase
from .world import BASE_URL, REASON, edit_pdf, make_organization, make_pdf

REFERENCE = "esd-step:1"
SIGNING = "apps.digital_signatures.services.personal_signing.timezone.now"


class SigningCase(PersonalCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        from core.rls import bypass_rls

        with bypass_rls():
            cls.certificate, cls.key = issue_signature(cls.person, cls.organization, cls.checker, cls.approver)
        cls.original = make_pdf()

    def prepare(self, data=None, user=None, reference=REFERENCE, **extra):
        user = user or self.person
        values = {"proof": proof_for(user, reference), "reason": "Razıyam", **extra}
        return prepare_person_signature(
            pdf_bytes=self.original if data is None else data,
            organization=self.organization,
            user=user,
            reference=reference,
            **values,
        )

    def complete(self, prepared, data=None, user=None, key=None, reference=REFERENCE, **extra):
        values = {"signature": (key or self.key).sign(prepared.to_sign), **extra}
        return complete_person_signature(
            transaction_id=prepared.transaction_id,
            pdf_bytes=self.original if data is None else data,
            organization=self.organization,
            user=user or self.person,
            reference=reference,
            **values,
        )

    def sign(self, data=None, user=None, key=None):
        return self.complete(self.prepare(data, user), data, user, key)

    def inspect(self, data):
        return inspect_pdf(data, organization=self.organization)


class FacadeTest(SigningCase):
    def test_a_signed_file_is_valid_and_recorded(self):
        prepared = self.prepare()
        browser = prepared.for_browser()
        self.assertEqual(set(browser), {"transaction", "to_sign", "key", "expires_at"})
        self.assertEqual(browser["key"]["fingerprint"], self.certificate.public_key_fingerprint)
        done = self.complete(prepared)
        self.assertTrue(done.pdf_bytes.startswith(self.original))
        result = self.inspect(done.pdf_bytes)
        self.assertTrue(result.is_valid, result)
        (report,) = result.signatures
        self.assertEqual((report.kind, report.recorded_time), ("person", done.signed_at))
        self.assertIn("Aysel Məmmədova", report.signer)
        row = PersonSignature.objects.get()
        self.assertEqual(done.reference, f"esign:{row.pk}")
        self.assertEqual((row.output_sha256, row.reference, row.signer), (done.sha256, REFERENCE, self.person))
        self.assertEqual(done.identity_method, "password+totp")
        self.assertTrue(AuditLog.objects.filter(resource_type="digital_signatures.person_signature").exists())

    def test_no_proof_no_transaction(self):
        old = timezone.now() - dt.timedelta(minutes=3)
        for proof in (
            None,
            True,
            proof_for(self.checker, REFERENCE),
            proof_for(self.person, "başqa addım"),
            proof_for(self.person, REFERENCE, issued_at=old),
            proof_for(self.person, REFERENCE, issued_at=timezone.now() + dt.timedelta(minutes=1)),
            proof_for(self.person, REFERENCE, method="password"),
        ):
            with self.subTest(proof=proof):
                self.refused("permission.reauth", self.prepare, proof=proof)
        self.assertFalse(SigningTransaction.objects.exists())

    def test_replay_and_expiry(self):
        prepared = self.prepare()
        self.complete(prepared)
        self.refused("conflict.used", self.complete, prepared)
        late = self.prepare()
        SigningTransaction.objects.filter(pk=late.transaction_id).update(expires_at=timezone.now())
        self.refused("conflict.expired", self.complete, late)
        self.assertEqual(PersonSignature.objects.count(), 1)

    def test_bound_to_user_reference_organization_and_file(self):
        prepared = self.prepare()
        self.refused("not_found", self.complete, prepared, user=self.checker)
        self.refused("not_found", self.complete, prepared, reference="esd-step:2")
        self.refused("not_found", self.complete, SimpleNamespace(transaction_id="x", to_sign=b"1"))
        self.refused("conflict.file", self.complete, prepared, make_pdf("Başqa sənəd"))
        other = make_organization("dsigps2", "Başqa Universitet")
        self.refused(
            "not_found",
            complete_person_signature,
            transaction_id=prepared.transaction_id,
            pdf_bytes=self.original,
            organization=other,
            user=self.person,
            reference=REFERENCE,
            signature=self.key.sign(prepared.to_sign),
        )
        self.complete(prepared)

    def test_a_new_start_cancels_the_previous_one(self):
        first = self.prepare()
        self.prepare()
        self.refused("not_found", self.complete, first)

    def test_wrong_key_and_malformed_signatures(self):
        prepared = self.prepare()
        self.refused("field.signature", self.complete, prepared, key=BrowserKey.create())
        zero = "A" * 86 + "=="
        for signature in ("", None, "%%", zero, "QUJD", 5, "A" * 500, self.key.sign(b"basqa")):
            with self.subTest(signature=signature):
                self.refused("field.signature", self.complete, prepared, signature=signature)
        self.assertFalse(PersonSignature.objects.exists())
        self.complete(prepared)

    def test_revoked_suspended_or_replaced_in_between(self):
        prepared = self.prepare()
        with transaction.atomic():
            self.revoke(self.certificate, "left")
            self.refused("conflict.no_certificate", self.complete, prepared)
            transaction.set_rollback(True)
        enrolment.suspend_own(cause="password_lost", user=self.person, organization=self.organization)
        self.refused("conflict.no_certificate", self.complete, prepared)
        self.refused("conflict.no_certificate", self.prepare)
        _new, key = self.issued()
        self.refused("conflict.certificate", self.complete, prepared, key=key)

    def test_membership_ended_or_account_closed_in_between(self):
        prepared = self.prepare()
        self.assertTrue(can_person_sign(self.person, self.organization))
        self.person.memberships.update(is_active=False)
        self.refused("permission.staff", self.complete, prepared)
        self.refused("permission.staff", self.prepare)
        self.assertFalse(can_person_sign(self.person, self.organization))
        self.person.memberships.update(is_active=True)
        self.person.__class__.objects.filter(pk=self.person.pk).update(is_active=False)
        self.refused("permission.staff", self.complete, prepared)

    def test_people_without_a_certificate_and_view_as(self):
        self.refused("conflict.no_certificate", self.prepare, user=self.checker)
        self.refused("permission.view_as", self.prepare, request=SimpleNamespace(is_view_as=True))
        prepared = self.prepare()
        self.refused("permission.view_as", self.complete, prepared, request=SimpleNamespace(is_view_as=True))

    def test_unsuitable_files(self):
        done = self.sign()
        for data in (b"", b"GIF89a", b"%PDF-1.7 pozuq", edit_pdf(done.pdf_bytes)):
            with self.subTest(size=len(data)):
                self.refused("field.file", self.prepare, data)

    def test_rate_limit(self):
        with patch("apps.digital_signatures.services.personal_signing.PREPARE_RATE", "2/10m"):
            with self.settings(RATELIMIT_ENABLE=True):
                rate_limit.clear_rate_limit("esign_prepare", self.person.pk)
                self.addCleanup(rate_limit.clear_rate_limit, "esign_prepare", self.person.pk)
                with self.assertRaises(Exception) as caught:
                    for _ in range(4):
                        self.prepare()
        self.assertEqual(caught.exception.code, "limit.prepare")

    def test_nothing_is_kept_when_the_audit_fails(self):
        prepared = self.prepare()
        with patch("apps.digital_signatures.services.personal_signing.log_action", side_effect=RuntimeError):
            with self.assertRaises(RuntimeError), transaction.atomic():
                self.complete(prepared)
        self.assertFalse(PersonSignature.objects.exists())
        self.complete(prepared)


class SeveralSignaturesTest(SigningCase):
    def _two_people_and_the_seal(self):
        second = add_member(self.organization, "dsigps_second", first="Elçin", last="Həsənov")
        certificate, key = self.issued(second)
        first = self.sign().pdf_bytes
        both = self.sign(first, second, key).pdf_bytes
        return first, both, seal_pdf(both, organization=self.organization, reason="Möhür"), certificate

    def test_two_people_then_the_seal(self):
        first, both, sealed, _certificate = self._two_people_and_the_seal()
        self.assertTrue(sealed.startswith(both) and both.startswith(first))
        result = self.inspect(sealed)
        self.assertTrue(result.is_valid, result)
        self.assertEqual([r.kind for r in result.signatures], ["person", "person", "org_seal"])
        self.assertEqual([r.covers_whole_file for r in result.signatures], [False, False, True])

    def test_pdfsig_agrees(self):
        if not shutil.which("pdfsig"):
            self.skipTest("pdfsig yoxdur")
        sealed = self._two_people_and_the_seal()[2]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "sened.pdf"
            path.write_bytes(sealed)
            output = subprocess.run(["pdfsig", str(path)], capture_output=True, text=True, check=False).stdout
        self.assertEqual(output.count("Signature is Valid"), 3, output)

    def test_one_signer_leaves_the_others_stay(self):
        sealed, certificate = self._two_people_and_the_seal()[2:]
        self.revoke(certificate, "misuse")
        result = self.inspect(sealed)
        self.assertEqual(
            [r.verdict for r in result.signatures], [Verdict.VALID, Verdict.REVOKED, Verdict.VALID], result
        )
        self.assertEqual(result.verdict, Verdict.REVOKED)

    def test_content_added_by_anyone_after_a_signature(self):
        signed = self.sign().pdf_bytes
        edited = edit_pdf(signed)
        self.assertEqual(self.inspect(edited).verdict, Verdict.MODIFIED)
        hidden = seal_pdf(edited, organization=self.organization, reason="r")
        self.assertEqual(self.inspect(hidden).verdict, Verdict.MODIFIED)

    def test_an_insider_cannot_draw_with_a_later_signature_field(self):
        """Etibarlı sertifikatı olan şəxs belə görünən «imza» ilə səhifəyə mətn çəkə bilməz."""
        signed = self.sign().pdf_bytes
        for rect, extra in (
            ([60, 60, 300, 100], {}),
            (["x", 60, 300, 100], {}),
            ([0, 0, 0, 0], {"/AP": generic.DictionaryObject()}),
            ([0, 0, 0, 0], {"/AA": generic.DictionaryObject()}),
        ):
            with self.subTest(rect=rect, extra=list(extra)):
                with patch(
                    "apps.digital_signatures.services.sealing._DeterministicWriter", _field_injector(rect, extra)
                ):
                    drawn = seal_pdf(signed, organization=self.organization, reason="r")
                result = self.inspect(drawn)
                self.assertEqual(result.signatures[0].verdict, Verdict.MODIFIED, result)
                self.assertEqual(result.verdict, Verdict.MODIFIED)


def _field_injector(rect, extra):
    """Hücum: möhür vurulan reviziyaya görünən (və ya hərəkətli) boş imza sahəsi də əlavə olunur."""
    from apps.digital_signatures.services.sealing import _DeterministicWriter

    class Injecting(_DeterministicWriter):
        def write(self, stream):
            if not getattr(self, "_injected", False):
                self._injected = True
                _add_field(self, rect, extra)
            return super().write(stream)

    return Injecting


def _add_field(writer, rect, extra):
    page = writer.root["/Pages"]["/Kids"][0]
    values = [generic.NameObject("/x") if isinstance(v, str) else generic.NumberObject(v) for v in rect]
    field = generic.DictionaryObject(
        {
            generic.pdf_name("/FT"): generic.pdf_name("/Sig"),
            generic.pdf_name("/Type"): generic.pdf_name("/Annot"),
            generic.pdf_name("/Subtype"): generic.pdf_name("/Widget"),
            generic.pdf_name("/T"): generic.pdf_string("Elave"),
            generic.pdf_name("/Rect"): generic.ArrayObject(values),
            **{generic.pdf_name(key): value for key, value in extra.items()},
        }
    )
    reference = writer.add_object(field)
    form = writer.root["/AcroForm"]
    form["/Fields"].append(reference)
    writer.update_container(form["/Fields"])
    annotations = page.get("/Annots")
    if annotations is None:
        page["/Annots"] = generic.ArrayObject([reference])
        writer.update_container(page)
    else:
        annotations.append(reference)
        writer.update_container(annotations)


class LeaverTest(SigningCase):
    """Sertifikatın sonrakı taleyi köhnə imzaya yalnız serverin qeydi ilə təsir edir."""

    def _signed_days_ago(self, days):
        """İmza və qeyd ``days`` gün əvvələ düşür (sertifikat da o vaxt qüvvədə idi)."""
        moment = timezone.now() - dt.timedelta(days=days)
        with patch("apps.digital_signatures.services.approval.timezone.now", return_value=moment):
            person = add_member(self.organization, "dsigps_old")
            certificate, key = self.issued(person)
        with patch(SIGNING, return_value=moment + dt.timedelta(minutes=1)):
            done = self.complete(
                self.prepare(user=person),
                user=person,
                key=key,
            )
        return certificate, done

    def test_ordinary_revocation_keeps_recorded_signatures(self):
        done = self.sign()
        self.revoke(self.certificate, "left")
        result = self.inspect(done.pdf_bytes)
        self.assertTrue(result.is_valid, result)
        self.assertEqual(result.signatures[0].status_now, "revoked")
        sealed = seal_pdf(done.pdf_bytes, organization=self.organization, reason="r")
        self.assertTrue(self.inspect(sealed).is_valid)

    def test_without_the_record_the_old_strict_rule_applies(self):
        done = self.sign()
        self.assertTrue(self.inspect(done.pdf_bytes).is_valid)
        with patch("apps.digital_signatures.services.inspection._evidence", return_value=None):
            self.assertTrue(self.inspect(done.pdf_bytes).is_valid)
            self.revoke(self.certificate, "left")
            self.assertEqual(self.inspect(done.pdf_bytes).verdict, Verdict.REVOKED)

    def test_a_backdated_signature_made_outside_the_system_is_not_saved_by_its_claimed_time(self):
        from apps.digital_signatures.services import personal_pdf
        from apps.digital_signatures.services.browser_keys import der_signature, unb64

        moment = (timezone.now() - dt.timedelta(seconds=30)).replace(microsecond=0)
        values = {"reason": "r", "signing_time": moment}
        to_sign = personal_pdf.to_be_signed(self.original, self.certificate, **values)
        der = der_signature(unb64(self.key.sign(to_sign)))
        forged = personal_pdf.embed_signature(self.original, self.certificate, to_sign=to_sign, signature=der, **values)
        self.sign()
        self.revoke(self.certificate, "left")
        result = self.inspect(forged)
        self.assertEqual(result.verdict, Verdict.REVOKED)
        self.assertIsNone(result.signatures[0].recorded_time)

    def test_compromise_with_and_without_a_date(self):
        done = self.sign()
        after = done.signed_at + dt.timedelta(microseconds=1)
        for since, verdict in (
            (None, Verdict.REVOKED),
            (done.signed_at, Verdict.REVOKED),
            (done.signed_at - dt.timedelta(hours=1), Verdict.REVOKED),
            (after, Verdict.VALID),
        ):
            with self.subTest(since=since), transaction.atomic():
                self.revoke(self.certificate, "misuse", compromised_from=since)
                self.assertEqual(self.inspect(done.pdf_bytes).verdict, verdict)
                transaction.set_rollback(True)

    def test_suspension_keeps_earlier_signatures_until_the_centre_decides(self):
        done = self.sign()
        enrolment.suspend_own(
            cause="misuse",
            suspected_from=done.signed_at - dt.timedelta(days=1),
            user=self.person,
            organization=self.organization,
        )
        self.assertTrue(self.inspect(done.pdf_bytes).is_valid)
        self.revoke(self.certificate, "misuse", compromised_from=done.signed_at - dt.timedelta(days=1))
        self.assertEqual(self.inspect(done.pdf_bytes).verdict, Verdict.REVOKED)

    def test_untyped_revocation_and_a_compromised_centre_stay_strict(self):
        done = self.sign()
        with transaction.atomic():
            authority.revoke_certificate(organization=self.organization, serial=self.certificate.serial, reason=REASON)
            self.assertEqual(self.inspect(done.pdf_bytes).verdict, Verdict.REVOKED)
            transaction.set_rollback(True)
        authority.reissue_issuing(
            organization=self.organization, root_key=self.root_key, base_url=BASE_URL, revoke_reason=REASON
        )
        self.assertEqual(self.inspect(done.pdf_bytes).verdict, Verdict.REVOKED)
        self.assertFalse(can_person_sign(self.person, self.organization))

    def test_an_expired_certificate_keeps_its_old_signatures(self):
        certificate, done = self._signed_days_ago(20)
        future = certificate.not_after + dt.timedelta(days=5)
        with patch("apps.digital_signatures.services.inspection.timezone.now", return_value=future):
            result = self.inspect(done.pdf_bytes)
        self.assertTrue(result.is_valid, result)
        self.assertEqual(result.signatures[0].status_now, "expired")
        self.assertEqual(result.signatures[0].recorded_time, done.signed_at)
