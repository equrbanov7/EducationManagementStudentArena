"""«İmtahan statistikaları» → «Nəticə analitikası» UI çəngəlləri (2026-12-18).

* Bölmə `.ecs[data-results-url]` verir, nəticə paneli filtr zolağından SONRA, onlayn
  cəhd KPI-larından ƏVVƏL gəlir; midterm / final görünüşləri və reytinq çəngəlləri var.
* Yeni filtrlər: bal aralığı (min / maks), şkala çip qutusu, A–F düymələri (native select yox).
* Onlayn cəhd bölməsinin başlığı + kağız forması üçün boş-vəziyyət mətni (i18n açarı).
* CSP: panel daxilində inline `<style>` / icra olunan `<script>` / `style=""` yoxdur;
  i18n JSON blokları etibarlı JSON-dur; skript/üslub xarici fayllardan yüklənir.
"""

import json
import re

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import PASSWORD, _assign_user_to_org
from apps.organizations.models import Organization
from core.constants import OrganizationType

User = get_user_model()

_SCRIPT_RE = re.compile(r"<script\b([^>]*)>", re.IGNORECASE)


class ExamCenterStatsResultsUiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("ecsr_owner", "ecsr_owner@test.az", PASSWORD)
        cls.org = Organization.objects.create(
            name="ECSR University",
            org_type=OrganizationType.UNIVERSITY,
            owner=cls.owner,
            status="active",
            is_active=True,
        )
        cls.center = User.objects.create_user("ecsr_center", "ecsr_center@test.az", PASSWORD)
        _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")

    def _content(self):
        client = Client()
        client.force_login(self.center)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = client.get(reverse("accounts:profile"), {"section": "exam-center-stats"})
        self.assertEqual(response.status_code, 200)
        return response.content.decode("utf-8")

    def _section(self, content):
        start = content.index('data-profile-section-panel="exam-center-stats"')
        end = content.index("exam_center_stats_results.js", start)
        return content[start : content.index("</section>", end)]

    def _results_panel(self, content):
        start = content.index('<section class="ecsr js-ecsr"')
        return content[start : content.index("</section>", start)]

    def test_results_url_and_panel_position(self):
        content = self._content()
        self.assertIn(f'data-results-url="{reverse("exams:exam_center_stats_results")}"', content)
        filters_end = content.index("js-ecs-letters")
        panel = content.index('<section class="ecsr js-ecsr"')
        online_head = content.index("ecs-online__head")
        online_cards = content.index("js-ecs-cards")
        self.assertLess(filters_end, panel)
        self.assertLess(panel, online_head)
        self.assertLess(online_head, online_cards)

    def test_panel_hooks(self):
        panel = self._results_panel(self._content())
        for hook in (
            "data-ecsr-state",
            "data-ecsr-periods",
            'data-ecsr-view="midterm"',
            'data-ecsr-view="final"',
            'data-ecsr-chart="m-dist"',
            'data-ecsr-chart="m-forms"',
            'data-ecsr-chart="m-components"',
            'data-ecsr-chart="f-letters"',
            'data-ecsr-chart="f-forms"',
            "data-ecsr-kpis",
            "data-ecsr-forms-rows",
            "data-ecsr-rows",
            "data-ecsr-pager",
            "data-ecsr-range-only",
            "ems-tablescroll",
        ):
            with self.subTest(hook=hook):
                self.assertIn(hook, panel)
        for key in (
            "subjects_best",
            "subjects_worst",
            "teachers_best",
            "teachers_worst",
            "groups_best",
            "groups_worst",
            "subjects_in_range",
            "teachers_in_range",
            "subjects_most_a",
            "subjects_most_f",
            "teachers_most_a",
            "teachers_most_f",
            "subjects_best_avg",
            "subjects_worst_avg",
            "forms_by_avg",
        ):
            with self.subTest(rank=key):
                self.assertIn(f'data-ecsr-rank="{key}"', panel)

    def test_new_filter_fields(self):
        content = self._content()
        for hook in ("js-ecs-range-field", "js-ecs-range-min", "js-ecs-range-max", "js-ecs-scale-field"):
            with self.subTest(hook=hook):
                self.assertIn(hook, content)
        self.assertEqual(len(re.findall(r'type="number" class="ems-input js-ecs-range-(?:min|max)"', content)), 2)
        for letter in "ABCDEF":
            with self.subTest(letter=letter):
                self.assertIn(f'data-ecs-letter="{letter}" aria-pressed="false"', content)
        # Tipə görə görünürlük — başlanğıcda gizli (sinif, inline üslub yox).
        self.assertRegex(content, r'class="ems-field ecs-range is-hidden js-ecs-range-field"')
        self.assertRegex(content, r'class="ems-field ecs-letters is-hidden js-ecs-letters-field"')

    def test_i18n_blocks_are_valid_json(self):
        content = self._content()
        boot = re.search(r'<script type="application/json" id="ecs-boot-i18n">(.*?)</script>', content, re.S)
        self.assertIsNotNone(boot)
        boot_data = json.loads(boot.group(1))
        self.assertIn("online_empty_paper", boot_data)
        self.assertIn("Nəticə analitikası", boot_data["online_empty_paper"])
        panel = re.search(r'<script type="application/json" class="js-ecsr-i18n">(.*?)</script>', content, re.S)
        self.assertIsNotNone(panel)
        panel_data = json.loads(panel.group(1))
        for key in ("building", "idle", "error", "empty", "periods", "in_range", "avg_exam", "avg_total"):
            with self.subTest(key=key):
                self.assertTrue(panel_data.get(key))

    def test_assets_external_and_no_inline_code(self):
        content = self._content()
        section = self._section(content)
        for asset in (
            "accounts/css/profile/sections/exam_center_stats_results.css",
            "accounts/js/profile/exam_center_stats_results.js",
            "accounts/js/profile/exam_center_stats_results_charts.js",
            "accounts/js/profile/exam_center_stats_boot.js",
        ):
            with self.subTest(asset=asset):
                self.assertIn(asset, section)
        self.assertNotIn("<style", section)
        for attrs in _SCRIPT_RE.findall(section):
            with self.subTest(script=attrs):
                self.assertTrue("src=" in attrs or 'type="application/json"' in attrs, attrs)
        panel = self._results_panel(content)
        self.assertNotIn('style="', panel)
        self.assertNotRegex(panel, r"\son[a-z]+=")
        self.assertIn("Onlayn imtahan cəhdləri", section)
