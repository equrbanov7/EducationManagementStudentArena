"""Sahib 2026-12-20: 4-cü imtahan növü «Test + Yazılı» (``exam_type="mixed"``).

Müəllim neçə sualın test, neçəsinin yazılı olduğunu seçir; yazılı suallar sonda verilir. Yazılı sualın ya konkret
cavabı var (avtomatik yoxlanılır), ya da müəllim yoxlayır və ballar toplanır.
"""

from datetime import timedelta

from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.exams.forms import ExamForm, ExamQuestionCreateForm
from apps.exams.models import Exam, ExamAttempt, ExamQuestion, ExamQuestionOption
from apps.exams.services.manual_grading import apply_manual_grading, apply_single_answer_grade
from apps.exams.services.mixed_grading import text_answer_matches
from apps.exams.services.randomizer import generate_random_questions_for_attempt
from apps.exams.tests.option_token_utils import option_value
from apps.exams.tests.test_audit_2026_09_13_exam_integrity import LOCMEM_CACHE, _make_people, _student_client
from core.rls import bypass_rls


class TextAnswerMatchTests(SimpleTestCase):
    def test_tolerates_case_spaces_final_dot_and_decimal_comma(self):
        self.assertTrue(text_answer_matches("  Primary   KEY. ", "primary key"))
        self.assertTrue(text_answer_matches("3,14", "3.14"))
        self.assertTrue(text_answer_matches("INSERT", "insert"))
        self.assertTrue(text_answer_matches("İstanbul", "istanbul"))

    def test_each_line_is_an_accepted_variant(self):
        key = "HTTP\nHyperText Transfer Protocol\n"
        self.assertTrue(text_answer_matches("hypertext transfer protocol", key))
        self.assertFalse(text_answer_matches("ftp", key))

    def test_empty_answer_or_empty_key_never_matches(self):
        self.assertFalse(text_answer_matches("", "a"))
        self.assertFalse(text_answer_matches("   ", "\n"))
        self.assertFalse(text_answer_matches("a", ""))


@override_settings(CACHES=LOCMEM_CACHE)
class _MixedSetup(TestCase):
    prefix = "mixed"
    auto_text = True

    @classmethod
    def setUpTestData(cls):
        cls.org, cls.teacher, cls.student = _make_people(cls.prefix)
        now = timezone.now()
        cls.exam = Exam.objects.create(
            title="Qarışıq imtahan",
            author=cls.teacher,
            organization=cls.org,
            exam_type="mixed",
            exam_type_extended="quiz",
            is_active=True,
            is_public=True,
            total_duration_minutes=60,
            random_question_count=5,
            written_question_count=2,
            start_datetime=now - timedelta(minutes=5),
            end_datetime=now + timedelta(hours=2),
        )
        for index in range(6):
            question = ExamQuestion.objects.create(
                exam=cls.exam, order=index + 1, text=f"Test {index}", answer_mode="single", points=2
            )
            ExamQuestionOption.objects.create(question=question, label="A", text="düz", is_correct=True)
            ExamQuestionOption.objects.create(question=question, label="B", text="səhv", is_correct=False)
        cls.exact = ExamQuestion.objects.create(
            exam=cls.exam,
            order=7,
            text="Paytaxt?",
            answer_mode="written",
            correct_answer="Bakı\nBaku",
            auto_grade_text=cls.auto_text,
            points=3,
        )
        cls.essay = ExamQuestion.objects.create(
            exam=cls.exam, order=8, text="Esse", answer_mode="written", correct_answer="nümunə", points=10
        )

    def _start(self):
        client = _student_client(f"{self.prefix}_student", self.org)
        client.post(reverse("exams:start_exam", kwargs={"slug": self.exam.slug}))
        attempt = ExamAttempt.objects.get(exam=self.exam, user=self.student)
        url = reverse("exams:take_exam", kwargs={"slug": self.exam.slug, "attempt_id": attempt.id})
        self.assertEqual(client.get(url).status_code, 200)
        return client, attempt, url

    def _answers(self, attempt):
        return list(attempt.answers.select_related("question").order_by("id"))

    def _post_all(self, client, attempt, url, *, exact="baki", essay="Fikrim budur", wrong=1, action="finish"):
        data = {"submit_action": action}
        wrong_left = wrong
        for answer in self._answers(attempt):
            question = answer.question
            data[f"q_present_{question.id}"] = "1"
            if question.answer_mode == "written":
                data[f"q_{question.id}"] = exact if question.pk == self.exact.pk else essay
                continue
            is_correct = wrong_left <= 0
            wrong_left -= 1
            data[f"q_{question.id}"] = option_value(attempt, question.options.get(is_correct=is_correct))
        with self.captureOnCommitCallbacks(execute=True):
            response = client.post(url, data)
        attempt.refresh_from_db()
        return response


