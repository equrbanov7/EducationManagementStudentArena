"""«Təkrar imtahan (25%)» imtahan növü (sahib 2026-12-22) — başdan-sona.

Sahib: «fənn seçiləcək, 25% təkrar imtahan seçiləcək, o fəndən kəsilən uşaqlar seçiləcək … köhnə imtahan balı
itməyəcək … sənəd yükləmək məcburi olmasın, elə hamısı görünsün». Yoxlanır:

* siyahı: kəsilən seçilir, keçən görünmür, qayıbdan kəsilən / balı yazılmayan / 25%-i artıq verilmiş səbəblə bağlıdır;
* yaratma POST-u (sənədsiz): ``final`` + ``is_retake``, 1 cəhd, alıcı = seçilənlər, hər birinə şans + PIN;
* bal YALNIZ 25% xanasına düşür, əsas bal dəyişmir; şanssız cəhdin balı heç yerə yazılmır;
* şanssız tələbə girə bilmir; eyni gün qaydası 25%-ə aid deyil; görülmüş suallar düşmür;
* redaktə: çıxarılan tələbənin şansı bağlanır, imtahana başlamış tələbə çıxarılmır, növ və fənn dəyişmir;
* yalnız İmtahan Mərkəzi — müəllim növü və siyahını görmür.
"""

from __future__ import annotations

import json
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace
from unittest import mock

from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.exams.models import Exam, ExamAnswer, ExamAttempt, ExamQuestion, ExamStudentPin
from apps.exams.services import retake_exam
from apps.exams.services.duplication import duplicate_exam
from apps.exams.services.final_center.eligibility import admission_block_reason
from apps.exams.services.journal_sync import SKIP_RETAKE_WITHOUT_CHANCE, registrar_block_reasons, sync_final_attempt
from apps.exams.services.randomizer import generate_random_questions_for_attempt
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.organizations.models import AcademicPeriod
from apps.registrar import finals, retake_exam_roster
from apps.registrar.exam_eligibility import FAIL_REASON_BARRED
from apps.registrar.models import (
    AssessmentScheme,
    ExamChanceGrant,
    FinalGrade,
    ResitRecord,
    RetakeApplication,
    RetakeStatus,
    Subject,
)
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

