"""Apellyasiya qərarı jurnala / tələbəyə yalnız 5 dəqiqəlik pəncərədən SONRA çatır (sahib 2026-12-19, QA F/B2).

Əvvəl qərar anında jurnal yazılırdı və tələbə «Apellyasiyanıza baxıldı» bildirişini alırdı; qəbul→rədd→qəbul
jurnalda 11→10→11 kimi görünürdü. İndi pəncərədə heç nə tələbəyə görünmür, pəncərə bağlananda yekun qərarla
BİR jurnal yazısı və BİR bildiriş gedir (countdown task + beat sweep, idempotent).
"""

from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.db.models import F
from django.test import SimpleTestCase
from django.utils import timezone

from apps.appeals import tasks
from apps.appeals.constants import APPEAL_TYPE_WRONG_ANSWER_KEY
from apps.appeals.models import Appeal, AppealItem
from apps.appeals.services import accept_appeal_item, delivery, reject_appeal_item
from apps.notifications.models import InAppNotification
from apps.registrar.models import ExamScoreEntry, ExamScoreEntryKind
from core.helpers import REVIEW_EDIT_LOCK_WINDOW
from core.rls import bypass_rls

from .test_journal_bridge import _AppealJournalSetup

RESOLVED_TITLE = "Apellyasiyanıza baxıldı"


def _after_window():
    return timezone.now() + REVIEW_EDIT_LOCK_WINDOW + timedelta(seconds=1)


