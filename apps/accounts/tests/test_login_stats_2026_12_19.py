"""«Giriş statistikası» — RİM-in sayta daxil olanları izlədiyi bölmə (sahib 2026-12-19).

* yalnız RİM rəhbəri / superadmin görür (menyu + panel + ixrac); müəllim, tələbə, RİM əməkdaşı yox;
* yalnız bu təşkilatın üzvlərinin giriş sətirləri; başqa təşkilatın istifadəçisi görünmür;
* süzgəclər: istifadəçi növü, rol, istifadəçi (``@login`` dəqiq), IP prefiksi, zona, brauzer, ƏS, cihaz, tarix, hadisə;
* xülasə: KPI-lar, bölgülər, ən çox IP / istifadəçi; istifadəçi və IP linkləri bölməni onun izinə süzür;
* Excel ixracı audit olunur; User-Agent təsnifatı Python və DB süzgəcində eynidir.
"""

from __future__ import annotations

import datetime

from django.contrib.auth import get_user_model
from django.test import Client, SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.services import login_stats as stats
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Organization
from core.constants import AuditAction, OrganizationType
from core.rls import bypass_rls

User = get_user_model()
SECTION = "login-stats"

CHROME_WIN = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
EDGE_WIN = CHROME_WIN + " Edg/131.0.2903.86"
SAFARI_IPHONE = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) "
    "Version/17.5 Mobile/15E148 Safari/604.1"
)
CHROME_ANDROID = (
    "Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/130.0.0.0 Mobile Safari/537.36"
)
FIREFOX_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:132.0) Gecko/20100101 Firefox/132.0"
ZONE = {"INTERNAL_NETWORKS": ["10.0.0.0/8"]}


class UserAgentTraitsTests(SimpleTestCase):
    def test_browser_system_device(self):
        cases = [
            (CHROME_WIN, "chrome", "windows", "desktop", "Chrome 131"),
            (EDGE_WIN, "edge", "windows", "desktop", "Edge 131"),
            (SAFARI_IPHONE, "safari", "ios", "mobile", "Safari 17"),
            (CHROME_ANDROID, "chrome", "android", "mobile", "Chrome 130"),
            (FIREFOX_MAC, "firefox", "macos", "desktop", "Firefox 132"),
            ("", "other", "other", "other", stats.browser_labels()["other"]),
        ]
        for agent, browser, system, device, label in cases:
            with self.subTest(agent=agent[:40]):
                self.assertEqual(stats.browser_key(agent), browser)
                self.assertEqual(stats.system_key(agent), system)
                self.assertEqual(stats.device_key(agent), device)
                self.assertEqual(stats.browser_label(agent), label)

    def test_kind_precedence(self):
        self.assertEqual(stats.kind_for_roles(["student"]), stats.KIND_STUDENT)
        self.assertEqual(stats.kind_for_roles(["teacher"]), stats.KIND_TEACHER)
        self.assertEqual(stats.kind_for_roles(["teacher", "dean"]), stats.KIND_STAFF)
        self.assertEqual(stats.kind_for_roles([]), stats.KIND_OTHER)

    def test_default_window_is_last_30_days(self):
        filters = stats.parse_filters({})
        self.assertEqual(filters.date_from, timezone.localdate() - datetime.timedelta(days=29))
        self.assertIsNone(filters.date_to)
        self.assertEqual(stats.parse_filters({"ls_ip": "10.1.<script>"}).ip, "10.1.script")


