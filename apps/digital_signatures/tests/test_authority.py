"""Sertifikat zənciri, idarəetmə əmrləri, ləğv siyahısı və publik fayllar."""

from __future__ import annotations

import datetime as dt
import subprocess
import tempfile
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from django.core.management import CommandError, call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from cryptography import x509
from cryptography.hazmat.primitives import serialization
from cryptography.x509.oid import ExtensionOID

from apps.audit.models import AuditLog
from apps.digital_signatures.models import CertificateAuthority, RevocationList, SigningCertificate
from apps.digital_signatures.services import authority
from apps.digital_signatures.services.crl import issue_organization_crls
from apps.digital_signatures.services.errors import AuthorityError
from core.rls import bypass_rls

from .world import BASE_URL, REASON, make_centre, make_organization

PASSPHRASE = "uzun-sinaq-parolu-2026"
GETPASS = "apps.digital_signatures.management.commands._base.getpass.getpass"


def _certificate(row):
    return authority.load_certificate(row)


class ChainTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("dsigchain", "Qərbi Kaspi Universiteti " * 5)
        cls.centre, cls.root_key = make_centre(cls.organization)

    def test_chain_is_cryptographically_valid(self):
        root, issuing, seal = map(_certificate, (self.centre.root, self.centre.issuing, self.centre.seal))
        root.verify_directly_issued_by(root)
        issuing.verify_directly_issued_by(root)
        seal.verify_directly_issued_by(issuing)

    def test_profiles(self):
        root, issuing, seal = map(_certificate, (self.centre.root, self.centre.issuing, self.centre.seal))

        def extension(certificate, kind):
            return certificate.extensions.get_extension_for_class(kind)

        limits = [extension(c, x509.BasicConstraints).value for c in (root, issuing, seal)]
        self.assertEqual([(v.ca, v.path_length) for v in limits], [(True, 1), (True, 0), (False, None)])
        for certificate in (root, issuing):
            usage = extension(certificate, x509.KeyUsage)
            self.assertTrue(usage.critical and usage.value.key_cert_sign and usage.value.crl_sign)
            self.assertFalse(usage.value.digital_signature)
        usage = extension(seal, x509.KeyUsage).value
        self.assertTrue(usage.digital_signature and usage.content_commitment)
        self.assertFalse(usage.key_cert_sign)
        self.assertIn("1.3.6.1.5.5.7.3.36", [o.dotted_string for o in extension(seal, x509.ExtendedKeyUsage).value])
        self.assertEqual(
            extension(seal, x509.AuthorityKeyIdentifier).value.key_identifier,
            extension(issuing, x509.SubjectKeyIdentifier).value.digest,
        )
        self.assertEqual((root.public_key().curve.name, seal.public_key().curve.name), ("secp384r1", "secp256r1"))
        url = seal.extensions.get_extension_for_oid(ExtensionOID.CRL_DISTRIBUTION_POINTS).value[0].full_name[0].value
        self.assertEqual(
            url, BASE_URL + reverse("digital_signatures:crl", args=[self.organization.pk, self.centre.issuing.serial])
        )

    def test_root_key_is_not_in_the_database(self):
        with bypass_rls():
            root = CertificateAuthority.objects.get(kind="root", organization=self.organization)
        self.assertFalse(root.has_key)
        self.assertIsNone(root.key_blob)
        self.assertEqual(root.key_params, {})

    def test_second_bootstrap_is_refused(self):
        with self.assertRaises(AuthorityError):
            make_centre(self.organization)
        with bypass_rls():
            self.assertEqual(CertificateAuthority.objects.filter(organization=self.organization).count(), 2)

    def test_issuance_is_audited(self):
        with bypass_rls():
            types = AuditLog.objects.filter(organization=self.organization).values_list("resource_type", flat=True)
            self.assertEqual(
                {t: list(types).count(t) for t in types},
                {
                    "digital_signatures.authority": 2,
                    "digital_signatures.certificate": 1,
                    "digital_signatures.crl": 2,
                },
            )

    def test_renewal_replaces_the_key_and_keeps_the_old_certificate_valid(self):
        renewed = authority.renew_seal(organization=self.organization, base_url=BASE_URL)
        with bypass_rls():
            old = SigningCertificate.objects.select_related("issuer").get(pk=self.centre.seal.pk)
        self.assertFalse(old.has_key)
        self.assertEqual(old.current_status, "active")
        self.assertTrue(renewed.has_key)

    def test_reissue_needs_the_matching_root_key(self):
        _other, foreign_key = make_centre(make_organization("dsigchain2"))
        with self.assertRaises(AuthorityError):
            authority.reissue_issuing(organization=self.organization, root_key=foreign_key, base_url=BASE_URL)

    def test_planned_reissue_keeps_old_certificates(self):
        result = authority.reissue_issuing(organization=self.organization, root_key=self.root_key, base_url=BASE_URL)
        _certificate(result.issuing).verify_directly_issued_by(_certificate(self.centre.root))
        self.assertEqual(result.issuing.generation, 2)
        with bypass_rls():
            old = SigningCertificate.objects.select_related("issuer").get(pk=self.centre.seal.pk)
        self.assertEqual((old.issuer.status, old.current_status), ("retired", "active"))
        self.assertEqual(len(issue_organization_crls(organization=self.organization)), 2)

    def test_compromise_reissue_revokes_everything_under_the_old_authority(self):
        authority.reissue_issuing(
            organization=self.organization, root_key=self.root_key, base_url=BASE_URL, revoke_reason=REASON
        )
        with bypass_rls():
            old = SigningCertificate.objects.select_related("issuer").get(pk=self.centre.seal.pk)
            root_list = RevocationList.objects.filter(authority=self.centre.root).first()
        self.assertEqual((old.issuer.status, old.current_status), ("revoked", "revoked"))
        self.assertFalse(old.issuer.has_key)
        crl = x509.load_der_x509_crl(bytes(root_list.der))
        self.assertTrue(crl.is_signature_valid(_certificate(self.centre.root).public_key()))
        self.assertIsNotNone(crl.get_revoked_certificate_by_serial_number(int(self.centre.issuing.serial, 16)))


