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

    # ── 15 dəqiqə seçilmə anından (ekranda bağlanan xana internet qayıdanda yenidən açılmır) ──
    def test_new_absence_delivered_late_counts_from_the_choice(self):
        before = timezone.now()
        type(self.today).objects.filter(pk=self.today.pk).update(created_at=before - timedelta(hours=1))
        body = self._post([(self.today, "absent", "", "")], **self._age(self.today, 17 * 60)).json()
        self.assertEqual(body["written"], 1)
        mark = self._mark()
        self.assertAlmostEqual((before - mark.created_at).total_seconds(), 17 * 60, delta=5)
        self.assertEqual(self._change(late=0).status_code, 409)

    def test_changed_value_delivered_late_counts_from_the_choice(self):
        self._written("present", minutes=60)
        body = self._change(late=20, status="absent", seen="present|").json()
        self.assertEqual(body["written"], 1)
        age = (timezone.now() - self._mark().created_at).total_seconds()
        self.assertAlmostEqual(age, 20 * 60, delta=5)

    def test_a_forged_age_without_the_seen_moment_is_not_believed(self):
        key = f"{self.today.pk}__{self.enrollment.pk}"
        self._post([(self.today, "absent", "", "")], **{f"age__{key}": str(6 * 86400)})
        self.assertLess((timezone.now() - self._mark().created_at).total_seconds(), 60)

    def test_exact_moment_wins_over_the_age(self):
        """Sorğu yolda 40 saniyə ilişib: yaş 0-dır, seçilmə anı isə kilidin öz vaxtındadır."""
        self._written(minutes=15)
        with bypass_rls(), journal_unlock():
            LessonMark.objects.filter(lesson=self.today).update(
                created_at=timezone.now() - timedelta(minutes=15, seconds=20),
                updated_at=timezone.now() - timedelta(minutes=15, seconds=20),
            )
        key = f"{self.today.pk}__{self.enrollment.pk}"
        chosen = str(int((time.time() - 40) * 1000))
        body = self._change(late=0, **{f"age__{key}": "0", f"chosen__{key}": chosen}).json()
        self.assertEqual(body.get("written"), 1)

    def test_a_moment_in_the_future_is_not_believed(self):
        key = f"{self.today.pk}__{self.enrollment.pk}"
        future = str(int((time.time() + 3600) * 1000))
        self._post([(self.today, "absent", "", "")], **{f"age__{key}": "0", f"chosen__{key}": future})
        self.assertLessEqual(self._mark().created_at, timezone.now())

    def test_page_carries_the_window_for_offline_locking(self):
        from django.urls import reverse

        page = self._client(self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.pk]))
        self.assertContains(page, 'data-jd-win="15"')
        self.assertContains(page, "journal_cell_freeze.js")


# Baza sinfinin öz testləri öz faylında işləyir.
for _name in [name for name in dir(_Base) if name.startswith("test_") and name not in vars(LateChangeTests)]:
    setattr(LateChangeTests, _name, None)
del _Base, _name
