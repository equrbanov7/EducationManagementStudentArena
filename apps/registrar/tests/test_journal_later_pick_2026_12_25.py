"""Sahib 2026-12-25: «Yazılmamış qeydlər»də bir xananın iki fərqli dəyəri qalmasın — müəllimin yazdığı itməsin.

Köhnə vərəqdən (xananı boş görən səhifə, brauzer seyfi) gələn qeyd əvvəl həmişə toqquşma idi. İndi müəllimin ÖZ
əvvəlki balsız qeydindən SONRA əl ilə seçdiyi q/b / bal (``picked__``) birbaşa jurnala yazılır; bal isə köhnə
vərəqdən heç vaxt əvəz olunmur, balsız i/e heç nəyi əvəz etmir (:func:`journal_mark_version.later_pick`).
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook
from apps.registrar.models import AttendanceStatus, JournalUnwrittenCell, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls


def _ms(moment) -> str:
    return str(int(moment.timestamp() * 1000))


class LaterPickTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jlp")
            cls.lesson = gradebook.create_lesson(
                allow_past=True, offering=cls.offering, date=timezone.localdate(), kind=LessonKind.SEMINAR
            )

    def setUp(self):
        self.client = Client()
        self.client.force_login(self.teacher)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()
        self.key = f"{self.lesson.id}__{self.enrollment.id}"

    def _post(self, status, score, seen, picked=None):
        data = {"action": "save_marks", "autosave": "1", "page_user": str(self.teacher.pk)}
        data.update({f"att__{self.key}": status, f"score__{self.key}": score, f"orig__{self.key}": seen})
        if picked is not None:
            data[f"picked__{self.key}"] = _ms(picked)
        return self.client.post(reverse("registrar:journal_detail", args=[self.offering.id]), data).json()

    def _mark(self):
        with bypass_rls():
            return LessonMark.objects.get(lesson=self.lesson, enrollment=self.enrollment)

    def _open_rows(self):
        with bypass_rls():
            return JournalUnwrittenCell.objects.filter(offering=self.offering, resolved_at__isnull=True).count()

    def _written(self, status, score="", minutes_ago=5):
        """Müəllimin əvvəlki (başqa cihazdan) yazısı — ``minutes_ago`` dəqiqə əvvəl."""
        self.assertEqual(self._post(status, score, "")["written"], 1)
        with bypass_rls():
            LessonMark.objects.filter(pk=self._mark().pk).update(
                updated_at=timezone.now() - timedelta(minutes=minutes_ago)
            )

    def test_later_hand_picked_absent_replaces_own_presence_from_a_stale_page(self):
        self._written("present")
        body = self._post("absent", "", "", picked=timezone.now() - timedelta(minutes=1))
        self.assertEqual((body["written"], body["conflict"], body["unwritten_cells"]), (1, 0, []))
        self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)
        self.assertEqual(self._open_rows(), 0)

    def test_later_hand_picked_score_replaces_own_presence_and_absence(self):
        self._written("present")
        self.assertEqual(self._post("present", "8", "", picked=timezone.now())["written"], 1)
        self.assertEqual(self._mark().score, Decimal("8"))
        with bypass_rls():
            LessonMark.objects.filter(pk=self._mark().pk).update(
                status="absent", score=None, updated_at=timezone.now() - timedelta(minutes=3)
            )
        self.assertEqual(self._post("present", "0", "", picked=timezone.now())["written"], 1)
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.PRESENT, Decimal("0")))

    def test_without_pick_moment_the_stale_page_still_conflicts(self):
        self._written("present")
        body = self._post("absent", "", "")
        self.assertEqual((body["written"], body["conflict"]), (0, 1))
        self.assertEqual(self._mark().status, AttendanceStatus.PRESENT)

    def test_pick_older_than_the_journal_value_never_replaces_it(self):
        self._written("present", minutes_ago=2)
        body = self._post("absent", "", "", picked=timezone.now() - timedelta(minutes=10))
        self.assertEqual((body["written"], body["conflict"]), (0, 1))
        self.assertEqual(self._mark().status, AttendanceStatus.PRESENT)

    def test_a_score_is_never_replaced_from_a_stale_page(self):
        self._written("present", "7")
        for status, score in (("absent", ""), ("present", "9"), ("present", "")):
            body = self._post(status, score, "", picked=timezone.now())
            self.assertEqual((body["written"], body["conflict"]), (0, 1), (status, score))
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.PRESENT, Decimal("7")))

    def test_scoreless_presence_replaces_nothing(self):
        self._written("absent")
        body = self._post("present", "", "", picked=timezone.now())
        self.assertEqual((body["written"], body["conflict"]), (0, 1))
        self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)

    def test_another_persons_value_is_not_replaced(self):
        self._written("present")
        with bypass_rls():
            LessonMark.objects.filter(pk=self._mark().pk).update(entered_by=self.owner)
        body = self._post("absent", "", "", picked=timezone.now())
        self.assertEqual(body["written"], 0)
        self.assertEqual(self._mark().status, AttendanceStatus.PRESENT)

    def test_future_pick_moment_is_capped_at_now(self):
        self._written("present", minutes_ago=0)
        with bypass_rls():
            LessonMark.objects.filter(pk=self._mark().pk).update(updated_at=timezone.now() + timedelta(minutes=5))
        body = self._post("absent", "", "", picked=timezone.now() + timedelta(days=1))
        self.assertEqual((body["written"], body["conflict"]), (0, 1))

    def test_presence_copy_against_a_score_is_outdated_not_unwritten(self):
        """Jurnalda bal var, köhnə nüsxə «i/e» göndərir: bal qalır, siyahıda açıq sətir və qırmızı xana yoxdur."""
        self._written("present", "9")
        with bypass_rls():
            LessonMark.objects.filter(pk=self._mark().pk).update(entered_by=self.owner)  # məs. RİM bərpa edib
        body = self._post("present", "", "")
        self.assertEqual((body["written"], body["unwritten_cells"], body["outdated_cells"]), (0, [], [self.key]))
        self.assertEqual(self._mark().score, Decimal("9"))
        self.assertEqual(self._open_rows(), 0)

    def test_slow_network_last_hand_picked_choice_wins_over_own_late_arrival(self):
        """A göndərilib, cavabı gəlməyib; müəllim B seçib; A gec çatıb B-dən SONRA yazılıb — jurnalda B qalmalıdır."""
        picked = timezone.now() - timedelta(seconds=5)
        self.assertEqual(self._post("present", "", "")["written"], 1)  # A (i/e) gec çatdı: updated_at = indi
        data = {"action": "save_marks", "autosave": "1", "page_user": str(self.teacher.pk)}
        data.update({f"att__{self.key}": "absent", f"score__{self.key}": "", f"orig__{self.key}": ""})
        data.update({f"origsent__{self.key}": "present|", f"picked__{self.key}": _ms(picked)})
        data.update({f"age__{self.key}": "5", f"chosen__{self.key}": _ms(picked)})
        body = self.client.post(reverse("registrar:journal_detail", args=[self.offering.id]), data).json()
        self.assertEqual((body["written"], body["conflict"]), (1, 0))
        self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)

    def test_same_value_from_another_user_does_not_take_the_cell_over(self):
        self._written("present")
        before = self._mark()
        other = Client()
        other.force_login(self.owner)
        session = other.session
        session["active_organization"] = self.org.slug
        session.save()
        data = {"action": "save_marks", "autosave": "1", "page_user": str(self.owner.pk)}
        data.update({f"att__{self.key}": "present", f"score__{self.key}": "", f"orig__{self.key}": "present|"})
        other.post(reverse("registrar:journal_detail", args=[self.offering.id]), data)
        after = self._mark()
        self.assertEqual((after.entered_by_id, after.updated_at), (self.teacher.pk, before.updated_at))
