"""Sahib 2026-12-14: «Sorğu nəticələri» bölməsi «yox» göstərirdi, halbuki bitmiş sorğu var idi.

Kök səbəb: dövr filtrinin defoltu ən yeni BAĞLI kampaniya idi — səhvən açılıb bağlanmış, 0 hədəfli,
cavabsız «2026/2027 · Yaz» kampaniyası. Nəticədə KPI-lar «<5», «Bu dövr üçün hələ cavab yoxdur».

* Defolt — cavabı (qəbz/cavab) olan ən yeni kampaniya; cavabsız kampaniya yalnız açıq seçiləndə,
  «cavab yoxdur» etiketi və «iştirakçı olmayıb» boş vəziyyəti ilə.
* Heç bir kampaniyada cavab yoxdursa — «kampaniya keçirilməyib» yox, «kampaniyalarda cavab yoxdur»
  mətni, bitmiş ümumi sorğuların nəticə keçidləri önə çəkilir.
"""

from __future__ import annotations

import datetime
import uuid

from django.test import SimpleTestCase, TestCase

from apps.organizations.models import AcademicPeriod
from apps.surveys.constants import CampaignStatus
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.analytics_options import campaign_choices
from apps.surveys.services.campaigns import ensure_campaign
from apps.surveys.views.results_filters import period_options, resolve_period
from core.constants import AcademicPeriodType
from core.rls import bypass_rls

from .builder_world import make_survey, manager
from .factories import build_world, client_for
from .results_world import build_results_world
from .test_survey_live_results_2026_12_02 import seed

SECTION = "/accounts/profile/?section=evaluation-results"
EMPTY_CAMPAIGN = "Bu kampaniyada cavab toplanmayıb"
NO_RESPONSES = "Müəllim qiymətləndirmə kampaniyalarında cavab yoxdur"
OLD_EMPTY = "Bu dövr üçün hələ cavab yoxdur"


def _row(name, year, status="closed", has_responses=True):
    return {
        "id": uuid.uuid4(),
        "period_name": name,
        "academic_year": year,
        "effective_status": status,
        "has_responses": has_responses,
    }


def _stray_campaign(org):
    """Səhvən açılıb bağlanmış gələcək dövr kampaniyası — hədəfi/cavabı yoxdur."""
    with bypass_rls():
        period = AcademicPeriod.objects.create(
            organization=org,
            name="Yaz",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year="2026/2027",
            start_date=datetime.date(2027, 2, 1),
            end_date=datetime.date(2027, 6, 30),
            is_current=False,
        )
        campaign, _created, _opened = ensure_campaign(org, period)
        campaign.status = CampaignStatus.CLOSED
        campaign.save(update_fields=["status"])
    return campaign


class DefaultPeriodSkipsEmptyCampaignTest(SimpleTestCase):
    def setUp(self):
        self.stray = _row("Yaz", "2026/2027", has_responses=False)
        self.autumn = _row("Payız", "2026/2027")
        self.spring = _row("Yaz", "2025/2026")
        self.rows = [self.stray, self.autumn, self.spring]

    def test_default_is_latest_campaign_with_responses(self):
        period = resolve_period("", self.rows)
        self.assertEqual(period.campaign_ids, (self.autumn["id"],))
        self.assertEqual(period.previous_ids, (self.spring["id"],))
        self.assertFalse(period.empty)
        self.assertFalse(period.live)

    def test_previous_skips_empty_campaign(self):
        rows = [self.autumn, _row("Plan", "2025/2026", has_responses=False), self.spring]
        self.assertEqual(resolve_period("", rows).previous_ids, (self.spring["id"],))

    def test_empty_campaign_only_when_chosen_explicitly(self):
        explicit = resolve_period(str(self.stray["id"]), self.rows)
        self.assertEqual(
            (explicit.mode, explicit.campaign_ids, explicit.empty), ("campaign", (self.stray["id"],), True)
        )
        self.assertFalse(resolve_period("y:2026/2027", self.rows).empty)  # ildə cavablı kampaniya var

    def test_option_labels_follow_default(self):
        options = period_options(self.rows)
        self.assertEqual(options[0]["value"], "")
        self.assertIn("Payız", options[0]["label"])
        labels = {option["value"]: option["label"] for option in options}
        self.assertIn("cavab yoxdur", labels[str(self.stray["id"])])
        self.assertNotIn("cavab yoxdur", labels[str(self.autumn["id"])])

    def test_no_campaign_with_responses(self):
        period = resolve_period("", [self.stray])
        self.assertEqual(period.campaign_ids, ())
        self.assertTrue(period.empty)
        # Davam edən kampaniya varsa — onun iştirakı (əvvəlki «yalnız iştirak» qaydası).
        running = _row("Payız", "2027/2028", status="open", has_responses=False)
        live = resolve_period("", [running, self.stray])
        self.assertTrue(live.live)
        self.assertEqual(live.campaign_ids, (running["id"],))
        values = [option["value"] for option in period_options([running, self.stray])]
        self.assertEqual(values.count(""), 1)
        self.assertNotIn(str(running["id"]), values)

    def test_rows_without_flag_count_as_having_data(self):
        rows = [{key: value for key, value in row.items() if key != "has_responses"} for row in self.rows]
        self.assertEqual(resolve_period("", rows).campaign_ids, (self.stray["id"],))


class DefaultPeriodPanelTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_results_world("svdpd")
        cls.stray = _stray_campaign(cls.w["org"])

    def test_campaign_choices_flag(self):
        with bypass_rls():
            flags = {row["id"]: row["has_responses"] for row in campaign_choices(self.w["org"])}
        self.assertFalse(flags[self.stray.pk])
        self.assertTrue(flags[self.w["campaign"].pk])
        self.assertTrue(flags[self.w["previous"].pk])

    def test_default_view_shows_campaign_with_responses(self):
        html = client_for(self.w["org"], self.w["rector"]).get(SECTION).content.decode()
        self.assertIn('id="svr-overview-data"', html)
        self.assertNotIn(OLD_EMPTY, html)
        self.assertIn("cavab yoxdur", html)  # cavabsız kampaniya seçimdə qalır, etiketlə

    def test_explicit_empty_campaign_explains_itself(self):
        page = client_for(self.w["org"], self.w["rector"]).get(SECTION + f"&er_period={self.stray.pk}")
        self.assertContains(page, EMPTY_CAMPAIGN)
        self.assertNotContains(page, OLD_EMPTY)


class OnlyEmptyCampaignPanelTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("svdpo", students=2)
        cls.qc_head = manager(cls.w)
        _stray_campaign(cls.w["org"])
        cls.survey = make_survey(cls.w, title="Tələbə məmnuniyyəti sorğusu", k=3)
        seed(cls.survey, 5)
        with bypass_rls():
            builder.close(cls.survey)

    def test_points_at_finished_survey_instead_of_empty_dashboard(self):
        page = client_for(self.w["org"], self.qc_head).get(SECTION)
        html = page.content.decode()
        self.assertIn(NO_RESPONSES, html)
        self.assertNotIn(OLD_EMPTY, html)
        self.assertNotIn("Hələ heç bir sorğu kampaniyası keçirilməyib", html)
        self.assertIn("data-svr-finished-surveys", html)
        self.assertIn(f"er_survey={self.survey.pk}", html)
        # Bitmiş sorğu bloku boş vəziyyətdən ƏVVƏL gəlir.
        self.assertLess(html.index("data-svr-finished-surveys"), html.index(NO_RESPONSES))
