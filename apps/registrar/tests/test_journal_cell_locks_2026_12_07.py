"""Sahib 2026-12-07 — müəllimin jurnal xanası kilidləri (:mod:`apps.registrar.journal_cell_locks`).

«Müəllim yazdığı q/b 15 dəq sonra düzəldə bilməz — bu öz yerində qalır. Amma müəllim bal yazarsa bunu dərs sonuna kimi
i/e ya da q/b edə bilər; dərs sonundan sonra onu da dəyişə bilməz, əgər bal edibsə. Müəllim «—» qoyub, nəsə
yazmayıbsa 24 saat ərzində dəyişə bilər, daha sonra onu da dəyişə bilməz. i/e də 24 saat sonra dəyişə bilməz.»

Kilidlənən qaydalar (hər biri son həddən əvvəl / sonra):

* q/b — HƏMİN q/b-nin yazıldığı andan 15 dəq. (10:00 → 10:15, 10:14 → 10:29); dəyər dəyişəndə saat yenidən başlayır;
* bal — dərs sonuna kimi (``Lesson.date`` + ``end_time``, yoxdursa gün sonu); dərsdən sonra yazılan bal 15 dəq.;
* «—» boş xana — ``max(dərs sonu, dərsin açılışı)`` + 24 saat; sonra ``LOCK_EMPTY`` (servis, grid);
* i/e — yazıldığı andan 24 saat, yazma müddətindən asılı deyil;
* DB trigger-i (0133) balı dərs sonuna kimi buraxır, sonra bloklayır;
* RİM (data bərpası + ``override_locks``) kilidli xananı və vaxtı keçmiş boş xananı yenə dəyişir.
"""

from __future__ import annotations

import datetime as dt
from datetime import timedelta
from decimal import Decimal

from django.db import connection, transaction
from django.db.utils import InternalError
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook, journal_cell_locks, journal_edit_windows
from apps.registrar.models import AttendanceStatus, Lesson, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls, journal_unlock

TODAY = timezone.localdate
DAY = timedelta(hours=24)
W = journal_edit_windows


def _at(day, hh, mm=0):
    return timezone.make_aware(dt.datetime.combine(day, dt.time(hh, mm)), timezone.get_current_timezone())


def _mark(created, *, status=AttendanceStatus.PRESENT, score=None, entered_by=1):
    mark = LessonMark(status=status, score=score, entered_by_id=entered_by)
    mark.created_at = created
    return mark


def _age(mark, minutes):
    """``created_at``-ı geri çəkir (donmuş sətir də — trigger-i rəsmi yolla keçir)."""
    with transaction.atomic(), journal_unlock():
        LessonMark.objects.filter(pk=mark.pk).update(created_at=timezone.now() - timedelta(minutes=minutes))
    mark.refresh_from_db()
    return mark


class LessonEndTest(TestCase):
    def test_end_time_in_org_timezone_else_end_of_day(self):
        day = dt.date(2026, 12, 7)
        self.assertEqual(journal_cell_locks.lesson_end(Lesson(date=day, end_time=dt.time(11, 20))), _at(day, 11, 20))
        self.assertEqual(journal_cell_locks.lesson_end(Lesson(date=day)), _at(day + timedelta(days=1), 0))
        self.assertEqual(str(timezone.get_current_timezone()), "Asia/Baku")


class QbRuleTest(TestCase):
    day = dt.date(2026, 12, 7)

    def test_owner_example_counts_from_the_qb_write(self):
        for written, deadline in (((10, 0), (10, 15)), ((10, 14), (10, 29))):
            mark = _mark(_at(self.day, *written), status=AttendanceStatus.ABSENT)
            end = _at(self.day, *deadline)
            self.assertEqual(W.mark_lock_reason(mark, now=end - timedelta(seconds=30)), "")
            self.assertEqual(W.mark_lock_reason(mark, now=end + timedelta(seconds=30)), W.LOCK_TIME)

    def test_legacy_qb_always_locked(self):
        mark = _mark(timezone.now(), status=AttendanceStatus.ABSENT, entered_by=None)
        self.assertEqual(W.mark_lock_reason(mark), W.LOCK_LEGACY)


