"""Security audit 2026-12-12 (slug: journal) — REGRESSION tests.

Each test first proved a hole (it passed while asserting the vulnerable behaviour); after the fix it asserts the
closed behaviour. JOURNAL-01 hidden ``bonus__`` (RİM-only), JOURNAL-02 view-as creative-work write, JOURNAL-04
flip chain (value change after the entry window keeps the lock clock), JOURNAL-03 lesson hours of a locked q/b.
"""

from __future__ import annotations

from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.organizations.models import Membership
from apps.registrar import finals, gradebook
from apps.registrar.journal_cell_locks import mark_value
from apps.registrar.models import AttendanceStatus, ComponentScore, FinalGrade, Lesson, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from apps.registrar.tests.test_past_marks_rim_only_2026_11_27 import PROD
from core.rls import bypass_rls

User = get_user_model()
TODAY = timezone.localdate
TIME = "08:30|10:00"


def _age(mark, minutes):
    LessonMark.objects.filter(pk=mark.pk).update(created_at=timezone.now() - timedelta(minutes=minutes))


@PROD
class JournalSecAuditTest(TestCase):
    prefix = "sa12j"

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, cls.prefix)
            type(cls.period).objects.filter(pk=cls.period.pk).update(
                start_date=TODAY() - timedelta(days=90), end_date=TODAY() + timedelta(days=60)
            )
            cls.rector = User.objects.create_user(f"{cls.prefix}_rector", f"{cls.prefix}_rector@qku.edu.az", "pw")
            Membership.objects.create(
                user=cls.rector, organization=cls.org, role=cls.org.roles.get(name="rector"), is_active=True
            )
            cls.lesson = gradebook.create_lesson(
                offering=cls.offering,
                date=TODAY() - timedelta(days=3),
                kind=LessonKind.SEMINAR,
                start_time="08:30",
                end_time="10:00",
                topic="Keçmiş gün",
                created_by=cls.teacher,
                allow_past=True,
            )
            Lesson.objects.filter(pk=cls.lesson.pk).update(created_at=timezone.now() - timedelta(days=3))

    # ── helpers ──────────────────────────────────────────────────────────
    def client_for(self, user):
        client = Client(REMOTE_ADDR="10.20.30.40")
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def url(self):
        return reverse("registrar:journal_detail", args=[self.offering.id])

    def mark(self):
        with bypass_rls():
            return LessonMark.objects.filter(lesson=self.lesson, enrollment=self.enrollment).first()

    def write(self, status="present", score=None, minutes=0):
        with bypass_rls():
            mark = LessonMark.objects.create(
                organization=self.org,
                lesson=self.lesson,
                enrollment=self.enrollment,
                status=status,
                score=score,
                entered_by=self.teacher,
            )
            _age(mark, minutes)
        return mark

    def cell(self, client, status):
        return client.post(
            self.url(),
            {
                "action": "save_marks",
                "autosave": "1",
                f"att__{self.lesson.id}__{self.enrollment.id}": status,
                f"orig__{self.lesson.id}__{self.enrollment.id}": mark_value(self.mark()),
                f"score__{self.lesson.id}__{self.enrollment.id}": "",
            },
        )

    # ── JOURNAL-01: hidden ±20 final bonus is RİM-only ────────────────────
    def test_teacher_hidden_bonus_post_is_refused(self):
        teacher = self.client_for(self.teacher)
        with bypass_rls():
            before = finals.compute_final_result(enrollment=self.enrollment)["total"]
        teacher.post(self.url(), {"action": "save_finals", f"bonus__{self.enrollment.id}": "20"})
        with bypass_rls():
            after = finals.compute_final_result(enrollment=self.enrollment)["total"]
            bonus = FinalGrade.objects.filter(enrollment=self.enrollment).values_list("bonus", flat=True).first()
        self.assertEqual(after, before)
        self.assertIn(bonus, (None, Decimal("0")))

    def test_grade_audit_row_carries_request_ip_and_actor_name(self):
        from django.test import RequestFactory

        from apps.registrar.grade_audit import grade_change_row

        request = RequestFactory().post("/", REMOTE_ADDR="10.20.30.40", HTTP_USER_AGENT="secaudit-ua")
        request.user = self.teacher
        row = grade_change_row(
            offering=self.offering,
            by_user=self.teacher,
            kind="final",
            changes=[{"student": "x", "old": "1", "new": "2"}],
            request=request,
        )
        self.assertEqual(str(row["ip_address"]), "10.20.30.40")
        self.assertEqual(row["user_agent"], "secaudit-ua")
        self.assertTrue(row["new_values"].get("actor"))

    # ── JOURNAL-02: view-as cannot write the creative-work score ──────────
    def test_view_as_full_rector_cannot_write_creative_work_score(self):
        from apps.accounts.services.view_as_policy import JOURNAL_MARK_WRITE_URL_NAMES

        self.assertIn("registrar:journal_creative_work_save", JOURNAL_MARK_WRITE_URL_NAMES)
        actor = self.client_for(self.rector)
        start = actor.post(reverse("accounts:view_as_start"), {"user_id": self.teacher.pk})
        self.assertEqual(start.status_code, 302)
        with mock.patch("apps.registrar.creative_work.is_creative", return_value=True):
            actor.post(
                reverse("registrar:journal_creative_work_save", args=[self.offering.id]),
                {f"crscore__{self.enrollment.id}": "10"},
            )
        with bypass_rls():
            exists = ComponentScore.objects.filter(
                enrollment=self.enrollment, component__kind="creative_work", score=Decimal("10")
            ).exists()
        self.assertFalse(exists)

    # ── JOURNAL-04: alternating values no longer restart the lock clock ───
    def test_teacher_flip_chain_cannot_keep_old_cell_editable(self):
        teacher = self.client_for(self.teacher)
        self.write(status=AttendanceStatus.ABSENT, minutes=14)  # q/b, 1 min before its 15-min lock
        self.assertEqual(self.cell(teacher, "present").json()["written"], 1)
        self.assertGreater(timezone.now() - self.mark().created_at, timedelta(minutes=10))  # clock kept
        with bypass_rls():
            _age(self.mark(), 60 * 23)
        self.cell(teacher, "absent")
        with bypass_rls():
            _age(self.mark(), 60 * 23 + 14)
        self.cell(teacher, "present")
        self.assertGreater(timezone.now() - self.mark().created_at, timedelta(hours=1))

    # ── JOURNAL-03: hours of a lesson with LOCKED q/b cannot be changed ───
    def test_teacher_cannot_halve_absence_hours_of_locked_qb(self):
        with bypass_rls():
            Lesson.objects.filter(pk=self.lesson.pk).update(hours=2)
        self.write(status=AttendanceStatus.ABSENT, minutes=60 * 25)  # locked q/b
        with bypass_rls():
            gradebook.recompute_absence_hours(enrollment=self.enrollment)
            self.enrollment.refresh_from_db()
        self.assertEqual(self.enrollment.absence_hours, 2)
        self.client_for(self.teacher).post(
            reverse("registrar:journal_lesson_action", args=[self.offering.id, self.lesson.id]),
            {
                "action": "update_lesson",
                "lesson_date": self.lesson.date.isoformat(),
                "lesson_kind": "seminar",
                "lesson_hours": "1",
                "lesson_time": TIME,
                "full_edit_reason": "bərpa",
            },
        )
        with bypass_rls():
            self.enrollment.refresh_from_db()
            self.lesson.refresh_from_db()
        self.assertEqual(self.lesson.hours, 2)
        self.assertEqual(self.enrollment.absence_hours, 2)
