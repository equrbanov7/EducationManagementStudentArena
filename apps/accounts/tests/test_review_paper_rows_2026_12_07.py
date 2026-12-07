"""«Dəyərləndirilmiş nəticələr» — kağız (yazılı / praktiki) imtahan sətirləri (sahib 2026-12-07).

Sahib: «Növ: Yazılı + Mərhələ: Midterm seçəndə heç nə gəlmir, amma imtahan mərkəzi balları daxil edir» —
«İmtahan balının daxil edilməsi» ekranından köçürülən ballar (``ExamScoreSheet`` + ``ExamScoreEntry``) indi sətirdir:
hər (qeydiyyat, mərhələ) üçün bir sətir, son yazının balı; növ / mərhələ süzgəcləri vərəqdən; mərkəz hamısını, müəllim
öz açılışını görür, kənar müəllim heç nə.
"""

from __future__ import annotations

from decimal import Decimal

from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar.models import ExamScoreEntry, ExamScoreSheet
from apps.registrar.tests.test_analytics import User, _AnalyticsBase
from core.rls import bypass_rls

FRAGMENT = "accounts:profile_section_fragment"


class ReviewResultsPaperRowsTest(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.center = User.objects.create_user("rpr_center", "rpr_center@qku.edu.az", "pw")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_staff")
            cls.stranger = User.objects.create_user("rpr_t2", "rpr_t2@qku.edu.az", "pw")
            _assign_user_to_org(cls.stranger, cls.org, ProfileRole.TEACHER, "teacher")
            written = ExamScoreSheet.objects.create(
                organization=cls.org,
                offering=cls.offering,
                created_by_name="rpr",
                assessment="midterm",
                exam_kind="written",
                examiner_name="Yoxlayan Müəllim",
            )
            practical = ExamScoreSheet.objects.create(
                organization=cls.org,
                offering=cls.offering,
                created_by_name="rpr",
                assessment="final",
                exam_kind="practical",
            )
            first, second = cls.enrollments["an_student0"], cls.enrollments["an_student1"]
            for enrollment, score in ((first, "18"), (second, "12")):
                ExamScoreEntry.objects.create(
                    organization=cls.org,
                    enrollment=enrollment,
                    assessment="midterm",
                    new_score=Decimal(score),
                    entered_by_name="rpr",
                    sheet=written,
                )
            # Sonrakı düzəliş (vərəqsiz) — sətir SON balı göstərir.
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=first,
                assessment="midterm",
                kind="correction",
                old_score=Decimal("18"),
                new_score=Decimal("20"),
                entered_by_name="rpr",
            )
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=first,
                assessment="final",
                new_score=Decimal("40"),
                entered_by_name="rpr",
                sheet=practical,
            )

    def _items(self, user, **params):
        self.client.force_login(user)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()
        url = reverse(FRAGMENT, kwargs={"section": "review-results"})
        response = self.client.get(url, params, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(response.status_code, 200)
        rows = list(response.context["evaluated_review_page_obj"].paginator.object_list)
        return response, [row for row in rows if row["type"] == "paper"]

    def test_written_midterm_filter_shows_paper_rows_with_latest_score(self):
        response, rows = self._items(self.center, evaluated_type="exam_written", evaluated_stage="midterm")
        scores = sorted((row["student"].username, row["score_display"]) for row in rows)
        self.assertEqual(scores, [("an_student0", "20"), ("an_student1", "12")])
        self.assertTrue(all(row["evaluator_display"] == "Yoxlayan Müəllim" for row in rows))
        self.assertIn("section=exam-score-entry", rows[0]["action_url"])
        html = response.json()["html"]
        self.assertIn("Midterm", html)
        self.assertIn("Yazılı", html)

    def test_practical_and_stage_filters(self):
        _, practical = self._items(self.center, evaluated_type="exam_coding")
        self.assertEqual([(row["exam_category"], row["score_display"]) for row in practical], [("final", "40")])
        _, tests = self._items(self.center, evaluated_type="exam_test")
        self.assertEqual(tests, [])
        _, quiz = self._items(self.center, evaluated_stage="quiz")
        self.assertEqual(quiz, [])
        _, all_rows = self._items(self.center)
        self.assertEqual(len(all_rows), 3)

    def test_teacher_sees_own_offering_only(self):
        _, own = self._items(self.teacher, evaluated_stage="midterm")
        self.assertEqual(len(own), 2)
        journal = reverse("registrar:journal_detail", args=[self.offering.pk])
        self.assertTrue(own[0]["action_url"].startswith(journal))
        _, other = self._items(self.stranger)
        self.assertEqual(other, [])
