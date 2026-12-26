"""Şəxsi imzanın alınması: kimlik, açara sahiblik, iki nəfərin təsdiqi, dayandırma, ləğv, parolun dəyişməsi."""

from __future__ import annotations

import base64
import datetime as dt
from types import SimpleNamespace
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone

from cryptography import x509
from cryptography.x509.oid import NameOID

from apps.audit.models import AuditLog
from apps.digital_signatures.models import KeyChallenge, PersonalSignatureRequest, SigningCertificate
from apps.digital_signatures.services import access, approval, authority, enrolment, identity
from apps.digital_signatures.services.errors import PersonalSignatureError
from core.constants import RoleScopeType
from core.rls import bypass_rls

from .people import (
    CENTRE_REASON,
    BrowserKey,
    add_member,
    issue_signature,
    key_params,
    proof_for,
    request_signature,
)
from .world import make_centre, make_organization, make_user


class PersonalCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("dsigpe")
        cls.centre, cls.root_key = make_centre(cls.organization, days_ago=30)
        cls.person = add_member(cls.organization, "dsigpe_person")
        cls.checker = add_member(cls.organization, "dsigpe_check", permissions=["esign.issue"], last="Yoxlayan")
        cls.approver = add_member(cls.organization, "dsigpe_appr", permissions=["esign.approve"], last="Təsdiqləyən")
        cls.revoker = add_member(cls.organization, "dsigpe_rev", permissions=["esign.revoke"], last="Ləğvedən")

    def setUp(self):
        context = bypass_rls()
        context.__enter__()
        self.addCleanup(context.__exit__, None, None, None)

    def refused(self, expected, action, /, *args, **kwargs):
        with self.assertRaises(PersonalSignatureError) as caught:
            action(*args, **kwargs)
        self.assertEqual(caught.exception.code, expected)

    def confirm(self, row, actor=None, code=None):
        return approval.confirm_identity_document(
            organization=self.organization,
            request_id=row.pk,
            actor=actor or self.checker,
            code=row.compare_code if code is None else code,
        )

    def approve(self, row, actor=None, code=None):
        return approval.approve_and_issue(
            organization=self.organization,
            request_id=row.pk,
            actor=actor or self.approver,
            code=row.compare_code if code is None else code,
        )

    def issued(self, person=None):
        return issue_signature(person or self.person, self.organization, self.checker, self.approver)

    def revoke(self, certificate, cause, **extra):
        return approval.revoke_person_certificate(
            organization=self.organization,
            certificate_id=certificate.pk,
            actor=self.revoker,
            cause=cause,
            reason=CENTRE_REASON,
            **extra,
        )


