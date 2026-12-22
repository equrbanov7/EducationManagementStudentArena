"""2026-12-22: «Dərs yükü faylı» → «Tətbiq et» MÖVCUD semestri adından asılı olmayaraq tapır.

Əvvəl ``Importer.ensure_periods`` yalnız «Payız»/«Yaz» adı ilə axtarırdı: cari semestr «Payız semestri»
adlananda BOŞ «Payız» ``is_current=True`` ilə yaradılır, əsl semestr «cari»ni itirirdi.
"""

from __future__ import annotations

import io
from collections import Counter
from datetime import date

from django.test import TestCase

from apps.organizations.models import AcademicPeriod
from apps.registrar.models import CourseOffering, Subject
from apps.workload.services.task_workbook_import import Importer
from apps.workload.services.task_workbook_parsing import period_dates
from apps.workload.services.task_workbook_periods import ensure_season_periods

from . import test_load_upload_2026_10_23 as base

YEAR = base.YEAR  # «2026/2027»


class LoadUploadPeriodTests(TestCase):
    # Qurulum mövcud axın testindən; sinif modul səviyyəsinə gətirilmir — orada təkrar toplanmasın.
    setUp = base.LoadUploadFlowTests.setUp
    _upload = base.LoadUploadFlowTests._upload
    _apply = base.LoadUploadFlowTests._apply

    def _period(self, name, *, year=YEAR, start, end, current=False, active=True):
        return AcademicPeriod.objects.create(
            organization=self.org, name=name, period_type="semester", academic_year=year,
            start_date=start, end_date=end, is_current=current, is_active=active,
        )  # fmt: skip

    def _fall(self, name="Payız", **kwargs):
        return self._period(name, start=date(2026, 9, 15), end=date(2027, 1, 31), **kwargs)

    def _spring(self, name="Yaz", **kwargs):
        return self._period(name, start=date(2027, 2, 1), end=date(2027, 6, 30), **kwargs)

    def _importer(self, *, year=YEAR, apply=True):
        return Importer(
            organization=self.org, year=year, actor_user=self.office, apply=apply, stdout=io.StringIO(),
            create_teachers=False,
        )  # fmt: skip

    def _ensure(self, **kwargs):
        importer = self._importer(**kwargs)
        importer.ensure_periods()
        return importer

    def _upload_and_apply(self):
        response = self._upload(base._xlsx(base.ROWS))
        self.assertEqual(response.status_code, 200, response.content)
        response = self._apply()
        self.assertEqual(response.status_code, 200, response.content)

    # ── tam axın (önizləmə + tətbiq) ──────────────────────────────────────
    def test_apply_reuses_current_semester_with_other_name(self):
        fall = self._fall("Payız semestri", current=True)
        spring = self._spring("Yaz semestri")
        self._upload_and_apply()
        periods = AcademicPeriod.objects.filter(organization=self.org)
        self.assertEqual(set(periods), {fall, spring})  # yeni «Payız»/«Yaz» YARANMADI
        fall.refresh_from_db()
        spring.refresh_from_db()
        self.assertTrue(fall.is_current)
        self.assertFalse(spring.is_current)
        veb = CourseOffering.objects.get(subject__name="Veb texnologiyalar", group=self.group)
        self.assertEqual(veb.period_id, fall.pk)
        model = CourseOffering.objects.get(subject__name="Ekoloji modelləşdirmə", group=self.group)
        self.assertEqual(model.period_id, spring.pk)

    def test_apply_with_exact_names_is_unchanged(self):
        fall = self._fall(current=True)
        spring = self._spring()
        self._upload_and_apply()
        self.assertEqual(AcademicPeriod.objects.filter(organization=self.org).count(), 2)
        fall.refresh_from_db()
        self.assertTrue(fall.is_current)
        veb = CourseOffering.objects.get(subject__name="Veb texnologiyalar", group=self.group)
        self.assertEqual(veb.period_id, fall.pk)
        model = CourseOffering.objects.get(subject__name="Ekoloji modelləşdirmə", group=self.group)
        self.assertEqual(model.period_id, spring.pk)

    # ── xidmət səviyyəsi ─────────────────────────────────────────────────
    def test_no_periods_at_all_creates_both_from_year(self):
        importer = self._ensure()
        fall, spring = importer.periods["fall"], importer.periods["spring"]
        self.assertEqual((fall.name, spring.name), ("Payız", "Yaz"))
        self.assertEqual((fall.start_date, fall.end_date), (date(2026, 9, 15), date(2027, 1, 31)))
        self.assertEqual((spring.start_date, spring.end_date), (date(2027, 2, 1), date(2027, 6, 30)))
        self.assertEqual(importer.counters["period_created"], 2)
        # ilk quraşdırma: təşkilatda heç bir dövr yox idi — götürüləcək «cari» yoxdur
        self.assertTrue(fall.is_current)
        self.assertFalse(spring.is_current)
        again = self._ensure()
        self.assertEqual(again.periods, importer.periods)
        self.assertEqual(again.counters["period_created"], 0)

    def test_new_year_periods_never_take_current_flag(self):
        current = self._period(
            "Payız semestri", year="2025/2026", start=date(2025, 9, 15), end=date(2026, 1, 31), current=True
        )
        importer = self._ensure(year="2027/2028")
        fall, spring = importer.periods["fall"], importer.periods["spring"]
        self.assertEqual((fall.academic_year, fall.start_date), ("2027/2028", date(2027, 9, 15)))
        self.assertEqual((spring.start_date, spring.end_date), (date(2028, 2, 1), date(2028, 6, 30)))
        self.assertFalse(fall.is_current)
        self.assertFalse(spring.is_current)
        current.refresh_from_db()
        self.assertTrue(current.is_current)

    def test_found_period_does_not_steal_current_flag(self):
        """Əvvəl tapılan «Payız» zorla cari edilirdi — cari semestr başqa olsa belə."""
        fall = self._fall()
        spring = self._spring(current=True)
        importer = self._ensure()
        self.assertEqual((importer.periods["fall"], importer.periods["spring"]), (fall, spring))
        fall.refresh_from_db()
        spring.refresh_from_db()
        self.assertFalse(fall.is_current)
        self.assertTrue(spring.is_current)

    def test_ambiguous_candidates_prefer_current_then_offerings(self):
        stray = self._fall("Payız")
        real = self._fall("Payız semestri", year="2026-2027", current=True)
        self._spring("Yaz")
        used = self._spring("II semestr (yaz)")
        subject = Subject.objects.get(organization=self.org, name="Veb texnologiyalar")
        CourseOffering.objects.create(organization=self.org, subject=subject, period=used, group=self.group)
        importer = self._ensure()
        self.assertEqual(importer.periods["fall"], real)
        self.assertEqual(importer.periods["spring"], used)
        self.assertEqual(importer.counters["period_created"], 0)
        stray.refresh_from_db()
        self.assertFalse(stray.is_current)

    def test_english_and_month_only_names_match(self):
        fall = self._fall("Fall semester", current=True)
        spring = self._spring("2026/2027 — II")  # adda fəsil yoxdur → başlanğıc ayı (fevral) → yaz
        importer = self._ensure()
        self.assertEqual((importer.periods["fall"], importer.periods["spring"]), (fall, spring))

    def test_other_season_name_is_not_reused(self):
        """«Yaz» adlı dövr payız üçün götürülmür (adı başqa fəsli göstərir)."""
        self._fall("Yaz kursu", current=True)  # payız tarixləri, amma adı yaz
        importer = self._ensure()
        self.assertEqual(importer.periods["fall"].name, "Payız")
        self.assertFalse(importer.periods["fall"].is_current)

    def test_dry_run_creates_nothing(self):
        counters = Counter()
        periods = ensure_season_periods(self.org, YEAR, apply=False, counters=counters)
        self.assertEqual(periods, {"fall": None, "spring": None})
        self.assertEqual(counters["period_created"], 2)
        self.assertFalse(AcademicPeriod.objects.filter(organization=self.org).exists())

    def test_period_dates_fallback(self):
        self.assertEqual(period_dates("fall", "2030/2031"), (date(2030, 9, 15), date(2031, 1, 31)))
        self.assertEqual(period_dates("spring", "bilinmir"), (date(2027, 2, 1), date(2027, 6, 30)))
