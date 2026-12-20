"""«Test + Yazılı» imtahan — yoxlama rəyinin (2026-12-20) tapıntıları üzrə reqressiya testləri."""

from datetime import timedelta

from django.contrib.messages import get_messages
from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.audit.models import AuditLog
from apps.exams.forms import ExamForm
from apps.exams.models import Exam, ExamAnswer, ExamAnswerFile, ExamAttempt, ExamQuestion, ExamQuestionOption
from apps.exams.services.empty_attempt_review import close_empty_manual_attempts, ungraded_answer_count
from apps.exams.services.language_variants import create_variant
from apps.exams.services.lifecycle import exam_publish_gate_error, publish_exam
from apps.exams.services.manual_grading import (
    ManualGradingWindowClosed,
    apply_manual_grading,
    apply_single_answer_grade,
)
from apps.exams.services.mixed_grading import finalize_mixed_attempt, grade_automatic_answers
from apps.exams.services.randomizer import generate_random_questions_for_attempt
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import LOCMEM_CACHE, _student_client
from apps.exams.tests.test_journal_bridge import _JournalBridgeSetup
from apps.exams.tests.test_mixed_exam_2026_12_20 import _MixedSetup
from apps.exams.views.student._helpers import annotate_attempt_result_visibility
from core.rls import bypass_rls

HOUR = timedelta(hours=1)


class _Finished(_MixedSetup):
    """Təhvil verilmiş cəhd: 2 düz + 1 səhv test (4 bal), konkret cavab 3, esse 10."""

    def _finished(self, **kwargs):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url, **kwargs)
        return client, attempt

    def _grade(self, attempt, **scores):
        payload = {f"score_{getattr(self, name).pk}": value for name, value in scores.items()}
        with bypass_rls():
            result = apply_manual_grading(attempt_id=attempt.pk, grader=self.teacher, payload=payload)
        attempt.refresh_from_db()
        return result

    def _age(self, attempt, delta):
        moment = timezone.now() - delta
        ExamAttempt.objects.filter(pk=attempt.pk).update(teacher_checked_at=moment, finished_at=moment)
        attempt.refresh_from_db()

    def _score(self, attempt, question):
        return attempt.answers.get(question=question).teacher_score


class PartialGradingTests(_Finished):
    """1 (HIGH): müəllimin qismən yoxlaması cəhdi bağlamır."""

    prefix = "mixpart"

    def test_partial_save_keeps_the_review_open(self):
        _client, attempt = self._finished()
        self._grade(attempt, exact="1")
        self.assertEqual((attempt.checked_by_teacher, attempt.teacher_score), (False, None))
        self.assertIsNone(attempt.teacher_checked_at)
        self.assertEqual(self._score(attempt, self.exact), 1)
        # Dövri tapşırıq müəllimin balını avtomatik balla (3) əvəz etmir və cəhdi bağlamır.
        with bypass_rls():
            grade_automatic_answers(attempt)
            close_empty_manual_attempts(ExamAttempt.objects.filter(pk=attempt.pk))
        attempt.refresh_from_db()
        self.assertEqual((self._score(attempt, self.exact), attempt.checked_by_teacher), (1, False))

        self._grade(attempt, essay="7")
        self.assertEqual((attempt.checked_by_teacher, attempt.teacher_score), (True, 4 + 1 + 7))

    def test_comment_alone_does_not_close_the_attempt(self):
        _client, attempt = self._finished()
        with bypass_rls():
            apply_manual_grading(
                attempt_id=attempt.pk, grader=self.teacher, payload={f"feedback_{self.exact.pk}": "yaxşı"}
            )
        attempt.refresh_from_db()
        self.assertEqual((attempt.checked_by_teacher, attempt.teacher_score), (False, None))

    def test_single_answer_path_follows_the_same_rule(self):
        _client, attempt = self._finished()
        with bypass_rls():
            apply_single_answer_grade(
                answer_id=attempt.answers.get(question=self.exact).pk, score=2, grader=self.teacher
            )
            attempt.refresh_from_db()
            self.assertEqual((attempt.checked_by_teacher, attempt.teacher_score), (False, None))
            apply_single_answer_grade(
                answer_id=attempt.answers.get(question=self.essay).pk, score=5, grader=self.teacher
            )
        attempt.refresh_from_db()
        self.assertEqual((attempt.checked_by_teacher, attempt.teacher_score), (True, 4 + 2 + 5))

    def test_teacher_page_says_what_is_left_and_stays_open(self):
        _client, attempt = self._finished()
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        url = reverse("exams:teacher_check_attempt", kwargs={"slug": self.exam.slug, "attempt_id": attempt.id})
        response = teacher.post(url, {f"score_{self.exact.pk}": "2", f"score_{self.essay.pk}": ""})
        self.assertRedirects(response, url, fetch_redirect_response=False)
        texts = [str(message) for message in get_messages(response.wsgi_request)]
        self.assertTrue(any("sayı: 1" in text for text in texts), texts)
        page = teacher.get(url)
        self.assertEqual(page.status_code, 200)
        self.assertRegex(page.content.decode(), rf'id="tca-q-{self.essay.pk}"[^>]*data-state="pending"')
        self.assertRegex(page.content.decode(), rf'id="tca-q-{self.exact.pk}"[^>]*data-state="scored"')
        done = teacher.post(url, {f"score_{self.essay.pk}": "6"})
        self.assertNotEqual(done["Location"], url)
        attempt.refresh_from_db()
        self.assertEqual((attempt.checked_by_teacher, attempt.teacher_score), (True, 4 + 2 + 6))


