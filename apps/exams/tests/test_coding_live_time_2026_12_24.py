"""Proqramlaşdırma imtahanında əlavə vaxt səhifə yenilənmədən görünür (sahib 2026-12-24)."""

import json
from datetime import timedelta
from unittest.mock import patch

from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from .test_coding_exam import CodingExamSubmissionApiTests
from .test_coding_supervision_lock_2026_10_01 import PAYLOAD


class CodingLiveTimeTests(TestCase):
    def setUp(self):
        CodingExamSubmissionApiTests.setUp(self)
        self.exam.total_duration_minutes = 60
        self.exam.save(update_fields=["total_duration_minutes"])
        self.attempt.started_at = timezone.now() - timedelta(minutes=10)
        self.attempt.extra_time_seconds = 600
        self.attempt.save(update_fields=["started_at", "extra_time_seconds"])

    def _assert_time(self, body):
        self.assertEqual(body["extra_time_seconds"], 600)
        self.assertAlmostEqual(body["remaining_seconds"], 3600, delta=20)

    def _post(self, name):
        return self.client.post(
            reverse(f"exams:{name}", kwargs={"slug": self.exam.slug, "attempt_id": self.attempt.id}),
            data=json.dumps(PAYLOAD),
            content_type="application/json",
        ).json()

    @patch("apps.exams.views.student.coding.record_autosave")
    def test_saving_answers_with_the_remaining_time(self, _record):
        self._assert_time(self._post("coding_autosave"))

    def test_running_answers_with_the_remaining_time(self):
        result = dict.fromkeys(("output", "error"), "") | {
            "status": "passed",
            "test_results": [],
            "score": 0,
            "execution_time_ms": 1,
            "memory_usage_kb": 1,
        }
        with patch("apps.exams.views.student.coding.run_visible_code", return_value=result):
            self._assert_time(self._post("coding_run"))

    def test_status_answers_with_time_only_when_asked_with_and_without_supervision(self):
        url = reverse("exams:supervision_status_api", args=[self.attempt.id])
        for enabled in (True, False):
            with override_settings(EXAM_SUPERVISION_ENABLED=enabled):
                self._assert_time(self.client.get(url, {"time": "1"}).json())
                self.assertNotIn("remaining_seconds", self.client.get(url).json())

    def test_page_knows_where_to_ask(self):
        html = self.client.get(
            reverse("exams:take_exam", args=[self.exam.slug, self.attempt.id]), follow=True
        ).content.decode()
        config = json.loads(html.split('id="coding-exam-config" type="application/json">')[1].split("</script>")[0])
        self.assertEqual(config["timeUrl"], reverse("exams:supervision_status_api", args=[self.attempt.id]) + "?time=1")
        self.assertIn("%(minutes)s", config["i18n"]["timeExtended"])