class ScoreRuleTest(TestCase):
    day = dt.date(2026, 12, 7)

    def setUp(self):
        self.lesson = Lesson(date=self.day, start_time=dt.time(9, 50), end_time=dt.time(11, 20))

    def test_score_editable_until_lesson_end(self):
        mark = _mark(_at(self.day, 10, 0), score=Decimal("8"))
        self.assertEqual(W.mark_lock_reason(mark, lesson=self.lesson, now=_at(self.day, 11, 19)), "")
        self.assertEqual(W.mark_lock_reason(mark, lesson=self.lesson, now=_at(self.day, 11, 21)), W.LOCK_SCORE)
        self.assertIn("dərs bitənədək", W.lock_message(W.LOCK_SCORE))

    def test_score_written_after_lesson_end_gets_the_qb_window(self):
        mark = _mark(_at(self.day, 12, 0), score=Decimal("8"))
        self.assertEqual(W.mark_lock_reason(mark, lesson=self.lesson, now=_at(self.day, 12, 14)), "")
        self.assertEqual(W.mark_lock_reason(mark, lesson=self.lesson, now=_at(self.day, 12, 16)), W.LOCK_SCORE)

    def test_lesson_without_time_ends_at_midnight(self):
        lesson = Lesson(date=self.day)
        mark = _mark(_at(self.day, 10, 0), score=Decimal("8"))
        self.assertEqual(W.mark_lock_reason(mark, lesson=lesson, now=_at(self.day, 23, 59)), "")
        self.assertEqual(
            W.mark_lock_reason(mark, lesson=lesson, now=_at(self.day + timedelta(days=1), 0, 1)), W.LOCK_SCORE
        )

    def test_legacy_score_stays_legacy_locked(self):
        mark = _mark(_at(self.day, 10, 0), score=Decimal("8"), entered_by=None)
        self.assertEqual(W.mark_lock_reason(mark, lesson=self.lesson, now=_at(self.day, 10, 5)), W.LOCK_LEGACY)


class IeRuleTest(TestCase):
    def test_ie_24_hours_from_its_write_regardless_of_write_period(self):
        written = _at(dt.date(2026, 12, 7), 10, 0)
        mark = _mark(written)
        self.assertEqual(W.mark_lock_reason(mark, now=written + DAY - timedelta(minutes=1), entry_open=False), "")
        self.assertEqual(W.mark_lock_reason(mark, now=written + DAY + timedelta(minutes=1)), W.LOCK_PRESENCE)


class EmptyRuleTest(TestCase):
    day = dt.date(2026, 12, 6)

    def _rule(self, now):
        return W.EntryRule(
            now=now, today=timezone.localdate(now), late_days=7, activation_window=None, empty_window=DAY
        )

    def _lesson(self, created):
        lesson = Lesson(date=self.day, start_time=dt.time(9, 50), end_time=dt.time(11, 20))
        lesson.created_at = created
        return lesson

    def test_empty_cell_24_hours_after_lesson_end(self):
        lesson = self._lesson(_at(self.day, 9, 45))
        end = _at(self.day, 11, 20)
        self.assertEqual(self._rule(end + DAY - timedelta(minutes=1)).block_reason(lesson), "")
        rule = self._rule(end + DAY + timedelta(minutes=1))
        self.assertTrue(rule.empty_locked(lesson))
        self.assertIn("boş xanaya dərsdən 24 saat sonra yazılmır", rule.block_reason(lesson))
        self.assertEqual(W.grid_lock_reason(None, lesson, rule), W.LOCK_EMPTY)
        self.assertEqual(W.grid_lock_reason(None, lesson, self._rule(end)), "")

    def test_lesson_opened_late_counts_from_opening(self):
        opened = _at(self.day + timedelta(days=2), 15, 0)  # keçmiş tarixli dərs sonradan açılıb
        lesson = self._lesson(opened)
        self.assertEqual(self._rule(opened + DAY - timedelta(minutes=1)).block_reason(lesson), "")
        self.assertTrue(self._rule(opened + DAY + timedelta(minutes=1)).empty_locked(lesson))

    def test_window_follows_presence_minutes_setting(self):
        self.assertEqual(W.empty_edit_window(), DAY)
        self.assertEqual(W.template_context()["empty_edit_window_label"], "24 saat")