class EnrolmentTest(PersonalCase):
    def test_two_people_issue_a_certificate_with_the_name_but_without_the_position(self):
        row, key = request_signature(self.person, self.organization)
        self.assertEqual(row.position, "Şöbə müdiri")
        self.confirm(row)
        row = self.approve(row)
        self.assertEqual((row.status, row.id_checked_by, row.approved_by), ("issued", self.checker, self.approver))
        self.assertIsNone(row.key_blob)
        stored = row.certificate
        self.assertEqual((bytes(stored.key_blob), stored.key_wrap, stored.owner), (key.blob, "passphrase", self.person))
        certificate = x509.load_pem_x509_certificate(stored.certificate_pem.encode())
        names = {item.oid: item.value for item in certificate.subject}
        self.assertEqual(names[NameOID.COMMON_NAME], "Aysel Məmmədova")
        self.assertEqual(names[NameOID.ORGANIZATION_NAME], self.organization.name)
        self.assertNotIn("müdir", certificate.subject.rfc4514_string())
        self.assertLessEqual(stored.not_after - timezone.now(), dt.timedelta(days=365))
        issuer = x509.load_pem_x509_certificate(self.centre.issuing.certificate_pem.encode())
        certificate.verify_directly_issued_by(issuer)

    def test_the_applicant_and_the_same_person_cannot_confirm(self):
        both = add_member(self.organization, "dsigpe_both", permissions=["esign.issue", "esign.approve"])
        own, _key = request_signature(both, self.organization)
        self.refused("permission.self", self.confirm, own, both)
        self.confirm(own)
        self.refused("permission.self", self.approve, own, both)
        row, _key = request_signature(self.person, self.organization)
        self.confirm(row, both)
        self.refused("permission.same_person", self.approve, row, both)
        row.refresh_from_db()
        self.assertEqual(row.status, "id_checked")
        self.assertEqual(self.approve(row).status, "issued")

    def test_the_order_the_code_and_the_permission_are_checked(self):
        row, _key = request_signature(self.person, self.organization)
        self.refused("conflict.status", self.approve, row)
        self.refused("field.code", self.confirm, row, code="0000-0000-0000-0000")
        self.refused("permission.centre", self.confirm, row, self.approver)
        self.confirm(row, code=row.compare_code.lower().replace("-", " "))
        self.refused("conflict.status", self.confirm, row)
        self.refused("permission.centre", self.approve, row, self.checker)
        self.refused("field.code", self.approve, row, code="")

    def test_a_unit_scoped_permission_is_not_enough(self):
        local = add_member(self.organization, "dsigpe_local", permissions=["esign.issue"], scope=RoleScopeType.UNIT)
        self.assertFalse(access.can(local, self.organization, "esign.issue"))
        row, _key = request_signature(self.person, self.organization)
        self.refused("permission.centre", self.confirm, row, local)

    def test_another_organization_sees_nothing(self):
        other = make_organization("dsigpe2", "Başqa Universitet")
        stranger = add_member(other, "dsigpe2_c", permissions=["esign.issue", "esign.approve", "esign.revoke"])
        row, _key = request_signature(self.person, self.organization)
        for organization, code in ((other, "not_found"), (self.organization, "permission.centre")):
            with self.subTest(organization=organization.slug):
                self.refused(
                    code,
                    approval.confirm_identity_document,
                    organization=organization,
                    request_id=row.pk,
                    actor=stranger,
                    code=row.compare_code,
                )
        certificate, _key = self.issued(add_member(self.organization, "dsigpe_p2"))
        self.refused(
            "not_found",
            approval.revoke_person_certificate,
            organization=other,
            certificate_id=certificate.pk,
            actor=stranger,
            cause="left",
            reason=CENTRE_REASON,
        )

    def test_students_and_former_staff_are_excluded(self):
        student = add_member(self.organization, "dsigpe_student", level=10)
        for user in (student, make_user("dsigpe_nobody")):
            self.refused("permission.staff", request_signature, user, self.organization)
        row, _key = request_signature(self.person, self.organization)
        self.confirm(row)
        self.person.memberships.update(is_active=False)
        self.refused("conflict.staff", self.approve, row)

    def test_no_centre(self):
        other = make_organization("dsigpe3", "Mərkəzsiz Universitet")
        person = add_member(other, "dsigpe3_p")
        self.refused("setup.centre", request_signature, person, other)

    def test_one_open_request_and_one_active_signature(self):
        row, _key = request_signature(self.person, self.organization)
        self.refused("conflict.open_request", request_signature, self.person, self.organization)
        enrolment.withdraw_request(user=self.person, organization=self.organization)
        row.refresh_from_db()
        self.assertEqual((row.status, row.key_blob), ("withdrawn", None))
        self.issued()
        self.refused("conflict.active", request_signature, self.person, self.organization)

    def test_refusal_needs_a_reason_and_erases_the_key(self):
        row, _key = request_signature(self.person, self.organization)
        values = {"organization": self.organization, "request_id": row.pk, "actor": self.approver}
        self.refused("field.reason", approval.refuse_request, reason="yox", **values)
        row = approval.refuse_request(reason="Vəzifə kadrlar şöbəsində təsdiqlənmədi.", **values)
        self.assertEqual((row.status, row.key_blob, row.refused_by), ("refused", None, self.approver))
        self.refused("conflict.status", self.confirm, row)
        request_signature(self.person, self.organization)

    def test_view_as_cannot_write(self):
        row, _key = request_signature(self.person, self.organization)
        request = SimpleNamespace(is_view_as=True)
        self.refused(
            "permission.centre",
            approval.confirm_identity_document,
            organization=self.organization,
            request_id=row.pk,
            actor=self.checker,
            code=row.compare_code,
            request=request,
        )