class RevocationTest(TestCase):
    def setUp(self):
        self.organization = make_organization("dsigrevoke")
        self.centre, _ = make_centre(self.organization)

    def test_reason_is_mandatory(self):
        with self.assertRaises(AuthorityError):
            authority.revoke_certificate(organization=self.organization, serial=self.centre.seal.serial, reason="qısa")

    def test_revocation_is_immediate_destroys_the_key_and_reaches_the_crl(self):
        row = authority.revoke_certificate(
            organization=self.organization, serial=self.centre.seal.serial, reason=REASON, actor=self.organization.owner
        )
        self.assertEqual((row.current_status, row.has_key), ("revoked", False))
        response = self.client.get(
            reverse("digital_signatures:crl", args=[self.organization.pk, self.centre.issuing.serial])
        )
        crl = x509.load_der_x509_crl(response.content)
        self.assertTrue(crl.is_signature_valid(_certificate(self.centre.issuing).public_key()))
        self.assertIsNotNone(crl.get_revoked_certificate_by_serial_number(int(row.serial, 16)))
        self.assertNotIn(REASON.encode(), response.content)
        with bypass_rls():
            entry = AuditLog.objects.get(resource_type="digital_signatures.certificate", action="update")
        self.assertEqual((entry.reason, entry.user), (REASON, self.organization.owner))
        with self.assertRaises(AuthorityError):
            authority.revoke_certificate(organization=self.organization, serial=row.serial, reason=REASON)

    def test_another_organization_cannot_revoke_it(self):
        with self.assertRaises(AuthorityError):
            authority.revoke_certificate(
                organization=make_organization("dsigrevoke2"), serial=self.centre.seal.serial, reason=REASON
            )

    def test_status_at_respects_the_validity_window(self):
        seal = self.centre.seal
        self.assertEqual(seal.status_at(seal.not_after + dt.timedelta(seconds=1)), "expired")
        self.assertEqual(seal.status_at(seal.not_before - dt.timedelta(seconds=1)), "expired")
        self.assertEqual(seal.status_at(timezone.now()), "active")


class PublicFilesTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("dsigpublic")
        cls.centre, _ = make_centre(cls.organization)

    def test_anonymous_gets_the_chain_and_authority_certificates(self):
        response = self.client.get(reverse("digital_signatures:chain", args=[self.organization.pk]))
        self.assertEqual(response.status_code, 200)
        chain = x509.load_pem_x509_certificates(response.content)
        self.assertEqual(chain, [_certificate(self.centre.root), _certificate(self.centre.issuing)])
        response = self.client.get(
            reverse("digital_signatures:certificate", args=[self.organization.pk, self.centre.root.serial])
        )
        self.assertEqual(response["Content-Type"], "application/pkix-cert")
        self.assertEqual(x509.load_der_x509_certificate(response.content), chain[0])

    def test_unknown_or_foreign_objects_are_404(self):
        other = make_organization("dsigpublic2")
        for name, args in (
            ("chain", [other.pk]),
            ("certificate", [other.pk, self.centre.root.serial]),
            ("crl", [other.pk, self.centre.issuing.serial]),
            ("certificate", [self.organization.pk, self.centre.seal.serial]),
            ("crl", [self.organization.pk, "abc"]),
        ):
            with self.subTest(name=name, args=args):
                self.assertEqual(self.client.get(reverse(f"digital_signatures:{name}", args=args)).status_code, 404)

    def test_only_reading_is_allowed(self):
        url = reverse("digital_signatures:chain", args=[self.organization.pk])
        self.assertEqual(self.client.post(url).status_code, 405)


