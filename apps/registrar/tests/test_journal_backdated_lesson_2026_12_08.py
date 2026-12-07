"""Sahib 2026-12-08 — keçmiş tarixə əlavə olunmuş dərsin xana qaydası.

«q/b dəyişmə müddəti, bal dəyişmə müddəti qorunsun. Keçmişə dərs əlavə edib deyə yazdığı q/b ya da balı 2 saat
ərzində (dəyişə bilməz) — yox. i/e və «—» 2 saat ərzində dəyişə bilər, sonra o da bloklanır.»

Kilidlənən qaydalar (dərs günündən SONRAKI gün açılmış dərs; ``journal.backdated_edit_minutes``, defolt 120):

* q/b — yazıldığı andan 15 dəq. (dəyişməyib): +20 dəq.-də dəyişmir;
* bal — dərs artıq bitib, yazıldığı andan 15 dəq. (dəyişməyib): +20 dəq.-də dəyişmir; DB trigger-i də buraxmır;
* i/e — dərsin açılışından 120 dəq. (24 saat yox): +100-də dəyişir, +130-da ``LOCK_BACKDATED``;
* «—» (boş xanaya yazı) — eyni: +100-də yazılır, +130-da yox;
* açar 0 — qayda yoxdur, i/e və «—» üçün 24 saat qalır; eyni gün açılan adi dərsə təsir etmir.
"""

from __future__ import annotations

import datetime as dt
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.utils import InternalError
from django.test import TestCase, override_settings
from django.utils import timezone

from apps.registrar import gradebook, journal_cell_locks, journal_edit_windows
from apps.registrar.models import AttendanceStatus, Lesson, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls, journal_unlock

W = journal_edit_windows
TODAY = timezone.localdate
TWO_HOURS = timedelta(minutes=120)
REASON = "keçmiş tarixə əlavə olunmuş dərsdə i/e və «—» 2 saat sonra kilidlənir"


def _at(day, hh, mm=0):
    return timezone.make_aware(dt.datetime.combine(day, dt.time(hh, mm)), timezone.get_current_timezone())


def _mark(created, *, status=AttendanceStatus.PRESENT, score=None):
    mark = LessonMark(status=status, score=score, entered_by_id=1)
    mark.created_at = created
    return mark


