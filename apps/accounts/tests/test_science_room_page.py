"""Laboratoriya otağı (2026-12-04) — tam pəncərəli səhifə, dəhliz qapıları, dərin keçid və İT otağı.

Yoxlanılır: səhifənin qapısı (anonim → giriş, bölməsi olmayan → 403, icazəli → 200), yan menyusuz
nazik çərçivə, ``?room=&open=`` dərin keçidinin yalnız tanınan dəyərlərlə data-atributlara düşməsi,
qapıların / kartların backend siyahıları ilə uyğunluğu və İT ssenarilərinin saxlama API-sində tanınması.
"""

import json
import re
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.template.loader import render_to_string
from django.test import RequestFactory, TestCase, override_settings
from django.urls import reverse

from apps.labs.models import SCIENCE_EXPERIMENTS
from apps.labs.models.science_room import SCIENCE_ROOMS, science_deep_link

User = get_user_model()


def _attr(html: str, name: str) -> str:
    match = re.search(rf'\b{name}="([^"]*)"', html)
    assert match, f"{name} atributu tapılmadı"
    return match.group(1)


class ScienceRoomPageTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sr_page", "sr_page@example.com", "StrongPass123!", first_name="Aysel")
        self.client.force_login(self.user)
        self.url = reverse("accounts:science_room_page")
        patcher = mock.patch("apps.accounts.views.science_room_saves.profile_section_allowed", return_value=True)
        self.section_allowed = patcher.start()
        self.addCleanup(patcher.stop)
        cache.clear()

    def test_url_is_the_contract_path(self):
        self.assertEqual(self.url, "/accounts/profile/lab/")

    def test_anonymous_is_sent_to_login(self):
        self.client.logout()
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 302)
        self.assertIn(reverse("accounts:login"), res["Location"])

    def test_user_without_the_section_gets_403(self):
        self.section_allowed.return_value = False
        self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_post_is_not_allowed(self):
        self.assertEqual(self.client.post(self.url).status_code, 405)

    def test_allowed_user_gets_the_panel_in_a_slim_chrome(self):
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        html = res.content.decode()
        self.assertEqual(_attr(html, "data-standalone"), "1")
        self.assertEqual(_attr(html, "data-page-url"), self.url)
        self.assertEqual(_attr(html, "data-saves-url"), reverse("accounts:science_saves"))
        self.assertEqual((_attr(html, "data-initial-room"), _attr(html, "data-initial-open")), ("", ""))
        # Nazik çərçivə: «Kabinetə qayıt» var, kabinetin yan menyusu / qlobal başlıq / footer yoxdur.
        self.assertIn(f'href="{reverse("accounts:profile")}?section=science-room"', html)
        self.assertIn("srp-bar", html)
        self.assertIn("Aysel", html)
        for absent in ("sidebar-menu", "blog-header__nav", "data-profile-sidebar", 'id="ai-assistant'):
            self.assertNotIn(absent, html)
        # Panel görünən vəziyyətdə gəlir və qabıq modulu yüklənir.
        self.assertRegex(html, r'class="profile-section-panel\s+is-active"')
        self.assertIn("labs/science_room/room.js", html)
        self.assertIn("labs/science_room/room_page.css", html)
        for sheet in ("core", "rack", "terminal", "server", "endpoints"):
            self.assertIn(f"labs/science_room/itlab/css/{sheet}.css", html)

    def test_deep_link_is_reflected_in_data_attributes(self):
        html = self.client.get(self.url, {"room": "it", "open": "it_lan"}).content.decode()
        self.assertEqual((_attr(html, "data-initial-room"), _attr(html, "data-initial-open")), ("it", "it_lan"))
        html = self.client.get(self.url, {"room": "chemistry"}).content.decode()
        self.assertEqual((_attr(html, "data-initial-room"), _attr(html, "data-initial-open")), ("chemistry", ""))

    def test_unknown_deep_link_values_are_ignored(self):
        html = self.client.get(self.url, {"room": "alchemy", "open": '"><script>alert(1)</script>'}).content.decode()
        self.assertEqual((_attr(html, "data-initial-room"), _attr(html, "data-initial-open")), ("", ""))
        self.assertNotIn("alert(1)", html)

    def test_history_map_is_open_and_can_be_switched_off(self):
        """«Zaman xəritəsi» sahibin qərarı ilə açıqdır (2026-12-25); açar söndürüləndə kart heç kimə yazılmır."""
        query = {"room": "history", "open": "hist_map"}
        self.assertIn('data-experiment="hist_map"', self.client.get(self.url, query).content.decode())
        with override_settings(LAB_HISTORY_MAP_ENABLED=False):
            html = self.client.get(self.url, query).content.decode()
        self.assertIn('data-experiment="hist_votes"', html)
        self.assertNotIn('data-experiment="hist_map"', html)

    def test_doors_and_cards_match_the_backend_lists(self):
        html = self.client.get(self.url).content.decode()
        # Qapılar dəhlizdə istiqamətlərə bölünüb (2026-12-26): sıra fərqlidir, tərkib isə eynidir — təkrar və əskik qapı yoxdur.
        self.assertEqual(sorted(re.findall(r'data-door="(\w+)"', html)), sorted(SCIENCE_ROOMS))
        cards = re.findall(r'data-subject="(\w+)" data-experiment="(\w+)"', html)
        self.assertEqual(sorted(experiment for _subject, experiment in cards), sorted(SCIENCE_EXPERIMENTS))
        self.assertLessEqual({subject for subject, _experiment in cards}, set(SCIENCE_ROOMS))
        self.assertEqual({e for s, e in cards if s == "it"}, {e for e in SCIENCE_EXPERIMENTS if e.startswith("it_")})
        # Hər qapının otaq adı və ekran oxuyucusu elanı var; «Yeni tabda aç» real keçiddir.
        self.assertEqual(len(re.findall(r'data-door-announce="[^"]+"', html)), len(SCIENCE_ROOMS))
        self.assertGreaterEqual(len(re.findall(r'<a [^>]*data-newtab target="_blank" rel="noopener"', html)), 3)
        self.assertNotIn("data-filter=", html)

    def test_it_scenarios_are_accepted_by_the_saves_api(self):
        url = reverse("accounts:science_saves")
        for experiment in ("it_lan", "it_sandbox"):
            res = self.client.post(
                url,
                data=json.dumps({"experiment": experiment, "autosave": True, "state": {"data": {}, "tasks": ["a"]}}),
                content_type="application/json",
            )
            self.assertEqual(res.status_code, 200, experiment)
        done = {a["experiment"]: a["tasks_done"] for a in self.client.get(url).json()["autosaves"]}
        self.assertEqual(done, {"it_lan": 1, "it_sandbox": 1})