@override_settings(DOCUMENT_VERIFY_BASE_URL=BASE_URL)
class CommandTest(TestCase):
    def setUp(self):
        self.organization = make_organization("dsigcmd")
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.key_file = Path(folder.name) / "root.pem"

    def _call(self, name, *args, answers=(PASSPHRASE, PASSPHRASE)):
        out = StringIO()
        with patch(GETPASS, side_effect=list(answers)):
            call_command(name, "--organization", self.organization.slug, *args, stdout=out)
        return out.getvalue()

    def _bootstrap(self, **kwargs):
        return self._call("esd_ca_bootstrap", "--root-key-out", str(self.key_file), **kwargs)

    def test_bootstrap_writes_only_an_encrypted_private_root_key(self):
        output = self._bootstrap()
        content = self.key_file.read_bytes()
        self.assertTrue(content.startswith(b"-----BEGIN ENCRYPTED PRIVATE KEY-----"))
        self.assertEqual(self.key_file.stat().st_mode & 0o777, 0o600)
        self.assertNotIn(PASSPHRASE, output)
        with self.assertRaises(ValueError):
            serialization.load_pem_private_key(content, password=b"wrong-passphrase")
        key = serialization.load_pem_private_key(content, password=PASSPHRASE.encode())
        with bypass_rls():
            root = CertificateAuthority.objects.get(organization=self.organization, kind="root")
        self.assertEqual(key.public_key(), _certificate(root).public_key())

    def test_root_key_file_opens_with_openssl(self):
        self._bootstrap()
        result = subprocess.run(
            ["openssl", "pkey", "-in", str(self.key_file), "-passin", "stdin", "-noout", "-text_pub"],
            input=PASSPHRASE.encode(),
            capture_output=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr.decode())

    def test_failures_leave_neither_rows_nor_a_key_file(self):
        with self.assertRaises(CommandError):
            self._bootstrap(answers=(PASSPHRASE, "başqa"))
        with self.assertRaises(CommandError):
            self._bootstrap(answers=("qısa", "qısa"))
        self.assertFalse(self.key_file.exists())
        with bypass_rls():
            self.assertFalse(CertificateAuthority.objects.filter(organization=self.organization).exists())
        self.key_file.write_text("mövcud fayl")
        with self.assertRaises(CommandError):
            self._bootstrap()
        self.assertEqual(self.key_file.read_text(), "mövcud fayl")

    def test_second_bootstrap_does_not_touch_the_first_key(self):
        self._bootstrap()
        before = self.key_file.read_bytes()
        with self.assertRaises(CommandError):
            self._call("esd_ca_bootstrap", "--root-key-out", str(self.key_file.with_name("second.pem")))
        self.assertEqual(self.key_file.read_bytes(), before)
        self.assertFalse(self.key_file.with_name("second.pem").exists())

    def test_the_other_commands(self):
        self._bootstrap()
        self.assertIn("Yeni möhür", self._call("esd_ca_renew_seal", answers=()))
        self.assertIn("#2", self._call("esd_ca_crl", answers=()))
        self._call("esd_ca_reissue_issuing", "--root-key", str(self.key_file), answers=(PASSPHRASE,))
        with self.assertRaises(CommandError):
            self._call("esd_ca_reissue_issuing", "--root-key", str(self.key_file), answers=("səhv parol",))
        self.assertIn("0", self._call("esd_ca_rewrap_keys", answers=()))
        with bypass_rls():
            serial = SigningCertificate.objects.get(organization=self.organization, key_wrap="server").serial
        self.assertIn(serial, self._call("esd_ca_revoke", "--serial", serial, "--reason", REASON, answers=()))

    def test_unknown_organization(self):
        with self.assertRaises(CommandError):
            call_command("esd_ca_crl", "--organization", "yoxdur")

    @override_settings(
        DOCUMENT_VERIFY_BASE_URL="",
        SITE_URL="https://127.0.0.1",
        MANAGEMENT_COMMAND_ENVIRONMENT="production",
        ESD_CA_KEYS="k1:" + "A" * 43 + "=",
    )
    def test_loopback_address_is_refused_in_production(self):
        with self.assertRaises(CommandError):
            self._bootstrap()
