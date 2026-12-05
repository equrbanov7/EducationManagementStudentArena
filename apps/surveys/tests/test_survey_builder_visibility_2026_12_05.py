"""Sahib 2026-12-05 (ikinci tələb): «mən seçmədiyim biri onu görməsin — sorğu qurucusu, nəticəsi, hər şeyində;
amma mən seçmişəmsə onda görünəcək».

* seçilməmiş idarəçi (``survey.manage``, məs. keyfiyyət rəhbəri) — qurucu siyahısında sorğunun adı yoxdur,
  redaktor açılmır, ayar / sual / əməliyyat / önbaxış 404;
* ayarlarda şöbəsi seçilmiş idarəçi — siyahıda var, yalnız «Nəticələr» (oxu), əməliyyat düymələri yox, POST 404;
* şöbə üzvü istisna edilibsə (sağ siyahıda işarəsi götürülüb) — heç nə görmür;
* sağ siyahı: seçilmiş şöbənin üzvləri ``member`` ilə əvvəldə, etiket «Soyad Ad Ata adı · istifadəçi adı»,
  ``count=1`` görəcəklərin sayını verir;
* sahibin şəxsi paneli defolt bağlıdır.
"""

from __future__ import annotations

from django.test import TestCase
from django.urls import reverse

from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_access import can_view_survey_results, clean_viewers, unit_member_ids
from core.rls import bypass_rls

from .builder_world import make_survey, manager
from .factories import client_for, member
from .results_world import build_results_world
from .test_survey_live_results_2026_12_02 import seed

PROFILE = "/accounts/profile/"
BUILDER = PROFILE + "?section=surveys-builder"
TITLE = "Gizli xidmət sorğusu"


class SurveyBuilderVisibilityTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_results_world("svvis")
        w = cls.w
        org = w["org"]
        with bypass_rls():
            cls.creator = manager(w, "qch")
            cls.outsider = manager(w, "qch_out")
            cls.unit_manager = member(org, "svvis_qch_unit", "quality_control_head", unit=w["chair_a"])
            cls.rim_staff = member(org, "svvis_rim_staff", "rim_staff")
            profile = w["teacher_e"].profile
            profile.patronymic = "Vüqar oğlu"
            profile.save(update_fields=["patronymic"])
        cls.survey = make_survey(w, title=TITLE, anonymous=False, k=3)
        seed(cls.survey, 4)
        with bypass_rls():
            builder.close(cls.survey)
        cls.survey.refresh_from_db()

    def _grant(self, viewers):
        with bypass_rls():
            self.survey.results_viewers = viewers
            self.survey.save(update_fields=["results_viewers"])

    def _get(self, user, url):
        return client_for(self.w["org"], user).get(url)

    def _post(self, user, name, data):
        return client_for(self.w["org"], user).post(reverse(name, args=[self.survey.pk]), data)

    def _editor(self, user, tab="results"):
        return self._get(user, BUILDER + f"&survey={self.survey.pk}&tab={tab}&status=all")

    # ── seçilməmiş idarəçi ────────────────────────────────────────────────

    def test_unselected_manager_sees_nothing_anywhere(self):
        self._grant({})
        for user in (self.outsider, self.unit_manager):
            with self.subTest(user.username):
                listing = self._get(user, BUILDER + "&status=all")
                self.assertEqual(listing.status_code, 200)
                self.assertNotContains(listing, TITLE)
                for tab in ("settings", "questions", "results"):
                    self.assertNotContains(self._editor(user, tab), TITLE)
                self.assertEqual(self._post(user, "surveys:builder_update", {"title": "x"}).status_code, 404)
                self.assertEqual(self._post(user, "surveys:builder_action", {"action": "archive"}).status_code, 404)
                self.assertEqual(self._post(user, "surveys:builder_questions", {"op": "add_page"}).status_code, 404)
                preview = self._get(user, reverse("surveys:preview", args=[self.survey.pk]))
                self.assertEqual(preview.status_code, 404)
        with bypass_rls():
            self.survey.refresh_from_db()
        self.assertEqual(self.survey.title, TITLE)
        self.assertEqual(self.survey.status, "closed")

    def test_creator_still_manages(self):
        self._grant({})
        listing = self._get(self.creator, BUILDER + "&status=all")
        self.assertContains(listing, TITLE)
        page = self._editor(self.creator, "settings")
        self.assertContains(page, 'name="viewers_form"')
        self.assertContains(page, "data-svbv-people")
        self.assertContains(page, 'value="archive"')

    # ── seçilmiş şöbə ─────────────────────────────────────────────────────

    def test_selected_unit_manager_reads_results_only(self):
        self._grant({"units": [str(self.w["chair_a"].pk)], "users": []})
        listing = self._get(self.unit_manager, BUILDER + "&status=all")
        self.assertContains(listing, TITLE)
        self.assertNotContains(listing, f'survey={self.survey.pk}"')  # «Redaktə et» linki yoxdur
        page = self._editor(self.unit_manager, "settings")  # ayarlar istənsə də nəticəyə düşür
        self.assertContains(page, "svb-bars__row")
        self.assertContains(page, "svb-head__readonly")
        self.assertNotContains(page, 'value="archive"')
        self.assertNotContains(page, 'name="viewers_form"')
        self.assertNotContains(page, "svb-resp-title")
        self.assertEqual(
            self._post(self.unit_manager, "surveys:builder_action", {"action": "archive"}).status_code, 404
        )
        # Başqa idarəçi yenə görmür.
        self.assertNotContains(self._get(self.outsider, BUILDER + "&status=all"), TITLE)

    def test_excluded_member_is_denied(self):
        w = self.w
        self._grant({"units": [str(w["chair_a"].pk)], "users": [], "excluded": [self.unit_manager.pk]})
        self.unit_manager._active_organization = w["org"]
        w["teacher_a"]._active_organization = w["org"]
        with bypass_rls():
            self.assertFalse(can_view_survey_results(self.survey, self.unit_manager))
            self.assertTrue(can_view_survey_results(self.survey, w["teacher_a"]))
        self.assertNotContains(self._get(self.unit_manager, BUILDER + "&status=all"), TITLE)
        # Şəxs ayrıca seçilibsə istisna sayılmır.
        self._grant(
            {"units": [str(w["chair_a"].pk)], "users": [self.unit_manager.pk], "excluded": [self.unit_manager.pk]}
        )
        with bypass_rls():
            self.assertTrue(can_view_survey_results(self.survey, self.unit_manager))

    def test_clean_viewers_keeps_excluded_only_for_members(self):
        w = self.w
        raw = {
            "units": [str(w["chair_a"].pk)],
            "users": [],
            "excluded": [w["teacher_a"].pk, w["teacher_b"].pk, w["students"][0].pk],
        }
        with bypass_rls():
            self.assertEqual(clean_viewers(w["org"].pk, raw)["excluded"], [w["teacher_a"].pk])
            self.assertEqual(clean_viewers(w["org"].pk, {"units": [], "excluded": [w["teacher_a"].pk]})["excluded"], [])

    # ── sağ siyahı ────────────────────────────────────────────────────────

    def test_candidates_members_first_with_patronymic_and_count(self):
        w = self.w
        url = reverse("surveys:builder_viewer_candidates", args=[self.survey.pk])
        unit = str(w["chair_a"].pk)
        with bypass_rls():
            members = unit_member_ids(w["org"].pk, [unit])
        self.assertIn(w["teacher_a"].pk, members)
        self.assertNotIn(w["teacher_b"].pk, members)
        data = self._get(self.creator, url + f"?units={unit}").json()
        ids = [int(row["id"]) for row in data["results"]]
        self.assertTrue(ids)
        self.assertEqual(set(ids), members & set(ids))
        self.assertTrue(all(row["member"] for row in data["results"]))
        labels = {int(row["id"]): row["text"] for row in data["results"]}
        self.assertIn("Vüqar oğlu", labels[w["teacher_e"].pk])
        self.assertTrue(labels[w["teacher_e"].pk].endswith(f"· {w['teacher_e'].username}"))
        mixed = self._get(self.creator, url + f"?units={unit}&q=svvis&limit=30").json()["results"]
        flags = [row["member"] for row in mixed]
        self.assertEqual(flags, sorted(flags, reverse=True))  # üzvlər əvvəldə
        count = self._get(
            self.creator,
            url + f"?count=1&units={unit}&users={w['teacher_d'].pk}&excluded={w['teacher_a'].pk}",
        ).json()
        self.assertEqual(count["will_see"], len(members - {w["teacher_a"].pk}) + 1)

    # ── RİM ────────────────────────────────────────────────────────────────

    def test_rim_staff_sees_and_edits_every_survey(self):
        """Sahib 2026-12-05: «RİM də bütün sorğuların nəticələrini, hər şeyini görə bilsin, redaktə də edə bilsin»."""
        self._grant({})
        listing = self._get(self.rim_staff, BUILDER + "&status=all")
        self.assertContains(listing, TITLE)
        settings = self._editor(self.rim_staff, "settings")
        self.assertContains(settings, 'name="viewers_form"')
        self.assertContains(settings, 'value="archive"')
        results = self._editor(self.rim_staff, "results")
        self.assertContains(results, "svb-bars__row")
        running = make_survey(self.w, title="Davam edən RİM sorğusu", anonymous=True, k=3)
        seed(running, 4)
        page = self._get(self.rim_staff, BUILDER + f"&survey={running.pk}&tab=results")
        self.assertNotContains(page, "data-svb-results-locked")
        response = self._post(self.rim_staff, "surveys:builder_action", {"action": "archive"})
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            self.survey.refresh_from_db()
        self.assertEqual(self.survey.status, "archived")

    # ── sahibin paneli ────────────────────────────────────────────────────

    def test_owner_panel_collapsed_by_default(self):
        from django.template.loader import render_to_string

        html = render_to_string(
            "surveys/builder/_owner_panel.html",
            {"own": {"reveal": False, "can_reveal": True, "toggle_url": "#", "count": 0, "participants": []}},
        )
        self.assertIn('<details class="svb-card svb-owner" id="svb-owner" data-svb-owner>', html)
        self.assertIn("Kim nə cavab verib", html)
        self.assertIn("Cavabların sahiblərini göstər", html)
        self.assertNotIn(" open", html)
        opened = render_to_string(
            "surveys/builder/_owner_panel.html",
            {
                "own": {
                    "reveal": True,
                    "can_reveal": True,
                    "toggle_url": "#",
                    "count": 0,
                    "participants": [],
                    "revealed": {"rows": [], "questions": []},
                }
            },
        )
        self.assertIn('id="svb-owner" open', opened)
        self.assertIn("Cavabların sahiblərini gizlət", opened)
