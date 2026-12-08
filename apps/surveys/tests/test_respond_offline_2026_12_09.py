"""Sorğu forması internet kəsiləndə (sahib 2026-12-09): cavabların cihazdakı nüsxəsi, oflayn göndəriş mətni.

Davranış jsdom-da yoxlanılır (``tests/js/survey_respond_offline.test.js``); burada server tərəfi: açar hər iki
növdə render olunur, anonim sorğu qaralama ünvanı almır, «Təşəkkür» səhifəsi eyni açarla nüsxəni silir.
"""

from __future__ import annotations

from django.test import TestCase
from django.urls import reverse
from django.utils import translation

from .builder_world import make_survey
from .factories import build_world, client_for


class RespondOfflineTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svroff", students=2)

    def setUp(self):
        self.student = self.w["students"][0]
        self.client = client_for(self.w["org"], self.student)

    def _key(self, survey):
        return f'data-storage-key="ems-survey-{survey.pk}-{self.student.pk}"'

    def test_named_and_anonymous_forms_carry_the_device_copy_key_and_offline_texts(self):
        for anonymous in (True, False):
            survey = make_survey(self.w, anonymous=anonymous)
            response = self.client.get(reverse("surveys:take", args=[survey.pk]))
            self.assertEqual(response.status_code, 200)
            self.assertContains(response, self._key(survey))
            self.assertContains(response, "data-svr-offline")
            self.assertContains(response, "data-label-offline=")
            self.assertContains(response, "respond.js?v=20261209-offline")
            # Anonim sorğu serverə qaralama yazmır — ünvan boşdur.
            self.assertContains(response, 'data-draft-url=""' if anonymous else 'data-draft-url="/')

    def test_thanks_page_clears_the_same_key(self):
        survey = make_survey(self.w)
        response = self.client.get(reverse("surveys:survey_thanks", args=[survey.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, f'data-svr-done="ems-survey-{survey.pk}-{self.student.pk}"')
        self.assertContains(response, "surveys/js/respond_done.js")

    def test_offline_submit_text_is_translated(self):
        survey = make_survey(self.w)
        with translation.override("en"):
            response = self.client.get(reverse("surveys:take", args=[survey.pk]), HTTP_ACCEPT_LANGUAGE="en")
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "No internet connection — the answers were not sent.")
