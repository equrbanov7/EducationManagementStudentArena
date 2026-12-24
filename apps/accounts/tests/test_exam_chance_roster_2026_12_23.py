"""«Yenidən imtahan cəhdi» — qrup / fənn / növ seçimi, nəticəli siyahı, bir neçə tələbəyə birdən şans (2026-12-23, sahib)."""

from __future__ import annotations

from datetime import timedelta
from unittest import mock
from urllib.parse import parse_qsl, urlsplit

from django.test import Client, RequestFactory, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.accounts.views.profile._sections.exam_chance import build_exam_chance_section
from apps.accounts.views.profile._sections.exam_chance_prefill import resolve_prefill
from apps.exams.models import Exam, StudentExamAttemptGrant
from apps.exams.services.formal_retake import formal_retake_url
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar.models import ExamChanceGrant, RetakeApplication, Subject
from apps.registrar.tests.retake_fixture import RetakeBase, User
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import MidtermPeriodFixture
from core.rls import bypass_rls


@override_settings(UNIVERSITY_MODE=True)
class ExamChanceRosterTest(RetakeBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.center = User.objects.create_user("rt_center", "rt_center@qku.edu.az", "pw")
        _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
        cls.staff = User.objects.create_user("rt_center_staff", "rt_center_staff@qku.edu.az", "pw")
        _assign_user_to_org(cls.staff, cls.org, ProfileRole.MEMBER, "exam_center_staff")
        cls.final = cls._exam("INF101 yekun", "final", cls.subject)
        cls.midterm = cls._exam("INF101 aralıq", "midterm", cls.subject)
        cls.foreign_subject = Subject.objects.create(organization=cls.org, code="FIZ1", name="Fizika")
        cls.foreign_exam = cls._exam("Fizika yekun", "final", cls.foreign_subject)
        cls.other_enrollment = cls.other.enrollments.get(offering=cls.offering)

    @classmethod
    def _exam(cls, title, category, subject):
        now = timezone.now()
        return Exam.objects.create(
            title=title,
            author=cls.center,
            organization=cls.org,
            subject=subject,
            exam_type="written",
            exam_type_extended=category,
            is_active=True,
            is_public=False,
            max_attempts_per_user=1,
            total_duration_minutes=60,
            start_datetime=now - timedelta(hours=1),
            end_datetime=now + timedelta(hours=3),
        )

    # ── köməkçilər ──────────────────────────────────────────────────────────
    def section(self, user=None, **params):
        request = RequestFactory().get("/", params)
        request.user = user or self.center
        request.user.set_active_organization_context(self.org)
        section = {}
        with bypass_rls():
            build_exam_chance_section(
                request,
                section,
                active_organization=self.org,
                allowed_sections={"exam-chance"},
                active_section="exam-chance",
            )
        return section

    def journal(self, **params):
        return self.section(chance_period=str(self.past.pk), chance_group=str(self.group1.pk), **params)

    def names(self, section):
        return {row["student"].username for row in section["rows"]}

    def field(self, section, name):
        return next(field for field in section["filter_fields"] if field["name"] == name)

    def grant(self, *students, ajax=True, user=None, **data):
        payload = {
            "offering": str(self.offering.pk),
            "exam_id": str(self.final.pk),
            "student_ids": [str(s.pk) for s in students],
            **data,
        }
        headers = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"} if ajax else {}
        return self.client_for(user or self.center).post(reverse("accounts:exam_chance"), payload, **headers)

    # ── süzgəclər ───────────────────────────────────────────────────────────
    def test_year_and_semester_come_automatically(self):
        section = self.section()
        self.assertIsNotNone(section["period"])
        self.assertEqual(self.field(section, "chance_period")["value"], str(section["period"].pk))
        self.assertTrue(self.field(section, "chance_year")["value"])

    def test_group_and_subject_select_the_journal(self):
        section = self.journal()
        self.assertEqual(section["offering"], self.offering)
        self.assertEqual(self.names(section), {"rt_student", "rt_other"})
        self.assertIn("Proqramlaşdırma", self.field(section, "chance_offering")["options"][0]["label"])

    def test_status_filter_and_results(self):
        self.fail_exam()
        section = self.journal(chance_assessment="final", chance_status="failed")
        self.assertEqual(self.names(section), {"rt_student"})
        self.assertEqual(section["rows"][0]["result_tone"], "danger")
        self.assertEqual(self.names(self.journal(chance_assessment="final", chance_status="retake")), {"rt_student"})
        self.assertEqual(self.names(self.journal(chance_assessment="final", chance_status="granted")), set())

    def test_retake_reason_is_final_only(self):
        final = self.journal(chance_assessment="final")["dialog_config"]
        self.assertEqual(final["reasons"][0]["value"], "retake_25")
        self.assertEqual(final["reasons"][-1]["value"], "other")
        self.assertEqual([exam["id"] for exam in final["exams"]], [self.final.pk])

    def test_search_filters_rows_and_links_other_groups(self):
        section = self.journal(chance_student_q="rt_other")
        self.assertEqual(self.names(section), {"rt_other"})
        self.assertEqual(section["elsewhere"], [])
        section = self.journal(chance_student_q="rt_far")
        self.assertEqual(section["rows"], [])
        self.assertIn(f"chance_group={self.group_b.pk}", section["elsewhere"][0]["url"])
        self.assertIn(f"chance_student={self.far.pk}", section["elsewhere"][0]["url"])

    # ── ön-doldurma ─────────────────────────────────────────────────────────
    def test_prefill_from_results_page_finds_group(self):
        section = self.section(chance_exam=str(self.final.pk), chance_student=str(self.student.pk))
        self.assertEqual((section["offering"], section["assessment"]), (self.offering, "final"))
        self.assertEqual(section["dialog_config"]["exam_id"], str(self.final.pk))
        self.assertEqual({r["student"].pk for r in section["rows"] if r["selected"]}, {self.student.pk})
        self.assertIn("chance_student_q=GX", formal_retake_url(self.final, group_name="GX"))
        section = self.section(chance_exam=str(self.final.pk), chance_student_q="GX")
        self.assertEqual(self.names(section), {"rt_far"})
        self.assertEqual(self.field(section, "chance_student_q")["value"], "")

    def test_user_choice_beats_prefill(self):
        section = self.section(
            chance_period=str(self.past.pk),
            chance_group=str(self.group_b.pk),
            chance_exam=str(self.final.pk),
            chance_student=str(self.student.pk),
        )
        self.assertEqual(self.names(section), {"rt_far"})

    # ── toplu şans ──────────────────────────────────────────────────────────
    def test_retake_for_two_students_without_application(self):
        self.fail_exam()
        self.fail_exam(self.other_enrollment)
        response = self.grant(self.student, self.other, reason="retake_25", note="Dekanlığın qərarı")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["ok"])
        with bypass_rls():
            self.assertEqual(ExamChanceGrant.objects.filter(reason="retake_25", note="Dekanlığın qərarı").count(), 2)
            self.assertEqual(RetakeApplication.objects.count(), 2)
        self.assertEqual(StudentExamAttemptGrant.objects.filter(exam=self.final).count(), 2)
        rows = self.journal(chance_assessment="final", chance_status="granted")["rows"]
        self.assertEqual({row["retake_exams"] for row in rows}, {str(self.final.pk)})

    # ── yalnız icazə: imtahan sonra yaradılacaq ─────────────────────────────
    def test_permission_only_for_two_students(self):
        self.fail_exam()
        self.fail_exam(self.other_enrollment)
        config = self.journal(chance_assessment="final")["dialog_config"]
        self.assertEqual(config["later_exam"]["id"], "later")
        response = self.grant(self.student, self.other, reason="retake_25", note="Dekanlığın qərarı", exam_id="later")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIn("25%", response.json()["message"])
        with bypass_rls():
            self.assertEqual(set(RetakeApplication.objects.values_list("status", flat=True)), {"admitted"})
            self.assertEqual(set(ExamChanceGrant.objects.values_list("exam_id", flat=True)), {0})
        self.assertFalse(StudentExamAttemptGrant.objects.exists())
        rows = self.journal(chance_assessment="final")["rows"]
        self.assertTrue(all(row["retake_permitted"] for row in rows if row["student"].pk != self.staff.pk))
        self.assertEqual({row["retake_exams"] for row in rows}, {""})

    def test_retake_needs_a_written_reason_and_audit_keeps_it(self):
        """Sahib 2026-12-24: səbəb məcburi, sənəd könüllü — ikisi də audit jurnalında."""
        from apps.audit.models import AuditLog

        self.fail_exam()
        refused = self.grant(self.student, reason="retake_25", exam_id="later", note="qısa")
        self.assertEqual(refused.status_code, 400)
        with bypass_rls():
            self.assertFalse(ExamChanceGrant.objects.exists() or RetakeApplication.objects.exists())
        granted = self.grant(self.student, reason="retake_25", exam_id="later", note="Rektorluğun qərarı")
        self.assertEqual(granted.status_code, 200, granted.content)
        with bypass_rls():
            entry = AuditLog.objects.get(resource_type="exam_chance_grant")
            self.assertEqual((entry.user, entry.new_values["note"]), (self.center, "Rektorluğun qərarı"))
            self.assertEqual((entry.new_values["student_id"], entry.new_values["document"]), (self.student.pk, ""))

    def test_second_permission_is_refused_but_exam_can_follow(self):
        self.fail_exam()
        self.grant(self.student, reason="retake_25", note="Dekanlığın qərarı", exam_id="later")
        # 60 saniyəlik təkrar pəncərəsindən kənar
        with mock.patch("apps.registrar.retake_chance.REPLAY_WINDOW_SECONDS", -5):
            again = self.grant(self.student, reason="retake_25", note="Dekanlığın qərarı", exam_id="later")
        self.assertEqual(again.status_code, 400)
        self.assertIn("artıq var", again.json()["error"])
        self.assertEqual(self.grant(self.student, reason="retake_25", note="Dekanlığın qərarı").status_code, 200)
        with bypass_rls():
            self.assertEqual(RetakeApplication.objects.get().status, "exam_granted")

    def test_permission_needs_retake_reason(self):
        self.fail_exam()
        response = self.grant(self.student, reason="technical", exam_id="later", note="uzun izah mətni burada")
        self.assertEqual(response.status_code, 400)
        self.assertIsNone(self.section_config_later("midterm"))

    def section_config_later(self, assessment):
        from apps.accounts.views.profile._sections.exam_chance_roster import _config

        with bypass_rls():
            return _config({"selected_exam_id": ""}, self.offering, assessment)["later_exam"]

    def test_replay_does_not_hide_another_subject(self):
        """İki fənn üzrə bir dəqiqədə verilən icazə (imtahan id-si 0) bir-birini «təkrar» saymır."""
        from apps.registrar.public import retake_chance

        self.fail_exam()
        self.grant(self.student, reason="retake_25", note="Dekanlığın qərarı", exam_id="later")
        with bypass_rls():
            same = retake_chance.permission_exam(self.offering)
            args = {"organization": self.org, "students": [self.student], "reason": "retake_25"}
            self.assertTrue(retake_chance.recent_duplicates(exam=same, **args))
            other = {**same, "subject_id": self.foreign_subject.pk}
            self.assertFalse(retake_chance.recent_duplicates(exam=other, **args))

    def test_recent_row_without_exam_opens_its_own_subject(self):
        self.fail_exam()
        self.grant(self.student, reason="retake_25", note="Dekanlığın qərarı", exam_id="later")
        url = self.section()["recent_grants"][0].prefill_url
        params = dict(parse_qsl(urlsplit(url).query))
        params.pop("section")
        section = self.section(**params)
        self.assertEqual(section["offering"].pk, self.offering.pk)
        # Fənn məlum deyilsə təsadüfi jurnal açılmır.
        self.assertEqual(resolve_prefill(self.org, {"student": str(self.student.pk)}), {})

    def test_closed_application_no_longer_blocks_the_exam(self):
        self.fail_exam()
        self.grant(self.student, reason="retake_25", note="Dekanlığın qərarı")
        with bypass_rls():
            RetakeApplication.objects.update(status="rejected")
        row = next(r for r in self.journal(chance_assessment="final")["rows"] if r["student"].pk == self.student.pk)
        self.assertEqual(row["retake_exams"], "")

    def test_graduates_are_computed_in_bulk(self):
        from apps.registrar.models import StudentAcademicRecord

        self.fail_exam()
        self.fail_exam(self.other_enrollment)
        StudentAcademicRecord.objects.filter(organization=self.org).update(status="graduated")
        with mock.patch("apps.registrar.retake_chance.document_block") as slow:
            rows = self.journal(chance_assessment="final")["rows"]
        slow.assert_not_called()
        self.assertTrue(rows)

    def test_one_blocked_student_stops_the_whole_call(self):
        self.fail_exam()
        response = self.grant(self.student, self.other, reason="retake_25", note="Dekanlığın qərarı")
        self.assertEqual(response.status_code, 400)
        self.assertTrue(response.json()["error"])
        self.assertFalse(StudentExamAttemptGrant.objects.exists())

    def test_other_reason_needs_text(self):
        self.assertEqual(self.grant(self.student, reason="other", note="qısa").status_code, 400)
        response = self.grant(
            self.student, self.other, reason="other", note="Dekanlığın qərarı ilə", extra_attempts="2"
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            set(StudentExamAttemptGrant.objects.values_list("student_id", "extra_attempts")),
            {(self.student.pk, 2), (self.other.pk, 2)},
        )

    def test_wrong_exam_and_foreign_student_are_rejected(self):
        note = "Kompüter imtahan zamanı söndü"
        wrong = self.grant(self.student, reason="technical", note=note, exam_id=str(self.foreign_exam.pk))
        self.assertEqual(wrong.status_code, 400)
        self.assertEqual(self.grant(self.far, reason="technical", note=note).status_code, 400)
        self.assertEqual(
            self.grant(
                self.student, reason="retake_25", note="Dekanlığın qərarı", exam_id=str(self.midterm.pk)
            ).status_code,
            400,
        )
        self.assertFalse(ExamChanceGrant.objects.exists())

    def test_staff_sees_list_without_checkboxes(self):
        url = f"{reverse('accounts:profile')}?section=exam-chance&chance_period={self.past.pk}&chance_group={self.group1.pk}"
        page = self.client_for(self.staff).get(url).content.decode()
        self.assertIn("rt_student", page)
        self.assertNotIn("data-exch-student", page)
        self.assertNotIn("exchDialog", page)
        self.assertEqual(self.grant(self.student, user=self.staff, reason="technical").status_code, 403)
        page = self.client_for(self.center).get(url).content.decode()
        self.assertIn("data-exch-all", page)
        self.assertIn('id="exchDialog"', page)

    def test_query_count_does_not_grow_with_students(self):
        from django.db import connection
        from django.test.utils import CaptureQueriesContext

        def count():
            with CaptureQueriesContext(connection) as ctx:
                self.journal(chance_assessment="final")
            return len(ctx.captured_queries)

        self.fail_exam()
        count()
        before = count()
        for index in range(4):
            student = self._student(f"rt_more{index}", self.group1)
            self.fail_exam(student.enrollments.get(offering=self.offering))
        self.assertLessEqual(count(), before + 2)


