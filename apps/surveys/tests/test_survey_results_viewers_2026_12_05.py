"""Sahib 2026-12-05: ümumi sorğunun nəticəsini YARADAN + RİM rəhbəri + ayarlarda seçilən şöbə / şəxs görür.

Rollar (hər biri ekran, siyahı, CSV / XLSX ixracı üzrə):

* yaradan (``created_by``, keyfiyyət rəhbəri) — tam nəticə, şəxsli sorğuda respondentlər, siyahını dəyişir;
* RİM rəhbəri (``ikt_rehber``) — eyni;
* başqa idarəçi (``survey.manage``) — sorğunu HEÇ YERDƏ görmür (qurucu siyahısı, redaktor, əməliyyatlar 404);
* icazə verilmiş vahidin üzvü (kafedra müdiri / müəllim, alt vahid daxil) və seçilmiş şəxs — yalnız aqreqat;
* icazəsiz (rektor ``*``, dekan — seçilmiş vahidin YUXARISI, keyfiyyət əməkdaşı, başqa kafedra müəllimi,
  tələbə) — heç nə, ixrac 403;
* müəllim qiymətləndirməsinin əhatə qaydası (kafedra müdiri → öz kafedrası) dəyişmir.
"""

from __future__ import annotations

from django.test import TestCase
from django.urls import reverse

from apps.audit.models import AuditLog
from apps.surveys.models import SurveySubmission
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_access import (
    can_edit_viewers,
    can_view_survey_results,
    clean_viewers,
    viewable_surveys,
)
from apps.surveys.services.survey_results import finished_general_surveys, visible_results_state
from core.rls import bypass_rls

from .builder_world import make_survey, manager
from .factories import client_for, member
from .results_world import build_results_world
from .test_survey_live_results_2026_12_02 import seed

PROFILE = "/accounts/profile/"
SECTION = PROFILE + "?section=evaluation-results"
INBOX = PROFILE + "?section=surveys-inbox"
VIEW = "data-svr-survey-result"
DENIED = "data-svb-results-denied"
BARS = "svb-bars__row"
RESPONDENTS = "svb-resp-title"
TITLE = "Bitmiş xidmət sorğusu"


class SurveyResultsViewersTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_results_world("svview")
        w = cls.w
        org = w["org"]
        with bypass_rls():
            cls.creator = manager(w, "qch_creator")
            cls.other_manager = manager(w, "qch_other")
            cls.rim = member(org, "svview_rim", "ikt_rehber")
        cls.survey = make_survey(w, title=TITLE, anonymous=False, k=3)
        cls.running = make_survey(w, title="Davam edən xidmət sorğusu", anonymous=False, k=3)
        seed(cls.survey, 4)
        seed(cls.running, 4)
        with bypass_rls():
            first = SurveySubmission.objects.filter(survey=cls.survey).order_by("pk").first()
            first.respondent = w["students"][0]
            first.save(update_fields=["respondent"])
            for survey in (cls.survey, cls.running):
                survey.created_by = cls.creator
                survey.results_viewers = {"units": [str(w["chair_a"].pk)], "users": [w["teacher_d"].pk]}
                survey.save(update_fields=["created_by", "results_viewers"])
            builder.close(cls.survey)
        cls.survey.refresh_from_db()

    # ── köməkçilər ─────────────────────────────────────────────────────────

    def _get(self, user, url):
        return client_for(self.w["org"], user).get(url)

    def _tab(self, user, tab="results"):
        return self._get(user, PROFILE + f"?section=surveys-builder&survey={self.survey.pk}&tab={tab}")

    def _exports(self, user):
        csv_url = reverse("surveys:builder_export", args=[self.survey.pk])
        xlsx_url = reverse("surveys:builder_export_xlsx", args=[self.survey.pk]) + "?mode=summary"
        return self._get(user, csv_url), self._get(user, xlsx_url)

    def _can(self, user):
        user._active_organization = self.w["org"]  # middleware-in işi (RİM rəhbəri rolu aktiv təşkilatda)
        with bypass_rls():
            return can_view_survey_results(self.survey, user)

    # ── servis matrisi ────────────────────────────────────────────────────

    def test_access_matrix(self):
        w = self.w
        allowed = {
            "creator": self.creator,
            "rim": self.rim,
            "chair_head (vahid)": w["chair_head"],
            "teacher_a (vahid)": w["teacher_a"],
            "teacher_d (şəxs)": w["teacher_d"],
        }
        denied = {
            "other_manager": self.other_manager,
            "rector": w["rector"],
            "dean (yuxarı vahid)": w["dean"],
            "qc_staff": w["qc_staff"],
            "teacher_b (başqa kafedra)": w["teacher_b"],
            "student": w["students"][0],
        }
        for label, user in allowed.items():
            with self.subTest(label):
                self.assertTrue(self._can(user))
        for label, user in denied.items():
            with self.subTest(label):
                self.assertFalse(self._can(user))
        for user in (self.creator, self.rim, self.other_manager, w["chair_head"]):
            user._active_organization = w["org"]
        with bypass_rls():
            self.assertTrue(can_edit_viewers(self.survey, self.creator))
            self.assertTrue(can_edit_viewers(self.survey, self.rim))
            self.assertFalse(can_edit_viewers(self.survey, self.other_manager))
            self.assertFalse(can_edit_viewers(self.survey, w["chair_head"]))

    def test_subunit_grant_and_list_helper(self):
        """Fakültə seçiləndə alt kafedraların üzvləri də görür; siyahı köməkçisi eyni nəticəni verir."""
        w = self.w
        self.rim._active_organization = w["org"]
        with bypass_rls():
            self.survey.results_viewers = {"units": [str(w["faculty"].pk)], "users": []}
            self.assertTrue(can_view_survey_results(self.survey, w["teacher_b"]))
            self.assertTrue(can_view_survey_results(self.survey, w["dean"]))
            self.assertFalse(can_view_survey_results(self.survey, w["teacher_d"]))
            self.survey.refresh_from_db()
            finished = finished_general_surveys(w["org"])
            self.assertEqual([s.pk for s in viewable_surveys(finished, w["teacher_a"])], [self.survey.pk])
            self.assertEqual(viewable_surveys(finished, w["teacher_b"]), [])
            self.assertEqual([s.pk for s in viewable_surveys(finished, self.rim)], [self.survey.pk])

    def test_clean_viewers_drops_students_groups_and_foreign(self):
        w = self.w
        raw = {
            "units": [str(w["chair_a"].pk), str(w["group"].pk), "not-a-uuid"],
            "users": [w["teacher_a"].pk, w["students"][0].pk, 999999, "x"],
        }
        with bypass_rls():
            cleaned = clean_viewers(w["org"].pk, raw)
        self.assertEqual(cleaned, {"units": [str(w["chair_a"].pk)], "users": [w["teacher_a"].pk], "excluded": []})

    # ── qurucu tab-ı ─────────────────────────────────────────────────────

    def test_creator_and_rim_see_full_results_with_respondents(self):
        for user in (self.creator, self.rim):
            with self.subTest(user.username):
                page = self._tab(user)
                self.assertContains(page, BARS)
                self.assertContains(page, RESPONDENTS)
                self.assertNotContains(page, DENIED)

    def test_other_manager_sees_nothing(self):
        page = self._tab(self.other_manager)
        self.assertNotContains(page, TITLE)
        self.assertNotContains(page, DENIED)
        self.assertNotContains(page, BARS)
        self.assertNotContains(page, RESPONDENTS)
        csv, xlsx = self._exports(self.other_manager)
        self.assertEqual(csv.status_code, 403)
        self.assertEqual(xlsx.status_code, 403)

    def test_settings_viewers_block_editable_only_for_creator(self):
        mine = self._tab(self.creator, "settings")
        self.assertContains(mine, 'name="viewers_form"')
        self.assertContains(mine, "data-svbv-people")
        self.assertContains(mine, 'name="viewer_users" value="%s"' % self.w["teacher_d"].pk)
        theirs = self._tab(self.other_manager, "settings")
        self.assertNotContains(theirs, "data-svb-viewers")
        self.assertNotContains(theirs, 'name="viewers_form"')

    def test_other_manager_cannot_change_viewers(self):
        url = reverse("surveys:builder_update", args=[self.survey.pk])
        response = client_for(self.w["org"], self.other_manager).post(
            url,
            {"title": TITLE, "viewers_form": "1", "viewer_users": [self.other_manager.pk], "closes_on": ""},
        )
        self.assertEqual(response.status_code, 404)
        with bypass_rls():
            self.survey.refresh_from_db()
        self.assertNotIn(self.other_manager.pk, self.survey.results_viewers.get("users", []))
        candidates = reverse("surveys:builder_viewer_candidates", args=[self.survey.pk])
        self.assertEqual(self._get(self.other_manager, candidates).status_code, 404)

    def test_creator_changes_viewers_with_audit(self):
        w = self.w
        url = reverse("surveys:builder_update", args=[self.running.pk])
        client_for(w["org"], self.creator).post(
            url,
            {
                "title": self.running.title,
                "closes_on": self.running.closes_on.isoformat(),
                "obligation": "voluntary",
                "gate_policy": self.running.gate_policy,
                "defer_days": self.running.defer_days,
                "viewers_form": "1",
                "viewer_units": [str(w["chair_b"].pk)],
                "viewer_users": [str(w["teacher_e"].pk), str(w["students"][0].pk)],
            },
        )
        with bypass_rls():
            self.running.refresh_from_db()
            self.assertEqual(
                self.running.results_viewers,
                {"units": [str(w["chair_b"].pk)], "users": [w["teacher_e"].pk], "excluded": []},
            )
            log = AuditLog.objects.filter(resource_type="surveys.survey", resource_id=str(self.running.pk)).latest(
                "created_at"
            )
        self.assertIn("results_viewers", log.changes)
        self.assertIn("Kafedra B", str(log.changes))

    def test_form_without_marker_keeps_viewers(self):
        url = reverse("surveys:builder_update", args=[self.running.pk])
        client_for(self.w["org"], self.creator).post(
            url, {"title": self.running.title, "closes_on": self.running.closes_on.isoformat()}
        )
        with bypass_rls():
            self.running.refresh_from_db()
        self.assertEqual(self.running.results_viewers["users"], [self.w["teacher_d"].pk])

    def test_candidates_search(self):
        url = reverse("surveys:builder_viewer_candidates", args=[self.survey.pk])
        data = self._get(self.creator, url + "?q=svview_te").json()
        ids = {row["id"] for row in data["results"]}
        self.assertIn(str(self.w["teacher_e"].pk), ids)
        everyone = self._get(self.creator, url + "?q=svview&limit=30").json()
        self.assertNotIn(str(self.w["students"][0].pk), {row["id"] for row in everyone["results"]})
        empty = self._get(self.creator, url).json()
        self.assertEqual(empty["results"], [])
        self.assertEqual(empty["min_query"], 2)

    # ── «Sorğu nəticələri» bölməsi və ixrac ────────────────────────────────

    def test_granted_unit_member_with_results_key(self):
        chair = self.w["chair_head"]
        listing = self._get(chair, SECTION)
        self.assertContains(listing, TITLE)
        page = self._get(chair, SECTION + f"&er_survey={self.survey.pk}")
        self.assertContains(page, VIEW)
        self.assertContains(page, BARS)
        self.assertNotContains(page, RESPONDENTS)
        self.assertNotContains(page, "data-svb-owner")
        csv, xlsx = self._exports(chair)
        self.assertEqual(csv.status_code, 200)
        self.assertEqual(xlsx.status_code, 200)
        header = csv.content.decode("utf-8-sig").splitlines()[0]
        self.assertTrue(header.startswith("Sual"), header)

    def test_ungranted_results_key_holders_see_nothing(self):
        for user in (self.w["rector"], self.w["qc_staff"], self.w["dean"]):
            with self.subTest(user.username):
                listing = self._get(user, SECTION)
                self.assertNotContains(listing, TITLE)
                page = self._get(user, SECTION + f"&er_survey={self.survey.pk}")
                self.assertNotContains(page, VIEW)
                csv, xlsx = self._exports(user)
                self.assertEqual(csv.status_code, 403)
                self.assertEqual(xlsx.status_code, 403)

    def test_granted_person_without_results_key_uses_inbox(self):
        person = self.w["teacher_d"]
        inbox = self._get(person, INBOX)
        self.assertContains(inbox, "data-svi-result-links")
        self.assertContains(inbox, TITLE)
        page = self._get(person, INBOX + f"&sv_result={self.survey.pk}")
        self.assertContains(page, VIEW)
        self.assertContains(page, BARS)
        self.assertNotContains(page, RESPONDENTS)
        csv, xlsx = self._exports(person)
        self.assertEqual(csv.status_code, 200)
        self.assertEqual(xlsx.status_code, 200)
        self.assertNotIn(self.w["students"][0].username, csv.content.decode("utf-8-sig"))

    def test_granted_running_survey_shows_live_results(self):
        """Sahib 2026-12-08: «icazə verdim, amma aktiv olmadı» — davam edən sorğuda da icazəli şəxs / vahid
        üzvü aqreqatı görür, «Sorğular»da keçid var; yaradan, başqa idarəçi və icazəsiz şəxs üçün qayda dəyişmir."""
        for person in (self.w["teacher_d"], self.w["chair_head"]):
            with self.subTest(person.username):
                inbox = self._get(person, INBOX)
                self.assertContains(inbox, "data-svi-result-live")
                self.assertContains(inbox, f"sv_result={self.running.pk}")
                page = self._get(person, INBOX + f"&sv_result={self.running.pk}")
                self.assertContains(page, VIEW)
                self.assertNotContains(page, "data-svb-results-locked")
                self.assertContains(page, BARS)
                self.assertNotContains(page, RESPONDENTS)
                person._active_organization = self.w["org"]
                with bypass_rls():
                    # şəxsli sorğu: ``results_state`` = ``ready`` (anonim olsaydı ``live``) — kilid yoxdur.
                    self.assertEqual(visible_results_state(self.running, person), "ready")
        for user in (self.creator, self.other_manager, self.w["teacher_b"], self.w["rector"]):
            user._active_organization = self.w["org"]
            with self.subTest(user.username), bypass_rls():
                self.assertEqual(visible_results_state(self.running, user), "locked")
        self.assertNotContains(self._get(self.w["teacher_b"], INBOX), f"sv_result={self.running.pk}")
        # RİM canlı nəticəni qurucuda görür — «Sorğular»da canlı keçid təkrarlanmır.
        self.assertNotContains(self._get(self.rim, INBOX), "data-svi-result-live")

    def test_excluded_unit_member_stays_locked(self):
        with bypass_rls():
            self.running.results_viewers = {
                "units": [str(self.w["chair_a"].pk)],
                "users": [],
                "excluded": [self.w["teacher_a"].pk],
            }
            self.running.save(update_fields=["results_viewers"])
        self.w["teacher_a"]._active_organization = self.w["org"]
        with bypass_rls():
            self.assertEqual(visible_results_state(self.running, self.w["teacher_a"]), "locked")
        self.assertNotContains(self._get(self.w["teacher_a"], INBOX), "data-svi-result-live")

    def test_ungranted_teacher_and_student_inbox(self):
        for user in (self.w["teacher_b"], self.w["students"][0]):
            with self.subTest(user.username):
                inbox = self._get(user, INBOX)
                self.assertNotContains(inbox, "data-svi-result-links")
                page = self._get(user, INBOX + f"&sv_result={self.survey.pk}")
                self.assertNotContains(page, VIEW)
                csv, _xlsx = self._exports(user)
                self.assertEqual(csv.status_code, 403)

    def test_creator_csv_has_respondent_rows(self):
        csv, _xlsx = self._exports(self.creator)
        self.assertEqual(csv.status_code, 200)
        self.assertTrue(csv.content.decode("utf-8-sig").splitlines()[0].startswith("Ad"))

    def test_teacher_evaluation_scope_unchanged(self):
        """Müəllim qiymətləndirməsi kampaniyası əhatə qaydası ilə qalır (kafedra müdiri öz kafedrasını görür)."""
        page = self._get(self.w["chair_head"], SECTION)
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "data-svr-root")
        self.assertNotContains(page, "Sorğu nəticələrinə baxmaq üçün icazəniz yoxdur")
