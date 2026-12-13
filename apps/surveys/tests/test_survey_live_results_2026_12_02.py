"""Sahib 2026-12-02 — davam edən ANONİM ümumi sorğunun canlı ÜMUMİ nəticəsi.

* ≥ 30 cavab (və ya sorğunun k-həddi / tenant ``live_results_min`` böyükdürsə, o) → «Nəticələr»
  tab-ında yalnız aqreqat; həddən az → köhnə mesaj.
* Bölgü, ixrac, respondentlər davam edən sorğuda yoxdur; bağlı sorğu dəyişməyib.
* Mətn cavablarının sırası sabitdir və göndəriş sırasını açmır (HMAC açarı ilə).
* İcazə: bitməmiş sorğunun nəticəsini YALNIZ RİM rəhbəri görür (2026-12-02 axşam; əvvəl ``survey.manage``);
  «Sorğu nəticələri» bölməsində qurucuya keçid.
"""

from __future__ import annotations

from django.test import TestCase
from django.urls import reverse

from apps.surveys.constants import LIVE_RESULTS_MIN_RESPONSES, QuestionKind
from apps.surveys.models import SurveySubmission, SurveySubmissionAnswer
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.config import survey_config
from apps.surveys.services.survey_results import (
    _stable_order_key,
    live_min_of,
    question_results,
    results_state,
)
from core.rls import bypass_rls

from .builder_world import make_survey, manager, questions_of
from .factories import build_world, client_for, member
from .results_world import build_results_world

PROFILE = "/accounts/profile/"
LIVE_TITLE = "Canlı ümumi nəticə — sorğu davam edir, rəqəmlər dəyişə bilər"
OLD_MESSAGE = "nəticələr sorğu bağlandıqdan sonra görünəcək"
BUILDER_LINK = "data-svr-builder-link"


def seed(survey, count, *, offset=0, skip_text_after=None):
    """``count`` anonim cavab birbaşa yazılır (buferdən köçmüş kimi — respondent/vaxt boş).

    Mətn cavabı ``"cavab-<nömrə>"`` — nömrə yazılma sırasıdır (sıranın sızmadığını yoxlamaq üçün).
    """
    questions = questions_of(survey)
    with bypass_rls():
        for index in range(offset, offset + count):
            submission = SurveySubmission.objects.create(organization_id=survey.organization_id, survey=survey)
            rows = []
            for question in questions:
                row = SurveySubmissionAnswer(
                    organization_id=survey.organization_id, submission=submission, question=question
                )
                choices = [item["key"] for item in (question.options or {}).get("choices", [])]
                if question.kind == QuestionKind.LIKERT5:
                    row.number = 1 + index % 5
                elif question.kind == QuestionKind.NPS:
                    row.number = index % 11
                elif question.kind == QuestionKind.YESNO:
                    row.number = index % 2
                elif question.kind in (QuestionKind.SINGLE, QuestionKind.MULTI):
                    row.choices = [choices[index % len(choices)]]
                elif question.kind in (QuestionKind.TEXT, QuestionKind.SHORT_TEXT):
                    if skip_text_after is not None and index >= skip_text_after:
                        continue
                    row.text = f"cavab-{index:03d}"
                rows.append(row)
            SurveySubmissionAnswer.objects.bulk_create(rows)


def results_page(world, user, survey):
    return client_for(world["org"], user).get(PROFILE + f"?section=surveys-builder&survey={survey.pk}&tab=results")


class LiveAggregateResultsTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svlive", students=2)
        cls.qc_head = manager(cls.w)
        # 2026-12-02 (axşam): bitməmiş sorğunun nəticəsini yalnız RİM rəhbəri görür.
        with bypass_rls():
            cls.rim = member(cls.w["org"], "svlive_rim", "ikt_rehber")

    def test_threshold_constant_and_live_min(self):
        self.assertEqual(LIVE_RESULTS_MIN_RESPONSES, 30)
        survey = make_survey(self.w, k=3)
        self.assertEqual(live_min_of(survey), 30)
        with bypass_rls():
            survey.min_group_size = 45
            survey.save(update_fields=["min_group_size"])
        self.assertEqual(live_min_of(survey), 45)

    def test_tenant_setting_can_only_raise_threshold(self):
        org = self.w["org"]
        original = org.settings
        try:
            org.settings = {**(org.settings or {}), "surveys": {"live_results_min": 10}}
            self.assertEqual(survey_config(org).live_results_min, 30)
            org.settings = {**(org.settings or {}), "surveys": {"live_results_min": 60}}
            self.assertEqual(survey_config(org).live_results_min, 60)
        finally:
            org.settings = original

    def test_below_threshold_keeps_current_message(self):
        survey = make_survey(self.w, k=3)
        seed(survey, 29)
        with bypass_rls():
            self.assertEqual(results_state(survey), "live")
            data = question_results(survey, live=True)
        self.assertTrue(data["suppressed"])
        self.assertEqual(data["questions"], [])
        page = results_page(self.w, self.rim, survey)
        self.assertContains(page, OLD_MESSAGE)
        self.assertNotContains(page, LIVE_TITLE)
        self.assertNotContains(page, "data-svb-live-results")
        self.assertNotContains(page, "svb-bars__row")

    def test_live_aggregate_shown_at_threshold(self):
        survey = make_survey(self.w, k=3)
        seed(survey, 30)
        with bypass_rls():
            self.assertEqual(results_state(survey), "live")
            data = question_results(survey, live=True)
        self.assertFalse(data["suppressed"])
        self.assertTrue(data["live"])
        self.assertEqual(data["k"], 30)
        self.assertIsNone(data["n"])  # dəqiq say yoxdur — yalnız səbət
        cards = {card["kind"]: card for card in data["questions"]}
        nps = cards[QuestionKind.NPS]
        self.assertIsNotNone(nps["avg"])
        self.assertIsNotNone(nps["nps"])
        self.assertEqual(len(nps["buckets"]), 11)
        likert = cards[QuestionKind.LIKERT5]
        self.assertEqual(likert["avg"], 3.0)
        self.assertEqual([bucket["pct"] for bucket in likert["buckets"]], [20, 20, 20, 20, 20])
        yesno = cards[QuestionKind.YESNO]
        self.assertEqual([bucket["pct"] for bucket in yesno["buckets"]], [50, 50])
        for card in data["questions"]:
            self.assertFalse(card["hidden"])
            self.assertIsNone(card["answered"])
            for bucket in card["buckets"]:
                self.assertIsNone(bucket["count"])
                self.assertEqual(bucket["pct"] % 5, 0)
        self.assertEqual(len(cards[QuestionKind.TEXT]["texts"]), 30)
        self.assertEqual({item["who"] for item in cards[QuestionKind.TEXT]["texts"]}, {""})

        page = results_page(self.w, self.rim, survey)
        self.assertContains(page, LIVE_TITLE)
        self.assertContains(page, "data-svb-live-results")
        self.assertContains(page, "Cavab sayı: 20+")
        self.assertContains(page, "svb-bars__row")
        self.assertContains(page, "cavab-000")
        self.assertNotContains(page, OLD_MESSAGE)

    def test_breakdowns_export_and_identity_hidden_while_open(self):
        survey = make_survey(self.w, k=3)
        seed(survey, 40)
        page = results_page(self.w, self.rim, survey)
        self.assertContains(page, LIVE_TITLE)
        # Sahib 2026-12-06: bölgü ekranda yox, RİM-in aralıq Excel hesabatındadır.
        self.assertContains(page, "aralıq Excel hesabatındadır")
        self.assertContains(page, 'data-svb-xlsx="interim"')
        export_url = reverse("surveys:builder_export", args=[survey.pk])
        self.assertNotContains(page, export_url)
        self.assertNotContains(page, "svb-resp-title")
        export = client_for(self.w["org"], self.rim).get(export_url)
        self.assertEqual(export.status_code, 409)
        with bypass_rls():
            data = question_results(survey, with_identity=True, live=True)
        texts = next(card for card in data["questions"] if card["kind"] == QuestionKind.TEXT)["texts"]
        self.assertTrue(all(set(item) == {"text", "who"} and item["who"] == "" for item in texts))

    def test_survey_k_larger_than_thirty_is_respected(self):
        survey = make_survey(self.w, k=40)
        seed(survey, 35)
        with bypass_rls():
            data = question_results(survey, live=True)
        self.assertTrue(data["suppressed"])
        self.assertEqual(data["k"], 40)
        self.assertContains(results_page(self.w, self.rim, survey), OLD_MESSAGE)
        seed(survey, 5, offset=35)
        with bypass_rls():
            self.assertFalse(question_results(survey, live=True)["suppressed"])

    def test_question_below_live_threshold_is_hidden(self):
        survey = make_survey(self.w, k=3, required=False, kinds=((QuestionKind.LIKERT5, "A"), (QuestionKind.TEXT, "B")))
        seed(survey, 32, skip_text_after=20)  # mətnə yalnız 20 cavab
        with bypass_rls():
            cards = {card["kind"]: card for card in question_results(survey, live=True)["questions"]}
        self.assertTrue(cards[QuestionKind.TEXT]["hidden"])
        self.assertEqual(cards[QuestionKind.TEXT]["texts"], [])
        self.assertFalse(cards[QuestionKind.LIKERT5]["hidden"])
        self.assertContains(results_page(self.w, self.rim, survey), "canlı nəticə həddindən (30) azdır")

    def test_text_order_is_stable_and_not_submission_order(self):
        survey = make_survey(self.w, k=3, kinds=((QuestionKind.TEXT, "Təklifiniz"),))
        seed(survey, 40)
        with bypass_rls():
            first = question_results(survey, live=True)["questions"][0]["texts"]
            second = question_results(survey, live=True)["questions"][0]["texts"]
            keyed = sorted(
                (_stable_order_key(survey, answer_id), text)
                for answer_id, text in SurveySubmissionAnswer.objects.filter(submission__survey=survey).values_list(
                    "pk", "text"
                )
            )
        shown = [item["text"] for item in first]
        self.assertEqual(shown, [item["text"] for item in second])  # yükləmələr arasında dəyişmir
        self.assertEqual(shown, [text for _key, text in keyed])  # sıra yalnız gizli açarlı HMAC-dən
        self.assertNotEqual(shown, sorted(shown))  # yazılma (göndəriş) sırası deyil
        self.assertNotEqual(shown, sorted(shown, reverse=True))
        self.assertEqual(set(shown), {f"cavab-{index:03d}" for index in range(40)})

    def test_default_view_text_order_differs_between_questions(self):
        """Sahib 2026-12-13: bir nəfərin iki açıq cavabı iki sualda eyni yerdə düşməsin. Anonim adi baxış onsuz da hər
        yükləmədə qarışdırılır; ŞƏXSLİ sorğunun adsız baxışı yazılma sırası ilə idi — indi gizli açarlı sabit sıra."""
        survey = make_survey(
            self.w, k=3, anonymous=False, kinds=((QuestionKind.TEXT, "Birinci"), (QuestionKind.TEXT, "İkinci"))
        )
        seed(survey, 12)
        with bypass_rls():
            cards = question_results(survey)["questions"]
            for card in cards:
                expected = [
                    text
                    for _key, text in sorted(
                        (_stable_order_key(survey, answer_id), text)
                        for answer_id, text in SurveySubmissionAnswer.objects.filter(
                            question=card["question"]
                        ).values_list("pk", "text")
                    )
                ]
                self.assertEqual([item["text"] for item in card["texts"]], expected)  # zəmanətli qarışıq sıra
        first, second = ([item["text"] for item in card["texts"]] for card in cards)
        self.assertEqual(set(first), set(second))
        self.assertNotEqual(first, second)  # eyni nəfərin cavabları eyni sırada deyil
        self.assertNotEqual(first, sorted(first))  # yazılma sırası deyil
        self.assertNotEqual(second, sorted(second))

    def test_new_answers_do_not_reorder_existing_ones(self):
        survey = make_survey(self.w, k=3, kinds=((QuestionKind.TEXT, "Təklifiniz"),))
        seed(survey, 30)
        with bypass_rls():
            before = [item["text"] for item in question_results(survey, live=True)["questions"][0]["texts"]]
        seed(survey, 5, offset=30)
        with bypass_rls():
            after = [item["text"] for item in question_results(survey, live=True)["questions"][0]["texts"]]
        self.assertEqual([text for text in after if text in set(before)], before)

    def test_only_rim_head_sees_live_results(self):
        survey = make_survey(self.w, k=3)
        seed(survey, 30)
        for user in (self.qc_head, self.w["teacher_a"], self.w["students"][0]):
            page = results_page(self.w, user, survey)
            self.assertNotContains(page, LIVE_TITLE)
            self.assertNotContains(page, "cavab-000")

    def test_named_survey_unchanged(self):
        survey = make_survey(self.w, anonymous=False, k=3)
        seed(survey, 2)
        with bypass_rls():
            self.assertEqual(results_state(survey), "ready")
            data = question_results(survey, live=True)  # şəxsli sorğuda ``live`` təsirsizdir
        self.assertFalse(data["live"])
        self.assertEqual(data["n"], 2)
        page = results_page(self.w, self.rim, survey)
        self.assertNotContains(page, LIVE_TITLE)
        self.assertContains(page, reverse("surveys:builder_export", args=[survey.pk]))


class ClosedSurveyUnchangedTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svlivec", students=2)
        cls.qc_head = manager(cls.w)

    def test_closed_survey_uses_k_rule_and_export(self):
        survey = make_survey(self.w, k=3)
        seed(survey, 5)
        with bypass_rls():
            builder.close(survey)
            survey.refresh_from_db()
            self.assertEqual(results_state(survey), "ready")
            data = question_results(survey)
        self.assertFalse(data["live"])
        self.assertFalse(data["suppressed"])  # 5 ≥ k=3 — canlı hədd (30) bağlı sorğuya aid deyil
        self.assertEqual(data["k"], 3)
        page = results_page(self.w, self.qc_head, survey)
        self.assertNotContains(page, LIVE_TITLE)
        self.assertNotContains(page, OLD_MESSAGE)
        self.assertContains(page, "anonimlik həddi k = 3")
        self.assertContains(page, reverse("surveys:builder_export", args=[survey.pk]))
        export = client_for(self.w["org"], self.qc_head).get(reverse("surveys:builder_export", args=[survey.pk]))
        self.assertEqual(export.status_code, 200)


class ResultsSectionBuilderLinkTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_results_world("svlivel")
        cls.qc_head = manager(cls.w, suffix="lqch")

    def _section(self, user):
        response = client_for(self.w["org"], user).get(PROFILE + "?section=evaluation-results")
        self.assertEqual(response.status_code, 200)
        return response

    def test_manager_sees_link_to_builder_results(self):
        response = self._section(self.qc_head)
        self.assertContains(response, BUILDER_LINK)
        self.assertContains(response, "Ümumi sorğuların nəticələri → Sorğu qurucusu")
        self.assertContains(response, "?section=surveys-builder")

    def test_results_viewer_without_builder_access_has_no_link(self):
        response = self._section(self.w["chair_head"])
        self.assertNotContains(response, BUILDER_LINK)
