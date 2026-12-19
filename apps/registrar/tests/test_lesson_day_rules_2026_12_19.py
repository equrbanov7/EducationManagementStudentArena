"""Sahib 2026-12-19 (QA D/B5): bazar günü və bayram / qeyri-iş günü dərs YOXDUR; yeni dərsin mövzusu məcburidir.

* :func:`lesson_day_rules.day_error` — bazar, bayram (adı ilə), qeyri-iş günü rədd; «iş gününə köçürülmüş» bazar və
  adi iş günü açıq;
* ``create_lesson`` / ``update_lesson`` ``day_rule=True`` ilə qaydanı tətbiq edir; sistem yolları (``day_rule`` yox)
  dəyişmir; redaktədə tarix DƏYİŞMİRSƏ köhnə bazar / bayram dərsi redaktə olunur;
* istifadəçi yolları qaydanı ötürür: «Yeni dərs» modalı (müəllim + RİM), dərs redaktəsi, «Aktivləşdir», birgə jurnal;
* modalın tarix seçicisi üçün JSON (bayram adları, iş gününə köçürülmüş günlər, mətnlər) səhifədədir;
* passiv avtomatik doldurma bazar və şənbə günlərini (və bayramları) keçir;
* mövzusuz «Yeni dərs» rədd olunur (passiv də); sistem yolu (``create_lesson``) mövzusuz dərsə icazə verir.
"""

from __future__ import annotations

import datetime as dt
from datetime import timedelta
from unittest import mock

from django.contrib.messages import get_messages
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.organizations.models import AcademicHoliday
from apps.organizations.public import work_calendar
from apps.registrar import gradebook, lesson_day_rules, passive_autofill_calendar
from apps.registrar.models import Lesson
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls

LESSON_DAY_RULE_STRICT = True  # conftest bazar yoxlamasını söndürməsin — bu modul qaydanın özünü yoxlayır
LESSON_DAY_RULE_STRICT = True  # conftest bazar yoxlamasını söndürməsin — bu modul qaydanın özünü yoxlayır
SUNDAY = dt.date(2026, 12, 13)
SATURDAY = dt.date(2026, 12, 12)
MONDAY = dt.date(2026, 12, 14)
HOLIDAY = dt.date(2026, 11, 9)  # bazar ertəsi
DAY_OFF = dt.date(2026, 11, 10)  # çərşənbə axşamı
WORK_SUNDAY = dt.date(2026, 12, 6)
TIME = "08:30|10:00"
BLOCK = "Bu tarix test üçün bağlıdır."


def _blocked(offering, day):  # istənilən tarixi bağlayır — yol qaydanı ötürürmü (bu günün həftə günündən asılı deyil)
    return BLOCK


