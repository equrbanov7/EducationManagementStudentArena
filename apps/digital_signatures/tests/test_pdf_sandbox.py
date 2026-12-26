"""Yad PDF-in ayrıca prosesdə emalı: vaxt, yaddaş, eyni vaxtda işləyənlərin sayı, sirrin sızmaması."""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from django.db import connection
from django.test import SimpleTestCase

from apps.digital_signatures.public import PersonalSignatureError, Verdict, inspect_pdf
from apps.digital_signatures.services import pdf_sandbox
from apps.digital_signatures.services.pdf_sandbox import Pool, SandboxBusy, SandboxRejected

from .test_personal_signing import SigningCase
from .world import endless_pdf, make_pdf

RUN_PERSONAL = "apps.digital_signatures.services.personal_pdf.pdf_sandbox.run"
RUN_INSPECTION = "apps.digital_signatures.services.inspection.run"
FACTS = {"op": "facts"}


class _IsolatedSlots(SimpleTestCase):
    """Başqa test prosesləri ilə yer bölüşməsin."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        patcher = patch.object(pdf_sandbox, "_lock_folder", return_value=self.folder)
        patcher.start()
        self.addCleanup(patcher.stop)


class SandboxTest(_IsolatedSlots):
    def test_a_normal_file(self):
        self.assertEqual(pdf_sandbox.run(FACTS, make_pdf()), ({"signatures": []}, b""))

    def test_endless_files_are_killed_on_time(self):
        for data in (endless_pdf(50_000_000), endless_pdf(30_000_000, b"[1 0 0]", b"\0" * 30_000_000)):
            self.assertLess(len(data), 64 * 1024)
            started = time.monotonic()
            with self.assertRaises(SandboxRejected):
                pdf_sandbox.run(FACTS, data)
            self.assertLess(time.monotonic() - started, pdf_sandbox.WORK_SECONDS + pdf_sandbox.STARTUP_SECONDS)

    def test_the_process_is_gone_after_a_timeout(self):
        started = []
        real = pdf_sandbox._start

        def remember(pool):
            started.append(real(pool))
            return started[-1]

        with patch.object(pdf_sandbox, "_start", remember), patch.object(pdf_sandbox, "WORK_SECONDS", 0.3):
            with self.assertRaises(SandboxRejected):
                pdf_sandbox.run(FACTS, endless_pdf(50_000_000))
        self.assertIsNotNone(started[0].returncode)
        with self.assertRaises(ProcessLookupError):
            os.kill(started[0].pid, 0)

    def test_a_large_file_passes_through_the_pipes(self):
        import fitz

        with fitz.open(stream=make_pdf(), filetype="pdf") as document:
            document.embfile_add("qosma", os.urandom(8 * 1024 * 1024))
            data = document.tobytes()
        self.assertGreater(len(data), 8 * 1024 * 1024)
        facts, _body = pdf_sandbox.run(FACTS, data)
        self.assertEqual(facts, {"signatures": []})

    def test_the_child_gets_no_secrets(self):
        with patch.object(subprocess, "Popen", side_effect=OSError) as popen:
            with self.assertLogs("digital_signatures", "ERROR"), self.assertRaises(SandboxBusy):
                pdf_sandbox.run(FACTS, make_pdf())
        self.assertEqual(popen.call_args.kwargs["env"], {"LC_ALL": "C.UTF-8"})
        self.assertIn("-I", popen.call_args.args[0])

    def test_the_child_does_not_load_django(self):
        code = (
            "import sys; sys.path.append(sys.argv[1]);"
            "from apps.digital_signatures.pdf_worker import facts, signing, run;"
            "print('django' in sys.modules)"
        )
        root = str(Path(pdf_sandbox._SCRIPT).parents[3])
        answer = subprocess.run([sys.executable, "-I", "-c", code, root], capture_output=True, text=True, check=True)
        self.assertEqual(answer.stdout.strip(), "False")

    def test_a_broken_start_is_not_blamed_on_the_file(self):
        with patch.object(pdf_sandbox, "_SCRIPT", "/yoxdur.py"):
            with self.assertLogs("digital_signatures", "ERROR"), self.assertRaises(SandboxBusy):
                pdf_sandbox.run(FACTS, make_pdf())

    @unittest.skipUnless(sys.platform.startswith("linux"), "yaddaş limiti yalnız Linux-da işləyir")
    def test_memory_is_limited(self):
        script = self.folder / "acgoz.py"
        script.write_text(
            "import sys; sys.path.append(sys.argv[3]);"
            "from apps.digital_signatures.pdf_worker import run; run._restrict(int(sys.argv[1]), 3)\n"
            "try:\n    bytearray(400 * 1024 * 1024)\nexcept MemoryError:\n    print('limit')\n"
        )
        root = str(Path(pdf_sandbox._SCRIPT).parents[3])
        answer = subprocess.run(
            [sys.executable, "-I", str(script), "192", "3", root], capture_output=True, text=True, check=False
        )
        self.assertEqual(answer.stdout.strip(), "limit", answer.stderr)


class SlotTest(_IsolatedSlots):
    def test_no_more_than_the_allowed_number_run_together(self):
        """On paralel fayl: ən çox iki proses birlikdə işləyir, qalanları «sonra yoxlayın» alır."""
        lock, running, peak, answers = threading.Lock(), [0], [0], []
        real_start, real_stop = pdf_sandbox._start, pdf_sandbox._stop

        def start(pool):
            with lock:
                running[0] += 1
                peak[0] = max(peak[0], running[0])
            return real_start(pool)

        def stop(process):
            real_stop(process)
            with lock:
                running[0] -= 1

        def attempt():
            try:
                pdf_sandbox.run(FACTS, endless_pdf(50_000_000), pool=Pool.PUBLIC)
            except (SandboxBusy, SandboxRejected) as exc:
                answers.append(type(exc))

        with patch.object(pdf_sandbox, "_start", start), patch.object(pdf_sandbox, "_stop", stop):
            threads = [threading.Thread(target=attempt) for _ in range(10)]
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join()
        self.assertEqual(peak[0], Pool.PUBLIC.value.slots)
        self.assertEqual((answers.count(SandboxRejected), answers.count(SandboxBusy)), (2, 8))
        # Yerlər boşalıb.
        pdf_sandbox.run(FACTS, make_pdf(), pool=Pool.PUBLIC)

    def test_public_files_do_not_take_the_staff_places(self):
        with pdf_sandbox._slot(Pool.PUBLIC), pdf_sandbox._slot(Pool.PUBLIC):
            with self.assertRaises(SandboxBusy):
                pdf_sandbox.run(FACTS, make_pdf(), pool=Pool.PUBLIC)
            self.assertEqual(pdf_sandbox.run(FACTS, make_pdf())[0], {"signatures": []})
            self.assertEqual(inspect_pdf(make_pdf(), organization=None, pool=Pool.PUBLIC).verdict, Verdict.BUSY)


class SigningPathTest(SigningCase):
    def assertRefused(self, expected, call, *args, **kwargs):
        with self.assertRaises(PersonalSignatureError) as caught:
            call(*args, **kwargs)
        self.assertEqual(caught.exception.code, expected)

    def test_hostile_file_in_prepare(self):
        started = time.monotonic()
        self.assertRefused("field.file", self.prepare, endless_pdf(50_000_000))
        self.assertLess(time.monotonic() - started, 15)

    def test_no_free_place_is_not_an_unreadable_file(self):
        with patch(RUN_INSPECTION, side_effect=SandboxBusy):
            self.assertRefused("limit.busy", self.prepare)
        with patch(RUN_PERSONAL, side_effect=SandboxBusy):
            self.assertRefused("limit.busy", self.prepare)
        self.assertTrue(connection.is_usable())
