"""Vaxtında seçilib gec çatan dəyişiklik qəbul olunur, gec seçilən — yox (sahib 2026-12-24, 535 MU)."""

from __future__ import annotations

import time
from datetime import timedelta

from django.utils import timezone

from apps.registrar.models import LessonMark
from apps.registrar.tests.test_journal_unwritten_2026_12_23 import UnwrittenCellTests as _Base
from core.rls import bypass_rls, journal_unlock


class LateChangeTests(_Base):
    def _written(self, status="absent", *, minutes, by=None):
        """Müəllim xananı ``minutes`` dəqiqə əvvəl yazıb."""
        self._post([(self.today, status, "", "")])
        at = timezone.now() - timedelta(minutes=minutes)
        extra = {"entered_by": by} if by else {}
        with bypass_rls(), journal_unlock():
            LessonMark.objects.filter(lesson=self.today).update(created_at=at, updated_at=at, **extra)
        return at

    def _change(self, *, late, status="present", seen="absent|", **extra):
        extra |= self._age(self.today, late * 60) if late else {}
        return self._post([(self.today, status, "", seen)], **extra)

    def _refused(self, response):
        body = response.json()
        self.assertEqual((response.status_code, body["code"]), (409, "mark_locked"))

    def _mark(self):
        with bypass_rls():
            return LessonMark.objects.get(lesson=self.today)

    def test_change_chosen_in_time_but_delivered_late_is_written(self):
        written = self._written(minutes=17)
        body = self._change(late=13).json()  # 4 dəqiqə sonra seçilib, 17-ci dəqiqədə çatıb
        self.assertEqual((body["written"], body.get("locked", 0)), (1, 0))
        mark = self._mark()
        self.assertEqual(mark.status, "present")
        self.assertAlmostEqual((mark.created_at - written).total_seconds(), 240, delta=5)
        self.assertEqual(self._open(), [])

    def test_history_tells_that_it_was_late(self):
        from django.urls import reverse

        self._written(minutes=17)
        self._change(late=13)
        page = self._client(self.owner).get(reverse("registrar:journal_history", args=[self.offering.pk]))
        self.assertIn("gec çatıb", str(page.json()))

    def test_change_chosen_after_the_window_is_refused(self):
        self._written(minutes=40)
        for late in (0, 10, 24):
            self._refused(self._change(late=late))
        self.assertEqual(self._mark().status, "absent")

    def test_more_than_two_hours_late_is_refused(self):
        self._written(minutes=135)
        self._refused(self._change(late=125))
        self.assertEqual(self._mark().status, "absent")

    def test_change_chosen_before_the_stored_value_is_refused(self):
        self._written(minutes=17)
        self.assertEqual(self._change(late=30).json()["written"], 0)
        self.assertEqual(self._mark().status, "absent")

    def test_time_before_the_page_saw_the_cell_does_not_count(self):
        """Uydurma yaş: vərəq xananı indi görübsə, seçim əvvəl ola bilməz."""
        self._written(minutes=17)
        seen = {f"seen__{self.today.pk}__{self.enrollment.pk}": str(int(time.time() * 1000))}
        self._refused(self._change(late=13, **seen))

    def test_value_written_by_someone_else_stays_locked(self):
        self._written(minutes=17, by=self.owner)
        self._refused(self._change(late=13))
        self.assertEqual(self._mark().status, "absent")

    def test_late_change_does_not_open_a_new_window(self):
        self._written(minutes=100)
        self.assertEqual(self._change(late=90).json()["written"], 1)
        self._change(late=0, seen="present|", status="absent")  # i/e → q/b (i/e hələ açıqdır)
        self.assertEqual(self._mark().status, "absent")


# Baza sinfinin öz testləri öz faylında işləyir.
for _name in [name for name in dir(_Base) if name.startswith("test_") and name not in vars(LateChangeTests)]:
    setattr(LateChangeTests, _name, None)
del _Base, _name
