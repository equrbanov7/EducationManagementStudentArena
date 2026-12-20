"""İmtahan balının daxil edilməsi — QA 2026-12-20: səssiz itki, korlanmış id, NUL simvolu, idxalın sənədi, yarış."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Barrier, BrokenBarrierError
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import close_old_connections, connection, transaction
from django.test import TestCase, TransactionTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

import pytest

from apps.accounts.tests.test_exam_score_stale_tab_2026_12_09 import StaleTabTests
from apps.registrar import exam_score_appeal
from apps.registrar import exam_score_entry as service
from apps.registrar import exam_score_sheets, exam_score_stale
from apps.registrar.models import ExamScoreEntry, FinalGrade
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

NUMBER_ERROR = "Bal rəqəm olmalıdır."
INTEGER_ERROR = "Bal tam ədəd olmalıdır."


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ExamScoreQaTests(MidtermPeriodFixture, TestCase):
    setUpTestData = classmethod(StaleTabTests.setUpTestData.__func__)
    setUp = StaleTabTests.setUp
    client_for = StaleTabTests.client_for
    post = StaleTabTests.post

    def exam(self, enrollment):
        with bypass_rls():
            return FinalGrade.objects.filter(enrollment=enrollment).values_list("exam_score", flat=True).first()

    # ── yanlış yazılmış bal səssiz itmir ─────────────────────────────────────
    def test_unreadable_score_is_refused_by_name_not_reported_as_unchanged(self):
        for value, error in (("4o", NUMBER_ERROR), ("12,5", NUMBER_ERROR), ("sNaN", INTEGER_ERROR)):
            with self.subTest(value=value):
                response = self.post(self.staff, {("score", self.x): (value, "")})
                self.assertContains(response, error)
                self.assertIsNone(self.exam(self.x))

    def test_fraction_next_to_the_saved_score_is_refused(self):
        self.post(self.staff, {("score", self.x): ("45", "")})
        response = self.post(self.staff, {("score", self.x): ("45.4", "45")})
        self.assertContains(response, INTEGER_ERROR)
        self.assertEqual(self.exam(self.x), Decimal("45"))

    def test_unreadable_appeal_is_refused(self):
        response = self.post(self.center, {("appeal", self.x): ("4o", "")})
        self.assertContains(response, NUMBER_ERROR)

    def test_signalling_nan_over_an_appeal_is_an_error_message(self):
        self.post(self.center, {("appeal", self.x): ("40", "")})
        for field in ("score", "appeal"):
            with self.subTest(field=field):
                response = self.post(self.center, {(field, self.x): ("sNaN", None)})
                self.assertContains(response, INTEGER_ERROR)
        self.assertEqual(self.exam(self.x), Decimal("40"))

    def test_decide_keeps_untouched_and_blank_cells_silent(self):
        decide = exam_score_stale.decide
        self.assertEqual(decide(orig="", submitted="", current="9"), "skip")
        self.assertEqual(decide(orig="12.5", submitted="12.5", current="9"), "skip")
        self.assertEqual(decide(orig="5", submitted="5.0", current="9"), "skip")
        self.assertEqual(decide(orig="", submitted="1e999999", current=None), "write")  # xətanı yazıcı verir

    # ── bir korlanmış id bütün siyahını dayandırmır ──────────────────────────
    def test_malformed_enrollment_id_does_not_block_valid_rows(self):
        extra = {"score__abc": "10", "orig__score__abc": ""}
        self.post(self.staff, {("score", self.x): ("30", "")}, **extra)
        self.assertEqual(self.exam(self.x), Decimal("30"))

    # ── NUL simvolu 500 vermir ───────────────────────────────────────────────
    def test_null_character_is_a_message_not_a_server_error(self):
        for field in ("note", "sheet_note", "protocol_number", "invigilator_name"):
            with self.subTest(field=field):
                response = self.post(self.staff, {("score", self.x): ("30", "")}, **{field: "a\x00b"})
                self.assertEqual(response.status_code, 200)
                self.assertIsNone(self.exam(self.x))

    def test_null_character_in_import_is_a_bad_request(self):
        self.assertEqual(self._import("30", sheet_note="a\x00b").status_code, 400)

    # ── fayl idxalı: sənəd forma ilə eyni qaydada könüllüdür ─────────────────
    def _import(self, score, **extra):
        upload = SimpleUploadedFile("ballar.csv", f"username,Bal\n{self.x.student.username},{score}\n".encode())
        return self.client_for(self.staff).post(
            reverse("accounts:exam_score_import_apply"),
            {"offering_id": str(self.offering.pk), "question_count": "0", "file": upload, **extra},
        )

    def test_import_change_needs_reason_and_note_but_not_a_scan(self):
        self.post(self.staff, {("score", self.x): ("40", "")})
        for missing in ({"note": "Vərəqdə səhv"}, {"reason": "technical"}):
            response = self._import("42", **missing)
            self.assertEqual((response.status_code, response.json()["error"]), (400, "justification_required"))
            self.assertNotIn("skan", response.json()["message"])
        response = self._import("42", reason="technical", note="Vərəqdə səhv")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.exam(self.x), Decimal("42"))

    @override_settings(EXAM_SCORE_CHANGE_DOCUMENT_REQUIRED=True)
    def test_import_change_needs_a_scan_when_the_setting_is_on(self):
        self.post(self.staff, {("score", self.x): ("40", "")})
        response = self._import("42", reason="technical", note="Vərəqdə səhv")
        self.assertEqual((response.status_code, response.json()["error"]), (400, "justification_required"))
        self.assertEqual(self.exam(self.x), Decimal("40"))


@pytest.mark.postgres
@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ParallelAppealTests(TransactionTestCase):
    """İki nəfər eyni tələbənin apellyasiyasını EYNİ anda yazır — sonrakı əvvəlkini xəbərsiz silmir."""

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL row locks required")
        with bypass_rls():
            MidtermPeriodFixture.build_fixture.__func__(type(self), "par")

    _member = classmethod(MidtermPeriodFixture._member.__func__)

    def test_second_writer_sees_the_first_appeal(self):
        enrollment = self.enrollments[0]
        barrier = Barrier(2)
        read = exam_score_appeal.latest_appeals

        def read_together(*args, **kwargs):
            result = read(*args, **kwargs)
            try:
                barrier.wait(timeout=2)  # hər ikisi köhnə vəziyyəti oxusun; kilid varsa ikinci bura çatmır
            except BrokenBarrierError:
                pass
            return result

        def write(job):
            user, score = job
            close_old_connections()
            try:
                with bypass_rls(), transaction.atomic():
                    sheet = exam_score_sheets.create_sheet(
                        offering=self.offering, by_user=user, question_maxes=[50], checked_on=timezone.localdate()
                    )
                    rows = exam_score_appeal.appeal_rows(
                        {
                            f"appeal__{enrollment.pk}": score,
                            f"orig__appeal__{enrollment.pk}": "",
                            f"appeal_teacher_name__{enrollment.pk}": "Aygün Məmmədova",
                        }
                    )
                    return service.save_roster_scores(offering=self.offering, rows=rows, by_user=user, sheet=sheet)
            finally:
                close_old_connections()

        with mock.patch.object(exam_score_appeal, "latest_appeals", read_together):
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(write, ((self.center, "47"), (self.staff, "20"))))
        self.assertEqual(sorted(result["written"] for result in results), [0, 1], results)
        refused = next(result for result in results if not result["written"])
        self.assertIn("səhifəni yeniləyin", refused["errors"][0][1])
        with bypass_rls():
            self.assertEqual(ExamScoreEntry.objects.filter(enrollment=enrollment, kind="appeal").count(), 1)
