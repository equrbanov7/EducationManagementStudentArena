"""Jurnal itkilərinin server tərəfdəki son səbəbləri (sahib 2026-12-23: «yazılan heç nə itməsin»)."""

from __future__ import annotations

import datetime as dt
from unittest import mock

from django.contrib.messages import get_messages
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook, journal_extras, journal_lesson_prefill
from apps.registrar.models import ComponentScore, JournalUnwrittenCell, KollokviumWindow, Lesson, LessonMark
from apps.registrar.tests.test_journal_shares_2026_10_26 import _ShareBase
from core.rls import bypass_rls


class _Base(_ShareBase):
    def _client(self, user):
        client = Client(raise_request_exception=False)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _save(self, user, cells, **extra):
        data = {"action": "save_marks", "page_user": str(user.pk), **extra}
        for lesson, enrollment, status, score in cells:
            key = f"{lesson.pk}__{enrollment.pk}"
            data |= {f"att__{key}": status, f"score__{key}": score, f"orig__{key}": ""}
        return self._client(user).post(self._url(), data)

    def _marks(self):
        with bypass_rls():
            return {(m.enrollment_id, m.status) for m in LessonMark.objects.filter(lesson__offering=self.offering)}

    def _rows(self):
        with bypass_rls():
            return list(JournalUnwrittenCell.objects.filter(offering=self.offering, resolved_at__isnull=True))


class StaleShareTest(_Base):
    def test_one_foreign_cell_does_not_stop_the_rest(self):
        self._share(self.seminarist, kinds=["seminar"], enrollments=[self.e2])
        cells = [(self.seminar, self.e1, "absent", ""), (self.seminar, self.e2, "present", "8")]
        response = self._save(self.seminarist, cells, autosave="1")
        body = response.json()
        self.assertEqual((response.status_code, body["written"], body["safe"]), (200, 1, True))
        self.assertEqual(body["unwritten_cells"], [f"{self.seminar.pk}__{self.e1.pk}"])
        self.assertEqual(self._marks(), {(self.e2.pk, "present")})
        self.assertEqual([row.enrollment_id for row in self._rows()], [self.e1.pk])

    def test_foreign_lesson_kind_is_dropped_too(self):
        self._share(self.seminarist, kinds=["seminar"])
        cells = [(self.lecture, self.e2, "absent", ""), (self.seminar, self.e2, "absent", "")]
        self.assertEqual(self._save(self.seminarist, cells, autosave="1").json()["written"], 1)
        with bypass_rls():
            self.assertFalse(LessonMark.objects.filter(lesson=self.lecture).exists())

    def test_only_foreign_cells_are_still_refused(self):
        self._share(self.seminarist, kinds=["seminar"], enrollments=[self.e2])
        response = self._save(self.seminarist, [(self.seminar, self.e1, "absent", "")], autosave="1")
        self.assertEqual((response.status_code, response.json()["code"]), (403, "share_scope"))
        self.assertEqual(self._marks(), set())


class RemovedTeacherTest(_Base):
    def test_marks_of_a_teacher_removed_meanwhile_are_kept(self):
        share = self._share(self.seminarist, kinds=["seminar"])
        type(share).objects.filter(pk=share.pk).update(is_active=False)
        response = self._save(self.seminarist, [(self.seminar, self.e1, "absent", "")], autosave="1")
        self.assertEqual((response.status_code, response.json()["safe"]), (404, True))
        self.assertEqual([(row.author_id, row.value) for row in self._rows()], [(self.seminarist.pk, "absent|")])
        self.assertEqual(self._marks(), set())

    def test_strangers_and_students_leave_nothing(self):
        for user in (self.stranger, self.e1.student):
            response = self._save(user, [(self.seminar, self.e1, "absent", "")], autosave="1")
            self.assertGreaterEqual(response.status_code, 400)
        self.assertEqual(self._rows(), [])


