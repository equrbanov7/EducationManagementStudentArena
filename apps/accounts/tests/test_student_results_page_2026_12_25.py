"""«Akademik qeydlər» → tələbə səhifəsi, Excel, fənn süzgəci və «Düzəlt» (sahib 2026-12-25)."""

from __future__ import annotations

import base64
import tempfile
from io import BytesIO
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.accounts import academic_records as records_overview
from apps.accounts import academic_records_cache, academic_records_refresh
from apps.accounts.services import student_results_export
from apps.audit.models import AuditLog
from apps.notifications.models import InAppNotification
from apps.organizations.models import AcademicPeriod, Membership
from apps.organizations.scoping import ORG_WIDE_SCOPE
from apps.registrar.finals import compute_final_result
from apps.registrar.models import (
    AssessmentComponent,
    ComponentKind,
    ComponentScore,
    Enrollment,
    ExamScoreEntry,
    FinalGrade,
    LegacyGradeFact,
    RecordsCorrectionEntry,
    ResitRecord,
    Subject,
)
from apps.registrar.tests.test_analytics_fast_path import _freeze
from core.media_policies import ACCESS_CHECKERS
from core.rls import bypass_rls

from .test_academic_records import User, _RecordsBase

WARNING = "İmtahan Mərkəzi ilə dəqiqləşdirilsin"
REASON = "İmtahan vərəqində 32-dir"
ON = override_settings(EXAM_RECORDS_CORRECTION_ENABLED=True)


def user_can_open(user, path) -> bool:
    return ACCESS_CHECKERS[path.split("/")[0] + "/"](user, path)