INT = "10.0.2.50"


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class RetakeExamTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("rt25")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            _assign_user_to_org(cls.teacher, cls.org, ProfileRole.TEACHER, "teacher")
            cls.first, cls.second = cls.enrollments
            cls.subject = cls.offering.subject

    def setUp(self):
        cache.clear()

    # ── köməkçilər ──────────────────────────────────────────────────────────
    def client_for(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def fail(self, *enrollments, score=10):
        with bypass_rls():
            for enrollment in enrollments or (self.first,):
                finals.set_exam_score(enrollment=enrollment, score=score, by_user=self.teacher)

    def payload(self, students, **extra):
        start = timezone.localtime() + timedelta(days=1)
        data = {
            "modal": "1",
            "title": "Alqoritmlər — 25%",
            "exam_type": "test",
            "exam_type_extended": retake_exam.RETAKE_CATEGORY,
            "subject": str(self.subject.pk),
            "start_datetime": start.strftime("%d.%m.%Y %H:%M"),
            "end_datetime": (start + timedelta(hours=2)).strftime("%d.%m.%Y %H:%M"),
            "total_duration_minutes": "60",
            "random_question_count": "5",
            "max_attempts_per_user": "3",
            "is_public": "on",
            "retake_students": [str(student.pk) for student in students],
        }
        data.update(extra)
        return data

    def post(self, students, *, exam=None, **extra):
        url = reverse("exams:edit_exam", args=[exam.slug]) if exam else reverse("exams:create_exam")
        return self.client_for(self.center).post(
            url, self.payload(students, **extra), HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        )

    def permit(self, *enrollments):
        """«Yenidən imtahan cəhdi» → «İmtahan sonra yaradılacaq — indi yalnız icazə»."""
        for enrollment in enrollments:
            response = self.client_for(self.center).post(
                reverse("accounts:exam_chance"),
                {
                    "offering": str(enrollment.offering_id),
                    "student_ids": [str(enrollment.student_id)],
                    "reason": "retake_25",
                    "note": "Dekanlığın qərarı",
                    "exam_id": "later",
                },
                HTTP_X_REQUESTED_WITH="XMLHttpRequest",
            )
            self.assertEqual(response.status_code, 200, response.content.decode()[:500])

    def create(self, *enrollments):
        self.permit(*(enrollments or (self.first,)))
        response = self.post([e.student for e in enrollments or (self.first,)])
        self.assertEqual(response.status_code, 200, response.content.decode()[:3000])
        with bypass_rls():
            return Exam.objects.get(title="Alqoritmlər — 25%")

    def rows(self, **kwargs):
        with bypass_rls():
            return {row["student_id"]: row for row in retake_exam.failed_rows(self.org, self.subject.pk, **kwargs)}

    def attempt(self, exam, enrollment, **extra):
        with bypass_rls():
            return ExamAttempt.objects.create(
                user=enrollment.student, exam=exam, attempt_number=1, started_at=timezone.now(), **extra
            )

    # ── siyahı ──────────────────────────────────────────────────────────────
    def test_roster_shows_failed_and_hides_passed(self):
        self.fail(self.first)
        rows = self.rows()
        row = rows[self.first.student_id]
        self.assertEqual(row["block"], "")
        self.assertEqual(row["exam_score"], Decimal("10"))
        self.assertNotIn(self.second.student_id, rows)  # semestr gedir, hələ imtahan verməyib — kəsr deyil
        with bypass_rls():
            AcademicPeriod.objects.filter(pk=self.period.pk).update(
                start_date=timezone.localdate() - timedelta(days=200),
                end_date=timezone.localdate() - timedelta(days=60),
            )
        # Dövr bitib, qrup yoldaşının balı var, onunki yoxdur → görünür, seçilmir.
        self.assertIn("əsas imtahan balı", self.rows()[self.second.student_id]["block"])

    def test_cabinet_notice_says_resit(self):
        from apps.exams.services.center_exams import cabinet_center_notice

        self.assertIn("25% təkrar imtahandır", cabinet_center_notice(Exam(exam_type_extended="final", is_retake=True)))
        self.assertIn("final imtahanıdır", cabinet_center_notice(Exam(exam_type_extended="final")))

    def test_opening_list_does_not_write(self):
        with bypass_rls():
            AssessmentScheme.objects.filter(offering=self.offering).delete()
            self.assertEqual(retake_exam.failed_rows(self.org, self.subject.pk), [])
            self.assertFalse(AssessmentScheme.objects.filter(offering=self.offering).exists())

    def test_passed_student_is_not_listed(self):
        self.fail(self.first)
        real = finals.compute_final_result

        def passed_for_second(**kwargs):
            result = real(**kwargs)
            if kwargs["enrollment"].pk == self.second.pk:
                result = {**result, "failed": False, "passed": True}
            return result

        with mock.patch.object(finals, "compute_final_result", side_effect=passed_for_second):
            self.assertEqual(set(self.rows()), {self.first.student_id})

    def test_nobody_listed_before_any_score(self):
        self.assertEqual(self.rows(), {})

    def test_barred_student_visible_but_blocked(self):
        self.fail(self.first)
        real = finals.compute_final_result

        def barred(**kwargs):
            return {**real(**kwargs), "failed": True, "passed": False, "fail_reason": FAIL_REASON_BARRED}

        with mock.patch.object(finals, "compute_final_result", side_effect=barred):
            self.assertTrue(self.rows()[self.first.student_id]["block"])

    def test_old_system_retake_counts_as_used(self):
        self.fail(self.first)
        with bypass_rls():
            ResitRecord.objects.filter(enrollment=self.first).update(resit_score=Decimal("12"), status="completed")
        row = self.rows()[self.first.student_id]
        self.assertTrue(row["block"])
        self.assertEqual(row["retake_score"], Decimal("12"))
        self.assertEqual(self.post([self.first.student]).status_code, 400)

    def test_duplicate_subject_card_is_one_subject(self):
        self.fail(self.first)
        with bypass_rls():
            twin = Subject.objects.create(organization=self.org, code="CS201-B", name=" alqoritmlər ")
            self.assertIn(self.subject.pk, retake_exam_roster.subject_ids(self.org, twin.pk))
            self.assertEqual(
                [r["student_id"] for r in retake_exam.failed_rows(self.org, twin.pk) if not r["block"]],
                [self.first.student_id],
            )

    # ── endpoint + səlahiyyət ───────────────────────────────────────────────
    def test_endpoint_for_center_only(self):
        self.fail(self.first)
        url = reverse("exams:retake_failed_students")
        data = self.client_for(self.center).get(url, {"subject": str(self.subject.pk)}).json()
        self.assertEqual(data["selectable"], 1)
        self.assertIs(data["can_grant"], True)  # pəncərədə «25% şansı ver» forması
        row = next(r for r in data["students"] if r["id"] == self.first.student_id)
        self.assertEqual((row["main_score"], row["selected"], row["locked"]), ("10", False, False))
        self.assertEqual(self.client_for(self.teacher).get(url, {"subject": str(self.subject.pk)}).status_code, 403)

    def test_category_offered_only_to_center(self):
        url = reverse("exams:create_exam") + "?modal=1"
        option = 'value="retake_25"'
        self.assertContains(self.client_for(self.center).get(url, HTTP_X_REQUESTED_WITH="XMLHttpRequest"), option)
        self.assertNotContains(self.client_for(self.teacher).get(url, HTTP_X_REQUESTED_WITH="XMLHttpRequest"), option)

    # ── yaratma ─────────────────────────────────────────────────────────────
    def test_create_without_document_grants_chance_and_pin(self):
        self.fail(self.first, self.second)
        exam = self.create(self.first)
        with bypass_rls():
            self.assertTrue(exam.is_retake)
            self.assertEqual(exam.exam_type_extended, "final")
            self.assertEqual(exam.get_exam_type_extended_display(), "Təkrar imtahan (25%)")
            self.assertEqual((exam.is_public, exam.max_attempts_per_user), (False, 1))
            self.assertEqual(list(exam.allowed_users.all()), [self.first.student])
            self.assertFalse(exam.allowed_units.exists() or exam.allowed_groups.exists())
            application = RetakeApplication.objects.get()  # icazə imtahana bağlandı, ikinci müraciət yaranmadı
            grant = ExamChanceGrant.objects.get(exam_id=exam.pk)
            self.assertEqual(grant.application_id, application.pk)
            self.assertEqual(grant.student_id, self.first.student_id)
            self.assertFalse(grant.document)
            self.assertEqual(grant.application.status, RetakeStatus.EXAM_GRANTED)
            self.assertEqual(ExamStudentPin.objects.filter(exam=exam).count(), 1)
            self.assertIsNone(admission_block_reason(self.first.student, exam))
            self.assertIsNotNone(admission_block_reason(self.second.student, exam))
            self.assertIsNotNone(registrar_block_reasons(SimpleNamespace(user=self.second.student), [exam])[exam.pk])
            self.assertEqual(exam.attempts_left_for(self.first.student), 1)

    def test_selection_is_validated_on_server(self):
        self.fail(self.first)
        for students in ([], [self.second.student], [self.teacher]):
            response = self.post(students)
            self.assertEqual(response.status_code, 400, students)
            self.assertEqual((response.json()["step"], response.json()["field"]), (2, "retake_students"))
        with bypass_rls():
            self.assertFalse(Exam.objects.exists() or RetakeApplication.objects.exists())

    # ── əvvəlcə icazə (sahib 2026-12-23) ─────────────────────────────────────
    def test_student_without_permission_is_refused_by_name(self):
        self.fail(self.first, self.second)
        self.permit(self.first)
        response = self.post([self.first.student, self.second.student])
        self.assertEqual(response.status_code, 400)
        body = json.dumps(response.json(), ensure_ascii=False)
        name = self.second.student.get_full_name() or self.second.student.username
        self.assertIn("Yenidən imtahan cəhdi", body)
        self.assertIn(name, body)
        with bypass_rls():
            self.assertFalse(Exam.objects.exists())
            self.assertFalse(RetakeApplication.objects.filter(student=self.second.student).exists())

    def test_picker_marks_missing_permission_with_link(self):
        self.fail(self.first, self.second)
        self.permit(self.first)
        url = reverse("exams:retake_failed_students")
        data = self.client_for(self.center).get(url, {"subject": str(self.subject.pk)}).json()
        rows = {row["id"]: row for row in data["students"]}
        self.assertTrue(rows[self.first.student_id]["permitted"])
        row = rows[self.second.student_id]
        self.assertEqual((row["permitted"], row["block"]), (False, ""))
        link = data["journals"][row["journal"]]["url"]
        # Keçid həmin jurnalı açır, tələbə işarəli gəlir.
        page = self.client_for(self.center).get(f"{link}&chance_student={self.second.student_id}")
        self.assertContains(page, f'data-offering="{self.offering.pk}"')
        section = page.context["exam_chance_section"]
        self.assertEqual([r["student"].pk for r in section["rows"] if r["selected"]], [self.second.student_id])
        self.assertTrue(section["focus_grant"])
        self.assertEqual(section["dialog_config"]["reason"], "retake_25")

    def test_permission_alone_opens_no_attempt(self):
        self.fail(self.first)
        self.permit(self.first)
        with bypass_rls():
            application = RetakeApplication.objects.get()
            grant = ExamChanceGrant.objects.get()
            self.assertEqual((application.status, grant.exam_id), (RetakeStatus.ADMITTED, 0))
            self.assertEqual(ExamStudentPin.objects.count(), 0)

    def test_permission_closed_meanwhile_is_refused(self):
        self.fail(self.first)
        self.permit(self.first)
        rows = list(self.rows().values())
        with bypass_rls():
            RetakeApplication.objects.update(status=RetakeStatus.REJECTED)
            info = {"id": 999, "title": "x", "exam_type": "test", "category": "final", "subject_id": self.subject.pk}
            refused = retake_exam_roster.grant(organization=self.org, exam=info, rows=rows, actor=self.center)
            self.assertEqual(len(refused), 1)
            self.assertFalse(ExamChanceGrant.objects.filter(exam_id=999).exists())

    def test_chance_section_adds_student_to_existing_retake_exam(self):
        self.fail(self.first, self.second)
        exam = self.create(self.first)
        data = {
            "offering": str(self.offering.pk),
            "student_ids": [str(self.second.student_id)],
            "exam_id": str(exam.pk),
            "note": "Texniki problem oldu, yenidən girsin",
        }
        client = self.client_for(self.center)
        url = reverse("accounts:exam_chance")
        refused = client.post(url, {**data, "reason": "technical"}, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(refused.status_code, 400)
        granted = client.post(
            url, {**data, "reason": "retake_25", "note": "Dekanlığın qərarı"}, HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        )
        self.assertEqual(granted.status_code, 200, granted.content.decode()[:500])
        with bypass_rls():
            self.assertTrue(exam.allowed_users.filter(pk=self.second.student_id).exists())
            self.assertEqual(exam.attempts_left_for(self.second.student), 1)
            self.assertEqual(ExamStudentPin.objects.filter(exam=exam).count(), 2)
            self.assertIsNone(admission_block_reason(self.second.student, exam))

    def test_student_in_other_retake_exam_is_blocked(self):
        self.fail(self.first)
        exam = self.create()
        row = self.rows()[self.first.student_id]
        self.assertTrue(row["block"])
        with bypass_rls():
            picker = {r["id"]: r for r in retake_exam.picker_rows(self.org, self.subject.pk, exam=exam)}
        self.assertEqual(
            (picker[self.first.student_id]["block"], picker[self.first.student_id]["selected"]), ("", True)
        )

    # ── bal ─────────────────────────────────────────────────────────────────
    def test_score_goes_only_to_retake_cell(self):
        self.fail(self.first)
        exam = self.create()
        attempt = self.attempt(exam, self.first, status="graded", finished_at=timezone.now())
        with bypass_rls(), mock.patch("apps.exams.services.journal_sync._attempt_percent", return_value=80):
            self.assertEqual(sync_final_attempt(attempt)[0], "retake")
            self.assertEqual(FinalGrade.objects.get(enrollment=self.first).exam_score, Decimal("10"))
            self.assertEqual(ResitRecord.objects.get(enrollment=self.first).resit_score, Decimal("40"))

    def test_attempt_without_chance_writes_nowhere(self):
        self.fail(self.first, self.second)
        exam = self.create(self.first)
        attempt = self.attempt(exam, self.second, status="graded", finished_at=timezone.now())
        with bypass_rls():
            self.assertEqual(sync_final_attempt(attempt)[0], SKIP_RETAKE_WITHOUT_CHANCE)
            self.assertEqual(FinalGrade.objects.get(enrollment=self.second).exam_score, Decimal("10"))
            self.assertFalse(ResitRecord.objects.filter(enrollment=self.second, resit_score__isnull=False).exists())

    # ── giriş / suallar ─────────────────────────────────────────────────────
    def make_final(self):
        now = timezone.now()
        exam = Exam.objects.create(
            title="Əsas yekun",
            exam_type_extended="final",
            exam_type="test",
            author=self.center,
            organization=self.org,
            subject=self.subject,
            is_active=True,
            start_datetime=now - timedelta(hours=1),
            end_datetime=now + timedelta(hours=1),
        )
        exam.allowed_users.add(self.first.student)
        return exam

    def test_same_day_rule_ignores_retake(self):
        self.fail(self.first)
        retake = self.create()
        with bypass_rls():
            final = self.make_final()
            self.attempt(final, self.first, status="submitted", finished_at=timezone.now())
            self.assertFalse(retake._concurrent_or_same_day_block(self.first.student)[0])
            other = self.make_final()
            self.assertTrue(other._concurrent_or_same_day_block(self.first.student)[0])

    def test_seen_questions_are_avoided_then_reused(self):
        self.fail(self.first)
        retake = self.create()
        with bypass_rls():
            final = self.make_final()
            old = self.attempt(final, self.first, status="submitted", finished_at=timezone.now())
            for index in range(3):
                question = ExamQuestion.objects.create(exam=final, text=f"Köhnə sual {index}", order=index)
                ExamAnswer.objects.create(attempt=old, question=question)
                ExamQuestion.objects.create(exam=retake, text=f"köhnə  sual {index}", order=index)
            for index in range(5):
                ExamQuestion.objects.create(exam=retake, text=f"Yeni sual {index}", order=10 + index)
            attempt = self.attempt(retake, self.first, status="in_progress")
            generate_random_questions_for_attempt(attempt)
            texts = set(attempt.answers.values_list("question__text", flat=True))
            self.assertEqual(texts, {f"Yeni sual {index}" for index in range(5)})
            # Yeni sual çatmırsa qalanı köhnələrdən tamamlanır — imtahan yarımçıq qalmır.
            Exam.objects.filter(pk=retake.pk).update(random_question_count=7)
            attempt.refresh_from_db()
            attempt.exam.refresh_from_db()
            attempt.answers.all().delete()
            generate_random_questions_for_attempt(attempt)
            self.assertEqual(attempt.answers.count(), 7)
            self.assertEqual(attempt.answers.filter(question__text__startswith="Yeni").count(), 5)

    # ── redaktə / kopya ─────────────────────────────────────────────────────
    def test_edit_adds_and_releases_students(self):
        self.fail(self.first, self.second)
        exam = self.create(self.first)
        self.permit(self.second)
        self.assertEqual(self.post([self.second.student], exam=exam).status_code, 200)
        with bypass_rls():
            exam.refresh_from_db()
            self.assertTrue(exam.is_retake)
            self.assertEqual(list(exam.allowed_users.all()), [self.second.student])
            statuses = dict(RetakeApplication.objects.values_list("student_id", "status"))
        # İcazə İmtahan Mərkəzinin qərarıdır — imtahandan çıxarılanda itmir, başqa 25% imtahanına yarayır.
        self.assertEqual(statuses[self.first.student_id], RetakeStatus.EXAM_GRANTED)
        self.assertEqual(self.rows()[self.first.student_id]["block"], "")
        self.assertEqual(statuses[self.second.student_id], RetakeStatus.EXAM_GRANTED)
        # Çıxarılan tələbə yenidən seçilə bilir (cəhd sayılmayıb).
        self.assertEqual(self.post([self.first.student, self.second.student], exam=exam).status_code, 200)
        with bypass_rls():
            self.assertEqual(exam.allowed_users.count(), 2)
            self.assertEqual(retake_exam_roster.granted_student_ids(exam.pk), {e.student_id for e in self.enrollments})
            self.assertEqual(ExamChanceGrant.objects.filter(student=self.second.student, exam_id=exam.pk).count(), 1)
            self.assertEqual(exam.attempts_left_for(self.first.student), 1)

    def test_started_student_cannot_be_removed(self):
        self.fail(self.first, self.second)
        exam = self.create(self.first)
        self.attempt(exam, self.first, status="in_progress")
        self.assertEqual(self.post([self.second.student], exam=exam).status_code, 400)
        with bypass_rls():
            row = next(r for r in retake_exam.picker_rows(self.org, self.subject.pk, exam=exam) if r["selected"])
        self.assertTrue(row["locked"])

    def test_kind_and_subject_are_fixed(self):
        self.fail(self.first)
        exam = self.create()
        with bypass_rls():
            other = Subject.objects.create(organization=self.org, code="CS300", name="Başqa fənn")
            final = self.make_final()
        self.assertEqual(self.post([self.first.student], exam=exam, exam_type_extended="final").status_code, 400)
        self.assertEqual(self.post([self.first.student], exam=exam, subject=str(other.pk)).status_code, 400)
        self.assertEqual(self.post([self.first.student], exam=final).status_code, 400)
        with bypass_rls():
            exam.refresh_from_db()
            final.refresh_from_db()
        self.assertEqual((exam.is_retake, exam.subject_id, final.is_retake), (True, self.subject.pk, False))

    def test_assignee_dialog_is_closed_for_retake(self):
        self.fail(self.first)
        exam = self.create()
        response = self.client_for(self.center).post(
            reverse("exams:teacher_exam_assignees_update", args=[exam.slug]),
            {"action": "add_students", "user_ids": str(self.second.student_id)},
        )
        self.assertEqual(response.status_code, 400)
        with bypass_rls():
            self.assertEqual(exam.allowed_users.count(), 1)

    def test_copy_has_no_students(self):
        self.fail(self.first)
        exam = self.create()
        with bypass_rls():
            copy = duplicate_exam(exam=exam, user=self.center)
            self.assertTrue(copy.is_retake)
            self.assertFalse(copy.allowed_users.exists())

    def test_edit_form_renders_saved_selection(self):
        self.fail(self.first)
        exam = self.create()
        response = self.client_for(self.center).get(
            reverse("exams:edit_exam", args=[exam.slug]) + "?modal=1", HTTP_X_REQUESTED_WITH="XMLHttpRequest"
        )
        self.assertContains(response, f'<input type="hidden" name="retake_students" value="{self.first.student_id}">')
        self.assertContains(response, 'class="ew-is-retake"')
