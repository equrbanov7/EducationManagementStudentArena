"""QA 2026-12-26: vaxt kilidləri, RİM düzəlişi, «Yazılmamış qeydlər» — hamısı real HTTP uclarından."""

from __future__ import annotations

import datetime as dt
import time
from datetime import timedelta
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.organizations.models import Membership
from apps.registrar.models import Lesson, LessonMark
from apps.registrar.tests import test_journal_unwritten_2026_12_23 as unwritten
from core.rls import bypass_rls, journal_unlock

BAKU = timezone.get_default_timezone()


@override_settings(JOURNAL_TEACHER_FULL_EDIT=True)
class QaBase(TestCase):
    setUpTestData = unwritten.UnwrittenCellTests.__dict__["setUpTestData"]
    _lesson = unwritten.UnwrittenCellTests.__dict__["_lesson"]
    _client = unwritten.UnwrittenCellTests._client
    _post = unwritten.UnwrittenCellTests._post
    _rows = unwritten.UnwrittenCellTests._rows
    _age = unwritten.UnwrittenCellTests._age
    _open = unwritten.UnwrittenCellTests._open

    def key(self, lesson=None):
        return f"{(lesson or self.today).pk}__{self.enrollment.pk}"

    def mark(self, lesson=None):
        with bypass_rls():
            return LessonMark.objects.filter(lesson=lesson or self.today, enrollment=self.enrollment).first()

    def value(self, lesson=None):
        mark = self.mark(lesson)
        return "" if mark is None else f"{mark.status}|{'' if mark.score is None else int(mark.score)}"

    def shift(self, lesson=None, **delta):
        at = timezone.now() - timedelta(**delta)
        with bypass_rls(), journal_unlock():
            LessonMark.objects.filter(lesson=lesson or self.today).update(created_at=at, updated_at=at)
        return at

    def lesson_times(self, lesson, **fields):
        with bypass_rls():
            Lesson.objects.filter(pk=lesson.pk).update(**fields)
            lesson.refresh_from_db()

    def ended_lesson(self, minutes):
        """Dərs ``minutes`` dəqiqə əvvəl bitib (sətir dərsin əvvəlində açılıb)."""
        end = timezone.localtime(timezone.now() - timedelta(minutes=minutes))
        self.lesson_times(
            self.today, date=end.date(), start_time=dt.time(0, 0), end_time=end.time().replace(microsecond=0),
            created_at=end - timedelta(minutes=80),
        )  # fmt: skip

    def lesson_edit(self, lesson, user=None, **data):
        payload = {
            "action": "update_lesson", "lesson_date": lesson.date.isoformat(), "lesson_kind": lesson.kind,
            "lesson_hours": str(lesson.hours), "lesson_topic": lesson.topic, **data,
        }  # fmt: skip
        return self._client(user or self.teacher).post(
            reverse("registrar:journal_lesson_action", args=[self.offering.pk, lesson.pk]), payload, follow=True
        )

    def act(self, action, row, user=None):
        return self._client(user or self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": action, "row": str(row.pk)}, follow=True
        )