class _PageBase(_RecordsBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.rim = cls._staff("srp_rim", "ikt_rehber")
            cls.vice = cls._staff("srp_vice", "vice_rector")
            cls.rector = cls._staff("srp_rector", "rector")
        cls.student = cls.students_a[1]
        with bypass_rls():
            cls.enrollment = cls.student.enrollments.get()

    @classmethod
    def _staff(cls, username, role):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw")
        Membership.objects.create(
            user=user,
            organization=cls.org,
            role=cls.org.roles.get(name=role),
            is_primary=True,
            is_active=True,
        )
        return user

    def _client(self, user):
        client = self.client_class()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _legacy(self):
        with bypass_rls():
            return LegacyGradeFact.objects.create(
                organization=self.org,
                enrollment=self.enrollment,
                source_system="myedu_mariadb",
                source_table="yekun",
                source_pk=99001,
                source_snapshot_sha256="a" * 64,
                source_row_hash="b" * 64,
                materialization_digest="c" * 64,
                transform_version="rehearsal-v1",
                evidence_kind="summary",
                score_code="yekun",
                mapping_status="linked",
                source_enrollment_ref="srp:1",
                exam_score_text="45",
                final_score_text="85",
            )

    def _page(self, user, student=None):
        return self._client(user).get(reverse("accounts:records_student_page", args=[(student or self.student).pk]))

    def _exam_score(self):
        with bypass_rls():
            return FinalGrade.objects.get(enrollment=self.enrollment).exam_score

    def _correct(self, user, **extra):
        data = {
            "enrollment": str(self.enrollment.pk),
            "cell": "exam",
            "orig": "45",
            "score": "32",
            "reason": REASON,
            **extra,
        }
        with self.captureOnCommitCallbacks(execute=True):
            return self._client(user).post(reverse("accounts:records_student_correct", args=[self.student.pk]), data)


class StudentPageTests(_PageBase):
    def test_page_shows_semester_results(self):
        response = self._page(self.dean)
        self.assertContains(response, "2024/2025")
        self.assertContains(response, "Fənn")
        self.assertContains(response, "45")
        self.assertNotContains(response, self.student.username + "@")

    def test_scope_and_anonymous(self):
        self.assertEqual(self._page(self.dean, self.students_b[0]).status_code, 404)
        self.assertEqual(self._page(self.teacher).status_code, 404)
        url = reverse("accounts:records_student_page", args=[self.student.pk])
        self.assertEqual(self.client_class().get(url).status_code, 302)

    def test_exam_attempts_load_separately_within_scope(self):
        """Cəhdlər səhifəni gözlətmir: ayrıca ünvandan gəlir, əhatə eynidir (2026-12-25)."""
        url = reverse("accounts:records_student_history", args=[self.student.pk])
        with mock.patch("apps.appeals.public.student_exam_history") as history:
            self.assertContains(self._page(self.dean), f'data-url="{url}"')
            history.assert_not_called()
            history.return_value = [{"subject": "Anatomiya", "number": 1, "percent": 66.7, "appeals": []}]
            self.assertContains(self._client(self.dean).get(url), "Anatomiya")
            history.return_value = []
            self.assertNotContains(self._client(self.dean).get(url), "<details")
        self.assertEqual(self._client(self.teacher).get(url).status_code, 404)
        foreign = reverse("accounts:records_student_history", args=[self.students_b[0].pk])
        self.assertEqual(self._client(self.dean).get(foreign).status_code, 404)

    def test_button_follows_the_switch_and_the_role(self):
        self.assertNotContains(self._page(self.rim), "js-srp-correct")
        with ON:
            self.assertContains(self._page(self.rim), "js-srp-correct")
            self.assertNotContains(self._page(self.dean), "js-srp-correct")
            self.assertNotContains(self._page(self.rector), "js-srp-correct")

    def test_list_links_to_the_new_tab_page(self):
        html = (
            self._client(self.dean).get(reverse("accounts:profile"), {"section": "academic-records"}).content.decode()
        )
        self.assertIn("data-page-url", html)
        self.assertNotIn("acrStudentDrawer", html)


class CorrectionTests(_PageBase):
    def test_switch_off_refuses_everyone(self):
        self.assertEqual(self._correct(self.rim).status_code, 403)
        self.assertEqual(self._exam_score(), 45)

    @ON
    def test_only_rim_head_may_correct(self):
        for user in (self.dean, self.rector, self.exam_center):
            self.assertEqual(self._correct(user).status_code, 403, user.username)
        self.assertEqual(self._exam_score(), 45)

    @ON
    def test_reason_is_mandatory(self):
        response = self._correct(self.rim, reason="  ")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self._exam_score(), 45)

    @ON
    def test_stale_old_value_and_out_of_range(self):
        self.assertEqual(self._correct(self.rim, orig="40").status_code, 400)
        self.assertEqual(self._correct(self.rim, score="51").status_code, 400)
        self.assertEqual(self._correct(self.rim, cell="retake", orig="").status_code, 400)
        self.assertEqual(self._exam_score(), 45)

    @ON
    def test_foreign_enrollment_is_refused(self):
        with bypass_rls():
            other = self.students_a[2].enrollments.get()
        self.assertEqual(self._correct(self.rim, enrollment=str(other.pk)).status_code, 404)

    @ON
    def test_correction_writes_audit_notifies_and_clears_warning(self):
        self._legacy()
        self.assertContains(self._page(self.rim), WARNING)
        response = self._correct(self.rim)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self._exam_score(), 32)
        self.assertNotContains(self._page(self.rim), WARNING)
        with bypass_rls():
            entry = ExamScoreEntry.objects.filter(enrollment=self.enrollment).latest("created_at")
            self.assertIn(REASON, entry.note)
            self.assertTrue(AuditLog.objects.filter(user=self.rim, reason__contains="45 → 32").exists())
            notes = InAppNotification.objects.filter(metadata__event="academic_record_score_corrected")
            got = set(notes.values_list("recipient__username", flat=True))
            texts = list(notes.values_list("message", flat=True))
        self.assertEqual(got, {self.student.username, "srp_rim", "srp_vice", "srp_rector"})
        for text in texts:
            self.assertIn("45 → 32", text)
            self.assertIn(REASON, text)

    @ON
    def test_imported_retake_without_application(self):
        with bypass_rls():
            ResitRecord.objects.create(
                organization=self.org, enrollment=self.enrollment, reason="total", status="completed", resit_score=8
            )
        self.assertContains(self._page(self.rim), 'data-retake="8"')
        self.assertEqual(self._correct(self.rim, cell="retake", orig="9", score="18").status_code, 400)
        self.assertEqual(self._correct(self.rim, cell="retake", orig="8", score="51").status_code, 400)
        response = self._correct(self.rim, cell="retake", orig="8", score="18")
        self.assertEqual(response.status_code, 200, response.content)
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, 18)
            self.assertTrue(
                InAppNotification.objects.filter(recipient=self.student, message__contains="8 → 18").exists()
            )
        self.assertEqual(self._exam_score(), 45)

    def _import_semester(self, *, archive=20, interim=8):
        """Köçürülmüş semestr: giriş balı = arxiv komponenti + kollokvium."""
        offering = self.enrollment.offering
        with bypass_rls():
            _freeze(self.org, offering)
            for kind, name, ceiling, score in (
                (ComponentKind.GENERIC, "Arxiv", 50, archive),
                (ComponentKind.KOLLOKVIUM, "Kollokvium 1", 10, interim),
            ):
                component = AssessmentComponent.objects.create(
                    organization=self.org, offering=offering, name=name, kind=kind, max_score=ceiling
                )
                ComponentScore.objects.create(
                    organization=self.org, component=component, enrollment=self.enrollment, score=score
                )

    @ON
    def test_entry_score_of_imported_semester(self):
        self._import_semester()
        self.assertContains(self._page(self.rim), 'data-entry="28" data-entry-open="1"')
        for score in ("51", "7", "12.5", "-1"):
            response = self._correct(self.rim, cell="entry", orig="28", score=score)
            self.assertEqual(response.status_code, 400, score)
        self.assertEqual(self._correct(self.rim, cell="entry", orig="27", score="33").status_code, 400)
        self.assertEqual(self._correct(self.rim, cell="entry", orig="28", score="33", reason="").status_code, 400)
        response = self._correct(self.rim, cell="entry", orig="28", score="33")
        self.assertEqual(response.status_code, 200, response.content)
        with bypass_rls():
            result = compute_final_result(enrollment=Enrollment.objects.get(pk=self.enrollment.pk))
            scores = dict(
                ComponentScore.objects.filter(enrollment=self.enrollment).values_list("component__name", "score")
            )
            self.assertTrue(
                InAppNotification.objects.filter(recipient=self.student, message__contains="28 → 33").exists()
            )
        self.assertEqual((result["entry_score"], result["exam_score"], result["total"]), (33, 45, 78))
        self.assertEqual(scores, {"Arxiv": 25, "Kollokvium 1": 8})

    @ON
    def test_entry_score_from_journal_is_closed(self):
        self.assertContains(self._page(self.rim), 'data-entry-open="0"')
        entry = self._correct(self.rim, cell="entry", orig="0", score="33")
        self.assertEqual(entry.status_code, 400)

    @ON
    def test_document_is_optional_and_kept(self):
        with bypass_rls():
            ResitRecord.objects.create(
                organization=self.org, enrollment=self.enrollment, reason="total", status="completed", resit_score=8
            )
        png = base64.b64decode(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
        )
        fake = SimpleUploadedFile("vereq.pdf", b"<html>x</html>", content_type="application/pdf")
        self.assertEqual(self._correct(self.rim, document=fake).status_code, 400)
        self.assertEqual(self._exam_score(), 45)
        with tempfile.TemporaryDirectory() as folder, override_settings(MEDIA_ROOT=folder):
            for data in ({}, {"cell": "retake", "orig": "8", "score": "18"}):
                document = SimpleUploadedFile("vereq.png", png, content_type="image/png")
                response = self._correct(self.rim, document=document, **data)
                self.assertEqual(response.status_code, 200, response.content)
            with bypass_rls():
                kept = {row.cell: row for row in RecordsCorrectionEntry.objects.filter(enrollment=self.enrollment)}
            self.assertTrue(kept["exam"].document.name.startswith("exam_score_entries/"))
            self.assertTrue(kept["retake"].document.name.startswith("records_corrections/"))
            self.assertContains(self._page(self.rim), kept["retake"].document.name)
            for row in kept.values():
                with bypass_rls():
                    self.assertTrue(user_can_open(self.student, row.document.name))
                    self.assertTrue(user_can_open(self.rim, row.document.name))
                    self.assertFalse(user_can_open(self.students_b[0], row.document.name))

    @ON
    def test_past_period_exam_score(self):
        with bypass_rls():
            AcademicPeriod.objects.filter(pk=self.period.pk).update(is_current=False)
            AcademicPeriod.objects.create(
                organization=self.org,
                name="2026/2027 Payız",
                period_type=self.period.period_type,
                academic_year="2026/2027",
                start_date="2026-09-15",
                end_date="2027-01-31",
                is_current=True,
            )
        response = self._correct(self.rim)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self._exam_score(), 32)

    @ON
    def test_same_score_only_clears_warning(self):
        self._legacy()
        response = self._correct(self.rim, score="45")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertFalse(response.json()["changed"])
        self.assertNotContains(self._page(self.rim), WARNING)
        with bypass_rls():
            self.assertFalse(
                InAppNotification.objects.filter(metadata__event="academic_record_score_corrected").exists()
            )

    @ON
    def test_same_score_without_warning_is_refused(self):
        self.assertEqual(self._correct(self.rim, score="45").status_code, 400)


