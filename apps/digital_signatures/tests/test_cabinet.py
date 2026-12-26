"""Kabinet: «Mənim elektron imzam» və «Elektron imza mərkəzi» — bölmələr və JSON ucları."""

from __future__ import annotations

import base64
import datetime as dt
import json
from unittest.mock import patch

from django.test import override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts import totp as totp_math
from apps.accounts.totp_models import TOTPDevice
from apps.audit.models import AuditLog
from apps.digital_signatures.models import (
    KeyChallenge,
    PersonalSignatureRequest,
    PersonSignature,
    SigningCertificate,
)
from apps.digital_signatures.public import inspect_pdf
from apps.digital_signatures.services import browser_keys, labels
from apps.digital_signatures.services.cabinet import sample_pdf
from core import rate_limit

from .people import CENTRE_REASON, BrowserKey, add_member, request_signature
from .test_personal_enrolment import PersonalCase
from .world import make_organization

ACCOUNT_PASSWORD = "x"  # nosec B105 — `world.make_user`


def url(name, *args):
    return reverse(f"digital_signatures:{name}", args=args)


class CabinetCase(PersonalCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.secret = totp_math.generate_secret()
        cls.device = TOTPDevice.objects.create(
            user=cls.person, secret_encrypted=totp_math.encrypt_secret(cls.secret), confirmed_at=timezone.now()
        )

    def setUp(self):
        super().setUp()
        rate_limit._rate_limit_cache().clear()

    def login(self, user):
        self.client.force_login(user)
        session = self.client.session
        session["active_organization"] = self.organization.slug
        session.save()

    def page(self, user, section, **params):
        self.login(user)
        return self.client.get(reverse("accounts:profile"), {"section": section, **params})

    def post(self, name, data=None, *args):
        return self.client.post(url(name, *args), json.dumps(data or {}), content_type="application/json")

    def identity(self, **extra):
        # Kod birdəfəlikdir: test daxilində hər təsdiq üçün cihazın yaddaşı sıfırlanır.
        TOTPDevice.objects.filter(pk=self.device.pk).update(last_used_step=0)
        return {"password": ACCOUNT_PASSWORD, "code": totp_math.code_at(self.secret), **extra}

    def assertError(self, response, status, code):
        self.assertEqual((response.status_code, response.json()["errors"]["code"]), (status, [code]), response.content)

    def challenge(self, response):
        self.assertEqual(response.status_code, 200, response.content)
        return KeyChallenge.objects.get(pk=response.json()["challenge"]["id"])

    def fields(self, key, challenge):
        data = key.payload(challenge)
        data["challenge"] = str(data.pop("challenge_id"))
        return data


class OwnSectionTest(CabinetCase):
    def test_enrolment_from_the_browser_side(self):
        response = self.page(self.person, "my-esign")
        self.assertContains(response, 'data-esign-enrol-step="1"')
        self.assertContains(response, 'data-section="my-esign"')
        key = BrowserKey.create()
        challenge = self.challenge(self.post("enrol_start", self.identity()))
        data = {**self.fields(key, challenge), "public_key": base64.b64encode(key.spki).decode()}
        self.assertEqual(self.post("enrol_finish", data).status_code, 200)
        row = PersonalSignatureRequest.objects.get(applicant=self.person)
        response = self.page(self.person, "my-esign")
        self.assertContains(response, row.compare_code)
        self.assertNotContains(response, "data-esign-enrol-step")
        self.assertError(self.post("enrol_finish", data), 409, "conflict.challenge")
        self.assertEqual(self.post("enrol_withdraw").status_code, 200)
        self.assertError(self.post("enrol_withdraw"), 404, "not_found")

    def test_identity_is_required(self):
        self.login(self.person)
        self.assertError(self.post("enrol_start", self.identity(password="səhv")), 403, "permission.reauth")
        self.assertError(self.post("enrol_start", self.identity(code="000000")), 403, "permission.reauth")
        self.assertError(self.post("enrol_start", self.identity(password=None)), 403, "permission.reauth")
        self.assertFalse(KeyChallenge.objects.exists())
        self.device.delete()
        self.assertError(self.post("enrol_start", {"password": "x", "code": "1"}), 403, "permission.device")
        self.assertContains(self.page(self.person, "my-esign"), reverse("accounts:totp_enroll"))

    def test_repeated_wrong_passwords_are_locked(self):
        self.login(self.person)
        codes = {self.post("enrol_start", self.identity(password="səhv")).status_code for _ in range(12)}
        self.assertIn(429, codes)
        self.assertEqual(self.post("enrol_start", self.identity()).status_code, 429)

    def test_sample_signature_and_password_change(self):
        certificate, key = self.issued()
        response = self.page(self.person, "my-esign")
        self.assertContains(response, 'data-esign-certificate="active"')
        self.assertContains(response, "Yoxlayan")
        self.assertContains(response, "Təsdiqləyən")
        prepared = self.post("sample_start", self.identity()).json()["prepared"]
        signature = key.sign(base64.b64decode(prepared["to_sign"]))
        data = {"transaction": prepared["transaction"], "signature": signature}
        result = self.post("sample_finish", data).json()
        self.assertTrue(inspect_pdf(base64.b64decode(result["pdf"]), organization=self.organization).is_valid)
        self.assertEqual(result["serial"], certificate.serial)
        self.assertError(self.post("sample_finish", data), 409, "conflict.used")
        self.assertContains(self.page(self.person, "my-esign"), "Nümunə sənəd</td>")

        started = self.post("password_start", self.identity())
        self.assertEqual(started.json()["key"]["blob"], browser_keys.b64(key.blob))
        key.blob = b"\x07" * 154
        self.assertEqual(self.post("password_finish", self.fields(key, self.challenge(started))).status_code, 200)
        self.assertEqual(bytes(SigningCertificate.objects.get(pk=certificate.pk).key_blob), key.blob)

    def test_suspension(self):
        self.issued()
        self.login(self.person)
        self.assertError(self.post("suspend", {"cause": "left"}), 400, "field.cause")
        self.assertError(self.post("suspend", {"cause": "misuse", "suspected_from": "31.12"}), 400, "field.date")
        self.assertError(self.post("suspend", {"cause": "misuse", "suspected_from": "2999-01-01"}), 400, "field.date")
        self.assertEqual(self.post("suspend", {"cause": "misuse", "suspected_from": "2026-12-01"}).status_code, 200)
        row = SigningCertificate.objects.get(owner=self.person)
        self.assertEqual(timezone.localtime(row.suspected_from), timezone.make_aware(dt.datetime(2026, 12, 1)))
        response = self.page(self.person, "my-esign")
        self.assertContains(response, 'data-esign-certificate="suspended"')
        self.assertContains(response, 'data-esign-enrol-step="1"')
        self.assertNotContains(response, "data-esign-suspend=")
        self.assertError(self.post("sample_start", self.identity()), 409, "conflict.no_certificate")

    def test_refusal_reason_is_shown(self):
        row, _key = request_signature(self.person, self.organization)
        self.login(self.checker)
        self.assertEqual(self.post("request_refuse", {"reason": CENTRE_REASON}, row.pk).status_code, 200)
        self.assertContains(self.page(self.person, "my-esign"), CENTRE_REASON)

    def test_students_have_neither_the_section_nor_the_endpoints(self):
        student = add_member(self.organization, "dsigpe_student", level=10)
        response = self.page(student, "my-esign")
        self.assertNotContains(response, "data-esign-root", status_code=response.status_code)
        self.assertNotContains(response, 'data-section="my-esign"', status_code=response.status_code)
        device = TOTPDevice.objects.create(
            user=student, secret_encrypted=self.device.secret_encrypted, confirmed_at=timezone.now()
        )
        data = {"password": ACCOUNT_PASSWORD, "code": totp_math.code_at(self.secret)}
        self.assertError(self.post("enrol_start", data), 403, "permission.staff")
        device.delete()

    def test_only_json_posts_from_a_signed_in_person(self):
        self.assertIn(self.client.post(url("enrol_start")).status_code, {302, 401, 403})
        self.login(self.person)
        self.assertEqual(self.client.get(url("enrol_start")).status_code, 405)
        response = self.client.post(url("suspend"), "[1]", content_type="application/json")
        self.assertError(response, 400, "field.body")
        response = self.client.post(url("suspend"), "x" * 30_000, content_type="application/json")
        self.assertError(response, 400, "field.body")

    @override_settings(MICROSOFT_CLARITY_PROJECT_ID="abc123", MICROSOFT_CLARITY_AUTHENTICATED=True)
    def test_no_session_recording_on_these_pages(self):
        self.assertContains(self.page(self.person, "dashboard"), "abc123")  # başqa bölmələrdə yazılır
        self.assertNotContains(self.page(self.person, "my-esign"), "abc123")
        self.assertNotContains(self.page(self.checker, "esign-centre"), "abc123")

    def test_no_centre(self):
        self.organization = make_organization("dsigpeyox")
        person = add_member(self.organization, "dsigpeyox_p", permissions=["esign.issue"])
        self.assertContains(self.page(person, "my-esign"), "hələ qurulmayıb")
        response = self.page(person, "esign-centre")
        self.assertContains(response, "Elektron imza mərkəzi hələ qurulmayıb")
        self.assertNotContains(response, "data-esign-centre")


class CentreSectionTest(CabinetCase):
    def test_two_people_issue_the_signature(self):
        row, _key = request_signature(self.person, self.organization)
        code = {"compare_code": row.compare_code}
        response = self.page(self.checker, "esign-centre")
        self.assertContains(response, url("request_check", row.pk))
        self.assertNotContains(response, url("request_approve", row.pk))
        self.assertNotContains(response, row.compare_code)  # kod yalnız müraciət edənin ekranındadır
        self.assertError(self.post("request_check", {"compare_code": "AAAA-BBBB"}, row.pk), 400, "field.code")
        self.assertError(self.post("request_approve", code, row.pk), 403, "permission.centre")
        self.assertEqual(self.post("request_check", code, row.pk).status_code, 200)
        response = self.page(self.approver, "esign-centre")
        self.assertContains(response, url("request_approve", row.pk))
        self.assertNotContains(response, row.compare_code)
        self.assertEqual(self.post("request_approve", code, row.pk).status_code, 200)
        self.assertContains(self.page(self.approver, "esign-centre", esign_tab="active"), self.person.last_name)
        journal = self.page(self.approver, "esign-centre", esign_tab="journal")
        for text in ("Şəxsiyyət yoxlanıldı", "İmza verildi", "Yoxlayan", "Təsdiqləyən"):
            self.assertContains(journal, text)

    def test_revocation_needs_its_own_permission(self):
        certificate, _key = self.issued()
        data = {"cause": "left", "reason": CENTRE_REASON}
        self.assertNotContains(
            self.page(self.approver, "esign-centre", esign_tab="active"), url("certificate_revoke", certificate.pk)
        )
        self.assertError(self.post("certificate_revoke", data, certificate.pk), 403, "permission.centre")
        response = self.page(self.revoker, "esign-centre", esign_tab="active")
        self.assertContains(response, url("certificate_revoke", certificate.pk))
        self.assertError(self.post("certificate_revoke", {**data, "cause": ""}, certificate.pk), 400, "field.cause")
        self.assertEqual(self.post("certificate_revoke", data, certificate.pk).status_code, 200)
        response = self.page(self.revoker, "esign-centre", esign_tab="revoked")
        self.assertContains(response, CENTRE_REASON)
        self.assertContains(response, "İşdən ayrılıb")

    def test_another_organization_gets_a_404(self):
        row, _key = request_signature(self.person, self.organization)
        certificate_owner = add_member(self.organization, "dsigpe_two")
        certificate, _key = self.issued(certificate_owner)
        other = make_organization("dsigpebasqa")
        officer = add_member(other, "dsigpebasqa_o", permissions=["esign.issue", "esign.approve", "esign.revoke"])
        self.organization = other
        self.login(officer)
        code = {"compare_code": row.compare_code}
        self.assertError(self.post("request_check", code, row.pk), 404, "not_found")
        self.assertError(self.post("request_refuse", {"reason": CENTRE_REASON}, row.pk), 404, "not_found")
        data = {"cause": "left", "reason": CENTRE_REASON}
        self.assertError(self.post("certificate_revoke", data, certificate.pk), 404, "not_found")

    def test_people_without_a_key_do_not_see_the_section(self):
        response = self.page(self.person, "esign-centre")
        self.assertNotContains(response, "data-esign-centre", status_code=response.status_code)
        self.assertNotContains(response, 'data-section="esign-centre"', status_code=response.status_code)

    def test_every_tab_search_and_page_opens(self):
        certificate, _key = self.issued()
        SigningCertificate.objects.filter(pk=certificate.pk)
        with patch("django.utils.timezone.now", return_value=certificate.not_after - dt.timedelta(days=10)):
            response = self.page(self.revoker, "esign-centre", esign_tab="expiring")
            self.assertContains(response, certificate.serial)
        for tab in ("waiting", "suspended", "active", "expiring", "revoked", "journal", "yoxdur"):
            for query in ("", "aysel", "%_\\", "zzz"):
                with self.subTest(tab=tab, query=query):
                    response = self.page(self.revoker, "esign-centre", esign_tab=tab, esign_q=query, esign_page="9x")
                    self.assertContains(response, "data-esign-centre")

    def test_view_as_cannot_write(self):
        row, _key = request_signature(self.person, self.organization)
        self.login(self.checker)
        with patch("apps.digital_signatures.services.access.is_read_only", return_value=True):
            data = {"compare_code": row.compare_code}
            self.assertError(self.post("request_check", data, row.pk), 403, "permission.view_as")
            response = self.page(self.checker, "esign-centre")
            self.assertNotContains(response, url("request_check", row.pk))


class SmallPartsTest(CabinetCase):
    def test_account_password_is_not_written_anywhere(self):
        self.login(self.person)
        secret = "gizli-hesab-parolu"
        self.post("enrol_start", self.identity(password=secret))
        for row in AuditLog.objects.filter(user=self.person):
            self.assertNotIn(secret, json.dumps([row.new_values, row.old_values, row.reason, row.resource_repr]))

    def test_every_cause_has_a_text(self):
        from apps.digital_signatures.models import RevocationCause

        self.assertEqual(set(labels.CAUSES), {cause.value for cause in RevocationCause})

    def test_sample_file_is_signable(self):
        self.assertEqual(inspect_pdf(sample_pdf(), organization=self.organization).verdict.value, "no_signature")
        self.assertFalse(PersonSignature.objects.exists())
