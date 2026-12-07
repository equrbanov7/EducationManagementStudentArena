"""Sahib 2026-12-08: «Ayarlar» tab-ının ən yuxarısında sorğunun respondent linki + «Kopyala».

Yoxlanılır: link tam (absolyut) URL-dir və ``surveys:take``-ə gedir; «Kopyala» düyməsinin data-hook-u və
builder_link.js yüklənir; qeyd vəziyyətə görədir (qaralama / bağlı / açıq); blok formadan əvvəldir; ayarlara
çıxışı olmayan idarəçi və seçilmiş (yalnız nəticə görən) baxıcı linki görmür.
"""

from __future__ import annotations

from django.conf import settings
from django.test import TestCase
from django.urls import reverse

from apps.surveys.services import survey_builder as builder
from core.rls import bypass_rls

from .builder_world import make_survey, manager
from .factories import build_world, client_for

BUILDER = "/accounts/profile/?section=surveys-builder"
DRAFT_NOTE = "Sorğu dərc olunana qədər link açılmayacaq."
CLOSED_NOTE = "Sorğu bağlıdır — linklə yeni cavab qəbul olunmur."


class SurveyShareLinkTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svlink", students=2)
        with bypass_rls():
            cls.creator = manager(cls.w)
            cls.outsider = manager(cls.w, "qch_out")

    def _settings_page(self, survey, user=None):
        client = client_for(self.w["org"], user or self.creator)
        client.cookies[settings.LANGUAGE_COOKIE_NAME] = "az"
        response = client.get(BUILDER + f"&survey={survey.pk}&tab=settings&status=all")
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def _absolute_take_url(self, survey):
        return "http://testserver" + reverse("surveys:take", args=[survey.pk])

    def test_draft_settings_tab_shows_absolute_link_copy_button_and_note(self):
        survey = make_survey(self.w, publish=False)
        page = self._settings_page(survey)
        url = self._absolute_take_url(survey)
        self.assertIn("data-svb-share", page)
        self.assertIn(f'value="{url}"', page)
        self.assertIn("data-svb-share-url", page)
        self.assertIn("data-svb-share-copy", page)
        self.assertIn('data-copied="Kopyalandı"', page)
        self.assertIn("surveys/js/builder_link.js", page)
        self.assertIn(DRAFT_NOTE, page)
        # Blok «Ayarlar» formasından ƏVVƏL gəlir (görünürdə ən yuxarıda) və forma xaricindədir.
        self.assertLess(page.index("data-svb-share"), page.index("data-svb-settings"))
        # «Dublikat» (fa-copy) ilə qarışmasın — link ikonu.
        block = page[page.index("data-svb-share") : page.index("data-svb-settings")]
        self.assertIn("fa-link", block)
        self.assertNotIn("fa-copy", block)

    def test_published_survey_has_no_draft_note(self):
        survey = make_survey(self.w)
        page = self._settings_page(survey)
        self.assertIn(f'value="{self._absolute_take_url(survey)}"', page)
        self.assertNotIn(DRAFT_NOTE, page)
        self.assertNotIn(CLOSED_NOTE, page)

    def test_closed_survey_shows_closed_note(self):
        survey = make_survey(self.w)
        with bypass_rls():
            builder.close(survey)
        page = self._settings_page(survey)
        self.assertIn(self._absolute_take_url(survey), page)
        self.assertIn(CLOSED_NOTE, page)

    def test_manager_without_access_does_not_see_the_link(self):
        survey = make_survey(self.w, publish=False)
        client = client_for(self.w["org"], self.outsider)
        page = client.get(BUILDER + f"&survey={survey.pk}&tab=settings&status=all").content.decode()
        self.assertNotIn("data-svb-share", page)
        self.assertNotIn(reverse("surveys:take", args=[survey.pk]), page)

    def test_results_only_viewer_does_not_see_the_link(self):
        survey = make_survey(self.w)
        with bypass_rls():
            survey.results_viewers = {"units": [], "users": [self.outsider.pk]}
            survey.save(update_fields=["results_viewers"])
        page = self._settings_page(survey, self.outsider)
        self.assertIn("svb-head__readonly", page)  # tab nəticəyə düşür
        self.assertNotIn("data-svb-share", page)
