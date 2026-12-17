"""İmtahan balı — ekranın 15 dəq pəncərə saatı SERVER saatıdır (QA 2026-12-18, sahib: «server bağladığı anda ekran
artıq bağlı olsun»). Render anı ms dəqiqliyi ilə (`data-server-now-ms`) verilir, qaralama ünvanının hər cavabı
``server_now_ms`` daşıyır (JS — ``exam_score_entry_clock.js`` — fərqi bununla dəqiqləşdirir)."""

from __future__ import annotations

import datetime
import json
import re
from unittest import mock

from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


def _now_ms() -> int:
    return int(timezone.now().timestamp() * 1000)


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=_LOCMEM)
class ExamScoreServerClockTest(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("esclk")

    def setUp(self):
        cache.clear()

    def _client(self, user):
        client = Client(REMOTE_ADDR="10.0.2.50")  # ekran yalnız daxili şəbəkədə
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def assertNow(self, value, before, after):
        self.assertIsInstance(value, int)
        self.assertGreaterEqual(value, before)
        self.assertLessEqual(value, after)

    def test_every_draft_reply_carries_server_time_in_ms(self):
        url = reverse("accounts:exam_score_draft")
        client = self._client(self.center)
        query = {"offering": str(self.offering.pk), "assessment": "midterm"}
        body = {**query, "payload": {"values": {}}}
        before = _now_ms()
        replies = [
            client.get(url, query),
            client.post(url, json.dumps(body), content_type="application/json"),
            client.get(url, query),
            client.delete(url + "?offering=%s&assessment=midterm" % self.offering.pk),
            client.get(url, {"offering": "x", "assessment": "midterm"}),  # rədd cavabı da saatı daşıyır
        ]
        after = _now_ms()
        self.assertEqual([r.status_code for r in replies], [200, 200, 200, 200, 404])
        for reply in replies:
            self.assertNow(reply.json()["server_now_ms"], before, after)

    def test_page_renders_server_time_in_ms_and_loads_the_clock(self):
        before = _now_ms()
        with mock.patch("django.utils.timezone.localdate", return_value=datetime.date(2026, 11, 2)):
            html = (
                self._client(self.center)
                .get(
                    reverse("accounts:profile"), {"section": "exam-score-entry", "ese_offering": str(self.offering.pk)}
                )
                .content.decode()
            )
        after = _now_ms()
        match = re.search(r'data-server-now-ms="(\d+)"', html)
        self.assertIsNotNone(match, "kök server vaxtını ms ilə verir")
        self.assertNow(int(match.group(1)), before, after)
        self.assertIn("accounts/js/exam_score_entry_clock.js", html)
