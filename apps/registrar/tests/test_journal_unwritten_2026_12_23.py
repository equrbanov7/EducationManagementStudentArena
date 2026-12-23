"""Müəllimin göndərdiyi heç bir qeyd izsiz itmir (sahib 2026-12-23, 236 K «Fizika»)."""

from __future__ import annotations

from datetime import timedelta
from unittest import mock

from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook
from apps.registrar.models import JournalUnwrittenCell, Lesson, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls

TODAY = timezone.localdate


@override_settings(JOURNAL_TEACHER_FULL_EDIT=True)
class UnwrittenCellTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jun")
            cls.old = cls._lesson(TODAY() - timedelta(days=20))
            Lesson.objects.filter(pk=cls.old.pk).update(created_at=timezone.now() - timedelta(days=20))
            cls.today = cls._lesson(TODAY())

    @classmethod
    def _lesson(cls, day):
        return gradebook.create_lesson(
            offering=cls.offering,
            date=day,
            kind=LessonKind.SEMINAR,
            start_time="08:30",
            end_time="10:00",
            topic="Mövzu",
            created_by=cls.teacher,
            allow_past=True,
        )

    def _client(self, user):
        client = Client(raise_request_exception=False)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _post(self, cells, *, user=None, **extra):
        data = {"action": "save_marks", "autosave": "1", **extra}
        for lesson, status, score, seen in cells:
            key = f"{lesson.pk}__{self.enrollment.pk}"
            data[f"att__{key}"], data[f"score__{key}"], data[f"orig__{key}"] = status, score, seen
        user = user or self.teacher
        return self._client(user).post(
            reverse("registrar:journal_detail", args=[self.offering.pk]), data | {"page_user": str(user.pk)}
        )

    def _rows(self, **extra):
        with bypass_rls():
            return list(JournalUnwrittenCell.objects.filter(offering=self.offering, **extra))

    def test_written_cell_leaves_no_row_and_answer_is_safe(self):
        body = self._post([(self.today, "present", "8", "")]).json()
        self.assertTrue(body["safe"])
        self.assertEqual(body["unwritten_cells"], [])
        self.assertEqual(self._rows(), [])

    def test_cell_waiting_for_reason_is_kept_with_value_and_author(self):
        response = self._post([(self.old, "absent", "", ""), (self.today, "present", "8", "")])
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.json()["unwritten_cells"], [f"{self.old.pk}__{self.enrollment.pk}"])
        (row,) = self._rows()
        self.assertEqual((row.value, row.reason, row.author_id), ("absent|", "reason_required", self.teacher.pk))

    def test_retry_updates_one_row_and_later_write_closes_it(self):
        self._post([(self.old, "absent", "", "")])
        self._post([(self.old, "present", "7", "")])
        (row,) = self._rows()
        self.assertEqual(row.value, "present|7")
        self._post([(self.old, "present", "7", "")], full_edit_reason="Unudulmuşdu")
        (row,) = self._rows()
        self.assertEqual((row.resolution, row.dedupe), ("written", None))

    def test_conflicting_value_is_kept(self):
        self._post([(self.today, "present", "8", "")])
        body = self._post([(self.today, "present", "5", "")]).json()
        self.assertEqual(body["conflict"], 1)
        (row,) = self._rows()
        self.assertEqual((row.value, row.reason), ("present|5", "conflict"))

    def test_server_error_keeps_the_value(self):
        with mock.patch("apps.registrar.gradebook.save_marks", side_effect=RuntimeError("boom")):
            self.assertEqual(self._post([(self.today, "present", "8", "")]).status_code, 500)
        (row,) = self._rows()
        self.assertEqual((row.value, row.reason), ("present|8", "http_500"))

    def test_other_account_page_is_not_recorded_under_the_new_user(self):
        response = self._post([(self.today, "present", "8", "")], user=self.teacher)
        self.assertEqual(response.status_code, 200)
        data = {
            "action": "save_marks",
            "autosave": "1",
            "page_user": "999999",
            f"att__{self.old.pk}__{self.enrollment.pk}": "absent",
        }
        response = self._client(self.teacher).post(reverse("registrar:journal_detail", args=[self.offering.pk]), data)
        self.assertEqual(response.json()["code"], "user_changed")
        self.assertNotIn("safe", response.json())
        self.assertEqual(self._rows(), [])

    def test_foreign_enrollment_id_is_not_stored(self):
        data = {"action": "save_marks", "autosave": "1", f"att__{self.old.pk}__{self.offering.pk}": "absent"}
        self._client(self.teacher).post(reverse("registrar:journal_detail", args=[self.offering.pk]), data)
        self.assertEqual(self._rows(), [])

    def test_manager_restores_through_official_path(self):
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        page = self._client(self.owner).get(reverse("registrar:journal_unwritten"))
        self.assertContains(page, "q/b")
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            mark = LessonMark.objects.get(lesson=self.old, enrollment=self.enrollment)
        self.assertEqual(mark.status, "absent")
        self.assertEqual(self._rows()[0].resolution, "restored")

    def test_restore_never_overwrites_a_newer_mark(self):
        self._post([(self.today, "present", "8", "")])
        self._post([(self.today, "present", "5", "")])
        (row,) = self._rows()
        self._client(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        with bypass_rls():
            self.assertEqual(LessonMark.objects.get(lesson=self.today, enrollment=self.enrollment).score, 8)
        self.assertIsNone(self._rows()[0].resolved_at)

    def test_teacher_sees_own_rows_but_cannot_act_and_student_gets_404(self):
        self._post([(self.old, "absent", "", "")])
        (row,) = self._rows()
        teacher = self._client(self.teacher)
        self.assertContains(teacher.get(reverse("registrar:journal_unwritten")), "q/b")
        url = reverse("registrar:journal_unwritten_action")
        self.assertEqual(teacher.post(url, {"action": "dismiss", "row": str(row.pk)}).status_code, 404)
        student = self._client(self.enrollment.student)
        self.assertEqual(student.get(reverse("registrar:journal_unwritten")).status_code, 404)

    def test_changing_mind_closes_own_older_row_but_not_another_teachers(self):
        self._post([(self.old, "absent", "", "")])
        self._post([(self.old, "present", "9", "")], full_edit_reason="Səhv qeyd")
        (row,) = self._rows()
        self.assertEqual(row.resolution, "written")
        with bypass_rls():
            other = JournalUnwrittenCell.objects.create(
                organization=self.org,
                offering=self.offering,
                enrollment=self.enrollment,
                kind="mark",
                target_id=self.today.pk,
                author=self.owner,
                value="absent|",
                dedupe="x" * 32,
                first_at=timezone.now(),
                last_at=timezone.now(),
            )
        self._post([(self.today, "present", "8", "")])
        with bypass_rls():
            other.refresh_from_db()
        self.assertIsNone(other.resolved_at)

    def test_html_error_becomes_json_so_the_browser_knows_it_is_kept(self):
        with mock.patch("apps.registrar.gradebook.save_marks", side_effect=RuntimeError("boom")):
            response = self._post([(self.today, "present", "8", "")])
        self.assertEqual(response.status_code, 500)
        self.assertTrue(response.json()["safe"])

    def test_cells_are_marked_inside_the_journal(self):
        self._post([(self.old, "absent", "", "")])
        page = self._client(self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.pk]))
        self.assertContains(page, 'id="jd-unwritten-cells"')
        self.assertContains(page, f"{self.old.pk}__{self.enrollment.pk}")
