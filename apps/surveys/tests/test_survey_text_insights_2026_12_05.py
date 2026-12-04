"""Sahib 2026-12-05: açıq sualların avtomatik təhlili — mövzular, ton bölgüsü, nümunələr, k-qoruması.

* Xidmət (``survey_text_insights``): Azərbaycan normallaşdırması (ASCII qatlanması, şəkilçi), sinonim
  mövzular, ton qaydaları («yaxşı deyil» → şikayət), «fikir bildirməyib», sıradan asılı olmamaq.
* Anonimlik: k-dan az mövzu / ton gizli, faizlər 5-ə yuvarlaq, saylar səbətlə; süzgəcdə tamamlayıcı
  fərq < k olan mövzu gizli; sitatlarda e-poçt / telefon / FIN örtülür.
* İnteqrasiya: ``question_results`` mətn kartına ``insights`` qoyur, «Nəticələr» tab-ında blok görünür;
  k-dan az cavablı sualda təhlil yoxdur.
"""

from __future__ import annotations

import random

from django.test import SimpleTestCase, TestCase

from apps.surveys.constants import QuestionKind
from apps.surveys.models import SurveySubmission, SurveySubmissionAnswer
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_results import question_results
from apps.surveys.services.survey_text_insights import (
    analyse_text,
    scrub,
    stem,
    text_insights,
    tones_of,
)
from apps.surveys.services.survey_text_lexicon import fold
from core.rls import bypass_rls

from .builder_world import make_survey, manager, questions_of
from .factories import build_world, client_for

INTERNET = [
    "İnternet çox zəifdir, wi-fi tez-tez kəsilir",
    "Wifi yoxdur korpusda",
    "Internet sürəti artırılsın",
    "WI-FI işləmir auditoriyalarda",
]
FOOD = [
    "Yeməkxanada yeməklər bahalıdır",
    "Yemekxana cox bahadir",
    "Bufet daha ucuz olsun",
]
TEACHERS = ["Müəllimlər əladır, təşəkkür edirəm", "Muellimler cox yaxsidir", "Müəllimlərdən razıyam"]
SILENT = ["Yoxdur", "Təklifim yoxdur", "heç nə", "-"]


def sample(per_theme=10, silent=4):
    rows = []
    for group in (INTERNET, FOOD, TEACHERS):
        rows += [group[index % len(group)] for index in range(per_theme)]
    rows += [SILENT[index % len(SILENT)] for index in range(silent)]
    return rows


def tones(text):
    return analyse_text(text).tones


class NormalisationTest(SimpleTestCase):
    def test_fold_and_stem_merge_spellings(self):
        self.assertEqual(fold("YEMƏKXANA"), "yemekxana")
        self.assertEqual(fold("İnternet"), "internet")
        self.assertEqual(stem("muellimlerin"), stem("muellim"))
        self.assertEqual(stem(fold("kitabxanada")), stem(fold("kitabxana")))

    def test_synonyms_share_one_theme_key(self):
        self.assertIn("c:internet", analyse_text("Wi-Fi zəifdir").anchors)
        self.assertIn("c:internet", analyse_text("internet yoxdur").anchors)
        self.assertIn("c:food", analyse_text("Yemekxanada novbe var").anchors)

    def test_silent_answers(self):
        for text in SILENT + ["Hər şey", "yox, heç nə"]:
            self.assertTrue(analyse_text(text).silent, text)
        self.assertFalse(analyse_text("Hər şey əladır").silent)
        self.assertFalse(analyse_text("Wifi yoxdur").silent)

    def test_tone_rules(self):
        self.assertEqual(tones("yaxşı deyil"), {"complaint"})
        self.assertEqual(tones("Wifi yoxdur"), {"complaint"})
        self.assertEqual(tones("isitmə işləmir"), {"complaint"})
        self.assertEqual(tones("kitabxana genişləndirilsin"), {"suggestion"})
        self.assertEqual(tones("daha çox seminar olmalıdır"), {"suggestion"})
        self.assertEqual(tones("Müəllimlər əladır"), {"praise"})
        self.assertEqual(tones("problem yoxdur"), set())
        self.assertEqual(tones_of(["razi", "qalmadim"]), {"complaint"})
        self.assertEqual(tones("internet zəifdir, gücləndirilsin"), {"complaint", "suggestion"})

    def test_scrub_masks_identifiers(self):
        quote = scrub("Mən Əli, mail ali@example.com, tel +994 50 123 45 67, FIN 5AB12CD, nömrə 202412345")
        for secret in ("ali@example.com", "123 45 67", "5AB12CD", "202412345"):
            self.assertNotIn(secret, quote)
        self.assertIn("•••", quote)
        self.assertTrue(scrub("söz " * 200).endswith("…"))

    def test_identifiers_never_become_chips_or_themes(self):
        doc = analyse_text("Əlaqə: ali@example.com, 050 123 45 67 — yeməkxana pisdir")
        self.assertNotIn("c:exams", doc.anchors)
        self.assertFalse({"t:ali", "t:com", "t:example"} & set(doc.terms))
        self.assertIn("c:food", doc.anchors)