class _ServiceBase(TestCase):
    prefix = "jcl"

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, cls.prefix)
            cls.lesson = gradebook.create_lesson(
                offering=cls.offering, date=TODAY(), created_by=cls.teacher, kind=LessonKind.SEMINAR
            )

    def _save(self, status="present", score=None, lesson=None, **kwargs):
        entry = {
            "lesson_id": (lesson or self.lesson).id,
            "enrollment_id": self.enrollment.id,
            "status": status,
            "score": score,
        }
        return gradebook.save_marks(
            offering=self.offering, entries=[entry], by_user=kwargs.pop("by_user", self.teacher), report=True, **kwargs
        )

    def _mark(self, lesson=None):
        return LessonMark.objects.get(lesson=lesson or self.lesson, enrollment=self.enrollment)

    def _end_lesson(self, lesson=None):
        """Dərs dünən olub (bitib)."""
        Lesson.objects.filter(pk=(lesson or self.lesson).pk).update(date=TODAY() - timedelta(days=1))

    def _cell(self, lesson=None):
        journal = gradebook.get_offering_journal(offering=self.offering)
        cells = {cell["lesson"].pk: cell for cell in journal["rows"][0]["cells"]}
        return cells[(lesson or self.lesson).pk]


class QbServiceTest(_ServiceBase):
    prefix = "jclq"

    def test_qb_written_later_gets_its_own_15_minutes(self):
        # Sahib nümunəsi: i/e 10:00-da, q/b 10:14-də yazılıb → q/b 10:29-dək dəyişir (ilk yazılışdan yox).
        with bypass_rls():
            self._save("present")
            _age(self._mark(), 14)
            self.assertEqual(self._save("absent")["written"], 1)
            mark = self._mark()
            self.assertLess(timezone.now() - mark.created_at, timedelta(minutes=1))
            _age(mark, 14)  # «10:28»
            self.assertEqual(self._save("present")["written"], 1)
            self.assertEqual(self._save("absent")["written"], 1)
            _age(self._mark(), 16)  # «10:30»
            result = self._save("present")
            self.assertEqual((result["written"], result["locked"]), (0, 1))
            self.assertIn("q/b yazıldıqdan 15 dəqiqə sonra dəyişdirilmir", result["locked_reason"])
            self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)

    def test_same_value_resubmission_does_not_extend(self):
        with bypass_rls():
            self._save("absent")
            created = _age(self._mark(), 10).created_at
            self.assertEqual(self._save("absent"), {"written": 1, "rejected": 0})
            self.assertEqual(self._mark().created_at, created)


