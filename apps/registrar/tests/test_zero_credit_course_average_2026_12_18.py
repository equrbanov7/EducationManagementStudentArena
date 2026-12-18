"""2026-12-18 (MR-001977): 0 kreditli kurs (KURS-ALMAN «Alman dili kursu (beginner)») tələbənin orta balına düşmür.

Sahib: «dünən əlavə etdiyimizdirsə düşməsin» — kurs Fidan müəllimə görə 17.12-də 0 ECTS ilə açılmışdı; tələbənin
kabinetdəki «Orta giriş balı» 40,3-dən 36-ya düşmüşdü. Kurs siyahıda/jurnalda qalır, yalnız ortaya qatılmır.
"""

from __future__ import annotations

from decimal import Decimal
from unittest import mock

from django.test import SimpleTestCase, TestCase

from apps.accounts.views.profile._sections import dashboard_student
from apps.registrar import dashboard_data, student_subjects_context
from apps.registrar.credit_source import counts_in_average
from apps.registrar.models import Subject
from apps.registrar.tests.subgroup_base import SubgroupFixture
from core.rls import bypass_rls


class CountsInAverageTest(SimpleTestCase):
    def test_zero_credit_is_excluded_unknown_is_counted(self):
        self.assertFalse(counts_in_average(0))
        self.assertFalse(counts_in_average(Decimal("0")))
        self.assertTrue(counts_in_average(5))
        self.assertTrue(counts_in_average(None))

    def test_subjects_kpi_average_skips_zero_credit_course(self):
        rows = [
            {"ects": 5, "journal": {"entry_score": 40, "entry_score_max": 50}},
            {"ects": 5, "journal": {"entry_score": 30, "entry_score_max": 50}},
            {"ects": 0, "journal": {"entry_score": 2, "entry_score_max": 50}},
        ]
        self.assertEqual(student_subjects_context.kpi_summary(rows)["entry_avg"], Decimal("35.0"))


class DashboardZeroCreditCourseTest(SubgroupFixture, TestCase):
    PREFIX = "zca"

    @classmethod
    def setUpTestData(cls):
        cls.build_world()

    def test_zero_credit_subject_row_is_flagged_out_of_average(self):
        with bypass_rls():
            Subject.objects.filter(pk=self.own_math.subject_id).update(ects=0)
            rows = dashboard_data.student_subjects(organization=self.org, record=self.record, period=self.period)[
                "rows"
            ]
        flags = {row["offering_id"]: row["in_average"] for row in rows}
        self.assertIs(flags[self.own_math.pk], False)
        self.assertTrue(all(flag for oid, flag in flags.items() if oid != self.own_math.pk))

    def test_dashboard_average_ignores_flagged_rows(self):
        spec = type("Spec", (), {"title": "Midterm", "description": "", "is_midterm": True})()
        rows = [
            {"subject_name": "A", "entry_score": Decimal("40"), "entry_max": 50, "interim": [], "in_average": True},
            {"subject_name": "Kurs", "entry_score": Decimal("2"), "entry_max": 50, "interim": [], "in_average": False},
        ]
        with mock.patch.object(dashboard_student, "_score_row", lambda *args: {}):
            widget = dashboard_student.student_scores(
                record=self.record,
                period=self.period,
                subjects={"rows": rows, "spec": spec},
                allowed_sections={"my-journal"},
            )
        self.assertEqual(widget["stats"][0]["value"], "40")