class AttachmentOnlyAnswerTests(_Finished):
    """2: konkret cavablı suala yalnız fayl / rəsmlə cavab avtomatik 0 almır."""

    prefix = "mixfile"

    def _regrade_with(self, *, paint="", file=False, text=""):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url, exact=text, essay="", action="autosave")
        answer = attempt.answers.get(question=self.exact)
        with bypass_rls():
            ExamAnswer.objects.filter(pk=answer.pk).update(text_answer=text, paint_image=paint)
            if file:
                ExamAnswerFile.objects.create(answer=answer, file="exam_answers/a.pdf")
            attempt.refresh_from_db()
            attempt.mark_finished()
        attempt.refresh_from_db()
        return attempt

    def test_drawing_only_waits_for_the_teacher(self):
        attempt = self._regrade_with(paint="paint/a.png")
        self.assertIsNone(self._score(attempt, self.exact))
        self.assertFalse(attempt.checked_by_teacher)
        self.assertEqual(ungraded_answer_count(attempt), 1)
        self._grade(attempt, exact="3")
        self.assertTrue(attempt.checked_by_teacher)

    def test_file_only_waits_for_the_teacher(self):
        attempt = self._regrade_with(file=True)
        self.assertIsNone(self._score(attempt, self.exact))
        self.assertFalse(attempt.checked_by_teacher)

    def test_truly_empty_answer_is_still_zero(self):
        attempt = self._regrade_with()
        self.assertEqual(self._score(attempt, self.exact), 0)
        self.assertTrue(attempt.checked_by_teacher)


class TotalCountRuleTests(_MixedSetup):
    """3: ümumi say yazılı saydan çox qalır — bankdan və dil variantından dəyişəndə də."""

    prefix = "mixtotal"

    def setUp(self):
        self.client = _student_client(f"{self.prefix}_teacher", self.org)

    def _total(self):
        return Exam.objects.get(pk=self.exam.pk).random_question_count

    def test_written_bank(self):
        url = reverse("exams:process_question_bank", kwargs={"slug": self.exam.slug})
        self.client.post(url, {"random_question_count": "2"})
        self.assertEqual(self._total(), 5)
        self.client.post(url, {"random_question_count": "0"})
        self.assertEqual(self._total(), 0)
        self.client.post(url, {"random_question_count": "3"})
        self.assertEqual(self._total(), 3)

    def test_test_bank_keeps_the_typed_text_on_error(self):
        url = reverse("exams:test_question_bank", kwargs={"slug": self.exam.slug})
        raw = "1. Yeni sual?\nA) bir\nB) iki\nC) üç\nD) dörd\nAnswer: A"
        data = {"action": "save", "raw_text": raw, "default_points": "1"}
        response = self.client.post(url, {**data, "random_question_count": "2"})
        self.assertContains(response, "Yeni sual?")
        self.assertEqual((self._total(), self.exam.questions.count()), (5, 8))
        self.client.post(url, {**data, "random_question_count": "0"})
        self.assertEqual(self._total(), 0)

    def test_language_variant_override(self):
        with bypass_rls():
            with self.assertRaises(ValidationError):
                create_variant(self.exam, "en", question_count_override=2)
            self.assertFalse(self.exam.language_variants.filter(language="en").exists())
            self.assertEqual(create_variant(self.exam, "en", question_count_override=3).question_count_override, 3)
            self.assertEqual(create_variant(self.exam, "ru", question_count_override=0).question_count_override, 0)