class BackdatedRuleTest(TestCase):
    """Saf hesab: dərs 07.12 (11:20-də bitir), 08.12 10:00-da əlavə olunub."""

    day = dt.date(2026, 12, 7)

    def setUp(self):
        self.added = _at(self.day + timedelta(days=1), 10, 0)
        self.lesson = Lesson(date=self.day, end_time=dt.time(11, 20))
        self.lesson.created_at = self.added

    def _reason(self, mark, minutes, window=TWO_HOURS):
        now = self.added + timedelta(minutes=minutes)
        return W.mark_lock_reason(mark, now=now, lesson=self.lesson, backdated_window=window)

    def test_backdated_means_added_on_a_later_day(self):
        self.assertTrue(journal_cell_locks.is_backdated(self.lesson))
        same_day = Lesson(date=self.day, end_time=dt.time(11, 20))
        same_day.created_at = _at(self.day, 15, 0)  # dərsdən sonra, amma həmin gün
        self.assertFalse(journal_cell_locks.is_backdated(same_day))
        self.assertIsNone(journal_cell_locks.backdated_deadline(same_day, window=TWO_HOURS))
        self.assertEqual(journal_cell_locks.backdated_deadline(self.lesson, window=TWO_HOURS), self.added + TWO_HOURS)

    def test_qb_and_score_keep_their_own_15_minutes(self):
        written = self.added + timedelta(minutes=5)
        self.assertEqual(self._reason(_mark(written, status=AttendanceStatus.ABSENT), 19), "")
        self.assertEqual(self._reason(_mark(written, status=AttendanceStatus.ABSENT), 21), W.LOCK_TIME)
        self.assertEqual(self._reason(_mark(written, score=Decimal("8")), 19), "")
        self.assertEqual(self._reason(_mark(written, score=Decimal("8")), 21), W.LOCK_SCORE)

    def test_ie_follows_the_lesson_window_not_24_hours(self):
        mark = _mark(self.added + timedelta(minutes=5))
        self.assertEqual(self._reason(mark, 100), "")
        self.assertEqual(self._reason(mark, 130), W.LOCK_BACKDATED)
        self.assertEqual(self._reason(mark, 130, window=None), "")  # açar 0 — 24 saat qalır
        self.assertEqual(self._reason(mark, 24 * 60 + 10, window=None), W.LOCK_PRESENCE)

    def test_ie_never_outlives_its_own_24_hours(self):
        # i/e dərs sətrindən əvvəl yazılıbsa (məs. dərsin tarixi sonradan dəyişib) 24 saatı keçmir — DB trigger-i ilə eyni.
        mark = _mark(self.added - timedelta(hours=24))
        self.assertEqual(self._reason(mark, 10), W.LOCK_PRESENCE)

    def test_empty_cell_follows_the_lesson_window(self):
        def code(minutes, window=TWO_HOURS):
            rule = W.EntryRule.current(now=self.added + timedelta(minutes=minutes))
            rule = W.EntryRule(**{**rule.__dict__, "backdated_window": window})
            return rule.empty_lock_code(self.lesson)

        self.assertEqual(code(100), "")
        self.assertEqual(code(130), W.LOCK_BACKDATED)
        self.assertEqual(code(130, window=None), "")  # 24 saat
        self.assertEqual(code(24 * 60 + 10, window=None), W.LOCK_EMPTY)

    def test_message_names_when_the_lesson_was_added(self):
        text = journal_cell_locks.cell_message(
            W.LOCK_BACKDATED, lesson=self.lesson, now=self.added + timedelta(minutes=130)
        )
        self.assertEqual(
            text,
            f"Bu xana kilidlənib: {REASON}. Siz bu dərsi 08.12.2026 10:00-da əlavə etmisiniz, 2 saat keçib. "
            "Düzəliş üçün RİM-ə müraciət edin.",
        )
        self.assertIn("2 saat ərzində", W.lock_message(W.LOCK_BACKDATED))
        self.assertIn("backdated", journal_cell_locks.message_templates())


class BackdatedServiceTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jbdl")
            cls.lesson = gradebook.create_lesson(
                offering=cls.offering, date=TODAY() - timedelta(days=3), created_by=cls.teacher, kind=LessonKind.SEMINAR
            )
            cls.same_day = gradebook.create_lesson(offering=cls.offering, date=TODAY(), created_by=cls.teacher)

    def _save(self, status="present", score=None, lesson=None):
        entry = {
            "lesson_id": (lesson or self.lesson).id,
            "enrollment_id": self.enrollment.id,
            "status": status,
            "score": score,
        }
        return gradebook.save_marks(offering=self.offering, entries=[entry], by_user=self.teacher, report=True)

    def _mark(self, lesson=None):
        return LessonMark.objects.get(lesson=lesson or self.lesson, enrollment=self.enrollment)

    def _added_ago(self, minutes, lesson=None):
        Lesson.objects.filter(pk=(lesson or self.lesson).pk).update(
            created_at=timezone.now() - timedelta(minutes=minutes)
        )

    def _age(self, minutes, lesson=None):
        with transaction.atomic(), journal_unlock():
            LessonMark.objects.filter(pk=self._mark(lesson).pk).update(
                created_at=timezone.now() - timedelta(minutes=minutes)
            )

    def _cell(self, lesson=None):
        journal = gradebook.get_offering_journal(offering=self.offering)
        cells = {cell["lesson"].pk: cell for cell in journal["rows"][0]["cells"]}
        return cells[(lesson or self.lesson).pk]

    def test_qb_change_at_20_minutes_refused(self):
        with bypass_rls():
            self.assertEqual(self._save("absent")["written"], 1)
            self._added_ago(25)
            self._age(20)
            result = self._save("present")
            self.assertEqual((result["written"], result["locked"]), (0, 1))
            self.assertEqual(result["locked_cells"][0]["code"], W.LOCK_TIME)
            self.assertIn("q/b yazıldıqdan 15 dəqiqə sonra dəyişdirilmir", result["locked_reason"])

    def test_score_change_at_20_minutes_refused_by_service_and_trigger(self):
        with bypass_rls():
            self.assertEqual(self._save("present", "8")["written"], 1)
            self._added_ago(25)
            self._age(20)
            result = self._save("absent")
            self.assertEqual((result["written"], result["locked"]), (0, 1))
            self.assertEqual(result["locked_cells"][0]["code"], W.LOCK_SCORE)
            self.assertEqual(self._mark().score, Decimal("8"))
            # DB trigger-i balı keçmiş tarixli dərsdə 120 dəq. buraxmır (q/b / bal öz müddətindədir).
            with self.assertRaises(InternalError), transaction.atomic():
                LessonMark.objects.filter(pk=self._mark().pk).update(status=AttendanceStatus.ABSENT, score=None)

    def test_ie_change_allowed_at_100_minutes(self):
        with bypass_rls():
            self.assertEqual(self._save("present")["written"], 1)
            self._added_ago(100)
            self._age(95)
            self.assertEqual(self._cell()["lock_next"], W.LOCK_BACKDATED)
            self.assertEqual(self._save("absent")["written"], 1)

    def test_ie_change_refused_at_130_minutes(self):
        with bypass_rls():
            self.assertEqual(self._save("present")["written"], 1)
            self._added_ago(130)
            self._age(125)
            self.assertEqual(self._cell()["lock_reason"], W.LOCK_BACKDATED)
            result = self._save("absent")
            self.assertEqual((result["written"], result["locked"]), (0, 1))
            self.assertEqual(result["locked_cells"][0]["code"], W.LOCK_BACKDATED)
            self.assertIn(REASON, result["locked_reason"])
            self.assertIn("Siz bu dərsi", result["locked_reason"])
            self.assertEqual(self._mark().status, AttendanceStatus.PRESENT)

    def test_empty_cell_write_at_100_allowed_and_at_130_refused(self):
        with bypass_rls():
            self._added_ago(100)
            self.assertEqual(self._save("absent")["written"], 1)
            LessonMark.objects.filter(lesson=self.lesson).delete()
            self._added_ago(130)
            cell = self._cell()
            self.assertEqual((cell["writable"], cell["lock_reason"]), (False, W.LOCK_BACKDATED))
            result = self._save("absent")
            self.assertEqual(result["written"], 0)
            self.assertIn(REASON, result["blocked_reason"])
            self.assertEqual(result["locked_cells"][0]["code"], W.LOCK_BACKDATED)
            self.assertFalse(LessonMark.objects.filter(lesson=self.lesson).exists())

    @override_settings(JOURNAL_BACKDATED_EDIT_MINUTES=0)
    def test_setting_zero_keeps_the_24_hour_rules(self):
        with bypass_rls():
            self.assertIsNone(W.backdated_edit_window())
            self._added_ago(130)
            self.assertEqual(self._save("present")["written"], 1)  # boş xana: 24 saat
            self._age(125)
            self.assertEqual(self._save("absent")["written"], 1)  # i/e: 24 saat

    def test_same_day_lesson_unaffected(self):
        with bypass_rls():
            self._added_ago(130, lesson=self.same_day)
            self.assertEqual(self._save("present", lesson=self.same_day)["written"], 1)
            self._age(125, lesson=self.same_day)
            self.assertNotEqual(self._cell(self.same_day).get("lock_next"), W.LOCK_BACKDATED)
            self.assertEqual(self._save("absent", lesson=self.same_day)["written"], 1)

    def test_default_is_120_minutes(self):
        self.assertEqual(W.backdated_edit_window(), TWO_HOURS)