class ScoreServiceTest(_ServiceBase):
    prefix = "jcls"

    def test_score_changeable_until_lesson_end_then_locked(self):
        with bypass_rls():
            self._save("present", "6")
            _age(self._mark(), 60)  # bu günün saatsız dərsi — gün sonunadək davam edir
            self.assertEqual(self._save("present", "8")["written"], 1)
            self.assertEqual(self._save("absent")["written"], 1)  # bal → q/b dərs içində
            self.assertEqual(self._save("present", "9")["written"], 1)
            _age(self._mark(), 60)
            self._end_lesson()
            for status, score in (("present", ""), ("absent", None), ("present", "7")):
                result = self._save(status, score)
                self.assertEqual((result["written"], result["locked"]), (0, 1))
                self.assertIn(
                    "bal dərs bitəndə, dərsdən sonra yazılıbsa yazıldıqdan 15 dəqiqə sonra kilidlənir",
                    result["locked_reason"],
                )
            self.assertEqual(self._mark().score, Decimal("9"))
            cell = self._cell()
            self.assertEqual((cell["locked"], cell["writable"], cell["lock_reason"]), (True, False, "score"))

    def test_trigger_follows_lesson_end(self):
        if connection.vendor != "postgresql":
            self.skipTest("Postgres trigger")
        with bypass_rls():
            self._save("present", "6")
            mark = _age(self._mark(), 60)
            with transaction.atomic():
                LessonMark.objects.filter(pk=mark.pk).update(score=Decimal("7"))  # dərs hələ bitməyib
            Lesson.objects.filter(pk=self.lesson.pk).update(end_time=dt.time(0, 0))
            self._end_lesson()
            with self.assertRaises(InternalError), transaction.atomic():
                LessonMark.objects.filter(pk=mark.pk).update(score=Decimal("8"))
            self.assertEqual(self._mark().score, Decimal("7"))

    def test_rim_override_still_changes_locked_score(self):
        with bypass_rls():
            self._save("present", "6")
            _age(self._mark(), 60)
            self._end_lesson()
            result = self._save(
                "present",
                "10",
                full_edit=True,
                override_locks=True,
                full_reason="Sənədli düzəliş — test",
                by_user=self.owner,
            )
            self.assertEqual(result["written"], 1)
            mark = self._mark()
            self.assertEqual(mark.score, Decimal("10"))
            # RİM yazısı müəllimə yeni pəncərə açmır (saat sıfırlanmır).
            self.assertGreater(timezone.now() - mark.created_at, timedelta(minutes=30))


class EmptyServiceTest(_ServiceBase):
    prefix = "jcle"

    def _expire(self):
        """Dərs dünən olub və 2 gün əvvəl açılıb — boş xananın 24 saatı bitib."""
        Lesson.objects.filter(pk=self.lesson.pk).update(
            date=TODAY() - timedelta(days=2), created_at=timezone.now() - timedelta(days=3)
        )

    def test_empty_cell_writable_within_24_hours_then_locked(self):
        with bypass_rls():
            self.assertEqual(self._cell()["lock_reason"], "")
            self._expire()
            cell = self._cell()
            self.assertEqual((cell["writable"], cell["lock_reason"]), (False, W.LOCK_EMPTY))
            result = self._save("absent")
            self.assertEqual(result["written"], 0)
            self.assertIn("boş xanaya dərsdən 24 saat sonra yazılmır", result["blocked_reason"])
            self.assertFalse(LessonMark.objects.filter(lesson=self.lesson).exists())

    def test_backdated_lesson_opened_now_is_writable(self):
        with bypass_rls():
            past = gradebook.create_lesson(
                offering=self.offering, date=TODAY() - timedelta(days=3), created_by=self.teacher
            )
            self.assertEqual(self._save("absent", lesson=past)["written"], 1)

    def test_rim_override_still_writes_expired_empty_cell(self):
        with bypass_rls():
            self._expire()
            result = self._save(
                "absent", full_edit=True, override_locks=True, full_reason="Sənədli düzəliş — test", by_user=self.owner
            )
            self.assertEqual(result["written"], 1)


class IeServiceTest(_ServiceBase):
    prefix = "jcli"

    def test_ie_24_hours_from_its_write(self):
        with bypass_rls():
            self._save("present")
            _age(self._mark(), 24 * 60 - 30)
            self._end_lesson()
            self.assertEqual(self._save("present", "7")["written"], 1)  # i/e → bal (bal dərsdən sonra: 15 dəq.)
            self.assertEqual(self._save("present")["written"], 1)  # həmin 15 dəqiqədə geri i/e
            _age(self._mark(), 24 * 60 + 1)
            result = self._save("absent")
            self.assertEqual((result["written"], result["locked"]), (0, 1))
            self.assertIn("i/e yazıldıqdan 24 saat sonra dəyişdirilmir", result["locked_reason"])


