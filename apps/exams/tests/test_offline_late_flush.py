"""Oflayn təhvil (``offline_flush=1``) — vaxt bitəndən sonra gələn cavablar itməsin (Sahib 2026-12-05).

Müqavilə: brauzer vaxt 00:00 / «Bitir» şəbəkə xətası / ``already_finished`` cavabından sonra adi finish
formasını ``offline_flush=1`` ilə göndərir. Server açıq cəhdə grace-dən sonra da (oflayn pəncərə daxilində)
yazır; vaxta görə bağlanmış cəhdə uyğunluq şərtləri ödənərsə cavabları tətbiq edir, əks halda cavablar
dəyişmir və göndərilənlər sübut kimi ``AuditLog``-a yazılır.
"""

from datetime import timedelta
from unittest import mock

from django.apps import apps as django_apps
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.exams.models import Exam, ExamAnswer, ExamAttempt, ExamQuestion, ExamQuestionOption
from apps.exams.services import offline_late_flush as service
from apps.exams.services.option_tokens import option_token
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import _make_people
from apps.exams.tests.test_views import _login_with_org

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}
WRITER = "offlineWriterAAA01"
OTHER = "otherTabWriterBB02"


@override_settings(CACHES=LOCMEM, EXAM_OFFLINE_SYNC_WINDOW_SECONDS=900, EXAM_SUBMIT_GRACE_SECONDS=15)
class _Base(TestCase):
    exam_type = "written"

    def setUp(self):
        cache.clear()
        self.org, self.teacher, self.student = _make_people(f"ofl{self.exam_type[:2]}")
        self.exam = Exam.objects.create(
            author=self.teacher,
            organization=self.org,
            title="Offline flush",
            exam_type=self.exam_type,
            is_active=True,
            is_public=False,
            total_duration_minutes=60,
        )
        self.exam.allowed_users.add(self.student)
        self.q1 = ExamQuestion.objects.create(exam=self.exam, order=1, text="Bir", points=1)
        self.q2 = ExamQuestion.objects.create(exam=self.exam, order=2, text="İki", points=1)
        self.attempt = ExamAttempt.objects.create(
            user=self.student, exam=self.exam, status="in_progress", attempt_number=1
        )
        ExamAnswer.objects.create(attempt=self.attempt, question=self.q1)
        ExamAnswer.objects.create(attempt=self.attempt, question=self.q2)
        _login_with_org(self.client, self.student, self.org)
        self.url = reverse("exams:take_exam", args=[self.exam.slug, self.attempt.id])

    # --- köməkçilər -----------------------------------------------------------------------------------------
    def backdate(self, *, minutes_past_deadline):
        started = timezone.now() - timedelta(minutes=60 + minutes_past_deadline)
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(started_at=started)
        self.attempt.refresh_from_db()

    def expire_by_sweep(self, *, minutes_past_deadline=10):
        self.backdate(minutes_past_deadline=minutes_past_deadline)
        self.assertTrue(self.attempt.expire_if_time_limit_reached())
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")

    def post(self, action="finish", *, base=None, writer=WRITER, seq=1, offline=True, reason="time_up", **answers):
        payload = {
            "submit_action": action,
            "autosave_revision": str(self.attempt.autosave_revision if base is None else base),
        }
        if writer:
            payload.update({"autosave_writer": writer, "autosave_seq": str(seq)})
        if offline:
            payload.update({"offline_flush": "1", "offline_locked_at": "1764900000000", "offline_reason": reason})
        if action == "autosave":
            payload["changed_questions[]"] = [str(qid) for qid in answers]
        else:
            for question in (self.q1, self.q2):
                payload[f"q_present_{question.id}"] = "1"
        for qid, value in answers.items():
            payload[f"q_{qid}"] = value
        return self.client.post(self.url, payload, HTTP_X_REQUESTED_WITH="XMLHttpRequest")

    def text(self, question):
        return ExamAnswer.objects.get(attempt=self.attempt, question=question).text_answer

    def audit_rows(self, prefix):
        AuditLog = django_apps.get_model("audit", "AuditLog")
        return AuditLog.objects.filter(object_id=str(self.attempt.pk), reason__startswith=prefix)

    def assert_refused(self, response, code):
        self.assertEqual(response.status_code, 200, response.content[:300])
        data = response.json()
        self.assertTrue(data["success"])
        self.assertTrue(data["finished"])
        self.assertTrue(data["already_finished"])
        self.assertFalse(data["offline_synced"])
        self.assertEqual(data["offline_refused"], code)
        self.assertTrue(data["message"])
        self.assertIn("redirect_url", data)
        row = self.audit_rows(service.AUDIT_REFUSED).get()
        self.assertEqual(row.new_values["code"], code)
        return row


