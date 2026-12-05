"""Sahib 2026-12-05: imtahanda internet kəsiləndə «Bitir»/vaxt bitmə cavabları itirməsin — səhifə tərəfi.

Take-exam səhifəsi oflayn bitirmə panelini (#examOfflineFinish), onun xarici CSS/JS-ini
(``take_exam/offline_finish.{css,js}``) və panelin vəziyyət mətnlərini (skript datası) render edir;
banner mətni «yazmağa davam edin, səhifəni bağlamayın» deyir. Davranış (təkrar, kilid, rədd) ƏSL
skriptlərlə jsdom-da yoxlanılır: ``tests/js/take_exam_offline_finish.test.js``.
"""

import json
import re

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.exams.models import Exam, ExamAnswer, ExamAttempt, ExamQuestion
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import _make_people
from apps.exams.tests.test_views import _login_with_org
from apps.exams.views.student.script_data import take_exam_script_data

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
OFFLINE_KEYS = (
    "offlineFinishTitle",
    "offlineFinishTimeUpTitle",
    "offlineFinishSending",
    "offlineFinishWaiting",
    "offlineFinishWaitingServer",
    "offlineFinishRefusedTitle",
    "offlineFinishRefused",
)


@override_settings(CACHES=LOCMEM)
class TakeExamOfflineFinishPageTests(TestCase):
    def setUp(self):
        cache.clear()
        self.org, self.teacher, self.student = _make_people("offjs")
        self.exam = Exam.objects.create(
            author=self.teacher,
            organization=self.org,
            title="Offline finish",
            exam_type="written",
            is_active=True,
            is_public=False,
            total_duration_minutes=60,
        )
        self.exam.allowed_users.add(self.student)
        question = ExamQuestion.objects.create(exam=self.exam, order=1, text="Bir", points=1)
        self.attempt = ExamAttempt.objects.create(
            user=self.student, exam=self.exam, status="in_progress", attempt_number=1
        )
        ExamAnswer.objects.create(attempt=self.attempt, question=question)
        _login_with_org(self.client, self.student, self.org)
        self.url = reverse("exams:take_exam", args=[self.exam.slug, self.attempt.id])

    def _html(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def test_page_renders_offline_panel_and_assets(self):
        html = self._html()
        self.assertIn('id="examOfflineFinish"', html)
        for hook in ("data-offline-finish-title", "data-offline-finish-state", "data-offline-finish-retry"):
            self.assertIn(hook, html)
        self.assertIn("data-offline-finish-ok", html)
        self.assertIn("take_exam/offline_finish.js", html)
        self.assertIn("take_exam/offline_finish.css", html)
        # Panel ilkin halda gizlidir və inline stil/skript yoxdur (CSP).
        panel = re.search(r'<div class="exam-offline-finish"[^>]*>', html).group(0)
        self.assertIn("hidden", panel)
        self.assertNotIn("style=", panel)
        # offline_finish.js draft_send.js-dən SONRA, entry.js-dən ƏVVƏL yüklənir.
        order = [html.index(f"take_exam/{name}") for name in ("draft_send.js", "offline_finish.js", "entry.js")]
        self.assertEqual(order, sorted(order))

    def test_script_data_carries_offline_texts(self):
        html = self._html()
        payload = re.search(r'<script id="take-exam-script-data" type="application/json">(.*?)</script>', html, re.S)
        data = json.loads(payload.group(1))
        for key in OFFLINE_KEYS:
            self.assertTrue(data["i18n"].get(key), key)
        self.assertIn("%(seconds)s", data["i18n"]["offlineFinishWaiting"])

    def test_offline_banner_tells_student_to_keep_writing_and_not_refresh(self):
        i18n = take_exam_script_data(600)["i18n"]
        self.assertIn("Yazmağa davam edin", i18n["autosaveOffline"])
        self.assertIn("yeniləməyin", i18n["autosaveOffline"])
        self.assertIn("serverə yazıldı", i18n["autosaveRecovered"])
