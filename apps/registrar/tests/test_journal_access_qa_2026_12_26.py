"""QA 2026-12-26: jurnaldan çıxan müəllimin Midterm balı, silinmiş dərsin qeydi, tarixçədə IP, köçürmədə qayıb."""

from __future__ import annotations

import datetime as dt

from django.contrib.messages import get_messages
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.organizations.models import OrgUnit
from apps.registrar import gradebook, handover_actions, journal_extras
from apps.registrar import journal_unwritten_notes as notes
from apps.registrar.models import (
    AssessmentComponent,
    ComponentScore,
    CourseOffering,
    Enrollment,
    JournalShare,
    JournalUnwrittenCell,
    KollokviumWindow,
    LessonKind,
    LessonMark,
    SelfWorkTopic,
)
from apps.registrar.tests.test_journal_rules import _setup_offering
from apps.registrar.tests.test_journal_shares_2026_10_26 import _add_teacher
from core.rls import bypass_rls


@override_settings(ACADEMIC_COURSEWORK_ENABLED=True, ACADEMIC_SELFWORK_ENABLED=True)
class _Base(TestCase):
    @classmethod
    def setUpTestData(cls):
        today = timezone.localdate()
        with bypass_rls():
            _setup_offering(cls, "jaccess")
            cls.other = _add_teacher(cls, "jaccess_other")
            KollokviumWindow.objects.create(
                organization=cls.org,
                period=cls.period,
                k_index=0,
                opens_on=today - dt.timedelta(days=1),
                closes_on=today + dt.timedelta(days=3),
                is_active=True,
            )
            cls.midterm = journal_extras.ensure_kollokviums(cls.offering)[0]

    def setUp(self):
        with bypass_rls():
            self.lesson = gradebook.create_lesson(
                offering=self.offering,
                date=timezone.localdate(),
                kind=LessonKind.SEMINAR,
                start_time="08:30",
                end_time="10:00",
                topic="Mövzu",
                created_by=self.teacher,
                instructor=self.teacher,
                allow_past=True,
            )

    def client_of(self, user):
        client = Client(raise_request_exception=False)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def url(self, name, *args):
        return reverse(f"registrar:{name}", args=[self.offering.pk, *args])

    def post_mark(self, user, status="present", score="8", **extra):
        key = f"{self.lesson.pk}__{self.enrollment.pk}"
        data = {"action": "save_marks", f"att__{key}": status, f"score__{key}": score, f"orig__{key}": ""}
        return self.client_of(user).post(self.url("journal_detail"), {**data, "autosave": "1", **extra})

    def post_midterm(self, user, **extra):
        key = f"{self.midterm.pk}__{self.enrollment.pk}"
        data = {f"kscore__{key}": "14", f"korig__{key}": "", "autosave": "1", "page_user": str(user.pk)}
        return self.client_of(user).post(self.url("journal_kollokvium_save"), {**data, **extra})

    def delete_lesson(self):
        return self.client_of(self.teacher).post(
            self.url("journal_lesson_action", self.lesson.pk), {"action": "delete_lesson"}
        )

    def open_rows(self):
        with bypass_rls():
            return list(JournalUnwrittenCell.objects.filter(resolved_at__isnull=True))


