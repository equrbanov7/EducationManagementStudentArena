"""Sahib 2026-12-07 — sorğu nəticələri səhifəsi: «Filtrlər və bölgü» paneli yenidən, RİM üçün ekranda dəqiq say.

* Yeni filtr: «Tədris bölməsi» (``sv_lang``) — cavabın qrupunun dilinə görə süzür.
* Panel iki blokdadır (filtrlər / «Bölgü»), seçilmiş filtrlər nişan kimi görünür, «Sıfırla» keçidi var.
* İpucu mətnində çiy «<k» yoxdur (HTML teqi kimi oxunub mətni kəsirdi).
* RİM rəhbəri iştirakı dəqiq görür (≈ yoxdur) və tədris bölməsi / ixtisas × kurs üzrə iştirak əlavə olunur;
  yaradan (RİM deyil) əvvəlki kimi səbətlə görür.
"""

from __future__ import annotations

from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_breakdown import SurveyFilters, parse_filters
from apps.surveys.services.survey_results import question_results
from core.rls import bypass_rls

from .builder_world import make_survey
from .test_survey_breakdown_2026_12_03 import KINDS
from .test_survey_interim_report_2026_12_06 import InterimWorld, QuestionKindLikert, seed_group


class ResultsPanelTest(InterimWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.survey = make_survey(cls.w, title="Panel sorğusu", kinds=KINDS, k=3)
        seed_group(cls.survey, 6, program=cls.p1, year=2, group=cls.w["group"], likert=5)
        seed_group(cls.survey, 3, program=cls.p2, year=3, group=cls.g3, likert=2)
        with bypass_rls():
            builder.close(cls.survey)

    def test_language_filter(self):
        self.assertEqual(parse_filters({"sv_lang": "en"}).language, "en")
        self.assertEqual(parse_filters({"sv_lang": "xx"}).language, "")
        with bypass_rls():
            results = question_results(self.survey, filters=SurveyFilters(language="en"), exact=True)
        self.assertEqual(results["n"], 3)
        card = next(c for c in results["questions"] if c["kind"] == QuestionKindLikert)
        self.assertEqual(card["avg"], 2.0)

    def test_panel_layout_chips_and_reset(self):
        url = self.builder_results(self.survey) + "&sv_lang=en&sv_by=language"
        page = self.page(self.rim, url)
        self.assertContains(page, 'name="sv_lang"')
        self.assertContains(page, "data-svb-chips")
        self.assertContains(page, "İngilis bölməsi")
        self.assertContains(page, "data-svb-reset")
        self.assertNotContains(page, "«<k»")
        plain = self.page(self.rim, self.builder_results(self.survey))
        self.assertNotContains(plain, "data-svb-chips")
        self.assertNotContains(plain, "data-svb-reset")

    def test_rim_sees_exact_participation(self):
        rim = self.page(self.rim, self.builder_results(self.survey))
        self.assertContains(rim, 'data-svb-participation-by="language"')
        self.assertContains(rim, 'data-svb-participation-by="program_course"')
        self.assertNotContains(rim, "≈ ")
        creator = self.page(self.qc, self.builder_results(self.survey))
        self.assertNotContains(creator, 'data-svb-participation-by="language"')

    def test_selected_language_without_answers_keeps_its_label(self):
        page = self.page(self.rim, self.builder_results(self.survey) + "&sv_lang=ru")
        self.assertContains(page, '<option value="ru" selected>Rus bölməsi</option>', html=False)
        self.assertNotContains(page, "<strong>ru</strong>")
