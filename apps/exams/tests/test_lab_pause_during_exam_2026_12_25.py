"""Kod imtahanı gedəndə laboratoriyada kod işlətmək dayanır (2026-12-25): işarəni imtahanın ÖZ sorğuları yazır."""

import json
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.exams.services import lab_runner

from . import test_coding_exam
from .test_coding_supervision_lock_2026_10_01 import PAYLOAD

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "lab-exam-pause"}}


@override_settings(CACHES=LOCMEM)
class LabPauseDuringExamTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        test_coding_exam.CodingExamSubmissionApiTests.setUp(self)

    def _autosave(self):
        with patch("apps.exams.views.student.coding.record_autosave"):
            return self.client.post(
                reverse("exams:coding_autosave", kwargs={"slug": self.exam.slug, "attempt_id": self.attempt.id}),
                data=json.dumps(PAYLOAD),
                content_type="application/json",
            )

    def test_opening_the_exam_page_pauses_the_lab(self):
        self.assertEqual(lab_runner.pause_reason(), "")
        page = self.client.get(reverse("exams:take_exam", args=[self.exam.slug, self.attempt.id]), follow=True)
        self.assertEqual(page.status_code, 200)
        self.assertTrue(lab_runner.pause_reason())

    def test_autosave_keeps_the_lab_paused_and_the_student_blocked(self):
        self.assertEqual(self._autosave().status_code, 200)
        self.assertTrue(lab_runner.exam_in_progress())
        cache.clear()
        with self.assertRaises(lab_runner.LabRunRefused) as refused:
            lab_runner.run_lab_code(user=self.attempt.user, language="python", code="print(1)", inputs=[""])
        self.assertEqual(refused.exception.code, "exam", "açıq imtahanı olan tələbə laboratoriyada kod işlədə bilməz")

    def test_trial_attempt_does_not_pause_everyone(self):
        type(self.attempt).objects.filter(pk=self.attempt.pk).update(is_trial=True)
        self._autosave()
        self.assertFalse(lab_runner.exam_in_progress())

    def test_broken_cache_does_not_break_the_exam(self):
        with patch.object(lab_runner.cache, "set", side_effect=RuntimeError("redis")):
            self.assertEqual(self._autosave().status_code, 200)
