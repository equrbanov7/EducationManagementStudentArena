"""Security audit 2026-12-12 (oversight) — REGRESSION tests for history/ledger gaps (were proof tests).

* ``ExamScoreEntry`` is append-only at DB level (migration ``registrar/0139``) for the restricted app role.
* Journal grade audit rows carry IP, user agent, request id and the actor's name.
"""

import datetime
from decimal import Decimal

from django.db import DatabaseError, connection, transaction
from django.test import RequestFactory, TestCase, override_settings

from apps.audit.models import AuditLog
from apps.registrar import exam_score_entry as service
from apps.registrar import gradebook
from apps.registrar.models import ExamScoreEntry, LessonKind
from apps.registrar.tests import test_exam_score_entry as _base
from core.rls import bypass_rls


@override_settings(MEDIA_ROOT=_base._MEDIA)
class OversightLedgerProofTest(TestCase):  # reuse the exam-score fixture setUp
    setUp = _base.ExamScoreEntryServiceTest.setUp
    _set_entry = _base.ExamScoreEntryServiceTest._set_entry

    def _as_app_role(self, sql, params):
        """Run SQL as the restricted app role (the sandbox/CI connection is a superuser, which the guard lets through)."""
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SELECT set_config('app.bypass_rls', 'on', true)")
                cursor.execute("SET LOCAL ROLE rls_app_role")
                cursor.execute(sql, params)
                return cursor.rowcount

    def test_exam_score_ledger_row_cannot_be_rewritten_or_deleted_at_db_level(self):
        """OVERSIGHT-03 / INFRA-02: the PG trigger refuses UPDATE / DELETE of a ledger row for the app role."""
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL trigger")
        with bypass_rls():
            self._set_entry(self.enrollment_a1, 40)
            entry = service.record_exam_score(enrollment=self.enrollment_a1, score="20", by_user=self.center)
        table = ExamScoreEntry._meta.db_table
        with self.assertRaises(DatabaseError):
            self._as_app_role(f"UPDATE {table} SET new_score = 45 WHERE id = %s", [entry.pk])
        with self.assertRaises(DatabaseError):
            self._as_app_role(f"DELETE FROM {table} WHERE id = %s", [entry.pk])
        # The FK SET_NULL path (user deleted) is still allowed.
        self.assertEqual(self._as_app_role(f"UPDATE {table} SET entered_by_id = NULL WHERE id = %s", [entry.pk]), 1)
        with bypass_rls():
            entry.refresh_from_db()
        self.assertEqual(entry.new_score, Decimal("20"))

    def test_journal_grade_audit_row_carries_ip_ua_request_id_and_actor(self):
        """OVERSIGHT-02/09: registrar.grade.mark audit rows keep IP / UA / request id and the actor's name."""
        request = RequestFactory().post("/x/", REMOTE_ADDR="203.0.113.9", HTTP_USER_AGENT="ua-proof")
        request.user = self.teacher
        request.request_id = "6f1c2c3e-1111-4222-8333-444455556666"
        with bypass_rls():
            seminar = gradebook.create_lesson(
                allow_past=True,
                offering=self.offering_a,
                date=datetime.date(2024, 10, 20),
                kind=LessonKind.SEMINAR,
            )
            gradebook.save_marks(
                enforce_day=False,
                offering=self.offering_a,
                entries=[
                    {"lesson_id": seminar.id, "enrollment_id": self.enrollment_a1.id, "status": "present", "score": 7}
                ],
                by_user=self.teacher,
                request=request,
            )
            row = (
                AuditLog.objects.filter(resource_type="registrar.grade.mark", resource_id=str(self.offering_a.pk))
                .order_by("-created_at")
                .first()
            )
            self.assertIsNotNone(row)
            self.assertEqual(str(row.ip_address), "203.0.113.9")
            self.assertEqual(row.user_agent, "ua-proof")
            self.assertEqual(str(row.request_id), "6f1c2c3e-1111-4222-8333-444455556666")
            self.assertTrue(row.new_values.get("actor"))
