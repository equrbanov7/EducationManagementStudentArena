"""«Yekun imtahan nəticələri» — bal yazısından sonra YERİNDƏ yeniləmə (2026-12-09, «heç vaxt 2–3 saniyədən çox»).

Real (LocMem) keşlə: hər yazı yolu (yekun imtahan balı, apellyasiya, güzəşt, Midterm / komponent balı, jurnal
işarəsi, qayıb saatı, akademik qeyd) commit-dən sonra YALNIZ öz açılışını çirkli qeyd edir; növbəti oxu həmin
açılışın sətirlərini yenidən hesablayır (eyni proses yaddaşında da — köhnə dəst qalmır), digər açılışların sətirləri
toxunulmur və nəticə tam yenidən qurulma ilə EYNİDİR (cəmlər, xülasə, ÜMG). Tam etibarsızlaşdırma köhnə dəsti
göstərib arxa planda qurdurur; dəst ümumiyyətlə yoxdursa böyük semestr «hazırlanır» cavabı alır.
"""

from __future__ import annotations

import datetime
import time
from unittest import mock

from django.core.cache import cache
from django.db import connection
from django.test import SimpleTestCase, TestCase, override_settings

from apps.registrar import final_results, final_results_cache
from apps.registrar import final_results_query as query
from apps.registrar import final_results_store as store
from apps.registrar import gradebook
from apps.registrar.models import CourseOffering, Enrollment, LessonKind, StudentAcademicRecord, Subject
from apps.registrar.tests.test_analytics import _AnalyticsBase
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from apps.registrar.tests.test_exam_score_concession_2026_12_08 import MIDTERM, _Helpers
from core.rls import bypass_rls

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "finres-incr"}}