@override_settings(UNIVERSITY_MODE=True)
class ExamChanceMidtermTest(MidtermPeriodFixture, TestCase):
    """Midterm olan semestr (2026/2027): növ seçimi, 25% yalnız final, midterm üzrə şans."""

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("exm")
            now = timezone.now()
            cls.exam = Exam.objects.create(
                title="CS201 midterm",
                author=cls.center,
                organization=cls.org,
                subject=cls.offering.subject,
                exam_type="written",
                exam_type_extended="midterm",
                is_active=True,
                is_public=False,
                max_attempts_per_user=1,
                total_duration_minutes=60,
                start_datetime=now - timedelta(hours=1),
                end_datetime=now + timedelta(hours=3),
            )

    section = ExamChanceRosterTest.section
    field = ExamChanceRosterTest.field

    def test_midterm_has_no_retake_reason(self):
        section = self.section(chance_group=str(self.group.pk), chance_assessment="midterm")
        self.assertEqual(
            {o["value"] for o in self.field(section, "chance_assessment")["options"]}, {"final", "midterm"}
        )
        self.assertEqual(section["assessment"], "midterm")
        self.assertNotIn("retake_25", [reason["value"] for reason in section["dialog_config"]["reasons"]])
        self.assertEqual([exam["id"] for exam in section["dialog_config"]["exams"]], [self.exam.pk])
        self.assertEqual({row["result_label"] for row in section["rows"]}, {""})

    def test_midterm_exam_prefill_opens_midterm(self):
        student = self.enrollments[0].student
        section = self.section(chance_exam=str(self.exam.pk), chance_student=str(student.pk))
        self.assertEqual((section["offering"], section["assessment"]), (self.offering, "midterm"))

    def test_midterm_chance_for_both_students(self):
        client = Client()
        client.force_login(self.center)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = client.post(
            reverse("accounts:exam_chance"),
            {
                "offering": str(self.offering.pk),
                "exam_id": str(self.exam.pk),
                "student_ids": [str(e.student_id) for e in self.enrollments],
                "reason": "other",
                "note": "Zalda işıq kəsilmişdi",
            },
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )
        self.assertEqual(response.status_code, 200, response.content)
        with bypass_rls():
            self.assertEqual(ExamChanceGrant.objects.filter(exam_category="midterm").count(), 2)
        page = client.get(
            f"{reverse('accounts:profile')}?section=exam-chance&chance_group={self.group.pk}&chance_assessment=midterm"
        ).content.decode()
        self.assertIn("Midterm nəticələri", page)
        self.assertIn(f'value="{self.enrollments[0].student_id}" data-exch-student', page)