class DelayedDeliveryTests(_AppealJournalSetup):
    def _accept(self, item, text="Açar səhv idi"):
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            accept_appeal_item(item, reviewer=self.teacher, response_text=text)

    def _reject(self, item, text="Səhv qərar idi"):
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            reject_appeal_item(item, reviewer=self.teacher, response_text=text)

    def _deliver(self, appeal_id, now=None):
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            return delivery.deliver_appeal_result(appeal_id, now=now or _after_window())

    def _resolved_notifications(self):
        with bypass_rls():
            return InAppNotification.objects.filter(recipient=self.student, title=RESOLVED_TITLE).count()

    def _student_notifications(self):
        with bypass_rls():
            return InAppNotification.objects.filter(recipient=self.student).count()

    def _appeal_ledger_rows(self):
        with bypass_rls():
            return list(ExamScoreEntry.objects.filter(enrollment=self.enrollment, kind=ExamScoreEntryKind.APPEAL))

    def test_decision_inside_window_changes_nothing_student_visible(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        notifications_before = self._student_notifications()

        self._accept(item)

        self.assertEqual(self._final_grade().exam_score, Decimal("25"), "Jurnal pəncərədə dəyişməməlidir.")
        self.assertEqual(self._student_notifications(), notifications_before, "Tələbə pəncərədə bildiriş almamalıdır.")
        self.assertEqual(self._appeal_ledger_rows(), [])
        # Pəncərə hələ açıqdır — çatdırılma boş keçir.
        self.assertEqual(self._deliver(item.appeal_id, now=timezone.now()), delivery.IN_WINDOW)
        self.assertEqual(self._final_grade().exam_score, Decimal("25"))
        self.assertEqual(self._resolved_notifications(), 0)

    def test_after_window_one_journal_sync_and_one_notification(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)

        self.assertEqual(self._deliver(item.appeal_id), delivery.DELIVERED)

        final_grade = self._final_grade()
        self.assertEqual(final_grade.exam_score, Decimal("50"))
        self.assertEqual(final_grade.entered_by_id, self.teacher.id, "Jurnal aktoru qərarı verən reviewer olmalıdır.")
        self.assertEqual(len(self._appeal_ledger_rows()), 1)
        self.assertEqual(self._resolved_notifications(), 1)
        appeal = Appeal.objects.get(pk=item.appeal_id)
        item.refresh_from_db()
        self.assertEqual(appeal.result_delivered_at, item.resolved_at)
        self.assertIsNotNone(appeal.result_notified_at)

    def test_flip_flop_inside_window_delivers_final_state_only(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)
        self._reject(item)
        self._accept(item, text="Yenə qəbul")
        self.assertEqual(self._final_grade().exam_score, Decimal("25"), "Pəncərədə jurnal sıçramamalıdır.")

        self._deliver(item.appeal_id)

        self.assertEqual(self._final_grade().exam_score, Decimal("50"))
        rows = self._appeal_ledger_rows()
        self.assertEqual(len(rows), 1, "Flip-flop jurnal ledger-inə yalnız yekun dəyişikliyi yazmalıdır.")
        self.assertEqual((rows[0].old_score, rows[0].new_score), (Decimal("25"), Decimal("50")))
        self.assertEqual(self._resolved_notifications(), 1)

    def test_decision_reverted_to_original_changes_no_journal(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        notifications_before = self._student_notifications()
        self._accept(item)
        self._reject(item)

        self._deliver(item.appeal_id)

        self.assertEqual(self._final_grade().exam_score, Decimal("25"))
        self.assertEqual(self._appeal_ledger_rows(), [], "Bal dəyişməyib — jurnal yazısı olmamalıdır.")
        # Yalnız nəticə bildirişi (yekun: rədd) — «bal yazıldı» tipli ikinci bildiriş yox.
        self.assertEqual(self._student_notifications(), notifications_before + 1)
        self.assertEqual(self._resolved_notifications(), 1)
        self.assertEqual(Appeal.objects.get(pk=item.appeal_id).status, "rejected")

    def test_double_delivery_and_sweep_are_idempotent(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)
        later = _after_window()

        self.assertEqual(self._deliver(item.appeal_id, now=later), delivery.DELIVERED)
        self.assertEqual(self._deliver(item.appeal_id, now=later), delivery.NOTHING_DUE)
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(delivery.deliver_due_results(now=later + timedelta(minutes=1)), 0)

        self.assertEqual(len(self._appeal_ledger_rows()), 1)
        self.assertEqual(self._resolved_notifications(), 1)

    def test_sweep_delivers_when_countdown_task_was_lost(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        with bypass_rls(), self.captureOnCommitCallbacks(execute=False):  # on_commit (task) heç vaxt işləmir
            accept_appeal_item(item, reviewer=self.teacher, response_text="Açar səhv idi")

        with bypass_rls():
            self.assertEqual(delivery.due_appeal_ids(now=timezone.now()), [], "Pəncərədəki müraciət sweep-ə düşməz.")
            self.assertEqual(delivery.due_appeal_ids(now=_after_window()), [item.appeal_id])
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(delivery.deliver_due_results(now=_after_window()), 1)

        self.assertEqual(self._final_grade().exam_score, Decimal("50"))
        self.assertEqual(self._resolved_notifications(), 1)
        with bypass_rls():
            self.assertEqual(delivery.due_appeal_ids(now=_after_window()), [])

    def test_beat_task_delivers_overdue_results(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        self._accept(item)
        AppealItem.objects.filter(pk=item.pk).update(
            resolved_at=F("resolved_at") - REVIEW_EDIT_LOCK_WINDOW - timedelta(seconds=5)
        )

        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(tasks.deliver_due_appeal_results(), 1)
            self.assertEqual(tasks.deliver_due_appeal_results(), 0)

        self.assertEqual(self._final_grade().exam_score, Decimal("50"))
        self.assertEqual(self._resolved_notifications(), 1)

    def test_decision_queues_countdown_task_after_commit(self):
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        with mock.patch.object(tasks.deliver_appeal_result, "apply_async") as apply_async:
            self._accept(item)
        apply_async.assert_called_with(
            args=[item.appeal_id], countdown=int(REVIEW_EDIT_LOCK_WINDOW.total_seconds()) + 5
        )

    def test_partial_decision_syncs_journal_without_result_notification(self):
        attempt, question, answer = self._submitted_test_attempt()
        appeal = Appeal.objects.create(attempt=attempt, exam=attempt.exam, student=self.student, organization=self.org)
        first_question = attempt.exam.questions.get(order=1)
        decided = AppealItem.objects.create(
            appeal=appeal, question=question, answer=answer, appeal_type=APPEAL_TYPE_WRONG_ANSWER_KEY, comment="x" * 30
        )
        AppealItem.objects.create(
            appeal=appeal, question=first_question, appeal_type=APPEAL_TYPE_WRONG_ANSWER_KEY, comment="y" * 30
        )
        self._accept(decided)

        self._deliver(appeal.pk)

        self.assertEqual(self._final_grade().exam_score, Decimal("50"), "Bağlanmış qərar jurnala düşməlidir.")
        self.assertEqual(self._resolved_notifications(), 0, "Müraciət hələ nəticələnməyib — bildiriş yox.")
        self.assertIsNone(Appeal.objects.get(pk=appeal.pk).result_notified_at)

    def test_other_appeal_in_window_defers_the_shared_attempt_journal(self):
        attempt, question, answer = self._submitted_test_attempt()
        early = self._appeal_item(attempt, question, answer)
        self._accept(early)
        AppealItem.objects.filter(pk=early.pk).update(resolved_at=F("resolved_at") - timedelta(minutes=10))
        other = self._appeal_item(attempt, attempt.exam.questions.get(order=1), None)
        self._accept(other)  # eyni cəhd, pəncərə hələ açıqdır

        self.assertEqual(self._deliver(early.appeal_id, now=timezone.now()), delivery.DELIVERED)
        self.assertEqual(self._final_grade().exam_score, Decimal("25"), "Digər müraciətin pəncərəsi açıqdır.")
        self.assertEqual(self._resolved_notifications(), 1)

        self.assertEqual(self._deliver(other.appeal_id), delivery.DELIVERED)
        self.assertEqual(self._final_grade().exam_score, Decimal("50"))
        self.assertEqual(self._resolved_notifications(), 2)


class DeliveryBackfillMigrationTests(_AppealJournalSetup):
    def test_backfill_marks_old_decisions_delivered_and_final_appeals_notified(self):
        """Köhnə kod hər qərarı dərhal çatdırırdı — deploydan sonra sweep köhnə müraciətlərə bildiriş göndərməsin."""
        import importlib

        from django.db import connection

        migration = importlib.import_module("apps.appeals.migrations.0010_appeal_result_delivery")
        attempt, question, answer = self._submitted_test_attempt()
        item = self._appeal_item(attempt, question, answer)
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            accept_appeal_item(item, reviewer=self.teacher, response_text="Açar səhv idi")
        pending = self._appeal_item(attempt, attempt.exam.questions.get(order=1), None)
        Appeal.objects.filter(pk__in=[item.appeal_id, pending.appeal_id]).update(
            result_delivered_at=None, result_notified_at=None
        )

        with connection.schema_editor(atomic=False) as editor:
            migration._backfill(None, editor)

        item.refresh_from_db()
        decided = Appeal.objects.get(pk=item.appeal_id)
        self.assertEqual(decided.result_delivered_at, item.resolved_at)
        self.assertIsNotNone(decided.result_notified_at)
        untouched = Appeal.objects.get(pk=pending.appeal_id)
        self.assertIsNone(untouched.result_delivered_at)
        self.assertIsNone(untouched.result_notified_at)
        self.assertEqual(delivery.due_appeal_ids(now=_after_window()), [])


class DeliveryBeatScheduleTests(SimpleTestCase):
    def test_sweep_runs_every_minute_and_tasks_are_registered(self):
        # Test settings beat cədvəlini daşımır — prod/base cədvəli birbaşa yoxlanır.
        from celery import current_app

        from config.settings import base

        entry = base.CELERY_BEAT_SCHEDULE["appeals-deliver-due-results"]
        self.assertEqual(entry["task"], "appeals.deliver_due_appeal_results")
        self.assertLessEqual(float(entry["schedule"]), 60.0)
        self.assertIn("appeals.deliver_due_appeal_results", current_app.tasks)
        self.assertIn("appeals.deliver_appeal_result", current_app.tasks)

    def test_teacher_journal_hint_says_update_comes_after_the_window(self):
        from types import SimpleNamespace

        from apps.appeals.services.notify import _journal_hint

        final_exam = SimpleNamespace(exam_type_extended="final")
        self.assertIn("5 dəqiqəlik redaktə müddəti bitəndə", _journal_hint(final_exam, deferred=True))
        self.assertEqual(_journal_hint(final_exam), "Elektron jurnalda imtahan balı avtomatik yeniləndi.")