class OpenAttemptTests(_Base):
    def test_open_attempt_past_grace_inside_window_saves_answers_and_expires(self):
        self.backdate(minutes_past_deadline=5)
        response = self.post(**{str(self.q1.id): "oflayn yazdım"})
        self.assertEqual(response.status_code, 200, response.content[:300])
        data = response.json()
        self.assertTrue(data["finished"])
        self.assertTrue(data["offline_synced"])
        self.assertNotIn("already_finished", data)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")
        self.assertEqual(self.text(self.q1), "oflayn yazdım")

    def test_without_flag_open_attempt_past_grace_keeps_old_behaviour(self):
        self.backdate(minutes_past_deadline=5)
        data = self.post(offline=False, **{str(self.q1.id): "itəcək"}).json()
        self.assertTrue(data["already_finished"])
        self.assertNotIn("offline_synced", data)
        self.assertEqual(self.text(self.q1), "")
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")

    def test_flag_ignored_for_autosave(self):
        self.backdate(minutes_past_deadline=5)
        data = self.post("autosave", **{str(self.q1.id): "autosave"}).json()
        self.assertTrue(data["already_finished"])
        self.assertEqual(self.text(self.q1), "")

    def test_open_attempt_past_window_is_refused_with_evidence(self):
        self.backdate(minutes_past_deadline=20)
        row = self.assert_refused(self.post(**{str(self.q1.id): "gec"}), service.REFUSED_WINDOW_PASSED)
        self.assertEqual(row.new_values["evidence"]["answers"][str(self.q1.id)], "gec")
        self.assertEqual(self.text(self.q1), "")

    def test_foreign_writer_conflict_after_deadline_closes_and_refuses(self):
        self.assertEqual(self.post("autosave", writer=OTHER, offline=False, **{str(self.q1.id): "o"}).status_code, 200)
        self.backdate(minutes_past_deadline=1)
        response = self.post(base=0, **{str(self.q1.id): "bu"})
        self.assert_refused(response, service.REFUSED_WRITER_MISMATCH)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")
        self.assertEqual(self.text(self.q1), "o")

    def test_before_deadline_flag_is_a_normal_finish(self):
        data = self.post(reason="finish", **{str(self.q1.id): "vaxtında"}).json()
        self.assertTrue(data["finished"])
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "submitted")
        self.assertEqual(self.text(self.q1), "vaxtında")