class MixedSelectionTests(_MixedSetup):
    prefix = "mixedsel"

    def test_choice_questions_first_then_written_with_requested_counts(self):
        _client, attempt, _url = self._start()
        modes = [answer.question.answer_mode for answer in self._answers(attempt)]
        self.assertEqual(modes, ["single"] * 3 + ["written"] * 2)

    def test_zero_total_delivers_everything_written_last(self):
        Exam.objects.filter(pk=self.exam.pk).update(random_question_count=0)
        _client, attempt, _url = self._start()
        modes = [answer.question.answer_mode for answer in self._answers(attempt)]
        self.assertEqual(modes, ["single"] * 6 + ["written"] * 2)

    def test_short_written_pool_is_not_filled_with_tests(self):
        Exam.objects.filter(pk=self.exam.pk).update(random_question_count=8, written_question_count=5)
        attempt = ExamAttempt.objects.create(user=self.student, exam=Exam.objects.get(pk=self.exam.pk))
        with bypass_rls():
            generate_random_questions_for_attempt(attempt)
        modes = [answer.question.answer_mode for answer in self._answers(attempt)]
        self.assertEqual(modes, ["single"] * 3 + ["written"] * 2)


class MixedTakeAndGradeTests(_MixedSetup):
    prefix = "mixedgr"

    def test_take_page_renders_options_and_text_areas_without_the_key(self):
        client, _attempt, url = self._start()
        html = client.get(url).content.decode()
        self.assertEqual(html.count('type="radio"'), 6)
        self.assertEqual(html.count('name="q_%d"' % self.essay.pk), 1)
        self.assertEqual(html.count('name="q_%d"' % self.exact.pk), 1)
        self.assertNotIn("Baku", html)
        self.assertNotIn("nümunə", html)

    def test_finish_grades_automatic_parts_and_waits_for_the_teacher(self):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url)
        self.assertTrue(attempt.is_finished)
        self.assertFalse(attempt.checked_by_teacher)
        self.assertIsNone(attempt.teacher_score)
        self.assertEqual((attempt.correct_count, attempt.wrong_count), (2, 1))
        scores = {answer.question_id: answer.teacher_score for answer in self._answers(attempt)}
        self.assertEqual(scores[self.exact.pk], 3)
        self.assertIsNone(scores[self.essay.pk])

    def test_teacher_grade_sums_automatic_and_manual_points_and_cannot_change_tests(self):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url)
        payload = {f"score_{self.essay.pk}": "7"}
        choice = [answer for answer in self._answers(attempt) if answer.question.answer_mode == "single"]
        for answer in choice:
            payload[f"score_{answer.question_id}"] = "0"
        with bypass_rls(), self.captureOnCommitCallbacks(execute=True):
            apply_manual_grading(attempt_id=attempt.pk, grader=self.teacher, payload=payload)
            unchanged = apply_single_answer_grade(answer_id=choice[0].pk, score=2, grader=self.teacher)
        attempt.refresh_from_db()
        self.assertTrue(attempt.checked_by_teacher)
        self.assertEqual(attempt.teacher_score, 2 * 2 + 3 + 7)
        self.assertEqual(unchanged.teacher_score, choice[0].teacher_score)

    def test_wrong_exact_answer_gets_zero(self):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url, exact="Gəncə")
        self.assertEqual(attempt.answers.get(question=self.exact).teacher_score, 0)

    def test_nothing_for_teacher_closes_the_review_at_once(self):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url, essay="", wrong=0)
        self.assertTrue(attempt.checked_by_teacher)
        self.assertIsNone(attempt.graded_by_id)
        self.assertEqual(attempt.teacher_score, 3 * 2 + 3)

    def test_later_question_edit_does_not_change_the_result(self):
        client, attempt, url = self._start()
        ExamQuestion.objects.filter(pk=self.exact.pk).update(correct_answer="Gəncə", points=9)
        self._post_all(client, attempt, url)
        self.assertEqual(attempt.answers.get(question=self.exact).teacher_score, 3)

    def test_autosave_keeps_both_kinds_and_does_not_grade(self):
        client, attempt, url = self._start()
        response = client.post(url, {"submit_action": "autosave"}, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertLess(response.status_code, 500)
        self._post_all(client, attempt, url, action="save_draft")
        self.assertFalse(attempt.is_finished)
        self.assertEqual(attempt.answers.get(question=self.essay).text_answer, "Fikrim budur")
        self.assertFalse(attempt.answers.filter(teacher_score__isnull=False).exists())

    def test_student_result_hides_the_key_until_the_review_is_finished(self):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url)
        result_url = reverse("exams:exam_result", kwargs={"slug": self.exam.slug, "attempt_id": attempt.id})
        html = client.get(result_url, follow=True).content.decode()
        self.assertNotIn("correct-option", html)
        self.assertNotIn("Baku", html)

        with bypass_rls():
            apply_manual_grading(attempt_id=attempt.pk, grader=self.teacher, payload={f"score_{self.essay.pk}": "7"})
            ExamAttempt.objects.filter(pk=attempt.pk).update(
                teacher_checked_at=timezone.now() - timedelta(hours=1), finished_at=timezone.now() - timedelta(hours=1)
            )
        html = client.get(result_url, follow=True).content.decode()
        self.assertIn("q-verdict-chip--wrong", html)
        self.assertIn("Fikrim budur", html)