class ColleagueLessonTest(_Base):
    """Tələbələri bölünmüş jurnal: həmkarın eyni saatdakı dərsi dəyişdirilmir və silinmir."""

    def setUp(self):
        self._share(self.teacher, enrollments=[self.e1])
        self._share(self.seminarist, enrollments=[self.e2])

    def _lesson(self, teacher, start="11:50"):
        with bypass_rls():
            return gradebook.create_lesson(
                offering=self.offering,
                date=timezone.localdate(),
                start_time=start,
                kind="seminar",
                instructor=teacher,
                allow_past=True,
            )

    def _delete(self, user, lesson):
        url = reverse("registrar:journal_lesson_action", args=[self.offering.id, lesson.id])
        return self._client(user).post(url, {"action": "delete_lesson"})

    def test_colleague_lesson_cannot_be_deleted_but_own_can(self):
        other, own = self._lesson(self.teacher), self._lesson(self.seminarist)
        self.assertEqual(self._delete(self.seminarist, other).status_code, 403)
        self._delete(self.seminarist, own)
        with bypass_rls():
            self.assertEqual(set(Lesson.objects.filter(pk__in=[other.pk, own.pk])), {other})

    def test_a_seminar_holder_edits_the_topic_but_does_not_delete(self):
        with bypass_rls():
            type(self.offering).objects.get(pk=self.offering.pk).shares.filter(teacher=self.seminarist).update(
                kinds=["seminar"]
            )
        scope = self._scope(self.seminarist)
        other = self._lesson(self.teacher)
        self.assertTrue(scope.edits_lesson(other, ()))
        self.assertFalse(scope.edits_lesson(other, (), deleting=True))
        self.assertFalse(scope.edits_lesson(other, {str(self.e1.pk)}))

    def test_grid_offers_no_edit_button_on_it(self):
        other, own = self._lesson(self.teacher), self._lesson(self.seminarist)
        with bypass_rls():
            journal = gradebook.get_offering_journal(offering=self.offering, scope=self._scope(self.seminarist))
        editable = {meta["lesson"].pk: meta["editable"] for meta in journal["lesson_meta"]}
        self.assertEqual((editable[other.pk], editable[own.pk]), (False, True))


class PlainAnswersTest(_Base):
    def test_server_error_leaves_the_browser_copy(self):
        with mock.patch("apps.registrar.gradebook.save_marks", side_effect=RuntimeError("boom")):
            response = self._save(self.teacher, [(self.seminar, self.e1, "absent", "")], autosave="1")
        self.assertEqual((response.status_code, response.json()["safe"]), (500, False))
        self.assertEqual(len(self._rows()), 1)

    def test_plain_save_names_cells_of_a_passive_lesson(self):
        with bypass_rls():
            Lesson.objects.filter(pk=self.lecture.pk).update(is_passive=True)
        cells = [(self.lecture, self.e1, "absent", ""), (self.seminar, self.e1, "absent", "")]
        response = self._save(self.teacher, cells)
        texts = " ".join(str(message) for message in get_messages(response.wsgi_request))
        self.assertIn("1 xana yazılmadı — dərs silinib", texts)

    def test_deleted_midterm_score_is_not_called_unwritten(self):
        today = timezone.localdate()
        with bypass_rls():
            KollokviumWindow.objects.create(
                organization=self.org,
                period=self.period,
                k_index=0,
                opens_on=today - dt.timedelta(days=1),
                closes_on=today + dt.timedelta(days=5),
                is_active=True,
            )
            midterm = journal_extras.ensure_kollokviums(self.offering)[0]
            ComponentScore.objects.create(organization=self.org, component=midterm, enrollment=self.e1, score=18)
        key = f"{midterm.pk}__{self.e1.pk}"
        body = (
            self._client(self.teacher)
            .post(
                reverse("registrar:journal_kollokvium_save", args=[self.offering.id]),
                {"autosave": "1", f"kscore__{key}": "", f"korig__{key}": "18"},
            )
            .json()
        )
        self.assertEqual((body["ok"], body["skipped"]), (True, 0))
        with bypass_rls():
            self.assertFalse(ComponentScore.objects.filter(component=midterm, score__isnull=False).exists())


class SubstituteTest(_Base):
    def _seminar(self, days, teacher):
        return gradebook.create_lesson(
            offering=self.offering,
            date=timezone.localdate() - dt.timedelta(days=days),
            start_time="13:30",
            kind="seminar",
            instructor=teacher,
            allow_past=True,
        )

    def _default(self):
        with bypass_rls():
            context = {"can_edit": True, "topic_choices_meta": []}
            offering = type(self.offering).objects.get(pk=self.offering.pk)
            prefill = journal_lesson_prefill.modal_context(offering, context, scope=self._scope(self.teacher))
        return prefill["lesson_prefill"]["instructor_by_kind"]["seminar"]

    def test_one_covered_lesson_does_not_change_the_default_teacher(self):
        with bypass_rls():
            Lesson.objects.filter(pk=self.seminar.pk).delete()
            self._seminar(14, self.teacher)
            self._seminar(7, self.stranger)
        self.assertEqual(self._default(), str(self.teacher.pk))
        with bypass_rls():
            self._seminar(1, self.stranger)
        self.assertEqual(self._default(), str(self.stranger.pk))  # davamlı assistent əvvəlki kimi qalır
