"""PostgreSQL qoruyucuları: RLS izolyasiyası, dəyişməz sütunlar, eyni-təşkilat əlaqəsi."""

from __future__ import annotations

from functools import partial
from io import StringIO

from django.core.management import call_command
from django.db import DatabaseError, IntegrityError, connection, transaction
from django.test import TestCase
from django.urls import reverse

import pytest

from apps.digital_signatures.models import CertificateAuthority, RevocationList, SigningCertificate
from apps.digital_signatures.public import Verdict, inspect_pdf, seal_pdf
from apps.digital_signatures.services import authority
from core.rls import bypass_rls

from .world import BASE_URL, REASON, make_approved_request, make_centre, make_organization, make_pdf

pytestmark = pytest.mark.postgres

TABLES = (
    "digital_signatures_certificateauthority",
    "digital_signatures_signingcertificate",
    "digital_signatures_revocationlist",
)
PERSONAL_TABLES = (
    "digital_signatures_personalsignaturerequest",
    "digital_signatures_keychallenge",
    "digital_signatures_signingtransaction",
    "digital_signatures_personsignature",
)
RLS_ROLE = "rls_app_role"


class _PostgresCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.a, cls.b = make_organization("dsigrlsa"), make_organization("dsigrlsb", "Başqa Universitet")
        cls.centre_a, _ = make_centre(cls.a)
        cls.centre_b, _ = make_centre(cls.b)

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL tələb olunur")


class RlsTest(_PostgresCase):
    def _organizations_seen(self, table, org_id):
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("SELECT set_config('app.bypass_rls', 'off', true)")
            cursor.execute("SELECT set_config('app.current_org_id', %s, true)", [str(org_id)])
            cursor.execute(f"SET LOCAL ROLE {RLS_ROLE}")
            cursor.execute(f"SELECT DISTINCT organization_id FROM {table}")
            rows = [row[0] for row in cursor.fetchall()]
            cursor.execute("RESET ROLE")
        return rows

    def test_each_organization_sees_only_its_own_rows(self):
        for table in TABLES:
            with self.subTest(table=table):
                self.assertEqual(self._organizations_seen(table, self.a.pk), [self.a.pk])
                self.assertEqual(self._organizations_seen(table, ""), [])

    def test_policies_are_forced(self):
        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT relname FROM pg_class WHERE relname = ANY(%s) AND relrowsecurity AND relforcerowsecurity",
                [list(TABLES + PERSONAL_TABLES)],
            )
            self.assertEqual({row[0] for row in cursor.fetchall()}, set(TABLES + PERSONAL_TABLES))

    def test_the_services_work_under_the_restricted_role(self):
        """Production rolu RLS-i keçmir: qurulma və yeniləmə yalnız tenant konteksti ilə işləməlidir."""
        organization = make_organization("dsigrlsc", "Üçüncü Universitet")
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute(f"SET LOCAL ROLE {RLS_ROLE}")
            centre, _key = make_centre(organization)
            renewed = authority.renew_seal(organization=organization, base_url=BASE_URL)
            sealed = seal_pdf(make_pdf(), organization=organization, reason="r")
            own = inspect_pdf(sealed, organization=organization.pk)
            foreign = inspect_pdf(sealed, organization=self.a.pk)
            out = StringIO()
            call_command("esd_ca_crl", "--organization", organization.slug, stdout=out)
            chain = self.client.get(reverse("digital_signatures:chain", args=[organization.pk]))
            cursor.execute("RESET ROLE")
        self.assertTrue(own.is_valid)
        self.assertEqual(foreign.verdict, Verdict.UNKNOWN_SIGNER)
        self.assertIn("Ləğv siyahısı", out.getvalue())
        self.assertEqual(chain.status_code, 200)
        self.assertNotEqual(centre.seal.pk, renewed.pk)


class GuardTest(_PostgresCase):
    def _fails(self, action, error=DatabaseError):
        with bypass_rls(), self.assertRaises(error), transaction.atomic():
            action()

    def test_rows_cannot_be_deleted_or_rewritten(self):
        for model, pk in (
            (CertificateAuthority, self.centre_a.root.pk),
            (SigningCertificate, self.centre_a.seal.pk),
        ):
            with self.subTest(model=model.__name__):
                rows = model.objects.filter(pk=pk)
                self._fails(partial(rows._raw_delete, "default"))
                for change in ({"certificate_pem": "x"}, {"serial": "ab"}, {"organization": self.b}):
                    self._fails(partial(rows.update, **change))
        lists = RevocationList.objects.filter(organization=self.a)
        self._fails(lambda: lists._raw_delete("default"))
        self._fails(lambda: lists.update(entry_count=9))

    def test_revoked_is_final(self):
        authority.revoke_certificate(organization=self.a, serial=self.centre_a.seal.serial, reason=REASON)
        rows = SigningCertificate.objects.filter(pk=self.centre_a.seal.pk)
        self._fails(lambda: rows.update(status="active", revoked_at=None, revoke_reason=""))
        self._fails(lambda: rows.update(revoke_reason="Başqa bir səbəb yazıldı sonradan"))

    def test_root_never_holds_a_key(self):
        self._fails(
            lambda: CertificateAuthority.objects.filter(pk=self.centre_a.root.pk).update(
                key_wrap="server", key_blob=b"x"
            )
        )

    def test_foreign_issuer_is_rejected(self):
        seal = SigningCertificate(
            organization=self.a,
            kind="person",
            issuer=self.centre_b.issuing,
            certificate_pem="x",
            serial="ff",
            subject="x",
            public_key_fingerprint="0" * 64,
            not_before=self.centre_a.seal.not_before,
            not_after=self.centre_a.seal.not_after,
        )
        self._fails(lambda: seal.save(force_insert=True), IntegrityError)

    def test_account_deletion_keeps_the_evidence(self):
        owner = self.a.owner.__class__.objects.create_user("dsig_doomed", "dsig_doomed@example.org", "x")
        make_approved_request(self.a, owner)
        with bypass_rls():
            person = SigningCertificate.objects.create(
                organization=self.a,
                kind="person",
                owner=owner,
                issuer=self.centre_a.issuing,
                certificate_pem="x",
                serial="fe",
                subject="x",
                public_key_fingerprint="0" * 64,
                not_before=self.centre_a.seal.not_before,
                not_after=self.centre_a.seal.not_after,
            )
            owner.delete()
            person.refresh_from_db()
        self.assertIsNone(person.owner_id)