class InsightsServiceTest(SimpleTestCase):
    def test_too_few_texts(self):
        self.assertIsNone(text_insights(["Wifi yoxdur"] * 5))
        self.assertIsNone(text_insights(["Wifi yoxdur"] * 8, k=10, anonymous=True))

    def test_themes_tones_and_quotes(self):
        data = text_insights(sample(), salt="s")
        labels = [theme["label"] for theme in data["themes"]]
        # «korpusda» / «auditoriyalarda» — internet cavablarının yarısında bina da konkret mövzudur
        # (sahib 2026-12-05: mövzular üst-üstə düşə bilər, hər biri öz payı ilə).
        self.assertEqual(len(labels), 4)
        self.assertEqual(set(labels), {"İnternet / Wi-Fi", "Yeməkxana / bufet", "Müəllimlər", "Auditoriya / bina"})
        by_label = {theme["label"]: theme for theme in data["themes"]}
        self.assertEqual(by_label["İnternet / Wi-Fi"]["tone"], "complaint")
        self.assertEqual(by_label["Müəllimlər"]["tone"], "praise")
        self.assertEqual(by_label["İnternet / Wi-Fi"]["pct_label"], "29")  # 10 / 34, şəxsli sorğu — dəqiq
        self.assertEqual(by_label["İnternet / Wi-Fi"]["count_label"], "10")
        for theme in data["themes"]:
            self.assertTrue(1 <= len(theme["quotes"]) <= 3)
            self.assertEqual(len(set(theme["quotes"])), len(theme["quotes"]))
        self.assertEqual(data["leaders"]["praise"], "Müəllimlər")
        self.assertIn(data["leaders"]["complaint"], {"İnternet / Wi-Fi", "Yeməkxana / bufet"})
        self.assertEqual(data["silent"]["count_label"], "4")
        self.assertEqual(max(theme["bar"] for theme in data["themes"]), 100)

    def test_order_independent(self):
        rows = sample()
        first = text_insights(rows, salt="s")
        random.Random(7).shuffle(rows)
        self.assertEqual(text_insights(rows, salt="s"), first)

    def test_anonymous_rounding_and_k(self):
        rows = sample(per_theme=10) + ["Kitabxana kiçikdir", "Kitabxana genişləndirilsin"]
        data = text_insights(rows, k=5, anonymous=True, salt="s")
        labels = [theme["label"] for theme in data["themes"]]
        self.assertNotIn("Kitabxana", labels)  # 2 < k
        for theme in data["themes"]:
            self.assertEqual(theme["pct"] % 5, 0)
            self.assertTrue(theme["count_label"].endswith("+") or theme["count_label"] == "<5")
        for tone in data["tones"]:
            self.assertTrue(tone["hidden"] or tone["pct"] % 5 == 0)

    def test_filtered_complement_hides_small_gap(self):
        rows = sample(per_theme=10)
        # Süzülməmiş dəstdə internet haqqında 2 cavab artıq: fərq 2 < k=5 → internet mövzusu gizli.
        baseline = rows + ["Wifi yoxdur", "internet zəifdir"]
        data = text_insights(rows, k=5, anonymous=True, baseline_texts=baseline, salt="s")
        labels = [theme["label"] for theme in data["themes"]]
        self.assertNotIn("İnternet / Wi-Fi", labels)
        self.assertIn("Müəllimlər", labels)  # fərq 0
        self.assertGreaterEqual(data["hidden_themes"], 1)
        # Fərq ≥ k olanda göstərilir.
        wide = rows + ["Wifi yoxdur"] * 6
        shown = text_insights(rows, k=5, anonymous=True, baseline_texts=wide, salt="s")
        self.assertIn("İnternet / Wi-Fi", [theme["label"] for theme in shown["themes"]])

    def test_scale(self):
        rows = sample(per_theme=1200, silent=400)
        data = text_insights(rows, k=5, anonymous=True, salt="s")
        self.assertEqual(len(data["themes"]), 4)

    def test_broad_word_does_not_swallow_concrete_topics(self):
        # Sahib 2026-12-05: «Dərslər / tədris» 70 % alıb siqaret, qayıb, bufet şikayətlərini gizlədirdi.
        rows = (
            ["Dərslər yaxşıdır amma korpusun qarşısında siqaret çəkirlər, qadağan olunsun"] * 3
            + ["Dərsdən sonra həyətdə siqaret tüstüsü çox narahat edir"] * 3
            + ["Dərsdə qayıb yazılır, probkada qalanda da qayıb olur — ədalətsizdir"] * 3
            + ["Dərsə 2 dəqiqə gecikəndə qayıb yazırlar, ədalətsizdir"] * 2
            + ["Dərslərdən sonra bufetdə yemək bahadır"] * 4
            + ["Dərslər maraqlıdır, təşəkkür edirəm"] * 5
        )
        data = text_insights(rows, salt="s")
        labels = [theme["label"] for theme in data["themes"]]
        self.assertIn("Siqaret çəkilməsi", labels)
        self.assertIn("Davamiyyət / qayıb", labels)
        self.assertIn("Yeməkxana / bufet", labels)
        self.assertFalse([label for label in labels if fold(label).startswith("ders")])
        by_label = {theme["label"]: theme for theme in data["themes"]}
        self.assertEqual(by_label["Siqaret çəkilməsi"]["count_label"], "6")
        self.assertEqual(by_label["Davamiyyət / qayıb"]["tone"], "complaint")

    def test_twin_topics_merge_into_one_line(self):
        rows = ["Korpusun qarşısında siqaret çəkirlər"] * 6 + ["Wifi zəifdir"] * 6 + ["Bufet bahadır"] * 6
        labels = [theme["label"] for theme in text_insights(rows, salt="s")["themes"]]
        self.assertEqual(sum("Siqaret çəkilməsi" in label for label in labels), 1)
        self.assertIn("Auditoriya / bina · Siqaret çəkilməsi", labels)

    def test_topic_in_most_answers_is_not_a_theme(self):
        rows = [f"Müəllimlər yaxşıdır, {extra}" for extra in ("wifi zəifdir", "bufet bahadır", "siqaret çəkilir")] * 4
        labels = [theme["label"] for theme in text_insights(rows, salt="s")["themes"]]
        self.assertNotIn("Müəllimlər", labels)  # 100 % — heç nə demir
        self.assertTrue({"İnternet / Wi-Fi", "Yeməkxana / bufet", "Siqaret çəkilməsi"} <= set(labels))