class SciencePanelContextTest(TestCase):
    """Eyni panel kabinet bölməsində: dərin keçid sorğudan oxunur, ``data-standalone`` boşdur."""

    def render(self, query: str, **flags) -> str:
        request = RequestFactory().get(f"/accounts/profile/?section=science-room{query}")
        for key, value in flags.items():
            setattr(request, key, value)
        return render_to_string(
            "labs/science_room/panel.html",
            {"allowed_sections": {"science-room"}, "active_section": "science-room"},
            request=request,
        )

    def test_section_context_reads_the_deep_link_from_the_request(self):
        html = self.render("&room=astronomy&open=kepler")
        self.assertEqual(_attr(html, "data-standalone"), "")
        self.assertEqual((_attr(html, "data-initial-room"), _attr(html, "data-initial-open")), ("astronomy", "kepler"))
        self.assertEqual(_attr(html, "data-view-as"), "")
        html = self.render("&room=nope&open=nope")
        self.assertEqual((_attr(html, "data-initial-room"), _attr(html, "data-initial-open")), ("", ""))

    def test_view_as_flag_is_passed_to_the_panel(self):
        self.assertEqual(_attr(self.render("", is_view_as=True), "data-view-as"), "1")

    def test_deep_link_helper_keeps_only_known_ids(self):
        self.assertEqual(science_deep_link({"room": "it", "open": "it_sandbox"}), {"room": "it", "open": "it_sandbox"})
        self.assertEqual(science_deep_link({"room": "IT", "open": "../x"}), {"room": "", "open": ""})
        self.assertEqual(science_deep_link(None), {"room": "", "open": ""})
        self.assertEqual(science_deep_link({}), {"room": "", "open": ""})