class Boundaries(QaBase):
    def test_absent_15_minutes_edge(self):
        self._post([(self.today, "absent", "", "")])
        self.shift(minutes=14, seconds=50)
        self.assertEqual(self._post([(self.today, "present", "", "absent|")]).json()["written"], 1)
        self._post([(self.today, "absent", "", "present|")])
        self.shift(minutes=15, seconds=1)
        self.assertEqual(self._post([(self.today, "present", "", "absent|")]).status_code, 409)
        self.assertEqual(self.value(), "absent|")

    def test_presence_24_hours_edge(self):
        self._post([(self.today, "present", "", "")])
        self.shift(hours=23, minutes=59, seconds=50)
        self.assertEqual(self._post([(self.today, "absent", "", "present|")]).json()["written"], 1)
        with bypass_rls(), journal_unlock():
            LessonMark.objects.all().update(status="present")
        self.shift(hours=24, seconds=1)
        self.assertEqual(self._post([(self.today, "absent", "", "present|")]).status_code, 409)

    def test_midnight_in_baku_is_not_utc(self):
        """00:30 Bakı (UTC-də hələ dünən): bugünkü dərsə yazmaq olur, 23:30-da sabahkı dərsə olmur."""
        day = timezone.localdate()
        night = dt.datetime.combine(day, dt.time(0, 30), BAKU)
        self.lesson_times(self.today, date=day, created_at=night)
        with mock.patch("django.utils.timezone.now", return_value=night + timedelta(minutes=5)):
            self.assertEqual(self._post([(self.today, "absent", "", "")]).json()["written"], 1)
        with bypass_rls():
            LessonMark.objects.all().delete()
        with (
            override_settings(JOURNAL_TEACHER_FULL_EDIT=False),
            mock.patch("django.utils.timezone.now", return_value=night - timedelta(hours=1)),
        ):
            self.assertEqual(self._post([(self.today, "absent", "", "")]).json()["written"], 0)
        self.assertIsNone(self.mark())

    def test_locked_cell_does_not_stop_others(self):
        self._post([(self.today, "absent", "", "")])
        self.shift(minutes=16)
        with bypass_rls():
            second = Lesson.objects.create(
                organization=self.org, offering=self.offering, date=self.today.date, kind="seminar",
                start_time="10:10", end_time="11:40", hours=2, instructor=self.teacher,
            )  # fmt: skip
        body = self._post([(self.today, "present", "", "absent|"), (second, "present", "9", "")]).json()
        self.assertEqual((body["written"], body["locked"]), (1, 1))
        self.assertEqual((self.value(), self.value(second)), ("absent|", "present|9"))
        self.assertEqual(body["unwritten_cells"], [self.key()])

    def test_weird_times(self):
        """Mənfi / boş / hərfli / nəhəng yaş və gələcək «seçilmə» anı — yazı itmir, saat gələcəyə getmir."""
        future = str(int((time.time() + 86400) * 1000))
        for extra in (
            {"age": "-5"},
            {"age": ""},
            {"age": "abc"},
            {"age": "9" * 30},
            {"age": "0", "chosen": future},
            {"seen": future},
            {"picked": future},
        ):
            with self.subTest(extra=extra):
                with bypass_rls():
                    LessonMark.objects.all().delete()
                data = {f"{name}__{self.key()}": raw for name, raw in extra.items()}
                self.assertEqual(self._post([(self.today, "absent", "", "")], **data).json()["written"], 1)
                self.assertLessEqual(self.mark().created_at, timezone.now())
        self.assertEqual(self._rows(), [])


class LateIntoEmptyCell(QaBase):
    @override_settings(JOURNAL_TEACHER_FULL_EDIT=False)
    def test_first_mark_chosen_in_time_but_delivered_after_24h(self):
        """Dərsdən 23 saat 55 dəq. sonra yazılıb, şəbəkə 10 dəqiqə yox idi."""
        with bypass_rls():
            end = timezone.localtime(timezone.now() - timedelta(hours=24, minutes=5))
            self.lesson_times(
                self.today, date=end.date(), start_time=dt.time(0, 0), end_time=end.time().replace(microsecond=0),
                created_at=end - timedelta(minutes=80),
            )  # fmt: skip
        chosen = str(int((time.time() - 600) * 1000))
        seen = str(int((time.time() - 1200) * 1000))
        body = self._post(
            [(self.today, "absent", "", "")],
            **self._age(self.today, 600), **{f"chosen__{self.key()}": chosen, f"seen__{self.key()}": seen},
        ).json()  # fmt: skip
        self.assertEqual((body.get("written"), self.value()), (1, "absent|"), body)