class _PatchAsserts:
    def _key(self):
        return final_results.cache_key(self.org.pk, self.period.pk)

    def _warm(self):
        cache.clear()
        final_results_cache.memo_clear()
        # setUpTestData yazıları (on_commit işləmədən geri qaytarılır) bağlantı buferində qalır — testlər arası sızmasın.
        connection._finres_touch = None
        with bypass_rls():
            return final_results.dataset(self.org, self.period)

    def _write(self, action):
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            action()

    def _read(self):
        with bypass_rls():
            return final_results.dataset(self.org, self.period, stale_ok=True)

    def _row(self, data, enrollment):
        rows = [row for row in data["rows"] if row[0] == str(enrollment.pk)]
        return query.serialize(data, rows)[0]

    def _assert_same_as_full_build(self, data):
        with bypass_rls():
            fresh = final_results.build_dataset(self.org, self.period)
        self.assertEqual(data["rows"], fresh["rows"])  # sıra da eyni (yazılış id-si üzrə)
        flt = query.Filters.from_params({})
        self.assertEqual(query.summary(data["rows"]), query.summary(fresh["rows"]))
        self.assertEqual(query.top_uomg([data], flt), query.top_uomg([fresh], flt))
        self.assertEqual(set(data["off_sheet"]), set(fresh["off_sheet"]))


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=_LOCMEM)
class ExamWritePatchTests(_PatchAsserts, _Helpers, MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("fri")
            other = Subject.objects.create(organization=cls.org, code="CS202", name="Verilənlər bazası")
            cls.other = CourseOffering.objects.create(
                organization=cls.org, subject=other, period=cls.period, group=cls.group, lesson_hours=30
            )
            for enrollment in cls.enrollments:
                Enrollment.objects.create(organization=cls.org, student=enrollment.student, offering=cls.other)

    def setUp(self):
        self.base = self._warm()

    def test_main_exam_score_patches_only_its_offering(self):
        untouched = {row[0]: row for row in self.base["rows"] if row[2] == str(self.other.pk)}
        self._write(lambda: self._save([self._exam(30)]))
        self.assertEqual(set(store.dirty(self._key())), {str(self.offering.pk)})
        with mock.patch.object(final_results, "build_dataset", wraps=final_results.build_dataset) as build:
            data = self._read()
        build.assert_called_once()
        self.assertEqual(build.call_args.kwargs["offering_ids"], [str(self.offering.pk)])
        self.assertEqual(self._row(data, self.enrollments[0])["exam"], 30)
        for row in data["rows"]:
            if row[0] in untouched:
                self.assertIs(row, untouched[row[0]])  # digər açılışın sətri eyni obyektdir — hesablanmayıb
        self._assert_same_as_full_build(data)
        # Növbəti oxu calanmış dəsti Redis-dən / yaddaşdan alır — yenidən hesablamır.
        with mock.patch.object(final_results, "build_dataset") as build:
            self.assertIs(self._read(), final_results.dataset(self.org, self.period, stale_ok=True))
        build.assert_not_called()

    def test_concession_is_visible_in_the_same_process(self):
        # Review 2026-12-09: güzəşt yalnız Redis açarını silirdi — proses yaddaşı köhnə balı göstərirdi.
        self._write(lambda: self._save([self._exam(40)]))
        self.assertEqual(self._row(self._read(), self.enrollments[0])["exam"], 40)
        self._write(lambda: self._grant(2))
        data = self._read()
        self.assertEqual(self._row(data, self.enrollments[0])["exam"], float(self._final()))
        self.assertEqual(self._row(data, self.enrollments[0])["con_exam"], 2)
        self._assert_same_as_full_build(data)

    def test_appeal_is_patched(self):
        self._write(lambda: self._save([self._exam(20)]))
        self._read()
        self._write(lambda: self._save([self._appeal(35)]))
        data = self._read()
        self.assertEqual(self._row(data, self.enrollments[0])["appeal"], 35)
        self._assert_same_as_full_build(data)

    def test_midterm_component_score_is_patched(self):
        before = self._row(self.base, self.enrollments[0])["entry"]
        self._write(lambda: self._save([self._exam(20)], assessment=MIDTERM))
        data = self._read()
        self.assertNotEqual(self._row(data, self.enrollments[0])["entry"], before)
        self._assert_same_as_full_build(data)

    def test_screen_and_excel_read_the_same_patched_dataset(self):
        self._write(lambda: self._save([self._exam(33)]))
        screen = self._read()
        with bypass_rls():
            excel = final_results.dataset(self.org, self.period, stale_ok=True, missing="build")
        self.assertIs(screen, excel)


@override_settings(CACHES=_LOCMEM)
class JournalWritePatchTests(_PatchAsserts, _AnalyticsBase):
    def setUp(self):
        self.base = self._warm()

    def test_journal_marks_bulk_path_patches_entry_and_absence(self):
        student = self.enrollments["an_student1"]
        before = self._row(self.base, student)["entry"]

        def mark():
            lesson = gradebook.create_lesson(
                allow_past=True, offering=self.offering, date=datetime.date(2024, 10, 9), kind=LessonKind.SEMINAR
            )
            gradebook.save_marks(
                enforce_day=False,
                offering=self.offering,
                entries=[{"lesson_id": lesson.id, "enrollment_id": student.id, "status": "present", "score": 10}],
                by_user=self.teacher,
            )

        self._write(mark)
        self.assertIn(str(self.offering.pk), store.dirty(self._key()))
        data = self._read()
        self.assertEqual(self._row(data, student)["entry"], before + 10)
        self._assert_same_as_full_build(data)

    def test_academic_record_change_marks_the_students_offerings(self):
        student = self.enrollments["an_student0"]
        record = StudentAcademicRecord.objects.filter(student_id=student.student_id).first()
        self._write(lambda: record.save())
        self.assertIn(str(self.offering.pk), store.dirty(self._key()))

    def test_suspended_row_has_no_sheet_link(self):
        student = self.enrollments["an_student0"]
        self._write(lambda: Enrollment.objects.filter(pk=student.pk).update(status=Enrollment.Status.SUSPENDED))
        store.mark(self._key(), [self.offering.pk])  # ``update`` siqnalsızdır — bu testdə əl ilə
        data = self._read()
        self.assertEqual(self._row(data, student)["student_id"], "")  # vərəqdə yoxdur — link 404 olmasın
        other = self.enrollments["an_student1"]
        self.assertEqual(self._row(data, other)["student_id"], str(other.student_id))
        self._assert_same_as_full_build(data)

    def test_full_invalidation_serves_old_dataset_and_schedules_rebuild(self):
        with self.captureOnCommitCallbacks(execute=True):
            final_results.invalidate(self.org.pk, self.period.pk)
        on_rebuild = mock.Mock()
        with mock.patch.object(final_results, "build_dataset") as build, bypass_rls():
            data = final_results.dataset(self.org, self.period, stale_ok=True, on_rebuild=on_rebuild)
        build.assert_not_called()  # sorğu tam qurulmanı gözləmir
        self.assertEqual(data["rows"], self.base["rows"])
        on_rebuild.assert_called_once_with(self.org, self.period)
        self.assertTrue(final_results.updating(self.org, self.period, data))

    def test_missing_large_semester_is_scheduled_not_built(self):
        cache.clear()
        final_results_cache.memo_clear()
        on_rebuild = mock.Mock()
        with (
            mock.patch.object(store, "INLINE_BUILD_LIMIT", 0),
            mock.patch.object(final_results, "build_dataset") as build,
            bypass_rls(),
        ):
            data = final_results.dataset(
                self.org, self.period, stale_ok=True, missing="schedule", on_rebuild=on_rebuild
            )
        self.assertIsNone(data)
        build.assert_not_called()
        on_rebuild.assert_called_once_with(self.org, self.period)

    def test_too_many_dirty_offerings_go_to_the_background(self):
        store.mark(self._key(), [f"o{index}" for index in range(store.PATCH_LIMIT + 1)])
        on_rebuild = mock.Mock()
        with mock.patch.object(final_results, "build_dataset") as build, bypass_rls():
            final_results.dataset(self.org, self.period, stale_ok=True, on_rebuild=on_rebuild)
        build.assert_not_called()
        on_rebuild.assert_called_once()


@override_settings(CACHES=_LOCMEM)
class DirtyBoardRaceTests(SimpleTestCase):
    """Tam qurulma ilə yarışan yazı itmir: dəst yalnız qurulmadan ƏVVƏLKİ qeydləri «tətbiq olunmuş» sayır."""

    key = "finres:test:race"

    def setUp(self):
        cache.clear()

    def test_mark_during_build_stays_pending(self):
        store.mark(self.key, ["a"])
        snapshot = store.dirty(self.key)  # qurulma başlayır
        time.sleep(0.001)
        store.mark(self.key, ["a", "b"])  # qurulma zamanı yeni yazılar
        data = {"applied": snapshot}
        store.prune(self.key, snapshot)
        self.assertEqual(set(store.pending(data, store.dirty(self.key))), {"a", "b"})

    def test_merge_replaces_only_the_patched_offering(self):
        keep = ("e1", "s1", "o1")
        data = {
            "rows": [keep, ("e3", "s2", "o2")],
            "offerings": {"o1": "m1", "o2": "old"},
            "students": {"s1": 1, "s2": 2},
            "groups": {},
            "units": {},
            "off_sheet": {"e3"},
        }
        part = {
            "rows": [("e2", "s2", "o2")],
            "offerings": {"o2": "new"},
            "students": {"s2": 3},
            "groups": {},
            "units": {},
            "off_sheet": set(),
        }
        with mock.patch.object(final_results, "IDX", {"offering": 2}):
            merged = store.merge(data, part, {"o2": 1.0})
        self.assertEqual(merged["rows"], [keep, ("e2", "s2", "o2")])
        self.assertIs(merged["rows"][0], keep)
        self.assertEqual(merged["offerings"], {"o1": "m1", "o2": "new"})
        self.assertEqual(merged["off_sheet"], set())
        self.assertEqual(merged["applied"], {"o2": 1.0})
        self.assertNotEqual(final_results_cache.stamp_of(merged), final_results_cache.stamp_of(data))
