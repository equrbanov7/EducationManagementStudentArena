"""Fayl anbarı: şifrələmə, açar rotasiyası, saxtalaşdırma və açar yoxlaması."""

import base64
import hashlib
import tempfile

from django.core.files.storage import default_storage
from django.test import SimpleTestCase, override_settings

from apps.esd.checks import check_file_keys
from apps.esd.services import vault
from core.media_policies import resolve_checker

KEY_A = base64.b64encode(b"a" * 32).decode()
KEY_B = base64.b64encode(b"b" * 32).decode()
DATA = b"%PDF-1.4 mexfi metn"
SHA = hashlib.sha256(DATA).hexdigest()


class VaultTest(SimpleTestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        override = override_settings(MEDIA_ROOT=folder.name, ESD_FILE_KEYS={"a": KEY_A}, ESD_FILE_ACTIVE_KEY_ID="a")
        override.enable()
        self.addCleanup(override.disable)

    def _store(self):
        return vault.store(DATA, organization_id="org", document_id="doc")

    def _raw(self, name):
        with default_storage.open(name, "rb") as handle:
            return handle.read()

    def _overwrite(self, name, blob):
        with open(default_storage.path(name), "wb") as handle:
            handle.write(blob)

    def test_round_trip_and_nothing_readable_on_disk(self):
        stored = self._store()
        self.assertRegex(stored.storage_name, r"^esd/org/doc/[0-9a-f]{48}\.bin$")
        self.assertEqual((stored.sha256, stored.size), (SHA, len(DATA)))
        self.assertNotIn(b"mexfi", self._raw(stored.storage_name))
        self.assertEqual(vault.load(stored.storage_name, sha256=SHA), DATA)

    def test_same_content_gives_different_blobs(self):
        self.assertNotEqual(self._raw(self._store().storage_name), self._raw(self._store().storage_name))

    def test_wrong_key_same_id(self):
        stored = self._store()
        with override_settings(ESD_FILE_KEYS={"a": KEY_B}), self.assertRaises(vault.VaultError):
            vault.load(stored.storage_name, sha256=SHA)

    def test_every_changed_byte_region_is_refused(self):
        stored = self._store()
        blob = self._raw(stored.storage_name)
        for position in (0, 4, 5, 6, 10, 30, 70, len(blob) - 1):
            damaged = bytearray(blob)
            damaged[position] ^= 1
            self._overwrite(stored.storage_name, bytes(damaged))
            with self.subTest(position=position), self.assertRaises(vault.VaultError):
                vault.load(stored.storage_name, sha256=SHA)
        self._overwrite(stored.storage_name, blob[:40])
        with self.assertRaises(vault.VaultError):
            vault.load(stored.storage_name, sha256=SHA)

    def test_blob_moved_to_another_place_is_refused(self):
        first, second = self._store(), self._store()
        self._overwrite(second.storage_name, self._raw(first.storage_name))
        with self.assertRaises(vault.VaultError):
            vault.load(second.storage_name, sha256=SHA)

    def test_rotation_keeps_old_files_readable(self):
        old = self._store()
        with override_settings(ESD_FILE_KEYS={"a": KEY_A, "b": KEY_B}, ESD_FILE_ACTIVE_KEY_ID="b"):
            new = self._store()
            self.assertEqual(self._raw(new.storage_name)[6:7], b"b")
            self.assertEqual(vault.load(old.storage_name, sha256=SHA), DATA)
        with self.assertRaises(vault.VaultError):  # "b" siyahıda yoxdur
            vault.load(new.storage_name, sha256=SHA)

    def test_sha_mismatch_missing_file_and_foreign_path(self):
        stored = self._store()
        for name, sha in ((stored.storage_name, "0" * 64), ("esd/org/doc/none.bin", SHA), ("other/x.bin", SHA)):
            with self.subTest(name=name), self.assertRaises(vault.VaultError):
                vault.load(name, sha256=sha)

    def test_files_are_discarded_when_block_fails(self):
        with self.assertRaises(RuntimeError), vault.discard_on_error():
            stored = self._store()
            raise RuntimeError
        self.assertFalse(default_storage.exists(stored.storage_name))

    def test_direct_media_access_is_always_denied(self):
        self.assertFalse(resolve_checker("esd/")(object(), "esd/org/doc/x.bin"))


class KeyConfigurationTest(SimpleTestCase):
    @override_settings(ESD_FILE_KEYS={}, ESD_FILE_ACTIVE_KEY_ID="", MANAGEMENT_COMMAND_ENVIRONMENT="production")
    def test_production_without_key_is_refused(self):
        with self.assertRaises(vault.VaultError):
            vault.encrypt(DATA, "esd/x")
        self.assertEqual([item.id for item in check_file_keys(None)], ["esd.E001"])

    @override_settings(ESD_FILE_KEYS={}, ESD_FILE_ACTIVE_KEY_ID="")
    def test_other_environments_derive_a_key(self):
        self.assertEqual(vault.decrypt(vault.encrypt(DATA, "esd/x"), "esd/x"), DATA)
        self.assertEqual([item.id for item in check_file_keys(None)], ["esd.W001"])

    def test_bad_configuration_is_an_error_without_the_key_text(self):
        for keys, active in (
            ({"a": "not-base64"}, "a"),
            ({"a": base64.b64encode(b"x").decode()}, "a"),
            ({"a": KEY_A}, "z"),
        ):
            with self.subTest(active=active), override_settings(ESD_FILE_KEYS=keys, ESD_FILE_ACTIVE_KEY_ID=active):
                errors = check_file_keys(None)
                self.assertEqual([item.id for item in errors], ["esd.E001"])
                self.assertNotIn(keys["a"], errors[0].msg)

    @override_settings(
        ESD_FILE_KEYS={"a": KEY_A}, ESD_FILE_ACTIVE_KEY_ID="a", MANAGEMENT_COMMAND_ENVIRONMENT="production"
    )
    def test_production_with_key_passes(self):
        self.assertEqual(check_file_keys(None), [])
