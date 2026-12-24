"""«Yekun imtahan nəticələri»: güzəşt «giriş / imtahan» + 25 % təkrar imtahan sütunları (sahib 2026-12-08).

Fikstura ``_AnalyticsBase``-dəndir (bir fənn, üç tələbə — bax ``test_final_results_2026_12_06``):

* an_student0 — giriş 40, imtahan: ilkin 40 → apellyasiya 45 → güzəşt +3 = 48 (``FinalGrade``-ə bişirilib), bonus 5
  → yekun 93; xanalar toplanır: 40 + 45 + 3 + 5 = 93;
* an_student1 — giriş 10 (Midterm güzəşti +2 jurnalda — göstərmə), imtahan 20 → kəsildi; 25 % təkrar imtahan 35
  (köhnə ``ResitRecord``, müraciətsiz) → yekun 10 + 35 = 45, təkrardan əvvəl 30;
* an_student2 — nəticə yoxdur.
"""

from __future__ import annotations

from unittest import mock

from django.core.cache import cache
from django.test import SimpleTestCase

from apps.registrar import final_results, final_results_cache
from apps.registrar import final_results_query as query
from apps.registrar import finals
from apps.registrar.exam_score_entry import record_appeal_score_change
from apps.registrar.models import ExamScoreEntry, ResitReason, ResitRecord, ResitStatus
from apps.registrar.tests.test_analytics import _AnalyticsBase
from core.rls import bypass_rls


class FinalResultsConcessionRetakeTests(_AnalyticsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        top, failed = cls.enrollments["an_student0"], cls.enrollments["an_student1"]
        with bypass_rls():
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=top,
                kind="initial",
                new_score=40,
                entered_by=cls.teacher,
                entered_by_name="Müəllim",
            )
            record_appeal_score_change(enrollment=top, old_score=40, new_score=45, by_user=cls.teacher, appeal_id=7)
            finals.set_exam_score(enrollment=top, score=48, by_user=cls.teacher)
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=top,
                kind="concession",
                old_score=45,
                new_score=48,
                entered_by=cls.teacher,
                entered_by_name="Müəllim",
                decided_by=cls.dean,
                decided_by_name="Dekan",
            )
            ExamScoreEntry.objects.create(
                organization=cls.org,
                enrollment=failed,
                assessment="midterm",
                kind="concession",
                old_score=5,
                new_score=7,
                entered_by=cls.teacher,
                entered_by_name="Müəllim",
            )
            ResitRecord.objects.update_or_create(
                enrollment=failed,
                defaults={
                    "organization": cls.org,
                    "reason": ResitReason.EXAM,
                    "status": ResitStatus.COMPLETED,
                    "resit_score": 35,
                },
            )

    def setUp(self):
        cache.clear()
        with bypass_rls():
            self.data = final_results.build_dataset(self.org, self.period)
        self.rows = {item["username"]: item for item in query.serialize(self.data, self.data["rows"])}

    def test_row_fields_appended_and_cache_version_bumped(self):
        self.assertGreaterEqual(final_results.CACHE_VERSION, 4)
        self.assertEqual(
            final_results.ROW_FIELDS[-6:],
            ("con_entry", "con_exam", "resit_score", "resit_appeal", "total_before", "con_resit"),
        )
        self.assertTrue(final_results.cache_key(1, 2).startswith(f"finres:v{final_results.CACHE_VERSION}:"))

    def test_final_concession_after_appeal_adds_up(self):
        row = self.rows["an_student0"]
        self.assertEqual((row["main_exam"], row["appeal"], row["appeal_delta"]), (40, 45, 5))
        self.assertEqual((row["con_entry"], row["con_exam"], row["concession"]), (None, 3, True))
        self.assertEqual(row["total"], 93)
        self.assertEqual(row["entry_base"] + row["appeal"] + row["con_exam"] + 5, row["total"])  # + bonus 5
        self.assertFalse(row["resit"])
        self.assertIsNone(row["total_before"])

    def test_midterm_concession_shows_entry_before_concession(self):
        row = self.rows["an_student1"]
        self.assertEqual(row["con_entry"], 2)
        self.assertIsNone(row["con_exam"])
        self.assertEqual(row["entry_base"], row["entry"] - 2)

    def test_legacy_resit_shows_retake_and_total_before(self):
        row = self.rows["an_student1"]
        self.assertTrue(row["resit"])
        self.assertEqual((row["main_exam"], row["resit_score"], row["resit_appeal"]), (20, 35, None))
        self.assertEqual(row["total_before"], 30)
        self.assertEqual(row["total"], 45)
        self.assertIsNone(row["resit_appeal_delta"])

    def test_no_result_row_has_empty_new_fields(self):
        row = self.rows["an_student2"]
        for key in ("con_entry", "con_exam", "resit_score", "resit_appeal", "total_before"):
            self.assertIsNone(row[key], key)
        self.assertFalse(row["concession"])

    def test_concession_and_retake_filters_and_summary(self):
        def users(**params):
            flt = query.Filters.from_params(params)
            return {item["username"] for item in query.serialize(self.data, query.filter_rows(self.data, flt))}

        self.assertEqual(users(status="concession"), {"an_student0", "an_student1"})
        self.assertEqual(users(status="resit"), {"an_student1"})
        self.assertEqual(users(status="resit_appeal"), set())
        summary = query.summary(self.data["rows"])
        self.assertEqual((summary["concession"], summary["resit"], summary["resit_appeal"]), (2, 1, 0))

    def test_concession_row_does_not_reset_sheet_kind_or_appeal(self):
        # Güzəşt sətri ən sondadır, amma apellyasiya hələ qüvvədədir (ledger qaydası) — köhnə «son sətir» yolu
        # onu itirərdi.
        self.assertEqual(self.rows["an_student0"]["appeal"], 45)
        flt = query.Filters.from_params({"status": "appeal"})
        self.assertEqual(len(query.filter_rows(self.data, flt)), 1)

    def test_invalidate_outdates_cached_dataset_on_commit(self):
        # 2026-12-09: dəst atılmır (ekran onu göstərir, arxa planda yenidən qurulur) — versiya dəyişir.
        key = final_results.cache_key(self.org.pk, self.period.pk)
        with mock.patch.object(final_results_cache, "bump") as bump:
            with self.captureOnCommitCallbacks(execute=True):
                final_results.invalidate(self.org.pk, self.period.pk)
                bump.assert_not_called()  # tranzaksiya bitənə qədər keş qalır
        bump.assert_called_once_with(key)


class SyntheticRetakeAppealTests(SimpleTestCase):
    def test_resit_appeal_delta_and_filter(self):
        from apps.registrar.tests.test_final_results_2026_12_06 import _synthetic

        data = _synthetic(
            [
                dict(exam=18, exam_before=10, resit=True, resit_score=12, resit_appeal=18, total_before=30, total=38),
                dict(exam=20, exam_before=20, total=40),
            ]
        )
        first, second = query.serialize(data, data["rows"])
        self.assertEqual((first["resit_score"], first["resit_appeal"], first["resit_appeal_delta"]), (12, 18, 6))
        self.assertEqual((first["main_exam"], first["total_before"]), (10, 30))
        self.assertIsNone(second["resit_appeal_delta"])
        flt = query.Filters.from_params({"status": "resit_appeal"})
        self.assertEqual(len(query.filter_rows(data, flt)), 1)
