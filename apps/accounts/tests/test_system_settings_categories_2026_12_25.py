"""«Sistem tənzimləmələri» menyusunun kateqoriyaları (sahib 2026-12-25).

Kilidlənən qaydalar:

* hər cari qrup AÇIQ şəkildə bir (və yalnız bir) kateqoriyadadır; xəritədə olmayan yeni qrup «Digər»ə düşür;
* sidebar-da kateqoriyalar iç-içə ``<details>``-dir: yalnız aktiv bəndinki açıqdır, «Ümumi baxış» kənardadır;
* «Kənardan jurnal girişi» və «Fərdi yaradıcılıq işi fənləri» öz görünürlük qapılarını saxlayır;
* ümumi baxış kartları və qrup çipləri eyni kateqoriyaları göstərir.
"""

from __future__ import annotations

import re

from django.conf import settings
from django.contrib.auth import get_user_model
from django.template.loader import get_template, render_to_string
from django.test import RequestFactory, SimpleTestCase, TestCase
from django.urls import reverse

from apps.accounts.services import system_settings_pages as pages
from apps.accounts.services.system_settings_categories import CATEGORIES, OTHER, categorize
from core import runtime_settings as rs
from scripts.qa_live.http_session import sidebar_sections

EXTRA = ("remote-journal-access", "creative-work-subjects")
SUBGROUP_RE = re.compile(
    r'<li class="sidebar-subgroup-item" data-sidebar-subgroup="([a-z]+)">\s*'
    r'<details class="sidebar-subgroup([^"]*)"([^>]*)>(.*?)</details>',
    re.S,
)


class SystemSettingsCategoryMapTest(SimpleTestCase):
    def test_every_current_group_is_mapped_exactly_once(self):
        mapped = [key for category in CATEGORIES for key in category.groups]
        self.assertEqual(len(mapped), len(set(mapped)))
        self.assertEqual(sorted(mapped), sorted(key for key, _label in rs.GROUPS))
        self.assertNotIn(OTHER.code, [category["code"] for category in categorize(pages.nav_groups())])

    def test_unmapped_group_falls_into_the_last_category(self):
        result = categorize([*pages.nav_groups(), {"key": "brand_new"}])
        self.assertEqual(result[-1]["code"], OTHER.code)
        self.assertEqual([item["key"] for item in result[-1]["items"]], ["brand_new"])

    def test_empty_categories_are_dropped_and_sections_need_permission(self):
        self.assertEqual(categorize([]), [])
        result = categorize([{"key": "login"}], ["dashboard", "creative-work-subjects"])
        self.assertEqual(
            [(row["code"], [item["key"] for item in row["items"]], row["sections"]) for row in result],
            [("teaching", [], ["creative-work-subjects"]), ("access", ["login"], [])],
        )

    def test_icons_are_in_the_sprite(self):
        sprite = (settings.BASE_DIR / "static/vendor/lucide/ems-nav.svg").read_text(encoding="utf-8")
        for category in (*CATEGORIES, OTHER):
            self.assertIn(f'<symbol id="{category.icon}"', sprite)


class SystemSettingsCategorySidebarTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.user = get_user_model().objects.create_user("sscat_user", "sscat_user@qku.edu.az", "pw")

    def _aside(self, active="dashboard", params=None, extra=EXTRA):
        request = RequestFactory().get(reverse("accounts:profile"), params or {})
        request.user = self.user
        return get_template("accounts/profile/_sidebar.html").render(
            {
                "request": request,
                "allowed_sections": {"dashboard", "system-settings", "journal-hygiene", *extra},
                "role_capabilities": {},
                "active_section": active,
                "profile_base_url": reverse("accounts:profile"),
                "university_mode": True,
            }
        )

    def _subgroups(self, html):
        return {
            code: {"open": " open" in attrs, "active": "has-active" in cls, "html": body}
            for code, cls, attrs, body in SUBGROUP_RE.findall(html)
        }

    def test_overview_is_outside_and_all_categories_are_closed(self):
        html = self._aside("system-settings")
        subgroups = self._subgroups(html)
        self.assertEqual(list(subgroups), [category.code for category in CATEGORIES])
        self.assertFalse(any(row["open"] or row["active"] for row in subgroups.values()))
        self.assertLess(html.index('data-section-sub="overview"'), html.index("data-sidebar-subgroup="))
        for category in CATEGORIES:
            body = subgroups[category.code]["html"]
            self.assertEqual(tuple(re.findall(r'data-section-sub="([a-z_]+)"', body)), category.groups)
            self.assertEqual(body.count("<summary"), 1)
            for section in category.sections:
                self.assertIn(f'data-section="{section}"', body)

    def test_only_the_active_entry_category_is_open(self):
        for active, params, expected in (
            ("system-settings", {"ss_group": "otp"}, "access"),
            ("system-settings", {"ss_group": "labs"}, "site"),
            ("remote-journal-access", {}, "access"),
            ("creative-work-subjects", {}, "teaching"),
            # Başqa bölmədə qalan `ss_group` heç nəyi açmır.
            ("dashboard", {"ss_group": "otp"}, None),
        ):
            with self.subTest(active=active, params=params):
                subgroups = self._subgroups(self._aside(active, params))
                opened = [code for code, row in subgroups.items() if row["open"]]
                self.assertEqual(opened, [expected] if expected else [])
                self.assertEqual([code for code, row in subgroups.items() if row["active"]], opened)

    def test_extra_links_keep_their_own_gates(self):
        html = self._aside(extra=())
        self.assertIn('data-sidebar-group="system-settings"', html)
        for section in EXTRA:
            self.assertNotIn(f'data-section="{section}"', html)
            only = self._aside(extra=(section,))
            self.assertEqual(only.count(f'data-section="{section}"'), 1)

    def test_qa_crawler_still_reads_the_main_group_name(self):
        rows = {row["section"]: row for row in sidebar_sections(self._aside())}
        for section in ("system-settings", *EXTRA):
            self.assertEqual(rows[section]["group"], "Sistem tənzimləmələri")


class SystemSettingsCategoryPanelTest(SimpleTestCase):
    def test_overview_groups_cards_under_category_headings(self):
        cards = [{**item, "changed": 0} for item in pages.nav_groups()]
        html = render_to_string(
            "accounts/profile/sections/system_settings/_overview.html", {"ss": {"card_categories": categorize(cards)}}
        )
        parts = re.split(r'data-ss-category="([a-z]+)"', html)
        found = {
            code: tuple(re.findall(r'data-ss-card="([a-z_]+)"', body)) for code, body in zip(parts[1::2], parts[2::2])
        }
        self.assertEqual(found, {category.code: category.groups for category in CATEGORIES})
        for category in CATEGORIES:
            self.assertIn(f'id="ssCat-{category.code}"', html)
            self.assertIn(str(category.label), html)

    def test_group_nav_keeps_one_chip_per_group_with_the_current_marked(self):
        nav = [{**item, "current": item["key"] == "otp"} for item in pages.nav_groups()]
        html = render_to_string(
            "accounts/profile/sections/system_settings/_group_nav.html",
            {"ss": {"nav_categories": categorize(nav), "overview_url": pages.page_url()}},
        )
        self.assertEqual(html.count("<a class="), len(nav) + 1)
        self.assertEqual(html.count('role="group"'), len(CATEGORIES))
        self.assertEqual(html.count('aria-current="page"'), 1)
        self.assertRegex(html, r'is-current" href="[^"]*ss_group=otp"')
