"""Sahib 2026-12-19 — RİM-in yazdığı xana müəllim üçün SON variantdır (QA I/B6) + toqquşmada bazadakı dəyər (I/B3).

I/B6:
* RİM (təşkilat sahibi / İKT rəhbəri) «Data bərpası» ilə kilidli q/b-ni i/e edir — müəllim onu 24 saat ərzində də geri
  çevirə BİLMİR (kod ``corrected``, mətn «RİM-ə müraciət»); grid-də xana kilidli görünür;
* RİM onu yenə dəyişə bilir (data bərpası + ``override_locks``);
* RİM olan istifadəçi jurnalın ÖZ müəllimidirsə adi yazısı «RİM düzəlişi» sayılmır (pay sahibi / dərs müəllimi də);
* RİM-in yazdığı xanası olan dərsi müəllim silə / tarixini dəyişə bilməz (``locked_marks_count``).

I/B3: başqa vərəqdə dəyişmiş xana (``conflict_cells``) üçün cavabda ``conflict_values`` — bazadakı dəyər ``status|bal``.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.organizations.models import Membership
from apps.registrar import gradebook, journal_edit_windows, journal_full_edit, rim_cell_locks
from apps.registrar.models import AttendanceStatus, JournalShare, Lesson, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls, journal_unlock

User = get_user_model()
W = journal_edit_windows
REASON = "Sənədli düzəliş — test"


class _Base(TestCase):
    prefix = "rcl"

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, cls.prefix)
            cls.lesson = gradebook.create_lesson(
                offering=cls.offering, date=timezone.localdate(), created_by=cls.teacher, kind=LessonKind.SEMINAR
            )
            cls.rim = User.objects.create_user(f"{cls.prefix}_rim", f"{cls.prefix}_rim@qku.edu.az", "pw")
            Membership.objects.create(
                user=cls.rim, organization=cls.org, role=cls.org.roles.get(name="ikt_rehber"), is_active=True
            )

    def _save(self, status="present", score=None, *, by_user=None, rim=False, expected=None):
        entry = {"lesson_id": self.lesson.id, "enrollment_id": self.enrollment.id, "status": status, "score": score}
        if expected is not None:
            entry["expected"] = expected
        kwargs = {"full_edit": True, "override_locks": True, "full_reason": REASON} if rim else {}
        return gradebook.save_marks(
            offering=self.offering, entries=[entry], by_user=by_user or self.teacher, report=True, **kwargs
        )

    def _mark(self):
        return LessonMark.objects.get(lesson=self.lesson, enrollment=self.enrollment)

    def _cell(self, viewer):
        journal = gradebook.get_offering_journal(offering=self.offering)
        rim_cell_locks.lock_grid(journal, self.offering, viewer)
        return {cell["lesson"].pk: cell for cell in journal["rows"][0]["cells"]}[self.lesson.pk]

    def _lock_qb(self):
        """Müəllim q/b yazıb, 15 dəq. keçib — müəllim üçün kilidli."""
        self._save("absent")
        with journal_unlock():
            LessonMark.objects.filter(pk=self._mark().pk).update(created_at=timezone.now() - timedelta(minutes=30))


class RimCorrectionFinalTest(_Base):
    def test_teacher_cannot_flip_rim_corrected_cell_within_24h(self):
        with bypass_rls():
            self._lock_qb()
            self.assertEqual(self._save("present", by_user=self.owner, rim=True)["written"], 1)
            mark = self._mark()
            self.assertEqual((mark.status, mark.entered_by_id), (AttendanceStatus.PRESENT, self.owner.pk))
            # Əvvəl: RİM yazısı köhnə created_at-ı saxlayırdı → i/e müəllimə 24 saat açıq idi.
            for status, score in (("absent", None), ("present", "7")):
                result = self._save(status, score)
                self.assertEqual((result["written"], result["locked"]), (0, 1))
                self.assertIn("rəsmi düzəliş edilib", result["locked_reason"])
            self.assertEqual(self._mark().status, AttendanceStatus.PRESENT)
            # Müəllimin «Data bərpası» rejimi (override yox) də keçmir.
            result = gradebook.save_marks(
                offering=self.offering,
                entries=[{"lesson_id": self.lesson.id, "enrollment_id": self.enrollment.id, "status": "absent"}],
                by_user=self.teacher,
                report=True,
                full_edit=True,
                full_reason=REASON,
            )
            self.assertEqual(result["written"], 0)

    def test_grid_shows_rim_cell_locked_for_teacher_only(self):
        with bypass_rls():
            self._save("present", by_user=self.owner, rim=True)
            cell = self._cell(self.teacher)
            self.assertEqual((cell["locked"], cell["writable"], cell["lock_reason"]), (True, False, W.LOCK_CORRECTED))
            self.assertFalse(cell["corrected"])  # rəsmi düzəliş deyil — RİM data bərpasında yenə açılır
            self.assertEqual(self._cell(self.owner)["lock_reason"], "")  # yazan özü — adi pəncərə
        self.assertIn(W.LOCK_CORRECTED, W.template_context()["mark_lock_messages"])

    def test_rim_can_change_it_again(self):
        with bypass_rls():
            self._lock_qb()
            self._save("present", by_user=self.owner, rim=True)
            self.assertEqual(self._save("absent", by_user=self.rim, rim=True)["written"], 1)  # başqa RİM
            self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)
            self.assertEqual(self._save("present", "9", by_user=self.owner, rim=True)["written"], 1)
            self.assertEqual(self._mark().score, Decimal("9"))
            self.assertEqual(self._save("absent")["written"], 0)  # müəllim yenə kilidlidir

    def test_rim_who_is_the_journals_teacher_writes_normally(self):
        with bypass_rls():
            Membership.objects.create(
                user=self.teacher, organization=self.org, role=self.org.roles.get(name="ikt_rehber"), is_active=True
            )
            self._save("present", by_user=self.teacher)
            self.assertEqual(rim_cell_locks.admin_mark_ids(self.offering, [self._mark()], actor_id=None), set())
            self.assertEqual(self._save("absent")["written"], 1)

    def test_share_holder_and_lesson_teacher_are_teachers(self):
        with bypass_rls():
            co = User.objects.create_user(f"{self.prefix}_co", f"{self.prefix}_co@qku.edu.az", "pw")
            Membership.objects.create(
                user=co, organization=self.org, role=self.org.roles.get(name="teacher"), is_active=True
            )
            self._save("present", by_user=co)
            mark = self._mark()
            self.assertEqual(rim_cell_locks.admin_mark_ids(self.offering, [mark]), {mark.pk})
            JournalShare.objects.create(organization=self.org, offering=self.offering, teacher=co)
            self.assertEqual(rim_cell_locks.admin_mark_ids(self.offering, [mark]), set())
            JournalShare.objects.filter(offering=self.offering).delete()
            Lesson.objects.filter(pk=self.lesson.pk).update(instructor=co)
            self.assertEqual(rim_cell_locks.admin_mark_ids(self.offering, [mark]), set())

    def test_teacher_cannot_move_or_delete_lesson_with_rim_cell(self):
        with bypass_rls():
            self._save("present", by_user=self.owner, rim=True)
            self.assertEqual(journal_full_edit.locked_marks_count(self.lesson, actor_id=self.teacher.pk), 1)
            refusal = journal_full_edit.locked_lesson_refusal(
                self.teacher, self.offering, self.lesson, "delete_lesson", {}
            )
            self.assertIn("RİM-ə müraciət", refusal)
            self.assertEqual(journal_full_edit.locked_marks_count(self.lesson, actor_id=self.owner.pk), 0)

    def test_teacher_page_renders_lock_and_message(self):
        with bypass_rls():
            self._save("present", by_user=self.owner, rim=True)
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        body = client.get(reverse("registrar:journal_detail", args=[self.offering.id])).content.decode()
        self.assertIn('data-jd-lock="corrected"', body)
        self.assertIn("data-jd-lock-msg-corrected=", body)


class ConflictValuesTest(_Base):
    prefix = "rclc"

    def test_conflict_returns_db_value(self):
        with bypass_rls():
            self._save("present", "7")
            result = self._save("absent", expected="present|")  # köhnə vərəq: «balsız i/e» görürdü
            key = f"{self.lesson.id}__{self.enrollment.id}"
            self.assertEqual(result["conflict_cells"], [key])
            self.assertEqual(result["conflict_values"], {key: "present|7"})
            self.assertEqual(self._mark().score, Decimal("7"))

    def test_autosave_json_carries_conflict_values(self):
        with bypass_rls():
            self._save("absent")
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        suffix = f"{self.lesson.id}__{self.enrollment.id}"
        body = client.post(
            reverse("registrar:journal_detail", args=[self.offering.id]),
            {
                "action": "save_marks",
                "autosave": "1",
                f"att__{suffix}": "present",
                f"score__{suffix}": "",
                f"orig__{suffix}": "",
            },
        ).json()
        self.assertEqual(body["conflict_cells"], [suffix])
        self.assertEqual(body["conflict_values"], {suffix: "absent|"})

    def test_no_conflict_no_values(self):
        from apps.registrar import journal_autosave

        with bypass_rls():
            result = self._save("present")
        self.assertNotIn("conflict_values", result)
        self.assertEqual(journal_autosave.saved(sent=1, written=1).status_code, 200)