class RemovedTeacherMidtermTest(_Base):
    def assertKept(self, response, user):
        self.assertEqual(response.status_code, 404)
        self.assertEqual((response.json()["ok"], response.json()["safe"]), (False, True))
        self.assertEqual([(r.kind, r.value, r.author_id) for r in self.open_rows()], [("midterm", "14", user.pk)])
        with bypass_rls():
            self.assertFalse(ComponentScore.objects.exists())

    def test_score_after_the_handover_is_listed_not_written(self):
        with bypass_rls():
            handover_actions.reassign(
                actor=self.owner,
                organization=self.org,
                offering_id=self.offering.pk,
                new_instructor_id=self.other.pk,
                reason="Təhvil",
            )
        self.assertKept(self.post_midterm(self.teacher), self.teacher)
        page = self.client_of(self.teacher).get(reverse("registrar:journal_unwritten"))
        self.assertContains(page, "14")

    def test_score_after_the_share_is_closed_is_listed(self):
        with bypass_rls():
            JournalShare.objects.create(
                organization=self.org, offering=self.offering, teacher=self.other, is_active=False
            )
        self.assertKept(self.post_midterm(self.other), self.other)

    def test_score_in_a_retired_journal_is_listed(self):
        with bypass_rls():
            CourseOffering.objects.filter(pk=self.offering.pk).update(is_active=False)
        self.assertKept(self.post_midterm(self.teacher), self.teacher)

    def test_plain_form_keeps_the_score_and_the_404_page(self):
        with bypass_rls():
            CourseOffering.objects.filter(pk=self.offering.pk).update(is_active=False)
        response = self.post_midterm(self.teacher, autosave="")
        self.assertEqual((response.status_code, len(self.open_rows())), (404, 1))

    def test_stranger_and_student_get_404_and_leave_nothing(self):
        for user in (self.other, self.enrollment.student):
            for extra in ({}, {"page_user": "999999"}):
                with self.subTest(user=user.username, extra=extra):
                    response = self.post_midterm(user, **extra)
                    self.assertEqual(response.status_code, 404)
                    self.assertNotIn("json", response.headers["Content-Type"])
        self.assertEqual(self.open_rows(), [])

    def test_current_teacher_still_writes(self):
        self.assertEqual(self.post_midterm(self.teacher).json()["written"], 1)
        self.assertEqual(self.open_rows(), [])


class DeletedLessonRowTest(_Base):
    def test_row_names_the_deleted_lesson_and_says_why(self):
        label = f"{timezone.localdate():%d.%m.%Y} · {self.lesson.get_kind_display()}"
        self.delete_lesson()
        body = self.post_mark(self.teacher).json()
        (row,) = self.open_rows()
        self.assertEqual((body["written"], body["safe"]), (0, True))
        self.assertEqual((row.target_label, row.reason, row.value), (label, notes.LESSON_DELETED, "present|8"))
        self.assertIn("Dərs silinib", next(iter(body["unwritten_notes"].values())))
        page = self.client_of(self.teacher).get(reverse("registrar:journal_unwritten"))
        self.assertContains(page, label)
        self.assertContains(page, "Dərs silinib")

    def test_label_survives_when_the_history_has_no_lesson_id(self):
        """Köhnə silinmə sətrində id yoxdur: əvvəl siyahıya düşmüş sətrin etiketi boşla əvəz olunmur."""
        with bypass_rls():
            CourseOffering.objects.filter(pk=self.offering.pk).update(is_active=False)
        self.post_mark(self.teacher)
        with bypass_rls():
            CourseOffering.objects.filter(pk=self.offering.pk).update(is_active=True)
            (row,) = self.open_rows()
            self.assertNotEqual(row.target_label, "")
            type(self.lesson).objects.filter(pk=self.lesson.pk).delete()
        self.post_mark(self.teacher)
        (after,) = self.open_rows()
        self.assertEqual((after.target_label, after.reason), (row.target_label, notes.LESSON_DELETED))

    def test_lesson_of_another_journal_is_not_called_deleted(self):
        with bypass_rls():
            names, deleted = notes.labels(self.offering, "mark", {self.lesson.pk})
            unit = OrgUnit.objects.create(
                organization=self.org, name="JA-3", slug="jaccess-3", unit_type="group", parent=self.group.parent
            )
            other = CourseOffering.objects.create(
                organization=self.org, subject=self.subject, period=self.period, group=unit
            )
            self.assertEqual((list(names), deleted), ([self.lesson.pk], set()))
            self.assertEqual(notes.labels(other, "mark", {self.lesson.pk}), ({}, set()))

    def test_rim_restore_explains_the_deleted_lesson(self):
        self.delete_lesson()
        self.post_mark(self.teacher)
        (row,) = self.open_rows()
        response = self.client_of(self.owner).post(
            reverse("registrar:journal_unwritten_action"), {"action": "restore", "row": str(row.pk)}
        )
        texts = [str(message) for message in get_messages(response.wsgi_request)]
        self.assertEqual(len(texts), 1)
        self.assertIn("dərsi silinib", texts[0])
        self.assertEqual(len(self.open_rows()), 1)