class GridRenderTest(_ServiceBase):
    prefix = "jclg"

    def _html(self):
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client.get(reverse("registrar:journal_detail", args=[self.offering.id])).content.decode()

    def test_locked_score_and_empty_cells_render_with_dialog_texts(self):
        with bypass_rls():
            second = gradebook.create_lesson(
                offering=self.offering, date=TODAY() - timedelta(days=1), created_by=self.teacher
            )
            self._save("present", "6")
            _age(self._mark(), 60)
            self._end_lesson()
            Lesson.objects.filter(pk=second.pk).update(
                date=TODAY() - timedelta(days=3), created_at=timezone.now() - timedelta(days=3)
            )
        html = self._html()
        self.assertIn('data-jd-lock="score"', html)
        self.assertIn('data-jd-lock="empty"', html)
        self.assertIn("data-jd-lock-msg-score=", html)
        self.assertIn("data-jd-lock-msg-empty=", html)
        self.assertIn("bal dərs bitənədək dəyişdirilə bilər", html)


class MessageTest(TestCase):
    """Sahibin formatı: «Bu xana kilidlənib: <səbəb>. Siz bunu <gg.aa.iiii ss:dd>-də yazmısınız, <N> keçib. …»"""

    day = dt.date(2026, 12, 7)

    def test_qb_owner_example_message(self):
        mark = _mark(_at(self.day, 10, 14), status=AttendanceStatus.ABSENT)
        self.assertEqual(
            journal_cell_locks.cell_message(W.LOCK_TIME, mark=mark, now=_at(self.day, 10, 31)),
            "Bu xana kilidlənib: q/b yazıldıqdan 15 dəqiqə sonra dəyişdirilmir. Siz bunu 07.12.2026 10:14-də "
            "yazmısınız, 17 dəqiqə keçib. Düzəliş üçün RİM-ə müraciət edin.",
        )

    def test_score_message_names_lesson_end(self):
        lesson = Lesson(date=self.day, start_time=dt.time(9, 50), end_time=dt.time(11, 20))
        mark = _mark(_at(self.day, 10, 5), score=Decimal("8"))
        self.assertEqual(
            journal_cell_locks.cell_message(W.LOCK_SCORE, mark=mark, lesson=lesson, now=_at(self.day, 12, 0)),
            "Bu xana kilidlənib: bal dərs bitəndə, dərsdən sonra yazılıbsa yazıldıqdan 15 dəqiqə sonra kilidlənir. "
            "Dərs 07.12.2026 11:20-də bitib, balı 07.12.2026 10:05-də yazmısınız, 1 saat keçib. Düzəliş üçün RİM-ə "
            "müraciət edin.",
        )

    def test_ie_and_empty_messages(self):
        mark = _mark(_at(self.day, 10, 0))
        text = journal_cell_locks.cell_message(
            W.LOCK_PRESENCE, mark=mark, now=_at(self.day, 10, 0) + timedelta(hours=26)
        )
        self.assertIn(
            "i/e yazıldıqdan 24 saat sonra dəyişdirilmir. Siz bunu 07.12.2026 10:00-da yazmısınız, 26 saat", text
        )
        lesson = Lesson(date=self.day, end_time=dt.time(11, 20))
        lesson.created_at = _at(self.day, 9, 0)
        text = journal_cell_locks.cell_message(
            W.LOCK_EMPTY, lesson=lesson, now=_at(self.day + timedelta(days=3), 12, 0)
        )
        self.assertIn("boş xanaya dərsdən 24 saat sonra yazılmır. Dərs 07.12.2026 11:20-də bitib, 3 gün keçib", text)

    def test_elapsed_units_and_suffix(self):
        self.assertEqual(journal_cell_locks.elapsed_text(timedelta(minutes=59)), "59 dəqiqə")
        self.assertEqual(journal_cell_locks.elapsed_text(timedelta(hours=47, minutes=59)), "47 saat")
        self.assertEqual(journal_cell_locks.elapsed_text(timedelta(hours=50)), "2 gün")
        for (hh, mm), sfx in (((10, 0), "da"), ((10, 14), "də"), ((12, 30), "da"), ((11, 20), "də"), ((9, 46), "da")):
            self.assertEqual(journal_cell_locks.az_locative(_at(self.day, hh, mm)), sfx)

    def test_english_has_no_suffix_and_plural_units(self):
        from django.utils import translation

        mark = _mark(_at(self.day, 10, 14), status=AttendanceStatus.ABSENT)
        with translation.override("en"):
            text = journal_cell_locks.cell_message(W.LOCK_TIME, mark=mark, now=_at(self.day, 10, 31))
            self.assertIn("You entered it on 07.12.2026 10:14, 17 minutes ago", text)
            self.assertEqual(journal_cell_locks.elapsed_text(timedelta(minutes=1)), "1 minute")


