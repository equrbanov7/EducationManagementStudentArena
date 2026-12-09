"""İmtahan minimumu → «F» (sahib 2026-12-09: «F qalmalıdı, 17 yığmıyıbsa imtahanda F-di bu»).

Kəsilmiş nəticənin hərfi yekun balından asılı olmayaraq kəsilmə bandıdır — TƏK qayda
:func:`apps.registrar.grading_scale.result_letter`, bütün səthlər (``compute_final_result``, transkript, «Yekun
imtahan nəticələri», jurnalın «Yekun» nəticələri, «Yekun bal vərəqi», ``RetakeApplication.result_letter``) ondan.

Fikstura ``_AnalyticsBase``: an_student0 — giriş ≥ 40 (minimum 17, keçid 51).
"""

from __future__ import annotations

from decimal import Decimal
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.test import SimpleTestCase

from apps.registrar import final_results
from apps.registrar import final_results_query as query
from apps.registrar import final_sheet_rows, finals, grading_scale, journal_extras, transcript
from apps.registrar.models import ResitReason, ResitRecord, ResitStatus, RetakeApplication
from apps.registrar.tests.test_analytics import _AnalyticsBase
from core.rls import bypass_rls


class ResultLetterRuleTests(SimpleTestCase):
    def test_failed_result_is_failing_band_regardless_of_total(self):
        self.assertEqual(grading_scale.result_letter(56, failed=True), ("F", Decimal("0.00")))
        self.assertEqual(grading_scale.result_letter(95, failed=True), ("F", Decimal("0.00")))

    def test_passed_result_keeps_band_of_total(self):
        self.assertEqual(grading_scale.result_letter(57, failed=False), ("E", Decimal("2.00")))
        self.assertEqual(grading_scale.result_letter(93, failed=False), ("A", Decimal("4.00")))


