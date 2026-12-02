"""Sahib 2026-12-02 (axşam): bitməmiş sorğunun nəticəsini YALNIZ RİM rəhbəri görür.

* Müəllim qiymətləndirməsi («Sorğu nəticələri»): RİM rəhbəri davam edən kampaniyanı nəticə
  dəsti kimi seçir (defolt — ən yeni kampaniya, «davam edir (canlı nəticə)»); rektor və
  başqaları üçün davam edən kampaniya əvvəlki kimi yalnız iştirakdır (M-1).
* Ümumi sorğular (qurucu): davam edən sorğunun nəticəsi (anonim canlı aqreqat, şəxsli sorğunun
  canlı nəticəsi və ixracı) yalnız RİM rəhbərinə; digərlərinə qıfıl qeydi + iştirak.
* «Sorğu nəticələri» bölməsində RİM rəhbərinə davam edən ümumi sorğuların canlı nəticə keçidləri.
"""

from __future__ import annotations

import json
import re
import uuid

from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from apps.surveys.services import analytics_guard as guard
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.access import can_view_live_results
from apps.surveys.services.survey_results import open_general_surveys, visible_results_state
from apps.surveys.views.results_filters import period_options, resolve_period
from core.rls import bypass_rls

from .builder_world import make_survey, manager
from .factories import build_world, client_for, member
from .results_world import build_results_world
from .test_survey_live_results_2026_12_02 import LIVE_TITLE, seed

PROFILE = "/accounts/profile/"
SECTION = PROFILE + "?section=evaluation-results"
LOCKED = "data-svb-results-locked"
LIVE_BLOCK = "data-svr-live-surveys"


def _island(html, island_id):
    match = re.search(r'<script id="%s" type="application/json">(.*?)</script>' % re.escape(island_id), html, re.S)
    return json.loads(match.group(1)) if match else None


def _results_tab(world, user, survey):
    return client_for(world["org"], user).get(PROFILE + f"?section=surveys-builder&survey={survey.pk}&tab=results")


class PeriodLiveAccessTest(SimpleTestCase):
    def setUp(self):
        self.rows = [
            {"id": uuid.uuid4(), "period_name": "Payız", "academic_year": "2026/2027", "effective_status": "open"},
            {"id": uuid.uuid4(), "period_name": "Yaz", "academic_year": "2025/2026", "effective_status": "closed"},
            {"id": uuid.uuid4(), "period_name": "Plan", "academic_year": "2026/2027", "effective_status": "scheduled"},
        ]

    def test_result_campaigns(self):
        self.assertEqual([row["id"] for row in guard.result_campaigns(self.rows)], [self.rows[1]["id"]])
        self.assertEqual(
            [row["id"] for row in guard.result_campaigns(self.rows, include_live=True)],
            [self.rows[0]["id"], self.rows[1]["id"]],
        )
        family = guard.campaign_family(self.rows, include_live=True)
        self.assertIn(frozenset([self.rows[0]["id"]]), family.sets)
        self.assertNotIn(frozenset([self.rows[0]["id"]]), guard.campaign_family(self.rows).sets)

    def test_rim_default_is_open_campaign_with_results(self):
        period = resolve_period("", self.rows, live_access=True)
        self.assertEqual(period.campaign_ids, (self.rows[0]["id"],))
        self.assertFalse(period.live)
        self.assertTrue(period.is_open)
        self.assertEqual(period.previous_ids, (self.rows[1]["id"],))
        explicit = resolve_period(str(self.rows[0]["id"]), self.rows, live_access=True)
        self.assertEqual((explicit.mode, explicit.live, explicit.is_open), ("campaign", False, True))
        closed = resolve_period(str(self.rows[1]["id"]), self.rows, live_access=True)
        self.assertFalse(closed.is_open)
        union = resolve_period("all", self.rows, live_access=True)
        self.assertEqual(set(union.campaign_ids), {self.rows[0]["id"], self.rows[1]["id"]})
        self.assertTrue(union.is_open)
        # Planlaşdırılmış kampaniya (cavab yoxdur) RİM üçün də yalnız iştirakdır.
        self.assertTrue(resolve_period(str(self.rows[2]["id"]), self.rows, live_access=True).live)

    def test_others_unchanged(self):
        period = resolve_period("", self.rows)
        self.assertEqual(period.campaign_ids, (self.rows[1]["id"],))
        self.assertTrue(resolve_period(str(self.rows[0]["id"]), self.rows).live)

    def test_option_labels(self):
        options = period_options(self.rows, live_access=True)
        self.assertEqual(options[0]["value"], "")
        self.assertIn("Davam edən kampaniya", options[0]["label"])
        self.assertIn("canlı nəticə", options[0]["label"])
        self.assertEqual(options[1], {"value": "all", "label": "Bütün dövrlər (davam edən daxil)"})
        labels = {option["value"]: option["label"] for option in options}
        self.assertIn("davam edir (canlı nəticə)", labels[str(self.rows[0]["id"])])
        self.assertIn("yalnız iştirak", labels[str(self.rows[2]["id"])])
        plain = period_options(self.rows)
        self.assertTrue(plain[0]["label"].startswith("Son bağlı kampaniya"))
        self.assertIn("yalnız iştirak", plain[-1]["label"])


class TeacherEvaluationLiveForRimTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_results_world("svrlv", live=True)
        with bypass_rls():
            cls.rim = member(cls.w["org"], "svrlv_rim", "ikt_rehber")

    def test_access_helper(self):
        org = self.w["org"]
        for user in (self.rim, self.w["rector"], self.w["qc_staff"], self.w["chair_head"], self.w["teacher_a"]):
            user._active_organization = org  # middleware-in işi (aktiv təşkilat)
        with bypass_rls():
            self.assertTrue(can_view_live_results(self.rim, org))
            for user in (self.w["rector"], self.w["qc_staff"], self.w["chair_head"], self.w["teacher_a"]):
                self.assertFalse(can_view_live_results(user, org), user.username)
            self.assertFalse(can_view_live_results(self.rim, None))

    def test_rim_head_sees_open_campaign_results(self):
        html = client_for(self.w["org"], self.rim).get(SECTION).content.decode()
        self.assertIsNotNone(_island(html, "svr-overview-data"))  # nəticə (yalnız iştirak deyil)
        self.assertIn("Davam edən kampaniya", html)
        self.assertIn("data-svr-live-badge", html)
        self.assertIn("data-svr-live-note", html)
        self.assertNotIn("davam edir (yalnız iştirak)", html)
        explicit = client_for(self.w["org"], self.rim).get(SECTION + f"&er_period={self.w['campaign'].pk}")
        self.assertIsNotNone(_island(explicit.content.decode(), "svr-overview-data"))

    def test_rector_still_participation_only(self):
        client = client_for(self.w["org"], self.w["rector"])
        default = client.get(SECTION).content.decode()
        self.assertIn("davam edir (yalnız iştirak)", default)
        self.assertNotIn("data-svr-live-badge", default)
        live = client.get(SECTION + f"&er_period={self.w['campaign'].pk}").content.decode()
        self.assertIsNone(_island(live, "svr-overview-data"))
        self.assertIn("Kampaniya davam edir", live)

    def test_export_open_campaign_rim_only(self):
        url = reverse("surveys:results_export", args=["csv"]) + f"?er_period={self.w['campaign'].pk}"
        self.assertEqual(client_for(self.w["org"], self.w["rector"]).get(url).status_code, 409)
        self.assertEqual(client_for(self.w["org"], self.rim).get(url).status_code, 200)


class GeneralSurveyLiveRimOnlyTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svrlg", students=2)
        cls.qc_head = manager(cls.w)
        with bypass_rls():
            cls.rim = member(cls.w["org"], "svrlg_rim", "ikt_rehber")

    def test_anonymous_open_survey(self):
        survey = make_survey(self.w, k=3)
        seed(survey, 30)
        locked = _results_tab(self.w, self.qc_head, survey)
        self.assertContains(locked, LOCKED)
        self.assertContains(locked, "Bitməmiş sorğunun nəticəsini yalnız RİM rəhbəri görür")
        self.assertNotContains(locked, LIVE_TITLE)
        self.assertNotContains(locked, "svb-bars__row")
        rim = _results_tab(self.w, self.rim, survey)
        self.assertContains(rim, LIVE_TITLE)
        self.assertNotContains(rim, LOCKED)
        for user in (self.qc_head, self.rim):
            user._active_organization = self.w["org"]  # middleware-in işi (aktiv təşkilat)
        with bypass_rls():
            self.assertEqual(visible_results_state(survey, self.qc_head), "locked")
            self.assertEqual(visible_results_state(survey, self.rim), "live")

    def test_named_open_survey_and_export(self):
        survey = make_survey(self.w, anonymous=False, k=3)
        seed(survey, 2)
        export_url = reverse("surveys:builder_export", args=[survey.pk])
        locked = _results_tab(self.w, self.qc_head, survey)
        self.assertContains(locked, LOCKED)
        self.assertNotContains(locked, export_url)
        self.assertEqual(client_for(self.w["org"], self.qc_head).get(export_url).status_code, 409)
        rim = _results_tab(self.w, self.rim, survey)
        self.assertNotContains(rim, LOCKED)
        self.assertContains(rim, export_url)
        self.assertEqual(client_for(self.w["org"], self.rim).get(export_url).status_code, 200)

    def test_closed_survey_visible_to_managers_again(self):
        survey = make_survey(self.w, anonymous=False, k=3)
        seed(survey, 2)
        with bypass_rls():
            builder.close(survey)
            survey.refresh_from_db()
            self.assertEqual(visible_results_state(survey, self.qc_head), "ready")
        page = _results_tab(self.w, self.qc_head, survey)
        self.assertNotContains(page, LOCKED)
        self.assertContains(page, reverse("surveys:builder_export", args=[survey.pk]))

    def test_results_section_lists_open_surveys_for_rim_only(self):
        open_survey = make_survey(self.w, title="Sistem sorğusu", k=3)
        closed = make_survey(self.w, title="Köhnə sorğu", k=3)
        with bypass_rls():
            builder.close(closed)
            self.assertEqual([item.pk for item in open_general_surveys(self.w["org"])], [open_survey.pk])
        rim = client_for(self.w["org"], self.rim).get(SECTION)
        self.assertContains(rim, LIVE_BLOCK)
        self.assertContains(rim, "Sistem sorğusu")
        # Bağlı sorğu canlı siyahıda deyil — «Bitmiş sorğuların nəticələri» blokundadır (sahib 2026-12-02 axşam).
        html = rim.content.decode()
        live = html.split(LIVE_BLOCK, 1)[1].split("</section>", 1)[0]
        self.assertNotIn("Köhnə sorğu", live)
        self.assertIn("Köhnə sorğu", html.split("data-svr-finished-surveys", 1)[1])
        self.assertContains(rim, f"survey={open_survey.pk}&amp;tab=results")
        self.assertNotContains(client_for(self.w["org"], self.qc_head).get(SECTION), LIVE_BLOCK)
