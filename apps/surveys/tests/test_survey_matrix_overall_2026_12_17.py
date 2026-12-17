"""Sahib 2026-12-17 — «faiz düz göstərmir, 42% 10309 yazıbdı»: cədvəl sualının ümumi zolağı bütün meyarların
QİYMƏTLƏRİNİ birləşdirir (bir nəfər hər meyara bal verir), «N cavab» isə nəfərdir. İndi zolaqdakı say «N qiymət»
kimi yazılır, altında «Bütün meyarlar üzrə cəmi … qiymət · M meyar», faizin məxrəci — verilən qiymətlər
(«İstifadə etmirəm» daxil deyil, meyar cədvəli ilə eyni). XLSX-də də eyni. Bölgü ipucu: «faiz və dəqiq say».
"""

from __future__ import annotations

from pathlib import Path

from django.template.loader import render_to_string

from apps.surveys.constants import QuestionKind
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_breakdown import SurveyFilters
from apps.surveys.services.survey_results import question_results
from apps.surveys.views.survey_xlsx import build_tables
from core.rls import bypass_rls

from .builder_world import make_survey
from .test_satisfaction_survey_2026_12_03 import add_matrix_rows
from .test_survey_interim_report_2026_12_06 import InterimWorld
from .test_survey_report_matrix_pct_2026_12_14 import seed

QUESTION = "Xidmətləri qiymətləndirin"
HINT = Path(__file__).resolve().parents[1] / "templates" / "surveys" / "builder" / "_breakdown_filters.html"


class MatrixOverallBarTest(InterimWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.survey = make_survey(
            cls.w, title="Ümumi zolaq", kinds=((QuestionKind.MATRIX, QUESTION),), k=3, publish=False
        )
        add_matrix_rows(cls.survey)
        with bypass_rls():
            builder.publish(cls.survey)
        seed(cls.survey, 6, program=cls.p1, year=2, group=cls.w["group"], scores=(5, 4))
        seed(cls.survey, 4, program=cls.p2, year=3, group=cls.g3, scores=(2, 2))
        seed(cls.survey, 1, kind="staff", scores=(1, 1))

    def card(self, **kwargs):
        with bypass_rls():
            results = question_results(self.survey, **kwargs)
        return results, next(c for c in results["questions"] if c["kind"] == QuestionKind.MATRIX)

    def test_exact_card_has_rating_total_and_criteria(self):
        _results, card = self.card(exact=True)
        # 11 nəfər × 2 meyar = 22 qiymət; 3-cü meyar yalnız «İstifadə etmirəm» — sayılmır
        self.assertEqual(card["answered"], 11)
        self.assertEqual(card["matrix_total"], 22)
        self.assertEqual(card["matrix_criteria"], 2)
        buckets = {bucket["score"]: bucket for bucket in card["buckets"]}
        self.assertEqual(buckets[5]["count"], 6)
        self.assertEqual(buckets[5]["pct"], round(100 * 6 / 22))
        self.assertEqual(sum(bucket["count"] for bucket in card["buckets"]), card["matrix_total"])
        # meyar cədvəli: faiz balla cavablardan, «İstifadə etmirəm» ayrıca
        third = card["matrix"][2]
        self.assertEqual(third["scored"], 0)
        self.assertEqual(third["na"], 11)

    def test_rendered_bar_says_ratings_not_people(self):
        results, _card = self.card(exact=True)
        html = render_to_string("surveys/builder/_result_cards.html", {"results": results})
        self.assertIn("11 cavab", html)
        self.assertIn("6 qiymət", html)
        self.assertIn("Bütün meyarlar üzrə cəmi 22 qiymət · 2 meyar", html)
        self.assertIn("«İstifadə etmirəm» faizə daxil deyil.", html)
        self.assertIn("svb-bars--matrix", html)

    def test_rounded_card_hides_exact_total(self):
        results, card = self.card()
        self.assertIsNone(card["matrix_total"])
        html = render_to_string("surveys/builder/_result_cards.html", {"results": results})
        self.assertIn("Faiz bütün meyarlar üzrə verilən qiymətlərdən hesablanır · 2 meyar", html)
        self.assertNotIn("qiymət)", html)

    def test_xlsx_summary_labels_pooled_rows(self):
        with bypass_rls():
            tables = build_tables(self.survey, SurveyFilters(), "summary", exact=True)
        table = next(t for t in tables if t["title"] == "Nəticələr")
        rows = {row[1]: row for row in table["rows"] if row[0] == QUESTION}
        self.assertIn("Bütün meyarlar — 5", rows)
        self.assertEqual(rows["Bütün meyarlar — 5"][3], 6)
        total = rows["Bütün meyarlar üzrə cəmi qiymət (2 meyar)"]
        self.assertEqual(total[3], 22)
        self.assertEqual(total[-1], 11)  # «Cavab sayı» — nəfər

    def test_breakdown_hint_wording(self):
        source = HINT.read_text(encoding="utf-8")
        self.assertIn("faiz və dəqiq say.", source)
        self.assertNotIn("(RİM rəhbərinə) dəqiq say", source)