class DownloadTests(_PageBase):
    def _rows(self, response):
        from openpyxl import load_workbook

        self.assertEqual(response.status_code, 200, response.content[:300])
        return list(load_workbook(BytesIO(response.content)).active.values)

    def test_student_file(self):
        response = self._client(self.dean).get(reverse("accounts:records_student_download", args=[self.student.pk]))
        rows = self._rows(response)
        self.assertEqual(len(rows), 2)
        self.assertIn(45, rows[1])
        with bypass_rls():
            self.assertTrue(AuditLog.objects.filter(user=self.dean, action="export").exists())

    def test_list_file_by_group_and_subject(self):
        client = self._client(self.dean)
        url = reverse("accounts:records_download")
        rows = self._rows(client.get(url, {"group": str(self.group_a.pk)}))
        self.assertEqual(len(rows), 4)
        self.assertEqual(rows[0], tuple(header for _key, header, _width in student_results_export.columns()))
        self.assertEqual(len(self._rows(client.get(url, {"subject": str(self.subject.pk)}))), 4)
        with bypass_rls():
            empty = Subject.objects.create(organization=self.org, code="REC999", name="Boş", ects=3)
        self.assertEqual(client.get(url, {"subject": str(empty.pk)}).status_code, 400)

    def test_list_file_matches_the_student_file(self):
        client = self._client(self.dean)
        single = self._rows(client.get(reverse("accounts:records_student_download", args=[self.student.pk])))[1]
        many = self._rows(client.get(reverse("accounts:records_download"), {"student": str(self.student.pk)}))[1]
        self.assertEqual(single, many)

    def test_filter_is_required_and_scope_kept(self):
        client = self._client(self.dean)
        url = reverse("accounts:records_download")
        self.assertEqual(client.get(url).status_code, 400)
        self.assertEqual(client.get(url, {"group": str(self.group_b.pk)}).status_code, 400)
        self.assertEqual(self._client(self.teacher).get(url, {"group": str(self.group_a.pk)}).status_code, 403)

    def test_too_many_rows(self):
        with mock.patch.object(student_results_export, "MAX_ROWS", 1):
            response = self._client(self.dean).get(
                reverse("accounts:records_download"), {"group": str(self.group_a.pk)}
            )
        self.assertEqual(response.status_code, 400)

    def test_subject_picker(self):
        response = self._client(self.dean).get(reverse("accounts:records_subject_search"), {"q": "REC"})
        self.assertEqual([row["id"] for row in response.json()["results"]], [str(self.subject.pk)])


class SpeedTests(_PageBase):
    def test_page_queries_do_not_grow_with_students(self):
        def count(limit):
            with bypass_rls(), CaptureQueriesContext(connection) as ctx:
                records_overview.build_records_page(
                    organization=self.org, scope=ORG_WIDE_SCOPE, filters={}, offset=0, limit=limit
                )
            return len(ctx)

        count(1)
        self.assertEqual(count(1), count(5))

    @override_settings(
        CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "srp"}}
    )
    def test_stale_summary_is_served_while_refreshing(self):
        filters = {}
        with bypass_rls():
            fresh = academic_records_refresh.summary_for(organization=self.org, scope=ORG_WIDE_SCOPE, filters=filters)
            self.assertNotIn("refreshing", fresh)
            with (
                mock.patch.object(academic_records_cache, "get_summary", return_value=None),
                mock.patch.object(academic_records_refresh.refresh_records_summary_task, "delay") as delay,
            ):
                stale = academic_records_refresh.summary_for(
                    organization=self.org, scope=ORG_WIDE_SCOPE, filters=filters
                )
        self.assertTrue(stale["refreshing"])
        self.assertEqual(stale["summary"], fresh["summary"])
        self.assertTrue(delay.called)