class HistoryAddressTest(_Base):
    def test_every_teacher_write_carries_the_address(self):
        with bypass_rls():
            topic = SelfWorkTopic.objects.create(organization=self.org, offering=self.offering, title="Mövzu 1")
        client, key = self.client_of(self.teacher), f"{topic.pk}__{self.enrollment.pk}"
        selfwork, lesson = self.url("journal_selfwork_action"), self.url("journal_lesson_action", self.lesson.pk)
        work = {"cw_enrollment": str(self.enrollment.pk), "cw_topic": "Kurs", "cw_score": "80", "cw_date": ""}
        steps = [
            lambda: self.post_mark(self.teacher),
            lambda: self.post_midterm(self.teacher),
            lambda: client.post(self.url("journal_coursework_save"), work),
            lambda: client.post(selfwork, {"action": "marks", f"sw__{key}": "1", f"sworig__{key}": "0"}),
            lambda: client.post(selfwork, {"action": "delete_topic", "topic_id": str(topic.pk)}),
            lambda: client.post(lesson, {"action": "update_lesson", "lesson_topic": "Yeni"}),
            lambda: client.post(lesson, {"action": "delete_lesson"}),
        ]
        for number, step in enumerate(steps):
            with self.subTest(step=number):
                before = self._rows().count()
                step()
                with bypass_rls():
                    new = list(self._rows().order_by("-created_at")[: self._rows().count() - before])
                self.assertTrue(new)
                self.assertEqual({(row.user_id, row.ip_address) for row in new}, {(self.teacher.pk, "127.0.0.1")})

    def _rows(self):
        with bypass_rls():
            return AuditLog.objects.filter(
                resource_type__startswith="registrar.grade", resource_id=str(self.offering.pk)
            )

    def test_component_form_writes_the_address(self):
        from apps.registrar import cell_save_report

        request = Client().get("/").wsgi_request
        with bypass_rls():
            gradebook.ensure_assessment_scheme(offering=self.offering)
            component = AssessmentComponent.objects.create(
                organization=self.org, offering=self.offering, name="Layihə", max_score=10
            )
            entry = {"component_id": str(component.pk), "enrollment_id": str(self.enrollment.pk), "score": "9"}
            cell_save_report.save_scores(self.offering, [entry], by_user=self.teacher, request=request)
            row = self._rows().latest("created_at")
        self.assertEqual(row.ip_address, "127.0.0.1")


class TransferAbsenceTest(_Base):
    def test_transfer_page_moves_the_absence_counter_at_once(self):
        self.post_mark(self.teacher, "absent", "")
        with bypass_rls():
            self.assertTrue(LessonMark.objects.filter(enrollment=self.enrollment, status="absent").exists())
            target = OrgUnit.objects.create(
                organization=self.org, name="JA-2", slug="jaccess-2", unit_type="group", parent=self.group.parent
            )
            record = self.enrollment.student.academic_records.get()
        response = self.client_of(self.owner).post(
            reverse("accounts:people_action"),
            {
                "action": "transfer_group",
                "record_id": str(record.pk),
                "group_id": str(target.pk),
                "reason": "Qrup dəyişikliyi",
            },
            content_type="application/json",
        )
        with bypass_rls():
            new = Enrollment.objects.filter(student=self.enrollment.student, offering__group=target).first()
        self.assertIsNotNone(new, (response.status_code, response.content[:300]))
        self.assertEqual(new.absence_hours, self.lesson.hours)