class MixedTeacherScreensTests(_MixedSetup):
    prefix = "mixedtc"

    def test_teacher_pages_open_and_choice_score_has_no_input(self):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url)
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        kwargs = {"slug": self.exam.slug, "attempt_id": attempt.id}
        check = teacher.get(reverse("exams:teacher_check_attempt", kwargs=kwargs))
        self.assertEqual(check.status_code, 200)
        html = check.content.decode()
        self.assertIn(f'name="score_{self.essay.pk}"', html)
        self.assertIn(f'name="score_{self.exact.pk}"', html)
        for answer in self._answers(attempt):
            if answer.question.answer_mode == "single":
                self.assertNotIn(f'name="score_{answer.question_id}"', html)
        view = teacher.get(reverse("exams:teacher_view_attempt", kwargs=kwargs))
        self.assertEqual(view.status_code, 200)
        self.assertEqual(view.content.decode().count('class="rv-opts"'), 3)
        for name in (
            "teacher_exam_detail",
            "teacher_exam_results",
            "teacher_questions_bank",
            "teacher_exam_statistics",
        ):
            page = teacher.get(reverse(f"exams:{name}", kwargs={"slug": self.exam.slug}))
            self.assertEqual(page.status_code, 200, name)
        for name in ("test_question_bank", "create_question_bank", "exam_bank_picker"):
            page = teacher.get(reverse(f"exams:{name}", kwargs={"slug": self.exam.slug}))
            self.assertEqual(page.status_code, 200, name)

    def test_written_bank_page_never_deletes_choice_questions(self):
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        block = self.exam.question_blocks.create(name="Bölmə", order=1)
        self.exam.questions.update(block=block)
        page = teacher.get(reverse("exams:create_question_bank", kwargs={"slug": self.exam.slug}))
        self.assertNotIn("Test 0", page.content.decode())
        response = teacher.post(
            reverse("exams:process_question_bank", kwargs={"slug": self.exam.slug}),
            {
                "block_name_1": "Bölmə",
                "block_db_id_1": str(block.pk),
                "block_content_1": "1. Paytaxt?\n2. Esse\n3. Yeni yazılı",
            },
        )
        self.assertEqual(response.status_code, 302)
        questions = self.exam.questions.all()
        self.assertEqual(questions.filter(answer_mode="single").count(), 6)
        self.assertEqual(questions.filter(answer_mode="written").count(), 3)
        self.exact.refresh_from_db()
        self.assertTrue(self.exact.auto_grade_text)

    def test_question_modal_creates_written_question_with_exact_answer(self):
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        url = reverse("exams:add_exam_question", kwargs={"slug": self.exam.slug})
        page = teacher.get(url, {"modal": "1"}, HTTP_X_REQUESTED_WITH="XMLHttpRequest")
        self.assertEqual(page.status_code, 200)
        self.assertIn("auto_grade_text", page.content.decode())
        response = teacher.post(
            url,
            {
                "modal": "1",
                "text": "2+2?",
                "answer_mode": "written",
                "auto_grade_text": "on",
                "correct_answer": "4",
                "points": "2",
                "language": "az",
                "difficulty": "easy",
            },
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )
        self.assertEqual(response.status_code, 200, response.content[:800])
        question = self.exam.questions.get(text="2+2?")
        self.assertEqual((question.answer_mode, question.auto_grade_text), ("written", True))
        self.assertFalse(question.options.exists())