class _Base(TestCase):
    prefix = "ldr"

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, cls.prefix)
            AcademicHoliday.objects.create(organization=cls.org, date=HOLIDAY, name="Dövlət Bayrağı Günü")
            AcademicHoliday.objects.create(
                organization=cls.org, date=DAY_OFF, name="Köçürülmüş istirahət", kind="day_off"
            )
            AcademicHoliday.objects.create(organization=cls.org, date=WORK_SUNDAY, name="İş günü", kind="workday")

    def _client(self, user=None):
        client = Client()
        client.force_login(user or self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _detail(self):
        return reverse("registrar:journal_detail", args=[self.offering.id])

    def _create(self, day, **kwargs):
        return gradebook.create_lesson(
            offering=self.offering, date=day, created_by=self.teacher, allow_past=True, topic="Mövzu", **kwargs
        )

    def _messages(self, resp):
        return [str(m) for m in get_messages(resp.wsgi_request)]


class DayErrorTest(_Base):
    def test_sunday_holiday_and_day_off_refused_with_reason(self):
        with bypass_rls():
            self.assertIn("13.12.2026 bazar günüdür", lesson_day_rules.day_error(self.offering, SUNDAY))
            holiday = lesson_day_rules.day_error(self.offering, HOLIDAY)
            self.assertIn("«Dövlət Bayrağı Günü»", holiday)
            self.assertIn("09.11.2026", holiday)
            self.assertIn("«Köçürülmüş istirahət»", lesson_day_rules.day_error(self.offering, DAY_OFF))

    def test_working_days_allowed_but_declared_workday_sunday_refused(self):
        # Sahib 2026-12-20: «bazar dərs yazmaq olmasın» — təqvim iş günü elan etsə də bazar bağlıdır.
        with bypass_rls():
            for day in (SATURDAY, MONDAY):
                self.assertEqual(lesson_day_rules.day_error(self.offering, day), "", day)
            self.assertIn("bazar günüdür", lesson_day_rules.day_error(self.offering, WORK_SUNDAY))


class CreateUpdateServiceTest(_Base):
    def test_create_with_day_rule_refuses_sunday_and_holiday(self):
        with bypass_rls():
            cases = ((SUNDAY, "bazar günüdür"), (WORK_SUNDAY, "bazar günüdür"), (HOLIDAY, "Dövlət Bayrağı Günü"))
            for day, text in cases + ((DAY_OFF, "qeyri-iş"),):
                with self.assertRaisesMessage(gradebook.LessonRuleError, text):
                    self._create(day, day_rule=True)
            self.assertFalse(Lesson.objects.filter(offering=self.offering).exists())
            self.assertEqual(self._create(MONDAY, day_rule=True).date, MONDAY)

    def test_system_paths_without_day_rule_unchanged(self):
        with bypass_rls():
            self.assertEqual(self._create(SUNDAY).date, SUNDAY)  # köçürmə / seed / bərpa — qayda tətbiq olunmur
            lesson = gradebook.create_lesson(
                offering=self.offering, date=MONDAY, created_by=self.teacher, allow_past=True
            )
            self.assertEqual(lesson.topic, "")  # sistem yolu mövzusuz dərs aça bilər (aktivləşdirmə, köçürmə)

    def test_update_refuses_move_to_sunday_but_existing_sunday_lesson_stays_editable(self):
        with bypass_rls():
            lesson = self._create(MONDAY)
            with self.assertRaisesMessage(gradebook.LessonRuleError, "bazar günüdür"):
                gradebook.update_lesson(lesson=lesson, date=SUNDAY.isoformat(), allow_past=True, day_rule=True)
            lesson.refresh_from_db()
            self.assertEqual(lesson.date, MONDAY)
            old = self._create(SUNDAY)  # köhnə bazar dərsi
            gradebook.update_lesson(
                lesson=old, date=SUNDAY.isoformat(), topic="Yeni mövzu", allow_past=True, day_rule=True
            )
            old.refresh_from_db()
            self.assertEqual((old.date, old.topic), (SUNDAY, "Yeni mövzu"))
            gradebook.update_lesson(lesson=old, date=MONDAY.isoformat(), allow_past=True, day_rule=True)
            old.refresh_from_db()
            self.assertEqual(old.date, MONDAY)


class EntryPointWiringTest(_Base):
    """Hər istifadəçi yolu qaydanı ötürür — ``day_error`` hər tarixi bağlayanda yol dərsi açmır."""

    def _add(self, client, **extra):
        data = {
            "action": "add_lesson",
            "lesson_date": timezone.localdate().isoformat(),
            "lesson_kind": "lecture",
            "lesson_time": TIME,
            "lesson_topic": "Giriş",
        }
        data.update(extra)
        return client.post(self._detail(), data)

    def test_teacher_modal_add(self):
        with mock.patch.object(lesson_day_rules, "day_error", _blocked):
            resp = self._add(self._client())
        self.assertEqual(resp.status_code, 302)
        self.assertIn(BLOCK, self._messages(resp))
        with bypass_rls():
            self.assertFalse(Lesson.objects.filter(offering=self.offering).exists())

    def test_owner_rim_modal_add_also_refused(self):
        with mock.patch.object(lesson_day_rules, "day_error", _blocked):
            resp = self._add(self._client(self.owner))
        self.assertIn(BLOCK, self._messages(resp))
        with bypass_rls():
            self.assertFalse(Lesson.objects.filter(offering=self.offering).exists())

    def test_modal_add_works_on_open_day(self):
        with mock.patch.object(lesson_day_rules, "day_error", lambda offering, day: ""):
            self._add(self._client())
        with bypass_rls():
            self.assertEqual(Lesson.objects.get(offering=self.offering).topic, "Giriş")

    def test_lesson_edit_date_change_refused_same_date_allowed(self):
        with bypass_rls():
            lesson = gradebook.create_lesson(
                offering=self.offering, date=timezone.localdate(), created_by=self.teacher, topic="Köhnə"
            )
        url = reverse("registrar:journal_lesson_action", args=[self.offering.id, lesson.id])
        data = {"action": "update_lesson", "lesson_kind": "lecture", "lesson_hours": "2", "lesson_time": TIME}
        client = self._client()
        with mock.patch.object(lesson_day_rules, "day_error", _blocked):
            moved = (timezone.localdate() - timedelta(days=1)).isoformat()
            client.post(url, {**data, "lesson_date": moved, "lesson_topic": "Köhnə"})
            lesson.refresh_from_db()
            self.assertEqual(lesson.date, timezone.localdate())
            client.post(url, {**data, "lesson_date": timezone.localdate().isoformat(), "lesson_topic": "Yeni"})
        lesson.refresh_from_db()
        self.assertEqual(lesson.topic, "Yeni")  # tarix dəyişmir — bağlı gündəki dərs redaktə olunur

    def test_activation_and_joint_pass_the_rule(self):
        from apps.registrar import joint_journal, journal_activation

        for module, needle in ((journal_activation, "day_rule=True"), (joint_journal, "day_rule=True")):
            with open(module.__file__, encoding="utf-8") as handle:
                self.assertIn(needle, handle.read(), module.__name__)


class TopicRequiredTest(_Base):
    def _add(self, **extra):
        data = {
            "action": "add_lesson",
            "lesson_date": timezone.localdate().isoformat(),
            "lesson_kind": "lecture",
            "lesson_time": TIME,
        }
        data.update(extra)
        with mock.patch.object(lesson_day_rules, "day_error", lambda offering, day: ""):
            return self._client().post(self._detail(), data)

    def test_empty_topic_refused(self):
        for extra in (
            {},
            {"lesson_topic": "   "},
            {"lesson_topic": "", "lesson_topic_custom": ""},
            {"lesson_hours": "2"},
        ):
            resp = self._add(**extra)
            self.assertIn("Dərsin mövzusu tələb olunur", " ".join(self._messages(resp)), extra)
        with bypass_rls():
            self.assertFalse(Lesson.objects.filter(offering=self.offering).exists())

    def test_passive_lesson_without_topic_accepted(self):
        # Sahib 2026-12-20: «passiv mövzu məcburi olmasın».
        resp = self._add(lesson_hours="p1")
        self.assertNotIn("Dərsin mövzusu tələb olunur", " ".join(self._messages(resp)))
        with bypass_rls():
            lesson = Lesson.objects.get(offering=self.offering)
        self.assertTrue(lesson.is_passive)
        self.assertEqual(lesson.topic, "")

    def test_custom_topic_accepted(self):
        self._add(lesson_topic="", lesson_topic_custom="Öz mövzum")
        with bypass_rls():
            self.assertEqual(Lesson.objects.get(offering=self.offering).topic, "Öz mövzum")


class ModalContextTest(_Base):
    def test_calendar_json_lists_holidays_workdays_and_messages(self):
        with bypass_rls():
            cal = lesson_day_rules.modal_context(self.offering, today=MONDAY)["lesson_day_calendar"]
        self.assertEqual(
            cal["holidays"],
            {HOLIDAY.isoformat(): "Dövlət Bayrağı Günü", DAY_OFF.isoformat(): "Köçürülmüş istirahət"},
        )
        self.assertEqual(cal["workdays"], [WORK_SUNDAY.isoformat()])
        self.assertIn("{date} bazar günüdür", cal["messages"]["sunday"])
        self.assertIn("«{name}»", cal["messages"]["holiday"])
        self.assertIn("mövzusu tələb olunur", cal["messages"]["topic"])

    def test_journal_page_renders_calendar_island_and_script(self):
        body = self._client().get(self._detail()).content.decode()
        self.assertIn('id="jdLessonDayCalendar"', body)
        self.assertIn(HOLIDAY.isoformat(), body)  # json_script adı ASCII-yə qaçırır — tarix açarı yoxlanır
        self.assertIn("registrar/js/journal_lesson_day_rules.js", body)
        self.assertIn("data-jd-lesson-day-error", body)
        self.assertIn("data-jd-lesson-topic-error", body)


class PassiveAutofillCalendarTest(_Base):
    def test_working_days_skip_sundays_saturdays_and_holidays(self):
        with bypass_rls():
            days = passive_autofill_calendar.working_days(
                self.offering, work_calendar(self.org.pk), today=dt.date(2026, 12, 20)
            )
        self.assertTrue(days)
        weekend = [day for day in days if day.weekday() in (5, 6)]
        self.assertEqual(weekend, [])
        self.assertNotIn(SUNDAY, days)
        self.assertNotIn(HOLIDAY, days)
        self.assertNotIn(DAY_OFF, days)
        self.assertIn(MONDAY, days)
        self.assertNotIn(WORK_SUNDAY, days)  # iş günü elan olunmuş bazar da yox (sahib 2026-12-20) — modal ilə eyni