class ExpiredWrittenAttemptTests(_Base):
    def test_expired_attempt_inside_window_gets_text_answers(self):
        self.expire_by_sweep()
        with mock.patch("apps.exams.services.journal_sync.schedule_journal_sync") as journal_sync:
            response = self.post(**{str(self.q1.id): "bir", str(self.q2.id): "iki"})
        self.assertEqual(response.status_code, 200, response.content[:300])
        data = response.json()
        self.assertTrue(data["offline_synced"])
        self.assertNotIn("already_finished", data)
        self.assertEqual((self.text(self.q1), self.text(self.q2)), ("bir", "iki"))
        journal_sync.assert_called_once()
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")
        self.assertEqual(self.attempt.autosave_revision, 1)
        self.assertEqual(self.audit_rows(service.AUDIT_SYNCED).count(), 1)

    def test_supervision_locked_attempt_past_grace_is_closed_and_refused(self):
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(supervision_status="locked")
        self.backdate(minutes_past_deadline=5)
        self.assert_refused(self.post(**{str(self.q1.id): "kilidli"}), service.REFUSED_REMOVED)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")
        self.assertEqual(self.text(self.q1), "")

    def test_without_flag_finished_attempt_is_untouched(self):
        self.expire_by_sweep()
        data = self.post(offline=False, **{str(self.q1.id): "yox"}).json()
        self.assertEqual(data, {"success": True, "finished": True, "already_finished": True, "redirect_url": mock.ANY})
        self.assertEqual(self.text(self.q1), "")
        self.assertFalse(self.audit_rows("exam_attempt_offline").exists())

    def test_window_passed_is_refused_and_evidence_kept(self):
        self.expire_by_sweep(minutes_past_deadline=20)
        row = self.assert_refused(self.post(**{str(self.q1.id): "gec cavab"}), service.REFUSED_WINDOW_PASSED)
        self.assertEqual(row.new_values["evidence"]["answers"][str(self.q1.id)], "gec cavab")
        self.assertEqual(row.new_values["evidence"]["meta"]["offline_reason"], "time_up")
        self.assertEqual(self.text(self.q1), "")

    def test_submitted_attempt_is_refused(self):
        self.attempt.mark_finished(status="submitted")
        self.assert_refused(self.post(**{str(self.q1.id): "sonra"}), service.REFUSED_SUBMITTED)
        self.assertEqual(self.text(self.q1), "")

    def test_supervision_removed_is_refused(self):
        self.expire_by_sweep()
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(supervision_status="removed")
        self.assert_refused(self.post(**{str(self.q1.id): "x"}), service.REFUSED_REMOVED)
        self.assertEqual(self.text(self.q1), "")

    def test_annulled_result_is_refused(self):
        self.expire_by_sweep()
        with mock.patch.object(service, "_is_annulled", return_value=True):
            self.assert_refused(self.post(**{str(self.q1.id): "x"}), service.REFUSED_REMOVED)
        self.assertEqual(self.text(self.q1), "")

    def test_graded_answer_is_refused(self):
        self.expire_by_sweep()
        ExamAnswer.objects.filter(attempt=self.attempt, question=self.q2).update(teacher_score=1)
        self.assert_refused(self.post(**{str(self.q1.id): "x"}), service.REFUSED_GRADED)
        self.assertEqual(self.text(self.q1), "")

    def test_writer_mismatch_is_refused(self):
        self.assertEqual(self.post("autosave", writer=OTHER, offline=False, **{str(self.q1.id): "o"}).status_code, 200)
        self.expire_by_sweep()
        self.assert_refused(self.post(**{str(self.q1.id): "bu tab"}), service.REFUSED_WRITER_MISMATCH)
        self.assertEqual(self.text(self.q1), "o")

    def test_same_writer_with_stale_base_is_accepted(self):
        self.post("autosave", offline=False, seq=1, **{str(self.q1.id): "a"})
        self.post("autosave", offline=False, base=1, seq=2, **{str(self.q1.id): "ab"})
        self.expire_by_sweep()
        response = self.post(base=0, seq=3, **{str(self.q1.id): "abc", str(self.q2.id): "z"})
        self.assertTrue(response.json()["offline_synced"], response.content[:300])
        self.assertEqual(self.text(self.q1), "abc")

    def test_retry_of_the_same_request_is_an_idempotent_success(self):
        self.expire_by_sweep()
        # Brauzer ``autosave_seq``-i hər göndərişdə artırır (take_exam/writer.js) — təkrar da yeni seq daşıyır.
        with self.captureOnCommitCallbacks(execute=True):
            first = self.post(base=0, seq=4, **{str(self.q1.id): "bir"})
        second = self.post(base=0, seq=5, **{str(self.q1.id): "bir"})
        self.assertTrue(first.json()["offline_synced"])
        self.assertTrue(second.json()["offline_synced"])
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.autosave_revision, 1)
        self.assertEqual(self.audit_rows(service.AUDIT_SYNCED).count(), 1)

    def test_network_guard_runs_for_finished_attempt(self):
        self.expire_by_sweep()
        with mock.patch("apps.exams.views.student._take_post_lock.enforce_attempt_network") as guard:
            self.post(**{str(self.q1.id): "x"})
        guard.assert_called_once()

    @override_settings(EXAM_OFFLINE_SYNC_WINDOW_SECONDS=0)
    def test_zero_window_disables_late_sync(self):
        self.expire_by_sweep(minutes_past_deadline=1)
        self.assert_refused(self.post(**{str(self.q1.id): "x"}), service.REFUSED_WINDOW_PASSED)
        self.assertEqual(self.text(self.q1), "")

    @override_settings(EXAM_OFFLINE_SYNC_WINDOW_SECONDS=0)
    def test_zero_window_open_attempt_past_grace_is_closed_as_today(self):
        self.backdate(minutes_past_deadline=1)
        self.assert_refused(self.post(**{str(self.q1.id): "x"}), service.REFUSED_WINDOW_PASSED)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")
        self.assertEqual(self.text(self.q1), "")


class ExpiredTestExamTests(_Base):
    exam_type = "test"

    def setUp(self):
        super().setUp()
        for question in (self.q1, self.q2):
            question.answer_mode = "single"
            question.save(update_fields=["answer_mode"])
        self.options = {
            question.id: {
                label: ExamQuestionOption.objects.create(
                    question=question, label=label, text=label, is_correct=label == "A"
                )
                for label in ("A", "B")
            }
            for question in (self.q1, self.q2)
        }

    def token(self, question, label):
        return option_token(self.attempt.id, self.options[question.id][label].id)

    def test_expired_test_attempt_answers_applied_and_score_recomputed(self):
        self.expire_by_sweep()
        self.assertEqual((self.attempt.correct_count, self.attempt.wrong_count), (0, 0))
        with mock.patch("apps.exams.score_adjustments.finish_corrections") as corrections:
            with mock.patch("apps.exams.services.journal_sync.schedule_journal_sync") as journal_sync:
                response = self.post(
                    **{str(self.q1.id): self.token(self.q1, "A"), str(self.q2.id): self.token(self.q2, "B")}
                )
        self.assertTrue(response.json()["offline_synced"], response.content[:300])
        corrections.assert_called_once()
        journal_sync.assert_called_once()
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "expired")
        self.assertEqual(self.attempt.correct_count, 1)
        answer = ExamAnswer.objects.get(attempt=self.attempt, question=self.q1)
        self.assertTrue(answer.is_correct)
        self.assertEqual(answer.selected_option_ids_snapshot, [self.options[self.q1.id]["A"].id])

    def test_refused_test_attempt_keeps_selection_evidence(self):
        self.expire_by_sweep(minutes_past_deadline=30)
        token = self.token(self.q1, "A")
        row = self.assert_refused(self.post(**{str(self.q1.id): token}), service.REFUSED_WINDOW_PASSED)
        self.assertEqual(row.new_values["evidence"]["answers"][str(self.q1.id)], token)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.correct_count, 0)


