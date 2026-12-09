"""Sahib 2026-12-09: «İmtahan balının daxil edilməsi» — yeni tabda tam səhifə, yapışan tələbə sütunu, ayrıca hover.

Yoxlanır: sol menyudakı keçid səhifəni YENİ TABDA (`target=_blank`, `rel=noopener`) `ese_full=1` ilə açır və AJAX
bölmə keçidi kimi tutulmur; `ese_full=1` ilə səhifə `.profile-page--full` alır (menyu gizlənir), eyni icazə qapıları
qalır (icazəsiz aktor bölməni görmür); bölmənin CSS / JS faylları (cədvəl, tam səhifə) yüklənir.
"""

from __future__ import annotations

from django.test import TestCase, override_settings

from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from apps.registrar.tests.test_exam_score_concession_2026_12_08 import ExamConcessionScreenTest, _Helpers
from core.rls import bypass_rls


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ExamScoreEntryFullPageTest(_Helpers, MidtermPeriodFixture, TestCase):
    _client = ExamConcessionScreenTest._client

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("esf")

    def _get(self, user, **params):
        from django.urls import reverse

        response = self._client(user).get(reverse("accounts:profile"), {"section": "exam-score-entry", **params})
        return response, response.content.decode()

    def test_sidebar_link_opens_full_page_in_new_tab(self):
        _, html = self._get(self.center)
        link = html.split("?section=exam-score-entry&amp;ese_full=1", 1)
        self.assertEqual(len(link), 2, "sol menyuda tam səhifə keçidi yoxdur")
        tag = link[1].split(">", 1)[0]
        self.assertIn('target="_blank"', tag)
        self.assertIn('rel="noopener"', tag)
        self.assertNotIn("js-profile-section-link", tag)

    def test_full_flag_hides_sidebar_and_keeps_assets(self):
        response, html = self._get(self.center, ese_full="1", ese_offering=str(self.offering.pk))
        self.assertEqual(response.status_code, 200)
        self.assertIn('class="profile-page profile-page--full"', html)
        self.assertIn("accounts/js/exam_score_entry_fullpage.js", html)
        self.assertIn("accounts/css/exam_score_entry_table.css", html)
        self.assertIn("accounts/js/exam_score_entry_draft.js", html)  # oflayn qaralama / çıxış qoruyucusu
        self.assertIn("data-ese-fullpage=", html)
        self.assertIn("ese-roster-form", html)

    def test_without_flag_page_keeps_sidebar(self):
        _, html = self._get(self.center)
        self.assertNotIn("profile-page--full", html)

    def test_other_sections_do_not_load_fullpage_script(self):
        from django.urls import reverse

        html = self._client(self.center).get(reverse("accounts:profile"), {"section": "dashboard"}).content.decode()
        self.assertNotIn("exam_score_entry_fullpage.js", html)

    def test_permission_gate_unchanged(self):
        _, html = self._get(self.teacher, ese_full="1")
        self.assertNotIn("data-ese-root", html)