class LessonTimeChange(QaBase):
    def _locked_score(self):
        self.ended_lesson(120)
        self._post([(self.today, "present", "5", "")])
        self.shift(minutes=150)
        self.assertEqual(self._post([(self.today, "present", "9", "present|5")]).status_code, 409)

    def _later_slots(self):
        """Son cədvəl saatı yalnız dərs ondan əvvəl bitibsə «daha gec»dir; gec axşam işləyəndə yalnız «saatsız» qalır."""
        with bypass_rls():
            self.today.refresh_from_db()
        return ["20:10|21:30", ""] if self.today.end_time < dt.time(21, 30) else [""]

    def _refused(self, **data):
        before = self.today.end_time
        self.lesson_edit(self.today, **data)
        with bypass_rls():
            self.today.refresh_from_db()
        self.assertEqual(self.today.end_time, before)
        self._post([(self.today, "present", "9", "present|5")])
        self.assertEqual(self.value(), "present|5")

    def test_later_or_removed_time_does_not_reopen_locked_score(self):
        self._locked_score()
        for slot in self._later_slots():
            with self.subTest(slot=slot):
                self._refused(lesson_time=slot, full_edit_reason="Saat səhv yazılıb")

    @override_settings(JOURNAL_TEACHER_FULL_EDIT=False)
    def test_same_in_default_mode(self):
        """Defolt rejim: dərs sətri 2 saat redaktə olunur, bal isə dərs sonunda bağlanıb."""
        self.ended_lesson(20)
        self.lesson_times(self.today, created_at=timezone.now() - timedelta(minutes=100))
        self._post([(self.today, "present", "5", "")])
        self.shift(minutes=30)
        self._refused(lesson_time=self._later_slots()[0])

    def test_time_is_free_without_locked_cells_and_topic_with_own_time(self):
        self.ended_lesson(20)
        self.lesson_edit(self.today, lesson_time="20:10|21:30", full_edit_reason="Saat səhv yazılıb")
        with bypass_rls():
            self.today.refresh_from_db()
        self.assertEqual(self.today.end_time, dt.time(21, 30))


class BackdatedWithReason(QaBase):
    def test_absent_written_with_reason_can_be_fixed(self):
        self.lesson_times(
            self.today, date=self.today.date - timedelta(days=1), created_at=timezone.now() - timedelta(hours=3)
        )
        self._post([(self.today, "absent", "", "")], full_edit_reason="Unudulub")
        self._post([(self.today, "present", "", "absent|")], full_edit_reason="Səhv")
        self.assertEqual(self.value(), "present|")


class ReasonCycle(QaBase):
    def test_cycle(self):
        for reason in ("", "  ", "ab", " a  b"[:3]):
            response = self._post([(self.old, "absent", "", "")], full_edit_reason=reason)
            self.assertEqual((response.status_code, response.json()["code"]), (409, "reason_required"))
        self.assertEqual(len(self._rows()), 1)
        self._post([(self.old, "absent", "", "")], full_edit_reason="Unudulub")
        self.assertEqual((self.value(self.old), self._open()), ("absent|", []))
        body = self._post([(self.old, "absent", "", "")]).json()  # cavabı itən təkrar — səbəbsiz
        self.assertEqual((body["ok"], body["unwritten_cells"]), (True, []))


