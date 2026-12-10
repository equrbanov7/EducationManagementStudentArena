"""Sahib 2026-12-06 — auditoriya təmizliyi, tədris bölməsi / ixtisas × kurs bölgüsü, RİM-in aralıq hesabatı.

* Tələbə auditoriyası: yalnız aktiv akademik qeydi QRUPLA olan; köhnə sistem bölməsinin qrupları düşür (həm
  iştirak hədəfində, həm qapı / inbox yoxlamasında), quiz test hesabları yalnız hədəfdən düşür (sahib 2026-12-10 —
  sorğunu doldura bilirlər). Müəllim / heyət dəyişmir.
* Bölgü: ``language`` (qrupun tədris bölməsi) və ``program_course`` ölçüləri — iştirakda və nəticədə.
* Davam edən anonim sorğunun aralıq Excel hesabatı: RİM rəhbəri yükləyir (fakültə / ixtisas / kurs / bölmə /
  ixtisas × kurs vərəqləri, «<k» qoruması), yaradan və başqaları — 409.
"""

from __future__ import annotations

import io

from django.contrib.auth import get_user_model
from django.urls import reverse

from apps.organizations.models import OrgUnit
from apps.registrar.models import Curriculum, StudentAcademicRecord
from apps.surveys.models import SurveySubmission, SurveySubmissionAnswer
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.audience import audience_user_ids, user_in_audience
from apps.surveys.services.audience_scope import group_language, language_label
from apps.surveys.services.survey_breakdown import SurveyFilters, attach_breakdowns
from apps.surveys.services.survey_participation import PARTICIPATION_DIMENSIONS, participation_breakdown
from apps.surveys.services.survey_results import question_results
from core.constants import OrgUnitType
from core.quiz_account_domains import QUIZ_TEST_EMAIL_DOMAINS
from core.rls import bypass_rls

from .builder_world import make_survey, questions_of
from .factories import member
from .test_survey_breakdown_2026_12_03 import KINDS, BreakdownWorld

QuestionKindLikert = KINDS[0][0]


def _record(org, student, program, group):
    curriculum = Curriculum.objects.get_or_create(organization=org, program=program, admission_year=2025)[0]
    StudentAcademicRecord.objects.create(
        organization=org, student=student, program=program, curriculum=curriculum, group=group, admission_year=2025
    )


def seed_group(survey, count, *, program, year, group, faculty=None, likert=4, pick=0):
    """``count`` cavab — qrup snapshot-u ilə (bufer köçürməsindən sonrakı kimi)."""
    with bypass_rls():
        for _index in range(count):
            submission = SurveySubmission.objects.create(
                organization_id=survey.organization_id,
                survey=survey,
                respondent_kind="student",
                program=program,
                course_year=year,
                faculty=faculty,
                group=group,
            )
            rows = []
            for question in questions_of(survey):
                row = SurveySubmissionAnswer(
                    organization_id=survey.organization_id, submission=submission, question=question
                )
                if question.kind == QuestionKindLikert:
                    row.number = likert
                else:
                    row.choices = [question.options["choices"][pick]["key"]]
                rows.append(row)
            SurveySubmissionAnswer.objects.bulk_create(rows)