class MixedFormRulesTests(_MixedSetup):
    prefix = "mixedfm"

    def _form(self, **extra):
        data = {
            "title": "Yeni",
            "exam_type": "mixed",
            "exam_type_extended": "quiz",
            "total_duration_minutes": "60",
            "random_question_count": "20",
            "written_question_count": "5",
            "max_attempts_per_user": "1",
        }
        data.update(extra)
        return ExamForm(data, user=self.teacher)

    def test_written_count_must_leave_at_least_one_test(self):
        for value in ("0", "20", "25"):
            self.assertIn("written_question_count", self._form(written_question_count=value).errors, value)
        self.assertNotIn("written_question_count", self._form().errors)

    def test_other_types_always_store_zero(self):
        form = self._form(exam_type="test", written_question_count="7")
        form.is_valid()
        self.assertEqual(form.cleaned_data["written_question_count"], 0)

    def test_exact_answer_requires_a_key_and_plain_test_has_no_written_mode(self):
        form = ExamQuestionCreateForm(
            {"text": "?", "answer_mode": "written", "auto_grade_text": "on", "difficulty": "easy", "language": "az"},
            exam_type="mixed",
            exam=self.exam,
            subject_blocks=self.exam.question_blocks.all(),
        )
        self.assertIn("correct_answer", form.errors)
        plain = ExamQuestionCreateForm(exam_type="test", exam=self.exam)
        self.assertNotIn("written", dict(plain.fields["answer_mode"].choices))
        self.assertNotIn("auto_grade_text", plain.fields)


class MixedReportsTests(_MixedSetup):
    prefix = "mixedrp"

    def test_percent_is_total_points_over_delivered_points_everywhere(self):
        from apps.accounts.services.statistics_metrics._shared import score_pct_expression
        from apps.exams.services.journal_sync import _attempt_percent
        from apps.exams.services.mixed_grading import delivered_max_by_attempt

        client, attempt, url = self._start()
        self._post_all(client, attempt, url)
        with bypass_rls():
            apply_manual_grading(attempt_id=attempt.pk, grader=self.teacher, payload={f"score_{self.essay.pk}": "7"})
            attempt.refresh_from_db()
            expected = 14 * 100 / 19  # 2 düz test × 2 + konkret 3 + esse 7; çatdırılan 3×2 + 3 + 10
            self.assertEqual(delivered_max_by_attempt([attempt.pk]), {attempt.pk: 19})
            self.assertAlmostEqual(float(_attempt_percent(attempt)), expected, places=1)
            row = ExamAttempt.objects.filter(pk=attempt.pk).annotate(pct=score_pct_expression()).get()
            self.assertAlmostEqual(row.pct, expected, places=1)

    def test_legacy_total_score_post_is_refused(self):
        client, attempt, url = self._start()
        self._post_all(client, attempt, url)
        teacher = _student_client(f"{self.prefix}_teacher", self.org)
        response = teacher.post(
            reverse("exams:teacher_exam_results", kwargs={"slug": self.exam.slug}),
            {"attempt_id": attempt.pk, "teacher_score": "100"},
        )
        self.assertEqual(response.status_code, 302)
        self.assertIn("check", response["Location"])
        attempt.refresh_from_db()
        self.assertIsNone(attempt.teacher_score)
