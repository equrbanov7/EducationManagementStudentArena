"""scripts/ops/esd_health_check.py — sağlam vəziyyət və hər problem növü (itmiş açar, pozulmuş fayl, dəyişmiş tarixçə)."""

from __future__ import annotations

import base64
import contextlib
import datetime as dt
import io
import tempfile
from pathlib import Path
from unittest import mock

from django.db import connection
from django.utils import timezone

from apps.digital_signatures.tests.world import make_centre
from apps.esd import tasks
from apps.esd.models import DocumentVersion
from apps.esd.tests.factories import EsdTestCase
from scripts.ops import esd_health_check


def run(*args) -> tuple[int, str]:
    out = io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
        code = esd_health_check.main(list(args))
    return code, out.getvalue()


class HealthCheckTest(EsdTestCase):
    def setUp(self):
        super().setUp()
        self.document = self.draft()
        make_centre(self.org)
        with mock.patch.object(tasks.timezone, "localdate", return_value=timezone.localdate() + dt.timedelta(days=1)):
            tasks.store_daily_digest()

    def check(self, *args):
        return run("--organization", self.org.slug, *args)

    def test_healthy_state_and_sealed_sample(self):
        with tempfile.TemporaryDirectory() as folder:
            target = Path(folder) / "numune.pdf"
            code, text = self.check("--sample-out", str(target))
            self.assertEqual(code, 0, text)
            self.assertTrue(target.read_bytes().startswith(b"%PDF"))
            self.assertEqual(self.check("--sample-out", str(target))[0], 1)  # üstünə yazmır
        self.assertNotIn("PROBLEM", text)
        self.assertNotIn(self.document.subject, text)
        self.assertIn("Günlük həşlər: 1 yoxlandı — OK", text)

    def test_wrong_master_keys_are_reported(self):
        other = base64.b64encode(b"x" * 32).decode()
        with self.settings(
            ESD_FILE_KEYS={"k9": other},
            ESD_FILE_ACTIVE_KEY_ID="k9",
            ESD_CA_KEYS=f"k9:{other}",
            ESD_CA_ACTIVE_KEY_ID="k9",
        ):
            code, text = self.check()
        self.assertEqual(code, 1)
        self.assertIn("Şifrli fayllar: 1 yoxlandı — PROBLEM", text)
        self.assertIn("Mərkəzin və möhürün açarları: 2 yoxlandı — PROBLEM", text)
        self.assertNotIn(other, text)

    def test_missing_file_is_reported(self):
        from django.core.files.storage import default_storage

        default_storage.delete(DocumentVersion.objects.get(document=self.document).storage_name)
        code, text = self.check("--limit", "5")
        self.assertEqual((code, "missing or unreadable" in text), (1, True))

    def test_rewritten_digest_is_reported(self):
        with mock.patch("apps.esd.services.history._sha", return_value="0" * 64):
            code, text = self.check()
        self.assertEqual(code, 1)
        self.assertIn("günlük həş uyğun gəlmir", text)
        self.assertIn("Tarixçə zənciri: 1 yoxlandı — PROBLEM", text)

    def test_unknown_organization(self):
        self.assertEqual(run("--organization", "yoxdur")[0], 1)
        self.assertFalse(connection.needs_rollback)
