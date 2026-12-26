"""Serverdə saxlanan açarların qorunması, rotasiya və deploy yoxlaması."""

from __future__ import annotations

import base64

from django.core.checks import registry
from django.test import SimpleTestCase, TestCase, override_settings

from apps.digital_signatures import checks
from apps.digital_signatures.models import CertificateAuthority, SigningCertificate
from apps.digital_signatures.services import authority, keyvault
from apps.digital_signatures.services.errors import KeyProtectionError
from core.rls import bypass_rls

from .world import make_centre, make_organization

K1 = base64.b64encode(b"\x01" * 32).decode()
K2 = base64.b64encode(b"\x02" * 32).decode()


class KeyringTest(SimpleTestCase):
    def test_malformed_keyrings_are_rejected_without_leaking_the_value(self):
        for raw in ("no-separator", f":{K1}", "k1:%%%", "k1:c2hvcnQ=", f"k1:{K1},k1:{K2}"):
            with self.subTest(raw=raw), self.assertRaises(KeyProtectionError) as caught:
                keyvault.parse_keyring(raw)
            self.assertNotIn(K1, str(caught.exception))
            self.assertNotIn("no-separator", str(caught.exception))

    @override_settings(ESD_CA_KEYS=f"k1:{K1},k2:{K2}", ESD_CA_ACTIVE_KEY_ID="k9")
    def test_active_key_must_exist(self):
        with self.assertRaises(KeyProtectionError):
            keyvault.load_keyring()

    @override_settings(ESD_CA_KEYS="", ESD_CA_ACTIVE_KEY_ID="")
    def test_secret_key_fallback_is_only_for_development(self):
        self.assertEqual(keyvault.load_keyring()[1], "dev")
        for environment in ("production", "staging", ""):
            with self.subTest(environment=environment), override_settings(MANAGEMENT_COMMAND_ENVIRONMENT=environment):
                with self.assertRaises(KeyProtectionError):
                    keyvault.load_keyring()


class DeployCheckTest(SimpleTestCase):
    @override_settings(MANAGEMENT_COMMAND_ENVIRONMENT="production", ESD_CA_KEYS="", ESD_CA_ACTIVE_KEY_ID="")
    def test_production_without_key_is_an_error(self):
        self.assertEqual([m.id for m in checks.check_ca_keys(None)], [checks.E_CA_KEYS])

    @override_settings(MANAGEMENT_COMMAND_ENVIRONMENT="production", ESD_CA_KEYS=f"k1:{K1}", ESD_CA_ACTIVE_KEY_ID="k1")
    def test_production_with_key_passes(self):
        self.assertEqual(checks.check_ca_keys(None), [])

    @override_settings(MANAGEMENT_COMMAND_ENVIRONMENT="local", ESD_CA_KEYS="broken")
    def test_local_problem_is_a_warning(self):
        self.assertEqual([m.id for m in checks.check_ca_keys(None)], [checks.W_CA_KEYS])

    def test_registered_as_deploy_only(self):
        deploy = registry.registry.get_checks(include_deployment_checks=True)
        self.assertIn(checks.check_ca_keys, deploy)
        self.assertNotIn(checks.check_ca_keys, registry.registry.get_checks(include_deployment_checks=False))


@override_settings(ESD_CA_KEYS=f"k1:{K1}", ESD_CA_ACTIVE_KEY_ID="k1")
class StoredKeyTest(TestCase):
    def setUp(self):
        self.organization = make_organization("dsigvault")
        self.centre, _root_key = make_centre(self.organization)

    def _seal(self):
        with bypass_rls():
            return SigningCertificate.objects.get(pk=self.centre.seal.pk)

    def test_blob_is_not_a_readable_key_and_opens_only_with_the_master_key(self):
        seal = self._seal()
        plain = keyvault._open(seal, {"k1": b"\x01" * 32})
        self.assertNotIn(plain, bytes(seal.key_blob))
        self.assertEqual(keyvault.load_private_key(seal).public_key(), authority.load_certificate(seal).public_key())
        with override_settings(ESD_CA_KEYS=f"k1:{K2}"), self.assertRaises(KeyProtectionError):
            keyvault.load_private_key(seal)
        with override_settings(ESD_CA_KEYS=f"k2:{K1}", ESD_CA_ACTIVE_KEY_ID="k2"):
            with self.assertRaises(KeyProtectionError):
                keyvault.load_private_key(seal)

    def test_blob_cannot_be_moved_to_another_row(self):
        seal, issuing = self._seal(), self.centre.issuing
        issuing.key_blob, issuing.key_params = seal.key_blob, seal.key_params
        with self.assertRaises(KeyProtectionError):
            keyvault.load_private_key(issuing)

    def test_rotation_keeps_the_keys_and_retires_the_old_master_key(self):
        with override_settings(ESD_CA_KEYS=f"k1:{K1},k2:{K2}", ESD_CA_ACTIVE_KEY_ID="k2"):
            self.assertEqual(authority.rewrap_keys(organization=self.organization), 2)
            self.assertEqual(authority.rewrap_keys(organization=self.organization), 0)
        with override_settings(ESD_CA_KEYS=f"k2:{K2}", ESD_CA_ACTIVE_KEY_ID="k2"):
            seal = self._seal()
            self.assertEqual(
                keyvault.load_private_key(seal).public_key(), authority.load_certificate(seal).public_key()
            )
            with bypass_rls():
                issuing = CertificateAuthority.objects.get(pk=self.centre.issuing.pk)
            keyvault.load_private_key(issuing)