class _LoginStatsBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("ls_owner", "ls_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = cls._org("ls-univ")
            cls.other_org = cls._org("ls-other")
            cls.rim = cls._member(cls.org, "ls_rim", "ikt_rehber")
            cls.rim_staff = cls._member(cls.org, "ls_rim_staff", "rim_staff")
            cls.teacher = cls._member(cls.org, "ls_teacher", "teacher", first_name="Aysel", last_name="Müəllimova")
            cls.student = cls._member(cls.org, "ls_student", "student", first_name="Murad", last_name="Tələbəyev")
            cls.student2 = cls._member(cls.org, "ls_student2", "student")
            cls.stranger = cls._member(cls.other_org, "ls_stranger", "student")
            cls._login(cls.student, "10.1.2.3", CHROME_WIN)
            cls._login(cls.student, "85.132.7.7", SAFARI_IPHONE)
            cls._login(cls.student2, "85.132.7.7", CHROME_ANDROID)
            cls._login(cls.teacher, "10.1.9.9", EDGE_WIN)
            cls._login(cls.teacher, "10.1.9.9", FIREFOX_MAC, action=AuditAction.LOGOUT)
            cls._login(cls.stranger, "10.1.2.3", CHROME_WIN)

    @classmethod
    def _org(cls, slug):
        return Organization.objects.create(
            name=slug, slug=slug, org_type=OrganizationType.UNIVERSITY, owner=cls.owner, status="active", is_active=True
        )

    @classmethod
    def _member(cls, org, username, role, **names):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw", **names)
        Membership.objects.create(
            user=user, organization=org, role=org.roles.get(name=role), is_primary=True, is_active=True
        )
        return user

    @classmethod
    def _login(cls, user, ip, agent, action=AuditAction.LOGIN):
        AuditLog.objects.create(user=user, action=action, ip_address=ip, user_agent=agent)

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _total(self, **params):
        return stats.page(self.org, stats.parse_filters(params))["total"]


@override_settings(**ZONE)
class LoginStatsFilterTests(_LoginStatsBase):
    def test_scope_is_this_organization_only(self):
        self.assertEqual(self._total(), 4)  # stranger (başqa təşkilat) və çıxış sətri sayılmır
        self.assertEqual(self._total(ls_event="logout"), 1)

    def test_kind_role_and_user_filters(self):
        self.assertEqual(self._total(ls_kind="student"), 3)
        self.assertEqual(self._total(ls_kind="teacher"), 1)
        self.assertEqual(self._total(ls_kind="staff"), 0)
        self.assertEqual(self._total(ls_role="teacher"), 1)
        self.assertEqual(self._total(ls_q="Tələbəyev"), 2)
        self.assertEqual(self._total(ls_q="@ls_student"), 2)  # dəqiq: ls_student2 düşmür
        self.assertEqual(self._total(ls_q="ls_student"), 3)

    def test_ip_zone_and_agent_filters(self):
        self.assertEqual(self._total(ls_ip="85.132.7.7"), 2)
        self.assertEqual(self._total(ls_ip="10.1."), 2)
        self.assertEqual(self._total(ls_zone="internal"), 2)
        self.assertEqual(self._total(ls_zone="external"), 2)
        self.assertEqual(self._total(ls_browser="chrome"), 2)
        self.assertEqual(self._total(ls_browser="edge"), 1)
        self.assertEqual(self._total(ls_browser="safari"), 1)
        self.assertEqual(self._total(ls_os="ios"), 1)
        self.assertEqual(self._total(ls_os="windows"), 2)
        self.assertEqual(self._total(ls_device="mobile"), 2)
        self.assertEqual(self._total(ls_device="desktop"), 2)

    def test_row_without_ip_is_unknown_not_external(self):
        with bypass_rls():
            self._login(self.student2, None, CHROME_WIN)
        self.assertEqual(self._total(ls_zone="unknown"), 1)
        self.assertEqual(self._total(ls_zone="external"), 2)
        self.assertEqual(stats.zone_key(None), "unknown")
        zones = {item["key"]: item["count"] for item in stats.summary(self.org, stats.parse_filters({}))["by_zone"]}
        self.assertEqual(zones, {"internal": 2, "external": 2, "unknown": 1})

    def test_date_filter(self):
        tomorrow = (timezone.localdate() + datetime.timedelta(days=1)).isoformat()
        self.assertEqual(self._total(ls_from=tomorrow), 0)
        self.assertEqual(self._total(ls_to=timezone.localdate().isoformat()), 4)

    def test_summary(self):
        data = stats.summary(self.org, stats.parse_filters({}))
        self.assertEqual((data["total"], data["users"], data["ips"]), (4, 3, 3))
        self.assertEqual(data["internal_share"], 50)
        self.assertEqual(data["mobile_share"], 50)
        kinds = {item["key"]: item["count"] for item in data["by_kind"]}
        self.assertEqual(kinds, {"student": 3, "teacher": 1})
        shared = next(item for item in data["top_ips"] if item["key"] == "85.132.7.7")
        self.assertEqual((shared["count"], shared["users"]), (2, 2))
        self.assertEqual(data["top_users"][0]["username"], "ls_student")


@override_settings(**ZONE)
class LoginStatsSectionTests(_LoginStatsBase):
    def test_rim_head_sees_menu_panel_and_track_links(self):
        client = self._client(self.rim)
        page = client.get(reverse("accounts:profile"), {"section": SECTION})
        self.assertContains(page, f'data-profile-section-panel="{SECTION}"')
        self.assertContains(page, f'data-section="{SECTION}"')
        html = client.get(reverse("accounts:profile_section_fragment", args=[SECTION])).json()["html"]
        self.assertIn("data-lgs-root", html)
        self.assertIn("Murad Tələbəyev", html)
        self.assertIn("ls_q=%40ls_student", html)  # istifadəçinin izi
        self.assertIn("ls_ip=85.132.7.7", html)  # IP-nin izi
        self.assertIn("Edge 131", html)
        self.assertNotIn("ls_stranger", html)
        self.assertIn(reverse("accounts:login_stats_export"), html)

    def test_hidden_and_refused_for_others(self):
        for user in (self.teacher, self.student, self.rim_staff):
            with self.subTest(user=user.username):
                client = self._client(user)
                page = client.get(reverse("accounts:profile"), {"section": SECTION})
                self.assertNotContains(page, f'data-profile-section-panel="{SECTION}"')
                self.assertNotContains(page, f'data-section="{SECTION}"')
                self.assertEqual(client.get(reverse("accounts:login_stats_export")).status_code, 403)

    def test_export_is_xlsx_and_audited(self):
        response = self._client(self.rim).get(reverse("accounts:login_stats_export"), {"ls_kind": "student"})
        self.assertEqual(response.status_code, 200)
        self.assertIn("spreadsheetml", response["Content-Type"])
        self.assertTrue(response.content.startswith(b"PK"))
        with bypass_rls():
            log = AuditLog.objects.get(resource_type="accounts.login_stats", user=self.rim)
        self.assertEqual(log.new_values["rows"], 3)