class _HttpBase(_ServiceBase):
    def _client(self):
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _post(self, cells, **extra):
        data = {"action": "save_marks"}
        for lesson, status, orig in cells:
            data[f"att__{lesson.id}__{self.enrollment.id}"] = status
            data[f"orig__{lesson.id}__{self.enrollment.id}"] = orig
        data.update(extra)
        return self._client().post(reverse("registrar:journal_detail", args=[self.offering.id]), data)


class RefusedCellsHttpTest(_HttpBase):
    prefix = "jclh"

    def test_multi_cell_autosave_reports_locked_cell_with_server_value(self):
        with bypass_rls():
            other = gradebook.create_lesson(
                offering=self.offering, date=TODAY() - timedelta(days=1), created_by=self.teacher
            )
            self._save("absent")
            _age(self._mark(), 16)
        resp = self._post([(self.lesson, "present", "absent|"), (other, "present", "")], autosave="1")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual((body["written"], body["locked"]), (1, 1))
        info = body["locked_cells"][0]
        self.assertEqual(info["key"], f"{self.lesson.id}__{self.enrollment.id}")
        self.assertEqual((info["code"], info["value"]), ("time", "absent|"))
        self.assertTrue(info["written_at"] and info["lock_at"])
        self.assertIn("q/b yazıldıqdan 15 dəqiqə sonra dəyişdirilmir", info["message"])
        with bypass_rls():
            self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)

    def test_single_locked_cell_409_carries_locked_cells(self):
        with bypass_rls():
            self._save("absent")
            _age(self._mark(), 16)
        resp = self._post([(self.lesson, "present", "absent|")], autosave="1")
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(resp.json()["code"], "mark_locked")
        self.assertEqual(resp.json()["locked_cells"][0]["value"], "absent|")

    def test_refused_attempt_is_audited(self):
        from apps.audit.models import AuditLog

        with bypass_rls():
            self._save("absent")
            _age(self._mark(), 16)
        self._post([(self.lesson, "present", "absent|")], autosave="1")
        with bypass_rls():
            row = AuditLog.objects.get(resource_type="registrar.grade.mark_refused", resource_id=str(self.offering.pk))
        change = row.changes[0]
        self.assertEqual((change["old"], change["new"], change["reason"]), ("qb", "iə", "time"))
        self.assertEqual(row.user_id, self.teacher.pk)

    def test_dash_on_written_cell_is_not_reported_as_saved(self):
        with bypass_rls():
            self._save("absent")
        resp = self._post([(self.lesson, "", "absent|")], autosave="1")
        body = resp.json()
        self.assertEqual(body["locked_cells"][0]["code"], "clear")
        self.assertIn("«—» ilə silmək olmaz", body["locked_cells"][0]["message"])
        resp = self._post([(self.lesson, "", "absent|")])
        texts = [str(m) for m in resp.wsgi_request._messages]
        self.assertFalse(any("yadda saxlanıldı" in text for text in texts))
        self.assertTrue(any("«—» ilə silmək olmaz" in text for text in texts))
        with bypass_rls():
            self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)

    def test_trigger_refusal_answers_409_not_500(self):
        from unittest import mock

        with mock.patch.object(gradebook, "save_marks", side_effect=InternalError("journal mark is frozen")):
            resp = self._post([(self.lesson, "absent", "")], autosave="1")
        self.assertEqual(resp.status_code, 409)
        self.assertEqual(resp.json()["code"], "mark_locked")