class ExamMinimumLetterSurfacesTests(_AnalyticsBase):
    def setUp(self):
        cache.clear()
        self.enrollment = self.enrollments["an_student0"]
        self.student = self.enrollment.student

    def _exam(self, score):
        with bypass_rls():
            finals.set_exam_score(enrollment=self.enrollment, score=score, by_user=self.teacher)

    def _result(self):
        with bypass_rls():
            return finals.compute_final_result(enrollment=self.enrollment)

    def _transcript_row(self):
        with bypass_rls():
            data = transcript.build_student_transcript(student=self.student, organization=self.org)
        rows = [row for sem in data["semesters"] for row in sem["rows"] if row["offering"].pk == self.offering.pk]
        self.assertEqual(len(rows), 1)
        return rows[0]

    def _results_page_row(self):
        cache.clear()
        with bypass_rls():
            data = final_results.build_dataset(self.org, self.period)
        rows = {item["username"]: item for item in query.serialize(data, data["rows"])}
        return rows["an_student0"]

    def _yekun_and_sheet(self):
        with bypass_rls():
            results = finals.get_offering_results(offering=self.offering)
            breakdown = journal_extras.get_final_breakdown(self.offering)
            sheet = final_sheet_rows.sheet_rows(breakdown=breakdown, finals=results)
        by_id = {row["enrollment"].pk: row["result"] for row in results["rows"]}
        names = [row["student"] for row in breakdown["rows"]]
        index = names.index(self.student)
        return by_id[self.enrollment.pk], sheet[index]["values"]

    def test_exam_below_minimum_with_total_over_51_is_f_everywhere(self):
        self._exam(16)  # giriş ≥ 40 → yekun ≥ 56 ≥ 51, amma imtahan < 17
        result = self._result()
        total = int(result["total"])
        self.assertGreaterEqual(total, 56)
        self.assertNotEqual(grading_scale.score_to_letter(total)[0], "F")
        self.assertTrue(result["failed"])
        self.assertFalse(result["exam_ok"])
        self.assertEqual(result["letter"], "F")
        self.assertEqual(result["gpa"], Decimal("0.00"))

        row = self._transcript_row()
        self.assertTrue(row["in_gpa"])
        self.assertEqual(row["result"]["letter"], "F")
        self.assertEqual(row["quality_points"], Decimal("0"))

        page = self._results_page_row()
        self.assertEqual(page["letter"], "F")
        self.assertEqual(page["status"], "failed")
        self.assertEqual(page["total"], total)  # bal dəyişmir — yalnız hərf

        yekun, sheet = self._yekun_and_sheet()
        self.assertEqual(yekun["letter"], "F")
        self.assertEqual(sheet["grade"], "F")
        self.assertEqual(sheet["total"], total)

    def test_exam_at_minimum_keeps_normal_letter(self):
        self._exam(17)  # imtahan = minimum → keçib, yekunun öz hərfi
        result = self._result()
        self.assertTrue(result["passed"])
        expected = grading_scale.score_to_letter(result["total"])[0]
        self.assertNotEqual(expected, "F")
        self.assertEqual(result["letter"], expected)
        self.assertEqual(result["main_letter"], expected)  # 25 % yoxdur — əsas hərf = yekun hərf
        self.assertEqual(self._transcript_row()["result"]["letter"], expected)
        self.assertEqual(self._results_page_row()["letter"], expected)
        yekun, sheet = self._yekun_and_sheet()
        self.assertEqual(yekun["letter"], expected)
        self.assertEqual(sheet["grade"], expected)

    def test_retake_after_exam_fail_gets_letter_of_new_result(self):
        self._exam(16)
        with bypass_rls():
            ResitRecord.objects.update_or_create(
                enrollment=self.enrollment,
                defaults={
                    "organization": self.org,
                    "reason": ResitReason.EXAM,
                    "status": ResitStatus.COMPLETED,
                    "resit_score": 32,
                },
            )
        result = self._result()  # 25 % əsas imtahanı əvəz edir → yeni yekunun hərfi
        self.assertTrue(result["passed"])
        expected = grading_scale.score_to_letter(result["total"])[0]
        self.assertGreaterEqual(int(result["total"]), 72)
        self.assertNotEqual(expected, "F")
        self.assertEqual(result["letter"], expected)
        self.assertEqual(result["main_letter"], "F")  # əsas imtahan 16 < 17 — 25 %-dən əvvəlki nəticə kəsilib
        self.assertEqual(self._transcript_row()["result"]["letter"], expected)
        self.assertEqual(self._results_page_row()["letter"], expected)
        _yekun, sheet = self._yekun_and_sheet()
        # Vərəq (sahib 2026-12-09): «Qiymət» — əsas (25 %-dən əvvəlki) nəticə; yeni hərf öz sütunundadır.
        self.assertEqual(sheet["grade"], "F")
        self.assertEqual(sheet["after_retake_grade"], expected)

    def test_retake_still_below_minimum_stays_f(self):
        self._exam(16)
        with bypass_rls():
            ResitRecord.objects.update_or_create(
                enrollment=self.enrollment,
                defaults={
                    "organization": self.org,
                    "reason": ResitReason.EXAM,
                    "status": ResitStatus.COMPLETED,
                    "resit_score": 15,
                },
            )
        result = self._result()  # yekun ≥ 55, imtahan yenə < 17
        self.assertTrue(result["failed"])
        self.assertEqual(result["letter"], "F")
        self.assertEqual(self._results_page_row()["letter"], "F")


class FixFailedRetakeLettersCommandTests(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.admin = get_user_model().objects.create_superuser("an_root", "an_root@qku.edu.az", "pw")
        with bypass_rls():

            def retake(username, **result):
                enrollment = cls.enrollments[username]
                return RetakeApplication.objects.create(
                    organization=cls.org,
                    student=enrollment.student,
                    enrollment=enrollment,
                    subject=cls.subject,
                    period=cls.period,
                    kind="retake_25",
                    **result,
                )

            cls.wrong = retake("an_student0", result_total=Decimal("56"), result_letter="E", result_passed=False)
            cls.passed = retake("an_student1", result_total=Decimal("57"), result_letter="E", result_passed=True)

    def _run(self, *extra):
        out = StringIO()
        call_command(
            "fix_failed_retake_letters_20261209", "--org", self.org.slug, "--actor", "an_root", *extra, stdout=out
        )
        return out.getvalue()

    def _letters(self):
        with bypass_rls():
            return (
                RetakeApplication.objects.get(pk=self.wrong.pk).result_letter,
                RetakeApplication.objects.get(pk=self.passed.pk).result_letter,
            )

    def test_dry_run_counts_without_writing(self):
        output = self._run()
        self.assertIn("mode=dry_run", output)
        self.assertIn("fixed=1", output)
        self.assertIn("was_E=1", output)
        self.assertEqual(self._letters(), ("E", "E"))

    def test_apply_fixes_only_failed_letters_and_is_idempotent(self):
        self._run("--apply")
        self.assertEqual(self._letters(), ("F", "E"))
        with bypass_rls():
            self.assertEqual(RetakeApplication.objects.get(pk=self.wrong.pk).result_total, Decimal("56"))
        self.assertIn("fixed=0", self._run("--apply"))