class PublishGateTests(_MixedSetup):
    """4: hər iki növdən kifayət qədər aktiv sual yoxdursa imtahan dərc olunmur."""

    prefix = "mixgate"

    def _gate(self, **fields):
        for name, value in fields.items():
            setattr(self.exam, name, value)
        return exam_publish_gate_error(self.exam)

    def test_both_kinds_are_required(self):
        self.assertEqual(self._gate(), "")
        self.assertIn("yazılı: 2 (lazımdır: 3)", self._gate(written_question_count=3))
        self.assertIn("Test: 6 (lazımdır: 7)", self._gate(random_question_count=9, written_question_count=2))
        self.assertEqual(self._gate(random_question_count=0), "")
        self.exam.questions.filter(answer_mode="written").update(is_active=False)
        self.assertTrue(self._gate(random_question_count=0))

    def test_choice_question_without_options_does_not_count(self):
        ExamQuestionOption.objects.filter(question__exam=self.exam).delete()
        self.assertIn("Test: 0", self._gate())
        Exam.objects.filter(pk=self.exam.pk).update(is_active=False)
        published, error = publish_exam(Exam.objects.get(pk=self.exam.pk), by_user=self.teacher)
        self.assertFalse(published)
        self.assertIn("Test: 0", error)

    def test_each_language_variant_is_checked(self):
        with bypass_rls():
            create_variant(self.exam, "az")
            create_variant(self.exam, "en")
            self.assertEqual(self._gate(), "")  # sualsız variant tələbəyə göstərilmir
            ExamQuestion.objects.create(exam=self.exam, order=20, text="Essay", answer_mode="written", language="en")
            self.assertIn("Test: 0 (lazımdır: 3)", self._gate())


class TypeChangeTests(_MixedSetup):
    """4: «yazılı» imtahan «Test + Yazılı»ya çevriləndə köhnə suallar yazılı qalır."""

    prefix = "mixtype"

    def setUp(self):
        with bypass_rls():
            self.written = Exam.objects.create(
                title="Yazılı",
                author=self.teacher,
                organization=self.org,
                exam_type="written",
                exam_type_extended="quiz",
                is_active=True,
                random_question_count=5,
            )
            self.old = ExamQuestion.objects.create(exam=self.written, order=1, text="Köhnə")
            self.choice = ExamQuestion.objects.create(exam=self.written, order=2, text="Variantlı")
            ExamQuestionOption.objects.create(question=self.choice, label="A", text="a", is_correct=True)

    def _data(self, **extra):
        return {
            "title": "Yazılı",
            "exam_type": "mixed",
            "exam_type_extended": "quiz",
            "total_duration_minutes": "60",
            "random_question_count": "5",
            "written_question_count": "1",
            "max_attempts_per_user": "1",
            **extra,
        }

    def test_optionless_questions_become_written(self):
        self.assertEqual(self.old.answer_mode, "single")
        form = ExamForm(self._data(), instance=self.written, user=self.teacher)
        self.assertTrue(form.is_valid(), form.errors)
        with bypass_rls():
            exam = form.save(commit=False)
            exam.save()
            form.save_m2m()
        self.old.refresh_from_db()
        self.choice.refresh_from_db()
        self.assertEqual((self.old.answer_mode, self.choice.answer_mode), ("written", "single"))

    def test_change_is_refused_once_students_have_attempts(self):
        with bypass_rls():
            ExamAttempt.objects.create(user=self.student, exam=self.written, is_trial=True)
            self.assertNotIn("exam_type", ExamForm(self._data(), instance=self.written, user=self.teacher).errors)
            ExamAttempt.objects.create(user=self.student, exam=self.written, status="submitted", attempt_number=2)
            exam = Exam.objects.get(pk=self.written.pk)
            self.assertIn("exam_type", ExamForm(self._data(), instance=exam, user=self.teacher).errors)

    def test_active_exam_without_tests_is_deactivated_with_a_notice(self):
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        response = teacher.post(
            reverse("exams:edit_exam", kwargs={"slug": self.written.slug}) + "?modal=1",
            self._data(is_active="on"),
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )
        self.assertEqual(response.status_code, 200, response.content[:400])
        self.assertIn("Test: 1 (lazımdır: 4)", response.json()["notice"])
        self.written.refresh_from_db()
        self.assertEqual((self.written.exam_type, self.written.is_active), ("mixed", False))