class SavedCellLocksHttpTest(_HttpBase):
    """Sahib 2026-12-18: «15 dəq. olar-olmaz bloklansın» — avtomatik yazının cavabı yazılmış xananın YENİ son anını
    verir (əvvəl grid «—» xananın 24 saatlıq müddətini saxlayırdı, q/b ekranda açıq qalır, server rədd edirdi)."""

    prefix = "jcls"

    def test_empty_to_absent_returns_fifteen_minute_deadline(self):
        resp = self._post([(self.lesson, "absent", "")], autosave="1")
        self.assertEqual(resp.status_code, 200)
        info = resp.json()["cell_locks"][f"{self.lesson.id}__{self.enrollment.id}"]
        self.assertEqual(info["lock_next"], "time")
        with bypass_rls():
            mark = self._mark()
        self.assertEqual(info["written_ts"], int(mark.created_at.timestamp()))
        lock_at = dt.datetime.fromisoformat(info["lock_at"])
        self.assertEqual(lock_at, (mark.created_at + timedelta(minutes=15)).replace(microsecond=0))

    def test_absent_to_present_moves_deadline_to_presence_rule(self):
        with bypass_rls():
            self._save("absent")
        resp = self._post([(self.lesson, "present", "absent|")], autosave="1")
        info = resp.json()["cell_locks"][f"{self.lesson.id}__{self.enrollment.id}"]
        self.assertIn(info["lock_next"], ("presence", "backdated"))
        with bypass_rls():
            mark = self._mark()
        self.assertGreater(dt.datetime.fromisoformat(info["lock_at"]), mark.created_at + timedelta(minutes=15))

    def test_resend_of_same_value_still_returns_deadline_and_server_time(self):
        """QA 2026-12-18: cavabı itən sorğunun təkrarı «dəyişməz»dir — kilid anı yenə qayıtmalıdır."""
        self._post([(self.lesson, "absent", "")], autosave="1")
        resp = self._post([(self.lesson, "absent", "")], autosave="1")
        body = resp.json()
        self.assertEqual(resp.status_code, 200)
        info = body["cell_locks"][f"{self.lesson.id}__{self.enrollment.id}"]
        self.assertEqual(info["lock_next"], "time")
        self.assertIsInstance(body["server_now_ms"], int)

    def test_refused_cell_has_no_new_deadline(self):
        with bypass_rls():
            self._save("absent")
            _age(self._mark(), 16)
        resp = self._post([(self.lesson, "present", "absent|")], autosave="1")
        self.assertEqual(resp.status_code, 409)
        self.assertNotIn("cell_locks", resp.json())


class JournalPageHttpTest(_HttpBase):
    prefix = "jclp"

    def test_no_store_and_live_lock_attributes(self):
        with bypass_rls():
            self._save("absent")
        resp = self._client().get(reverse("registrar:journal_detail", args=[self.offering.id]))
        self.assertIn("no-store", resp["Cache-Control"])
        html = resp.content.decode()
        self.assertIn('data-jd-lock-at="', html)
        self.assertIn('data-jd-lock-next="time"', html)
        self.assertIn('data-jd-w="', html)
        self.assertIn("data-jd-lock-tpl-time=", html)
        self.assertIn("{when}-{when_sfx}", html)
        self.assertIn('data-jd-tz="Asia/Baku"', html)
        self.assertIn("registrar/js/journal_cell_lock_timer.js", html)
        # Dolu xanada «—» seçimi yoxdur (müəllim yolunda silmək yoxdur).
        select = html.split(f'name="att__{self.lesson.id}__{self.enrollment.id}"', 1)[1].split("</select>", 1)[0]
        self.assertNotIn('<option value="" ', select)
