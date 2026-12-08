"""Sahib 2026-12-02: «sorğu keçirilibsə onun nəticələrini görmək icazəsi olan hər kəs görə bilsin».

* «Sorğu nəticələri» bölməsində BİTMİŞ ümumi sorğuların siyahısı — nəticəyə baxmaq icazəsi olan hər kəsə
  (məs. kafedra müdiri — «Sorğu qurucusu»na girişi yoxdur); davam edən sorğu siyahıda yoxdur.
* ``?er_survey=<id>`` — bitmiş sorğunun yalnız-oxu nəticəsi (qurucunun «Nəticələr» tab-ı ilə eyni qaydalar);
  bitməmiş sorğu idarəçi olmayana qıfıllı qalır; icazəsiz istifadəçi heç nə görmür.
"""

from __future__ import annotations

from django.test import TestCase

from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_results import finished_general_surveys
from core.rls import bypass_rls

from .builder_world import make_survey
from .factories import client_for
from .results_world import build_results_world
from .test_survey_live_results_2026_12_02 import seed

PROFILE = "/accounts/profile/"
SECTION = PROFILE + "?section=evaluation-results"
LIST = "data-svr-finished-surveys"
VIEW = "data-svr-survey-result"
LOCKED = "data-svb-results-locked"


class FinishedSurveyResultsTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_results_world("svrfin")
        cls.done = make_survey(cls.w, title="Bitmiş sistem sorğusu", anonymous=False, k=3)
        cls.running = make_survey(cls.w, title="Davam edən sorğu", anonymous=False, k=3)
        seed(cls.done, 3)
        seed(cls.running, 3)
        with bypass_rls():
            builder.close(cls.done)
            # Sahib 2026-12-05: nəticəni yaradan + RİM rəhbəri + ayarlarda seçilənlər görür — kafedra seçilib.
            for survey in (cls.done, cls.running):
                survey.results_viewers = {"units": [str(cls.w["chair_a"].pk)]}
                survey.save(update_fields=["results_viewers"])

    def _get(self, user, url):
        return client_for(self.w["org"], user).get(url)

    def test_service_lists_only_finished(self):
        with bypass_rls():
            self.assertEqual([s.pk for s in finished_general_surveys(self.w["org"])], [self.done.pk])

    def test_chair_head_of_granted_unit_sees_finished_list_and_results(self):
        chair = self.w["chair_head"]
        page = self._get(chair, SECTION)
        self.assertContains(page, LIST)
        self.assertContains(page, "Bitmiş sistem sorğusu")
        self.assertNotContains(page, "Davam edən sorğu")
        result = self._get(chair, SECTION + f"&er_survey={self.done.pk}")
        self.assertContains(result, VIEW)
        self.assertContains(result, "svb-bars__row")
        self.assertNotContains(result, LOCKED)
        # Şəxsli sorğunun respondent siyahısı yalnız yaradan / RİM rəhbərinə.
        self.assertNotContains(result, "svb-resp-title")

    def test_running_survey_open_for_granted_unit_member(self):
        """Sahib 2026-12-08: ayarlarda icazə verilən vahidin üzvü davam edən sorğunun aqreqatını da görür (əvvəl
        2026-12-02 qaydası ilə kilidli idi); icazəsiz idarəçi üçün kilid — ``test_survey_results_viewers``."""
        result = self._get(self.w["chair_head"], SECTION + f"&er_survey={self.running.pk}")
        self.assertContains(result, VIEW)
        self.assertNotContains(result, LOCKED)
        self.assertContains(result, "svb-bars__row")

    def test_without_results_permission_nothing(self):
        result = self._get(self.w["teacher_a"], SECTION + f"&er_survey={self.done.pk}")
        self.assertNotContains(result, VIEW)
        self.assertNotContains(result, "Bitmiş sistem sorğusu")