class KeyPossessionTest(PersonalCase):
    def _submit(self, key, challenge, **changes):
        values = {"public_key": base64.b64encode(key.spki).decode(), **key.payload(challenge), **changes}
        return enrolment.submit_enrolment(user=self.person, organization=self.organization, **values)

    def _challenge(self):
        return enrolment.start_enrolment(
            user=self.person,
            organization=self.organization,
            proof=proof_for(self.person, enrolment.ENROL_REFERENCE),
        )

    def test_the_challenge_is_given_only_for_a_fresh_full_proof(self):
        old = timezone.now() - dt.timedelta(minutes=3)
        for proof in (
            None,
            proof_for(self.checker, enrolment.ENROL_REFERENCE),
            proof_for(self.person, "başqa iş"),
            proof_for(self.person, enrolment.ENROL_REFERENCE, issued_at=old),
            proof_for(self.person, enrolment.ENROL_REFERENCE, method="password"),
        ):
            self.refused(
                "permission.reauth",
                enrolment.start_enrolment,
                user=self.person,
                organization=self.organization,
                proof=proof,
            )

    def test_wrong_key_changed_blob_replay_and_expiry(self):
        key, challenge = BrowserKey.create(), self._challenge()
        self.refused("field.signature", self._submit, key, challenge, public_key=self._spki(BrowserKey.create()))
        self.refused("field.signature", self._submit, key, challenge, key_blob=base64.b64encode(b"0" * 154).decode())
        self._submit(key, challenge)
        enrolment.withdraw_request(user=self.person, organization=self.organization)
        self.refused("conflict.challenge", self._submit, key, challenge)
        expired = self._challenge()
        KeyChallenge.objects.filter(pk=expired.pk).update(expires_at=timezone.now())
        self.refused("conflict.challenge", self._submit, BrowserKey.create(), expired)

    def _spki(self, key):
        return base64.b64encode(key.spki).decode()

    def test_a_challenge_belongs_to_one_person(self):
        challenge = enrolment.start_enrolment(
            user=self.checker,
            organization=self.organization,
            proof=proof_for(self.checker, enrolment.ENROL_REFERENCE),
        )
        self.refused("conflict.challenge", self._submit, BrowserKey.create(), challenge)

    def test_weak_or_malformed_key_material_is_refused(self):
        key, challenge = BrowserKey.create(), self._challenge()
        for params in (
            key_params(iterations=599_999),
            key_params(iterations="600000"),
            key_params(iterations=True),
            key_params(alg="none"),
            key_params(kdf="PBKDF2-SHA1"),
            key_params(salt="AAAA"),
            key_params(iv="AAAA"),
            [],
            None,
        ):
            with self.subTest(params=params):
                self.refused("field.key", self._submit, key, challenge, key_params=params)
        for public_key in ("", "%%%", base64.b64encode(b"x" * 91).decode(), None, "A" * 9000):
            self.refused("field.key", self._submit, key, challenge, public_key=public_key)
        self.assertFalse(PersonalSignatureRequest.objects.exists())