class InterimWorld(BreakdownWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        org = cls.w["org"]
        User = get_user_model()
        with bypass_rls():
            cls.g3.settings = {"course_year": 3, "language_sector": "ing"}
            cls.g3.save(update_fields=["settings"])
            old_root = OrgUnit.objects.create(
                organization=org, name="Kollec", slug="svbd-kollec", unit_type=OrgUnitType.FACULTY
            )
            cls.old_group = OrgUnit.objects.create(
                organization=org,
                name="K-11",
                slug="svbd-k11",
                unit_type=OrgUnitType.GROUP,
                parent=old_root,
                settings={"course_year": 1},
            )
            cls.old_student = member(org, "svbd_old", "student")
            _record(org, cls.old_student, cls.p1, cls.old_group)
            cls.quiz = member(org, "testuser1", "student")
            User.objects.filter(pk=cls.quiz.pk).update(email=f"testuser1@{QUIZ_TEST_EMAIL_DOMAINS[0]}")
            cls.quiz.refresh_from_db()
            _record(org, cls.quiz, cls.p1, cls.w["group"])


class AudienceCleanupTest(InterimWorld):
    def memberships(self, user):
        from apps.organizations.models import Membership

        with bypass_rls():
            return list(Membership.objects.filter(user=user, organization=self.w["org"]).select_related("role"))

    def test_only_real_students_are_targets(self):
        survey = make_survey(self.w, kinds=KINDS)
        with bypass_rls():
            ids = audience_user_ids(survey)
        students = self.w["students"]
        self.assertEqual(ids, {student.pk for student in students[:4]})
        for user in (students[4], students[5], self.old_student):
            with bypass_rls():
                self.assertFalse(user_in_audience(survey, user, self.memberships(user)), user.username)
        with bypass_rls():
            self.assertTrue(user_in_audience(survey, students[0], self.memberships(students[0])))
            # Sahib 2026-12-10: test hesabı hədəfdə sayılmır, amma sorğunu görür / doldurur.
            self.assertTrue(user_in_audience(survey, self.quiz, self.memberships(self.quiz)))

    def test_narrowed_filter_uses_same_rule(self):
        survey = make_survey(self.w, kinds=KINDS, audience_filter={"programs": [str(self.p1.pk)]})
        with bypass_rls():
            ids = audience_user_ids(survey)
        self.assertEqual(ids, {student.pk for student in self.w["students"][:3]})

    def test_teachers_untouched(self):
        survey = make_survey(self.w, kinds=KINDS, audience="everyone")
        with bypass_rls():
            ids = audience_user_ids(survey)
        self.assertIn(self.w["teacher_a"].pk, ids)
        self.assertNotIn(self.w["students"][5].pk, ids)
        self.assertNotIn(self.quiz.pk, ids)


class LanguageAndProgramCourseTest(InterimWorld):
    def test_group_language_rule(self):
        self.assertEqual(group_language({"language_sector": "ing"}, "G-1"), "en")
        self.assertEqual(group_language({}, "233KEing"), "en")
        self.assertEqual(group_language({"sector": "rus"}, "X"), "ru")
        self.assertEqual(group_language({}, "G-101"), "az")
        self.assertEqual(language_label("en"), "İngilis bölməsi")

    def test_participation_by_language_and_program_course(self):
        survey = make_survey(self.w, kinds=KINDS)
        data = None
        with bypass_rls():
            data = participation_breakdown(survey, PARTICIPATION_DIMENSIONS)
        languages = {row["label"] for row in data["language"]}
        self.assertEqual(languages, {"Azərbaycan bölməsi", "İngilis bölməsi"})
        labels = [row["label"] for row in data["program_course"]]
        self.assertTrue(any(label.endswith("II kurs") for label in labels), labels)
        self.assertTrue(any(label.endswith("III kurs") for label in labels), labels)

    def test_result_breakdown_by_language(self):
        survey = make_survey(self.w, kinds=KINDS, anonymous=False)
        seed_group(survey, 4, program=self.p1, year=2, group=self.w["group"], likert=5)
        seed_group(survey, 2, program=self.p2, year=3, group=self.g3, likert=2)
        with bypass_rls():
            results = question_results(survey)
            attach_breakdowns(survey, results, SurveyFilters(by=("language", "program_course")))
        card = next(c for c in results["questions"] if c["kind"] == QuestionKindLikert)
        rows = {row["label"]: row for row in card["by_language"]["rows"]}
        self.assertEqual(rows["Azərbaycan bölməsi"]["avg"], 5.0)
        self.assertEqual(rows["İngilis bölməsi"]["avg"], 2.0)
        self.assertEqual(len(card["by_program_course"]["rows"]), 2)


class InterimReportTest(InterimWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.live = make_survey(cls.w, title="Davam edən anonim", kinds=KINDS, k=3)
        seed_group(cls.live, 6, program=cls.p1, year=2, group=cls.w["group"], faculty=cls.w["faculty"], likert=5)
        seed_group(cls.live, 2, program=cls.p2, year=3, group=cls.g3, faculty=cls.w["faculty"], likert=1)
        with bypass_rls():
            cls.g4 = OrgUnit.objects.create(
                organization=cls.w["org"],
                name="G-401 rus",
                slug="svbd-g4",
                unit_type=OrgUnitType.GROUP,
                parent=cls.w["chair_b"],
                settings={"course_year": 4},
            )
        seed_group(cls.live, 3, program=cls.p2, year=4, group=cls.g4, faculty=cls.w["faculty"], likert=3)

    def xlsx(self, user, query="?mode=summary"):
        return self.page(user, reverse("surveys:builder_export_xlsx", args=[self.live.pk]) + query)

    def book(self, response):
        from openpyxl import load_workbook

        self.assertEqual(response.status_code, 200, response.content[:200])
        self.assertIn("araliq", response["Content-Disposition"])
        return load_workbook(io.BytesIO(response.content))

    def test_only_live_viewer_downloads(self):
        self.assertEqual(self.xlsx(self.qc).status_code, 409)  # yaradan — davam edən sorğuda yox
        self.assertEqual(self.xlsx(self.chair).status_code, 403)
        page = self.page(self.rim, self.builder_results(self.live))
        self.assertContains(page, 'data-svb-xlsx="interim"')
        self.assertNotContains(self.page(self.qc, self.builder_results(self.live)), 'data-svb-xlsx="interim"')

    def test_interim_workbook_has_all_breakdowns(self):
        book = self.book(self.xlsx(self.rim))
        for name in (
            "İştirak — Fakültə",
            "İştirak — İxtisas",
            "İştirak — Kurs",
            "İştirak — Tədris bölməsi",
            "İştirak — İxtisas və kurs",
            "Orta bal — Fakültə",
            "Orta bal — İxtisas",
            "Orta bal — Kurs",
            "Orta bal — Tədris bölməsi",
            "Orta bal — İxtisas və kurs",
        ):
            self.assertIn(name, book.sheetnames)
        info = {row[0].value: row[1].value for row in book["Məlumat"].iter_rows(min_row=2)}
        self.assertIn("ARALIQ HESABAT", info["Vəziyyət"])
        sheet = book["Orta bal — Tədris bölməsi"]
        rows = {row[0]: row for row in sheet.iter_rows(min_row=2, values_only=True)}
        self.assertEqual(rows["Azərbaycan bölməsi"][2], 5.0)
        self.assertEqual(rows["İngilis bölməsi"][2], "<3")  # 2 cavab < k
        with bypass_rls():
            self.live.refresh_from_db()
        self.assertEqual(self.live.status, "published")
        self.assertIsNone(self.live.results_published_at)

    def test_interim_detail_has_five_dimensions(self):
        book = self.book(self.xlsx(self.rim, "?mode=detail"))
        self.assertEqual(
            book.sheetnames,
            [
                "Məlumat",
                "Paylanma — Fakültə",
                "Paylanma — İxtisas",
                "Paylanma — Kurs",
                "Paylanma — Tədris bölməsi",
                "Paylanma — İxtisas və kurs",
            ],
        )

    def test_closed_survey_report_is_final(self):
        with bypass_rls():
            builder.close(self.live)
        book = self.book_final(self.xlsx(self.qc))
        info = {row[0].value: row[1].value for row in book["Məlumat"].iter_rows(min_row=2)}
        self.assertEqual(info["Vəziyyət"], "Yekun nəticə")
        self.assertIn("Orta bal — İxtisas və kurs", book.sheetnames)

    def book_final(self, response):
        from openpyxl import load_workbook

        self.assertEqual(response.status_code, 200)
        self.assertNotIn("araliq", response["Content-Disposition"])
        return load_workbook(io.BytesIO(response.content))