class RimEdits(QaBase):
    def rim(self, cells, **extra):
        return self._post(cells, user=self.owner, **{"full_edit_reason": "RİM düzəlişi", **extra})

    def test_change_clear_then_teacher_writes_again(self):
        self._post([(self.today, "absent", "", "")])
        self.shift(minutes=30)
        self.assertEqual(self.rim([(self.today, "present", "7", "absent|")]).json()["written"], 1)
        self.assertEqual(self._post([(self.today, "absent", "", "present|7")]).status_code, 409)
        self.assertEqual(self.rim([(self.today, "clear", "", "present|7")]).json()["written"], 1)
        self.assertEqual(self.value(), "")
        self.assertEqual(self._post([(self.today, "present", "6", "")]).json()["written"], 1)
        self.assertEqual(self.rim([(self.today, "present", "8", "present|6")]).json()["written"], 1)
        self.assertEqual(self.value(), "present|8")

    def test_rim_clear_stale_copies_from_other_devices(self):
        """Boşaldılandan sonra köhnə səhifə (gördüyü q/b) və eyni köhnə q/b nüsxəsi — heç biri qayıtmır."""
        self._post([(self.today, "absent", "", "")])
        self.rim([(self.today, "clear", "", "absent|")])
        self._post([(self.today, "present", "", "absent|")])
        self.assertEqual(self.value(), "")
        self._post([(self.today, "absent", "", "")], **self._age(self.today, 300))
        self.assertEqual(self.value(), "")

    def _correct(self, **data):
        pdf = SimpleUploadedFile(
            "s.pdf", b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF", content_type="application/pdf"
        )
        client = self._client(self.rim_user)
        response = client.post(
            reverse("registrar:correction_apply", args=[self.offering.pk]),
            {
                "field": "attendance", "reason": "other", "note": "Müraciət", "document": pdf,
                "lesson_id": str(self.today.pk), "enrollment_id": str(self.enrollment.pk), **data,
            },
            headers={"x-requested-with": "XMLHttpRequest"},
        )  # fmt: skip
        self.assertEqual(response.status_code, 200, response.content[:300])

    def _rim_member(self):
        from django.contrib.auth import get_user_model

        with bypass_rls():
            self.rim_user = get_user_model().objects.create_user("jun_rim", "jun_rim@qku.edu.az", "pw")
            Membership.objects.create(
                user=self.rim_user, organization=self.org, role=self.org.roles.get(name="ikt_rehber"),
                is_primary=True, is_active=True,
            )  # fmt: skip

    def test_official_correction_closes_the_same_open_value(self):
        """Müəllimin yazıla bilməyən i/e-sini RİM sənədli düzəlişlə yazdı — siyahı bunu bilməlidir."""
        self._rim_member()
        self._post([(self.today, "absent", "", "")])
        self.shift(minutes=30)
        self._post([(self.today, "present", "", "absent|")])
        self.assertEqual(self._open(), ["present|"])
        self._correct(new_status="present")
        self.assertEqual(self.value(), "present|")
        self.assertEqual(self._open(), [])

    def test_teacher_reload_after_official_correction(self):
        self._rim_member()
        self._post([(self.today, "absent", "", "")])
        self._correct(new_status="present")
        self.assertEqual(self._post([(self.today, "absent", "", "present|")]).status_code, 409)
        self.assertEqual(self.value(), "present|")

    def test_late_copy_after_official_correction_is_not_called_teachers_choice(self):
        """RİM q/b→i/e düzəldib; müəllimin əvvəl yazdığı bal gec gəlir — «Müəllim sonra başqa qeyd yazıb» yalandır."""
        self._rim_member()
        self._post([(self.today, "absent", "", "")])
        self.shift(minutes=30)
        self._correct(new_status="present")
        body = self._post([(self.today, "present", "8", "absent|")], **self._age(self.today, 600)).json()
        self.assertEqual(self.value(), "present|")
        self.assertEqual(self._open(), ["present|8"], (body, [(r.value, r.resolution) for r in self._rows()]))