def seed_texts(survey, texts):
    question = next(q for q in questions_of(survey) if q.kind == QuestionKind.TEXT)
    with bypass_rls():
        for text in texts:
            submission = SurveySubmission.objects.create(organization_id=survey.organization_id, survey=survey)
            SurveySubmissionAnswer.objects.create(
                organization_id=survey.organization_id, submission=submission, question=question, text=text
            )
    return question


class InsightsIntegrationTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svtxt", students=2)
        cls.qc_head = manager(cls.w)
        kinds = ((QuestionKind.TEXT, "Nə təklif edərdiniz?"),)
        cls.survey = make_survey(cls.w, title="Açıq sual sorğusu", kinds=kinds, required=False, k=3)
        cls.question = seed_texts(cls.survey, sample(per_theme=6, silent=2))
        cls.small = make_survey(cls.w, title="Kiçik sorğu", kinds=kinds, required=False, k=5)
        seed_texts(cls.small, ["Wifi yoxdur"] * 4)
        with bypass_rls():
            builder.close(cls.survey)
            builder.close(cls.small)

    def test_question_results_attach_insights(self):
        with bypass_rls():
            data = question_results(self.survey)
        card = data["questions"][0]
        self.assertFalse(card["hidden"])
        insights = card["insights"]
        self.assertIsNotNone(insights)
        self.assertTrue(insights["anonymous"])
        self.assertIn("İnternet / Wi-Fi", [theme["label"] for theme in insights["themes"]])
        for theme in insights["themes"]:
            self.assertEqual(theme["pct"] % 5, 0)

    def test_hidden_question_has_no_insights(self):
        with bypass_rls():
            data = question_results(self.small)
        self.assertTrue(data["suppressed"] or data["questions"][0]["hidden"])
        self.assertTrue(all(card.get("insights") is None for card in data["questions"]))

    def test_results_tab_renders_block(self):
        url = f"/accounts/profile/?section=surveys-builder&survey={self.survey.pk}&tab=results"
        page = client_for(self.w["org"], self.qc_head).get(url)
        self.assertContains(page, "data-svti")
        self.assertContains(page, "survey_text_insights.css")
        self.assertContains(page, "İnternet / Wi-Fi")
        self.assertContains(page, "svti-raw")
        self.assertContains(page, "Əsas nəticələr")
        self.assertNotContains(page, "<style")
        html = page.content.decode()
        # Sahib 2026-12-05: bütün cavablar yuxarıda, statistik təhlil altda.
        self.assertLess(html.index('class="svti-raw"'), html.index("data-svti "))
