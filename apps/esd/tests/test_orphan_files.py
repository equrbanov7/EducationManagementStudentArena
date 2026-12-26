"""İstinadsız faylların əmri: susmaya görə yalnız siyahı, silmə yalnız bir gündən köhnə və istinadsız fayla."""

import io
import os
import time
from unittest import mock

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.core.management import CommandError, call_command

from .factories import EsdTestCase


class OrphanFilesTest(EsdTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.draft()
        folder = f"esd/{self.org.pk}/{self.document.pk}"
        self.used = self.document.current_version.storage_name
        self.old, self.fresh = f"{folder}/{'a' * 48}.bin", f"{folder}/{'b' * 48}.bin"
        for name in (self.old, self.fresh):
            default_storage.save(name, ContentFile(b"x"))
        before = time.time() - 2 * 86400
        for name in (self.old, self.used):
            os.utime(default_storage.path(name), (before, before))

    def run_command(self, *args):
        output = io.StringIO()
        call_command("esd_orphan_files", *args, stdout=output)
        return output.getvalue()

    def test_lists_by_default_and_deletes_only_with_the_flag(self):
        listed = self.run_command()
        self.assertIn(self.old, listed)
        self.assertNotIn(self.fresh, listed)
        self.assertNotIn(self.used, listed)
        self.assertTrue(default_storage.exists(self.old))
        self.assertIn("silindi: 1", self.run_command("--delete"))
        self.assertEqual([default_storage.exists(n) for n in (self.old, self.fresh, self.used)], [False, True, True])

    def test_nothing_is_deleted_when_the_rows_are_hidden(self):
        with (
            mock.patch("apps.esd.services.orphans.DocumentVersion.objects") as versions,
            mock.patch("apps.esd.services.orphans.DocumentAttachment.objects") as attachments,
        ):
            for manager in (versions, attachments):
                manager.values_list.return_value = []
                manager.exists.return_value = False
            with self.assertRaises(CommandError):
                self.run_command("--delete")
        self.assertEqual([default_storage.exists(n) for n in (self.old, self.used)], [True, True])
