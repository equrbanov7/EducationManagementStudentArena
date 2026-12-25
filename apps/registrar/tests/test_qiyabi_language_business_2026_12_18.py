"""Sahib 2026-12-18: «Xarici dildə işgüzar və akademik kommunikasiya-1/2/3» — qiyabilərdə Midterm 30.

Əyani qrupun jurnalında profil (davamiyyət 10 + praktiki 10 + Midterm 10 = 30, imtahan 70) qalır. Qiyabi qrupun
(``OrgUnit.settings.education_form = part_time``) jurnalı universitet standartındadır: Midterm 30, giriş 50,
imtahan 50, qayıb həddi saatın 25%-i. Səviyyəli ad («…-1(elementary)») da, səviyyəsiz ad da.
"""

from django.test import TestCase

from apps.accounts.tests import test_exam_score_entry_section as fixtures
from apps.registrar import cabinet_policy, exam_score_assessment, language_level_grading, part_time
from apps.registrar.models import CourseOffering
from apps.registrar.tests.test_language_business_grading_2026_11_22 import BUSINESS_NAME, NOLEVEL_NAME
from apps.syllabus import assessment_formula
from core import language_level_rule as levels
from core.rls import bypass_rls


class QiyabiLanguageBusinessTests(TestCase):
    setUpTestData = classmethod(fixtures.ExamScoreEntrySectionTest.setUpTestData.__func__)

    def setUp(self):
        part_time._group_form_cache.clear()
        self.addCleanup(part_time._group_form_cache.clear)

    def prepare(self, name, *, form):
        with bypass_rls():
            self.subject.name = name
            self.subject.save(update_fields=["name"])
            self.period.academic_year = "2026/2027"
            self.period.start_date = "2026-09-01"
            self.period.end_date = "2099-01-31"
            self.period.save()
            settings = dict(self.group.settings or {})
            settings["education_form"] = form
            self.group.settings = settings
            self.group.save(update_fields=["settings"])
            return CourseOffering.objects.select_related("subject", "period").get(pk=self.offering.pk)

    def test_full_time_keeps_profile(self):
        # Sahib 2026-12-25: səviyyəsiz ad əyanidə də 50 / 50-dir — profil yalnız səviyyəli addadır.
        for name, level, midterm, entry in ((BUSINESS_NAME, True, 10, levels.ENTRY_MAX), (NOLEVEL_NAME, False, 30, 50)):
            with self.subTest(name=name):
                part_time._group_form_cache.clear()
                offering = self.prepare(name, form="full_time")
                self.assertEqual(language_level_grading.is_level(offering), level)
                self.assertEqual(exam_score_assessment.cap_for(offering, exam_score_assessment.MIDTERM), midterm)
                self.assertEqual(language_level_grading.offering_entry_cap(offering, 50), entry)

    def test_part_time_uses_standard_midterm_thirty(self):
        for name in (BUSINESS_NAME, NOLEVEL_NAME):
            with self.subTest(name=name):
                part_time._group_form_cache.clear()
                offering = self.prepare(name, form="part_time")
                self.assertTrue(part_time.offering_is_part_time(offering))
                self.assertFalse(language_level_grading.is_level(offering))
                self.assertFalse(language_level_grading.uses_qb_count_limit(offering))
                self.assertEqual(exam_score_assessment.cap_for(offering, exam_score_assessment.MIDTERM), 30)
                self.assertEqual(language_level_grading.offering_entry_cap(offering, 50), 50)

    def test_loaded_group_is_read_without_query(self):
        self.prepare(NOLEVEL_NAME, form="part_time")
        with bypass_rls():
            offering = CourseOffering.objects.select_related("group").get(pk=self.offering.pk)
        with self.assertNumQueries(0):
            self.assertTrue(part_time.offering_is_part_time(offering))

    def test_syllabus_formula_is_standard_for_part_time(self):
        offering = self.prepare(NOLEVEL_NAME, form="part_time")
        self.assertNotEqual(assessment_formula.activity_kinds_for_offering(offering), (assessment_formula.LEVEL,))
        part_time._group_form_cache.clear()
        offering = self.prepare(BUSINESS_NAME, form="full_time")
        self.assertEqual(assessment_formula.activity_kinds_for_offering(offering), (assessment_formula.LEVEL,))

    def test_cabinet_strip_skips_part_time_rows(self):
        offering = self.prepare(BUSINESS_NAME, form="part_time")
        self.enrollment.offering = offering
        rows = [{"subject": offering.subject, "enrollment": self.enrollment}]
        self.assertIsNone(cabinet_policy.level_assessment_weights_view(rows))
        offering.group.settings = {"education_form": "full_time"}
        offering._state.fields_cache["group"] = offering.group
        self.assertIsNotNone(cabinet_policy.level_assessment_weights_view(rows))


class QiyabiDashboardNoticeTests(TestCase):
    def test_part_time_row_cap_fifty_is_not_level(self):
        from types import SimpleNamespace

        from django.utils import translation

        from apps.accounts.views.profile._sections.dashboard_student import _interim_notice

        spec = SimpleNamespace(is_midterm=True, description="Midterm — aralıq imtahan (0–30 bal)")
        with translation.override("az"):
            self.assertEqual(_interim_notice(spec, [{"subject_name": NOLEVEL_NAME, "entry_max": 50}]), spec.description)
            self.assertIn("0–10", _interim_notice(spec, [{"subject_name": BUSINESS_NAME, "entry_max": 30}]))