class EvidenceCapTests(TestCase):
    def test_huge_text_is_truncated(self):
        from django.test import RequestFactory

        request = RequestFactory().post("/", {"q_1": "x" * 50_000, "q_2": "y" * 50_000, "q_present_1": "1"})
        for qid in range(3, 20):
            request.POST._mutable = True
            request.POST[f"q_{qid}"] = "z" * 30_000
        evidence = service.posted_answers_evidence(request)
        self.assertTrue(evidence["truncated"])
        self.assertNotIn("present_1", evidence["answers"])
        import json

        self.assertLessEqual(len(json.dumps(evidence, ensure_ascii=False)), service.EVIDENCE_TOTAL_MAX)


class TimerFinishBeforeServerDeadlineTests(_Base):
    """Brauzer 00:00 deyib təhvil göndərir, amma server deadline-ı (əlavə vaxt) hələ gəlməyib — bağlanmır."""

    def test_time_up_finish_before_extended_deadline_keeps_attempt_open(self):
        self.backdate(minutes_past_deadline=-1)  # adi deadline-a 1 dəq qalıb …
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(extra_time_seconds=600)  # … +10 dəq verilib
        self.attempt.refresh_from_db()
        data = self.post(**{str(self.q1.id): "davam edirəm"}).json()
        self.assertFalse(data["finished"])
        self.assertEqual(data["extra_time_seconds"], 600)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "in_progress")
        self.assertEqual(self.text(self.q1), "davam edirəm")

    def test_time_up_finish_at_deadline_closes_normally(self):
        self.backdate(minutes_past_deadline=0)
        data = self.post(**{str(self.q1.id): "son"}).json()
        self.assertTrue(data["finished"])
        self.attempt.refresh_from_db()
        self.assertTrue(self.attempt.is_finished)
        self.assertEqual(self.text(self.q1), "son")

    def test_student_finish_button_still_closes_early(self):
        self.backdate(minutes_past_deadline=-30)
        data = self.post(reason="finish", **{str(self.q1.id): "bitirdim"}).json()
        self.assertTrue(data["finished"])
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "submitted")
        self.assertEqual(self.text(self.q1), "bitirdim")


class ReviewHardeningTests(_Base):
    """Rəy 2026-12-05: gecikmiş təhvil bir dəfə; nəticə görüləndən sonra yox; deaktiv imtahan; sübut tavanı."""

    def test_second_late_flush_is_refused_after_first_applied(self):
        self.expire_by_sweep()
        first = self.post(**{str(self.q1.id): "birinci"}).json()
        self.assertTrue(first["offline_synced"])
        second = self.post(seq=5, base="", **{str(self.q1.id): "ikinci"}).json()
        self.assertFalse(second["offline_synced"])
        self.assertEqual(second["offline_refused"], service.REFUSED_SUBMITTED)
        self.assertEqual(self.text(self.q1), "birinci")

    def test_late_flush_refused_after_result_page_seen(self):
        self.expire_by_sweep()
        result_url = reverse("exams:exam_result", args=[self.exam.slug, self.attempt.id])
        self.client.get(result_url)
        data = self.post(**{str(self.q1.id): "açarı gördüm"}).json()
        self.assertEqual(data["offline_refused"], service.REFUSED_SUBMITTED)
        self.assertEqual(self.text(self.q1), "")

    def test_late_flush_refused_for_deactivated_exam(self):
        self.expire_by_sweep()
        Exam.objects.filter(pk=self.exam.pk).update(is_active=False)
        data = self.post(**{str(self.q1.id): "deaktiv"}).json()
        self.assertEqual(data["offline_refused"], service.REFUSED_NOT_ELIGIBLE)
        self.assertEqual(self.text(self.q1), "")

    def test_refusal_evidence_rows_are_capped(self):
        self.backdate(minutes_past_deadline=20)
        for seq in range(1, 6):
            self.post(seq=seq, **{str(self.q1.id): f"gec {seq}"})
        self.assertEqual(self.audit_rows(service.AUDIT_REFUSED).count(), service.MAX_REFUSAL_EVIDENCE_ROWS)