class ChangeTest(PersonalCase):
    def test_password_change_keeps_the_key(self):
        certificate, key = self.issued()
        challenge, row = enrolment.start_password_change(
            user=self.person,
            organization=self.organization,
            proof=proof_for(self.person, enrolment.PASSWORD_REFERENCE),
        )
        self.assertEqual(row.pk, certificate.pk)
        stranger = BrowserKey.create()
        values = {"user": self.person, "organization": self.organization}
        self.refused("field.signature", enrolment.finish_password_change, **values, **stranger.payload(challenge))
        renewed = BrowserKey(key.private, b"n" * 154)
        row = enrolment.finish_password_change(**values, **renewed.payload(challenge))
        self.assertEqual(bytes(row.key_blob), b"n" * 154)
        self.assertEqual(row.certificate_pem, certificate.certificate_pem)
        self.refused("conflict.challenge", enrolment.finish_password_change, **values, **renewed.payload(challenge))

    def test_suspension_is_immediate_and_erases_the_key(self):
        certificate, _key = self.issued()
        values = {"user": self.person, "organization": self.organization}
        self.refused("field.cause", enrolment.suspend_own, cause="left", **values)
        future = timezone.now() + dt.timedelta(days=1)
        self.refused("field.date", enrolment.suspend_own, cause="misuse", suspected_from=future, **values)
        enrolment.suspend_own(cause="password_lost", **values)
        certificate.refresh_from_db()
        self.assertEqual((certificate.status, certificate.key_blob), ("suspended", None))
        self.assertIsNone(enrolment.usable_certificate(self.person, self.organization))
        self.refused("conflict.no_certificate", enrolment.suspend_own, cause="password_lost", **values)

        renewed, _key = self.issued()
        certificate.refresh_from_db()
        self.assertEqual(
            (certificate.status, certificate.revocation_type, certificate.revocation_cause),
            ("revoked", "ordinary", "password_lost"),
        )
        self.assertEqual(enrolment.usable_certificate(self.person, self.organization), renewed)

    def test_after_suspected_misuse_the_centre_decides_first(self):
        certificate, _key = self.issued()
        enrolment.suspend_own(cause="misuse", user=self.person, organization=self.organization)
        row, _key = request_signature(self.person, self.organization)
        self.confirm(row)
        self.refused("conflict.misuse", self.approve, row)
        self.revoke(certificate, "misuse", compromised_from=timezone.now() - dt.timedelta(days=1))
        self.assertEqual(self.approve(row).status, "issued")

    def test_revocation_rules(self):
        certificate, _key = self.issued()
        self.refused("field.cause", self.revoke, certificate, "naməlum")
        self.refused(
            "field.date", self.revoke, certificate, "misuse", compromised_from=timezone.now() + dt.timedelta(1)
        )
        self.refused(
            "permission.centre",
            approval.revoke_person_certificate,
            organization=self.organization,
            certificate_id=certificate.pk,
            actor=self.approver,
            cause="left",
            reason=CENTRE_REASON,
        )
        self.refused("not_found", self.revoke, self.centre.seal, "left")
        row = self.revoke(certificate, "left")
        self.assertEqual((row.status, row.revocation_type, row.key_blob), ("revoked", "ordinary", None))
        self.refused("conflict.status", self.revoke, certificate, "misuse")

    def test_a_seal_revocation_has_no_type(self):
        with self.assertRaises(authority.AuthorityError):
            authority.revoke_certificate(
                organization=self.organization,
                serial=self.centre.seal.serial,
                reason=CENTRE_REASON,
                revocation_type="ordinary",
            )

    def test_nothing_secret_reaches_the_journal(self):
        _certificate, key = self.issued()
        enrolment.suspend_own(cause="password_lost", user=self.person, organization=self.organization)
        rows = AuditLog.objects.filter(resource_type__startswith="digital_signatures.")
        self.assertGreaterEqual(rows.count(), 5)
        text = " ".join(str(value) for value in rows.values_list("new_values", "reason", "resource_repr"))
        self.assertNotIn(base64.b64encode(key.blob).decode(), text)
        self.assertFalse(SigningCertificate.objects.filter(kind="person", key_wrap="passphrase").exists())


class IdentityTest(PersonalCase):
    def setUp(self):
        super().setUp()
        self.log = []
        self.device, self.limited = object(), False
        checks = identity.IdentityChecks(
            confirmed_device=lambda user: self.device,
            check_device_code=lambda user, code: code == "111222",
            rate_limited=lambda request, user, **scopes: self.limited,
            record_failure=lambda request, user, **scopes: self.log.append(scopes["scope"]),
            clear_failures=lambda request, user, **scopes: self.log.append("clear"),
        )
        patcher = patch.object(identity, "_checks", checks)
        patcher.start()
        self.addCleanup(patcher.stop)

    def _confirm(self, password="x", code="111222"):
        return identity.confirm_identity(
            None, user=self.person, organization=self.organization, reference="r", password=password, code=code
        )

    def test_password_and_code_are_both_required(self):
        self.assertTrue(self._confirm().is_valid_for(self.person, "r"))
        self.assertFalse(self._confirm().is_valid_for(self.person, "s"))
        self.refused("permission.reauth", self._confirm, password="yanlış")
        self.refused("permission.reauth", self._confirm, code="000000")
        self.assertEqual(self.log.count("esign_reauth"), 2)

    def test_a_device_is_mandatory_and_the_limit_holds(self):
        self.device = None
        self.refused("permission.device", self._confirm)
        self.device, self.limited = object(), True
        self.refused("limit.reauth", self._confirm)

    def test_closed_when_nobody_registered_the_checks(self):
        with patch.object(identity, "_checks", None):
            self.assertFalse(identity.has_confirmed_device(self.person))
            self.refused("permission.identity", self._confirm)
