"""«Bitir» cavabı itəndə brauzerin təkrarı rədd və sübut sətri yaratmasın (2026-12-24)."""

from apps.exams.models import ExamAttempt
from apps.exams.services import offline_late_flush as service

from .test_offline_late_flush import OTHER, _Base


class FinishRetryReplayTests(_Base):
    def _finish(self, **kwargs):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.post(**{"offline": False, "seq": 1, "base": 0, str(self.q1.id): "cavab", **kwargs})
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.assertTrue(response.json()["finished"])
        self.attempt.refresh_from_db()
        return response

    def _retry(self, **kwargs):
        return self.post(**{"seq": 2, "base": 0, "reason": "finish", str(self.q1.id): "cavab", **kwargs})

    def test_retry_of_an_accepted_finish_is_a_plain_success(self):
        self._finish()
        self.assertEqual(self.attempt.status, "submitted")
        data = self._retry().json()
        self.assertTrue(data["finished"])
        self.assertTrue(data["redirect_url"])
        self.assertNotIn("offline_refused", data)
        self.assertFalse(self.audit_rows(service.AUDIT_REFUSED).exists())
        self.attempt.refresh_from_db()
        self.assertEqual((self.attempt.status, self.attempt.autosave_revision), ("submitted", 1))
        self.assertEqual(self.text(self.q1), "cavab")

    def test_retry_of_an_offline_finish_on_open_attempt_is_a_plain_success(self):
        self._finish(offline=True, reason="question_time_up")
        self.assertNotIn("offline_refused", self._retry(reason="question_time_up").json())
        self.assertFalse(self.audit_rows(service.AUDIT_REFUSED).exists())

    def test_other_writer_is_still_refused_with_evidence(self):
        self._finish()
        self.assert_refused(self._retry(writer=OTHER, **{str(self.q1.id): "başqa"}), service.REFUSED_SUBMITTED)
        self.assertEqual(self.text(self.q1), "cavab")

    def test_other_base_is_still_refused_with_evidence(self):
        self._finish()
        self.assert_refused(self._retry(base=1, **{str(self.q1.id): "sonradan"}), service.REFUSED_SUBMITTED)
        self.assertEqual(self.text(self.q1), "cavab")

    def test_attempt_finished_by_staff_is_still_refused(self):
        self.attempt.mark_finished(status="submitted")
        self.assert_refused(self._retry(), service.REFUSED_SUBMITTED)

    def test_autosave_that_expired_the_attempt_is_not_a_finish(self):
        """Grace daxilindəki autosave yalnız dəyişən sualı daşıyır — tam «bitir» formu onun təkrarı deyil."""
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(autosave_revision=0)
        self.backdate(minutes_past_deadline=0)
        with self.captureOnCommitCallbacks(execute=True):
            self.post("autosave", offline=False, base=0, seq=1, **{str(self.q1.id): "bir"})
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")
        data = self._retry(**{str(self.q1.id): "bir", str(self.q2.id): "iki"}).json()
        self.assertTrue(data["offline_synced"])
        self.assertEqual(self.text(self.q2), "iki")
