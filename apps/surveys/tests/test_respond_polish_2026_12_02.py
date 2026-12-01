"""Sorğu cavab forması (sahib 2026-12-02): «Doldur» yeni tabda, neytral standart NPS ucları, yeni dizayn.

* Kabinet «Sorğular» bölməsində «Doldur» formanı YENİ TABDA açır (`target="_blank" rel="noopener"`) və
  qayıdanda bölməni yeniləyən xarici skript (`surveys/js/inbox.js`) panelin içində yüklənir.
* NPS sualının xüsusi ucları yoxdursa «Ən aşağı / Ən yüksək» göstərilir (köhnə «Heç ehtimal etmirəm /
  Mütləq» tövsiyə sualına uyğun idi); xüsusi uclar olduğu kimi qalır, saxlanmış seçimlərə toxunulmur.
"""

from __future__ import annotations

from django.test import TestCase
from django.urls import reverse
from django.utils import translation

from apps.surveys.constants import QuestionKind
from apps.surveys.models import SurveyQuestion
from core.rls import bypass_rls

from .builder_world import make_survey, questions_of
from .factories import build_world, client_for

PROFILE = "/accounts/profile/"


class InboxFillNewTabTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svnt", students=1)

    def test_fill_button_opens_form_in_new_tab(self):
        survey = make_survey(self.w, mandatory=False)
        client = client_for(self.w["org"], self.w["students"][0])
        with translation.override("az"):
            html = client.get(PROFILE + "?section=surveys-inbox").content.decode()
        url = reverse("surveys:take", args=[survey.pk])
        self.assertIn(f'href="{url}" target="_blank" rel="noopener" data-svi-fill', html)
        self.assertIn("(yeni tabda açılır)", html)
        self.assertIn("surveys/js/inbox.js", html)


class RespondPolishTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svpl", students=1)

    def setUp(self):
        self.client = client_for(self.w["org"], self.w["students"][0])

    def _page(self, survey):
        with translation.override("az"):
            response = self.client.get(reverse("surveys:take", args=[survey.pk]))
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def test_default_nps_anchors_are_neutral(self):
        html = self._page(make_survey(self.w))
        self.assertIn("<b>0</b> · Ən aşağı", html)
        self.assertIn("Ən yüksək · <b>10</b>", html)
        self.assertNotIn("Heç ehtimal etmirəm", html)
        self.assertNotIn("Mütləq", html)

    def test_custom_nps_anchors_are_kept(self):
        survey = make_survey(self.w)
        nps = next(q for q in questions_of(survey) if q.kind == QuestionKind.NPS)
        with bypass_rls():
            SurveyQuestion.objects.filter(pk=nps.pk).update(options={"anchors": ["Çox zəif", "Əla"]})
        html = self._page(survey)
        self.assertIn("<b>0</b> · Çox zəif", html)
        self.assertIn("Əla · <b>10</b>", html)
        self.assertNotIn("Ən aşağı", html)

    def test_header_chips_progress_and_external_assets(self):
        html = self._page(make_survey(self.w, mandatory=False))
        self.assertIn("svf-hero", html)
        self.assertIn("Anonim sorğu", html)
        self.assertIn("Könüllü", html)
        self.assertIn("Sual sayı: 7", html)
        self.assertIn("data-svr-progress-bar", html)
        self.assertIn("data-svr-status", html)
        self.assertIn("surveys/css/respond_form.css", html)
        self.assertIn("surveys/css/respond_controls.css", html)
        self.assertNotIn('style="', html)
        self.assertNotIn("<script>", html)