class SystemClosedAttemptTests(_Finished):
    """5 və 6: sistemin bağladığı cəhd dərhal görünür və müəllim onu günlərlə düzəldə bilir."""

    prefix = "mixauto"

    def _closed(self, **kwargs):
        client, attempt = self._finished(essay="", **kwargs)
        self.assertEqual((attempt.checked_by_teacher, attempt.graded_by_id), (True, None))
        return client, attempt

    def test_wrong_automatic_verdict_is_corrected_after_the_five_minutes(self):
        _client, attempt = self._closed(exact="Baki seheri")
        self.assertEqual(attempt.teacher_score, 4)
        self._age(attempt, timedelta(days=2))
        self._grade(attempt, exact="3")
        self.assertEqual((attempt.teacher_score, attempt.graded_by_id), (7, self.teacher.pk))
        self.assertLess(timezone.now() - attempt.teacher_checked_at, HOUR)  # adi 5 dəqiqəlik pəncərə indi başlayır
        with bypass_rls():
            self.assertTrue(attempt.grade_events.filter(question=self.exact, old_score=0, new_score=3).exists())
            self.assertTrue(
                AuditLog.objects.filter(
                    resource_id=str(attempt.pk), reason="exam_answer_score_change", user=self.teacher
                ).exists()
            )
        self._age(attempt, HOUR)
        with self.assertRaises(ManualGradingWindowClosed):
            self._grade(attempt, exact="1")

    def test_only_exact_answer_questions_can_be_changed(self):
        _client, attempt = self._closed()
        self._age(attempt, timedelta(days=1))
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        url = reverse("exams:teacher_check_attempt", kwargs={"slug": self.exam.slug, "attempt_id": attempt.id})
        html = teacher.get(url).content.decode()
        self.assertIn(f'name="score_{self.exact.pk}"', html)
        self.assertNotIn(f'name="score_{self.essay.pk}"', html)
        _attempt, changed = self._grade(attempt, essay="10")
        self.assertFalse(changed)
        self.assertEqual((attempt.teacher_score, attempt.graded_by_id), (7, None))

    def test_window_ends_with_the_appeal_period(self):
        _client, attempt = self._closed()
        self._age(attempt, timedelta(days=3, minutes=1))
        with self.assertRaises(ManualGradingWindowClosed):
            self._grade(attempt, exact="0")

    def test_results_table_offers_the_correction_without_a_seconds_counter(self):
        _client, attempt = self._closed()
        self._age(attempt, timedelta(days=1))
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        page = teacher.get(reverse("exams:teacher_exam_results", kwargs={"slug": self.exam.slug}))
        self.assertContains(page, "Yenidən yoxla")
        self.assertNotContains(page, "timer-display")

    def test_student_sees_the_result_at_once(self):
        from apps.accounts.services.statistics_metrics._shared import student_visible_result_attempts

        _client, attempt = self._closed()
        self.assertTrue(annotate_attempt_result_visibility([attempt])[0].can_view_result)
        visible = student_visible_result_attempts(ExamAttempt.objects.filter(pk=attempt.pk))
        self.assertTrue(visible.exists())
        # Müəllimin düzəlişi isə adi qayda ilə 5 dəqiqə sonra görünür.
        self._grade(attempt, exact="1")
        self.assertFalse(annotate_attempt_result_visibility([attempt])[0].can_view_result)
        self.assertFalse(visible.all().exists())


class SnapshotPercentTests(_Finished):
    """7: statistikanın məxrəci çatdırılma anındakı balıdır."""

    prefix = "mixpct"

    def test_later_point_edit_does_not_change_the_percent(self):
        from apps.accounts.services.statistics_metrics._shared import score_pct_expression
        from apps.exams.services.journal_sync import _attempt_percent

        _client, attempt = self._finished()
        self._grade(attempt, essay="7")
        ExamQuestion.objects.filter(exam=self.exam).update(points=50)
        with bypass_rls():
            row = ExamAttempt.objects.annotate(pct=score_pct_expression()).get(pk=attempt.pk)
            self.assertAlmostEqual(row.pct, 14 * 100 / 19, places=1)
            self.assertAlmostEqual(row.pct, float(_attempt_percent(attempt)), places=1)


