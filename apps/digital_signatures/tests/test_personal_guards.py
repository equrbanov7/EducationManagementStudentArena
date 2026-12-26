"""Şəxsi imza cədvəllərinin DB qoruyucuları: iki nəfər qaydası, dəyişməzlik, qeydlərin yalnız əlavə olunması."""

from __future__ import annotations

from functools import partial

from django.db import DatabaseError, IntegrityError, connection, transaction
from django.test import TestCase
from django.utils import timezone

import pytest

from apps.digital_signatures.models import PersonalSignatureRequest, PersonSignature, SigningCertificate
from core.rls import bypass_rls

from .world import make_approved_request, make_centre, make_organization, make_user

pytestmark = pytest.mark.postgres


class PersonalGuardTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("dsigpg")
        cls.other = make_organization("dsigpgb", "Başqa Universitet")
        cls.centre, _ = make_centre(cls.organization)
        cls.person = make_user("dsigpg_person")

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL tələb olunur")
        context = bypass_rls()
        context.__enter__()
        self.addCleanup(context.__exit__, None, None, None)

    def _fails(self, action, error=IntegrityError):
        with self.assertRaises(error), transaction.atomic():
            action()

    def _request(self, **extra):
        return PersonalSignatureRequest.objects.create(
            organization=self.organization,
            applicant=self.person,
            full_name="Aysel",
            public_key=b"x",
            public_key_fingerprint="1" * 64,
            key_blob=b"x",
            **extra,
        )

    def _certificate(self, **extra):
        values = {
            "organization": self.organization,
            "kind": "person",
            "owner": self.person,
            "issuer": self.centre.issuing,
            "certificate_pem": "x",
            "serial": "fe",
            "subject": "x",
            "public_key_fingerprint": "0" * 64,
            "not_before": self.centre.seal.not_before,
            "not_after": self.centre.seal.not_after,
            "key_blob": b"x",
            "key_wrap": "passphrase",
            **extra,
        }
        return SigningCertificate.objects.create(**values)

    def test_a_certificate_needs_two_confirmations(self):
        self._fails(self._certificate)
        self._request()
        self._fails(lambda: self._certificate(public_key_fingerprint="1" * 64))

    def test_a_request_starts_without_confirmations(self):
        self._fails(lambda: self._request(id_checked_by=self.organization.owner))

    def test_one_person_cannot_confirm_twice_or_confirm_himself(self):
        row = self._request()
        rows = PersonalSignatureRequest.objects.filter(pk=row.pk)
        owner = self.organization.owner
        self._fails(lambda: rows.update(id_checked_by=owner, approved_by=owner))
        self._fails(lambda: rows.update(id_checked_by=self.person))
        self._fails(lambda: rows.update(approved_by=self.person))

    def test_the_key_and_a_recorded_confirmation_cannot_change(self):
        row = make_approved_request(self.organization, self.person)
        rows = PersonalSignatureRequest.objects.filter(pk=row.pk)
        self._fails(lambda: rows.update(public_key_fingerprint="2" * 64))
        self._fails(lambda: rows.update(full_name="Başqa ad"))
        self._fails(lambda: rows.update(id_checked_by=self.organization.owner))
        self._fails(lambda: rows.update(applicant=self.organization.owner))
        self._fails(partial(rows._raw_delete, "default"))

    def test_a_closed_request_is_final(self):
        row = self._request()
        rows = PersonalSignatureRequest.objects.filter(pk=row.pk)
        rows.update(status="refused", key_blob=None, refuse_reason="Sənəd uyğun gəlmir")
        self._fails(lambda: rows.update(status="pending", key_blob=b"x"))
        self._fails(lambda: rows.update(refuse_reason="başqa"))

    def test_a_suspended_personal_certificate_never_returns(self):
        make_approved_request(self.organization, self.person)
        certificate = self._certificate()
        rows = SigningCertificate.objects.filter(pk=certificate.pk)
        rows.update(status="suspended", suspended_at=timezone.now(), key_blob=None, key_wrap="none")
        self._fails(lambda: rows.update(status="active"))
        self._fails(lambda: rows.update(suspended_at=None))

    def test_signature_records_are_append_only_and_belong_to_the_owner(self):
        make_approved_request(self.organization, self.person)
        certificate = self._certificate()
        values = {
            "organization": self.organization,
            "certificate": certificate,
            "signer_name": "Aysel",
            "reference": "r",
            "input_sha256": "1" * 64,
            "output_sha256": "2" * 64,
            "signature_sha256": "3" * 64,
            "signed_attributes_sha256": "4" * 64,
            "signed_at": timezone.now(),
        }
        self._fails(lambda: PersonSignature.objects.create(signer=self.organization.owner, **values))
        self._fails(
            lambda: PersonSignature.objects.create(signer=self.person, **{**values, "organization": self.other})
        )
        row = PersonSignature.objects.create(signer=self.person, **values)
        rows = PersonSignature.objects.filter(pk=row.pk)
        self._fails(lambda: rows.update(signed_at=timezone.now()), DatabaseError)
        self._fails(partial(rows._raw_delete, "default"), DatabaseError)
        self.person.delete()
        row.refresh_from_db()
        self.assertIsNone(row.signer_id)
        self.assertEqual(row.signer_name, "Aysel")