class UnwrittenList(QaBase):
    def test_other_teacher_and_chair_do_not_see(self):
        from django.contrib.auth import get_user_model

        self._post([(self.old, "absent", "", "")])
        url = reverse("registrar:journal_unwritten")
        for name in ("teacher", "chair_head", "dean"):
            with bypass_rls():
                role = self.org.roles.filter(name=name).first()
                if role is None:
                    continue
                user = get_user_model().objects.create_user(f"junx_{name}", f"junx_{name}@qku.edu.az", "pw")
                Membership.objects.create(user=user, organization=self.org, role=role, is_primary=True, is_active=True)
            response = self._client(user).get(url)
            self.assertNotIn("q/b", response.content.decode())

    def test_row_survives_closed_journal_teacher_change_and_is_restorable(self):
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        from django.contrib.auth import get_user_model

        with bypass_rls():
            new = get_user_model().objects.create_user("junx_new", "junx_new@qku.edu.az", "pw")
            role = self.org.roles.get(name="teacher")
            Membership.objects.create(user=new, organization=self.org, role=role, is_primary=True, is_active=True)
            type(self.offering).objects.filter(pk=self.offering.pk).update(instructor=new)
        # Köhnə müəllim öz səhifəsindən daha bir qeyd göndərir — jurnal artıq onun deyil.
        self._post([(self.today, "present", "7", "")])
        self.assertEqual((self.value(), sorted(self._open())), ("", ["absent|", "present|7"]))
        self.assertEqual(self._client(self.teacher).get(reverse("registrar:journal_unwritten")).context["total"], 2)
        with mock.patch("apps.registrar.gradebook.journal_is_locked", return_value=True):
            self.act("restore", row)
        self.assertEqual((self.value(self.old), self._open()), ("absent|", ["present|7"]))

    def test_closed_journal_keeps_row(self):
        with (
            override_settings(JOURNAL_TEACHER_FULL_EDIT=False),
            mock.patch("apps.registrar.gradebook.journal_is_locked", return_value=True),
        ):
            response = self._post([(self.today, "absent", "", "")])
        self.assertEqual((response.status_code, self._open()), (409, ["absent|"]))

    def test_restore_then_old_copy_and_dismiss(self):
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        self.act("restore", row)
        body = self._post([(self.old, "absent", "", "")], **self._age(self.old, 3600)).json()
        self.assertEqual((body["unwritten_cells"], self._open()), ([], []))
        self.act("restore", row)
        self.assertEqual(self.value(self.old), "absent|")

    def test_deleted_lesson_value_stays_and_restore_does_not_claim_success(self):
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        with bypass_rls():
            self.old.delete()
        page = self.act("restore", row)
        self.assertEqual(self._open(), ["absent|"])
        texts = [str(message) for message in page.context["messages"]]
        self.assertTrue(texts and all("jurnala yazıldı" not in text for text in texts), texts)

    def test_restore_into_future_dated_lesson(self):
        with bypass_rls():
            tomorrow = Lesson.objects.create(
                organization=self.org, offering=self.offering, date=timezone.localdate() + timedelta(days=1),
                kind="seminar", start_time="08:30", end_time="10:00", hours=2, instructor=self.teacher,
            )  # fmt: skip
        self._post([(tomorrow, "absent", "", "")], full_edit_reason="Səbəb var")
        self.assertEqual(self.value(tomorrow), "", "müəllim gələcək dərsə q/b yazdı")

    def test_plain_form_refusal_is_listed(self):
        self._post([(self.old, "absent", "", "")], autosave="0")
        self.assertEqual(self._open(), ["absent|"])


class FutureLessonOverHttp(QaBase):
    """Gələcək tarixli dərs real yolla yarana bilirmi (RİM rəhbəri «Yeni dərs»)."""

    _rim_member = RimEdits._rim_member

    def test_rim_opens_future_lesson_and_teacher_marks_it(self):
        self._rim_member()
        day = timezone.localdate() + timedelta(days=2)
        if day.isoweekday() == 7:
            day += timedelta(days=1)
        page = self._client(self.rim_user).post(
            reverse("registrar:journal_detail", args=[self.offering.pk]),
            {
                "action": "add_lesson", "lesson_date": day.isoformat(), "lesson_kind": "seminar", "lesson_hours": "2",
                "lesson_time": "08:30|10:00", "lesson_topic": "Gələcək", "off_schedule_reason": "Səbəb",
                "full_edit_reason": "Səbəb",
            },
            follow=True,
        )  # fmt: skip
        with bypass_rls():
            lesson = Lesson.objects.filter(offering=self.offering, date=day).first()
        self.assertIsNotNone(lesson, "YARANMADI: " + str([str(m) for m in page.context["messages"]]))
        self._post([(lesson, "absent", "", "")], full_edit_reason="Səbəb var")
        self.assertEqual(self.value(lesson), "")