class BrowserQaTests(_Finished):
    """Brauzer QA-sı: statistika adı nəticə səhifəsindən tez açmırdı; yoxlama siyahısı növü «Yazılı» yazırdı."""

    def test_statistics_hide_the_name_until_the_review_window_closes(self):
        _client, attempt = self._finished()
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        url = reverse("exams:teacher_exam_statistics", kwargs={"slug": self.exam.slug})
        real_name = attempt.user.get_full_name() or attempt.user.username

        def label():
            return teacher.get(url).context["chart_data"]["student_labels"]

        self.assertNotEqual(label(), [real_name[:25]])
        self._grade(attempt, essay="10")
        self.assertNotEqual(label(), [real_name[:25]])
        self._age(attempt, HOUR)
        self.assertEqual(label(), [real_name[:25]])

    def test_review_list_names_the_mixed_type(self):
        from apps.accounts.views._helpers import _pending_review_type_label

        self.assertEqual(_pending_review_type_label("exam", exam_type="mixed"), "Test + Yazılı")
        self.assertEqual(_pending_review_type_label("exam", exam_type="written"), "Yazılı imtahan")


class MixedKindTests(SimpleTestCase):
    """8: yekun nəticələr dəsti ilə statistika süzgəci «Test + Yazılı»nı eyni növ sayır."""

    def test_dataset_kind_matches_the_statistics_filter(self):
        from apps.registrar.final_results import ONLINE_KIND
        from apps.registrar.result_analytics_common import FORMAT_TO_FORM

        for exam_type in ("test", "written", "coding", "mixed"):
            self.assertEqual(ONLINE_KIND[exam_type], FORMAT_TO_FORM[exam_type], exam_type)


@override_settings(CACHES=LOCMEM_CACHE)
class MixedFinalJournalTests(_JournalBridgeSetup):
    """1 və 5: yekun jurnala yalnız TAM yoxlanmış cəhd düşür, müəllimin sonrakı düzəlişi də çatır."""

    def _attempt(self, *, essay):
        exam, choice, correct = self._test_exam()
        with bypass_rls():
            Exam.objects.filter(pk=exam.pk).update(exam_type="mixed", random_question_count=0)
            exam.refresh_from_db()
            self.exact = ExamQuestion.objects.create(
                exam=exam,
                order=2,
                text="?",
                answer_mode="written",
                correct_answer="Bakı",
                auto_grade_text=True,
                points=4,
            )
            self.essay = ExamQuestion.objects.create(exam=exam, order=3, text="Esse", answer_mode="written", points=5)
            attempt = ExamAttempt.objects.create(user=self.student, exam=exam, status="in_progress")
            generate_random_questions_for_attempt(attempt)
            attempt.answers.get(question=choice).selected_options.add(correct)
            attempt.answers.filter(question=self.exact).update(text_answer="paytaxt")
            attempt.answers.filter(question=self.essay).update(text_answer=essay)
            with self.captureOnCommitCallbacks(execute=True):
                attempt.mark_finished(status="submitted")
        attempt.refresh_from_db()
        return attempt

    def _grade(self, attempt, question, score):
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            apply_manual_grading(
                attempt_id=attempt.pk, grader=self.teacher, payload={f"score_{question.pk}": str(score)}
            )
        attempt.refresh_from_db()

    def test_partial_review_never_reaches_the_final_grade(self):
        from apps.exams.services.journal_sync import sync_attempt_to_journal

        attempt = self._attempt(essay="mətn")
        self._grade(attempt, self.exact, 4)
        self.assertIsNone(self._final_grade())
        # Cəhd başqa yolla «yoxlanılıb» işarələnsə belə natamam bal yazılmır.
        with bypass_rls():
            ExamAttempt.objects.filter(pk=attempt.pk).update(checked_by_teacher=True, teacher_score=5)
            attempt.refresh_from_db()
            sync_attempt_to_journal(attempt, actor=self.teacher)
            self.assertIsNone(self._final_grade())
            ExamAttempt.objects.filter(pk=attempt.pk).update(checked_by_teacher=False, teacher_score=None)
        self._grade(attempt, self.essay, 5)
        self.assertEqual(self._final_grade().exam_score, 50)

    def test_correction_of_a_system_closed_attempt_updates_the_journal(self):
        attempt = self._attempt(essay="")
        self.assertIsNone(attempt.graded_by_id)
        self.assertEqual(self._final_grade().exam_score, 5)  # 1 / 10
        with bypass_rls():
            ExamAttempt.objects.filter(pk=attempt.pk).update(teacher_checked_at=timezone.now() - HOUR)
        self._grade(attempt, self.exact, 4)
        self.assertEqual(self._final_grade().exam_score, 25)  # 5 / 10

    def test_finalize_is_idempotent_after_the_teacher_took_over(self):
        attempt = self._attempt(essay="mətn")
        self._grade(attempt, self.exact, 2)
        with bypass_rls():
            finalize_mixed_attempt(attempt)
            self.assertEqual(attempt.answers.get(question=self.exact).teacher_score, 2)
