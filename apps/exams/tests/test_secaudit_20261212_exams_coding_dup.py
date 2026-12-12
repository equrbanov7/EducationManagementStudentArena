"""Security audit 2026-12-12 (exams) — coding_submit sums duplicated question entries.

``_build_submission_items`` accepts a client ``questions`` list and does not de-duplicate
``question_id``.  ``_finalize_coding_submit`` adds every item's score into ``total_score`` and
stores it as ``attempt.teacher_score``.  A student who solves ONE of two questions can send the
solved question twice and receive the full exam score (journal percent = teacher_score / sum of
delivered points, clamped to 100 only at the very end).

REGRESSION (fixed 2026-12-12): duplicated items are de-duplicated by question — the honest score stays.
"""

import json
from unittest.mock import patch

from django.test import TestCase
from django.urls import reverse

from apps.exams.models import CodingSubmission, CodingTestCase, ExamAnswer
from apps.exams.services.coding_definition import upsert_coding_question
from apps.exams.services.coding_runtime import ExecutionResult
from apps.exams.services.journal_sync import _attempt_percent

from . import test_coding_exam as _coding_base


def _payload(title):
    return {
        "language": "python",
        "title": title,
        "problem_statement": title,
        "input_description": "",
        "output_description": "",
        "example_input": "",
        "example_output": "",
        "time_limit_seconds": 2,
        "memory_limit_mb": 128,
        "max_score": 50,
        "starter_code": "",
        "allow_file_creation": True,
        "allow_multiple_files": True,
        "enable_code_execution": True,
    }


def _exec(**kwargs):
    # Student's code prints "ok" — it passes question 1's test, fails question 2's.
    return ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output="ok\n", execution_time_ms=1)


class CodingSubmitDuplicateQuestionScoreInflationTests(TestCase):
    setUp_base = _coding_base.CodingExamSubmissionApiTests.setUp

    def setUp(self):
        self.setUp_base()
        # Re-shape the exam: two questions, 50 points each.
        self.coding_question.question.delete()
        _, self.q1 = upsert_coding_question(self.exam, payload=_payload("Q1"))
        _, self.q2 = upsert_coding_question(self.exam, payload=_payload("Q2"))
        for cq, expected in ((self.q1, "ok\n"), (self.q2, "something-else\n")):
            CodingTestCase.objects.create(
                coding_question=cq,
                input_data="",
                expected_output=expected,
                point_value=50,
                visibility=CodingTestCase.VISIBILITY_HIDDEN,
            )
        self.attempt.answers.all().delete()
        ExamAnswer.objects.create(attempt=self.attempt, question=self.q1.question)
        ExamAnswer.objects.create(attempt=self.attempt, question=self.q2.question)

    def _submit(self, question_ids):
        files = [{"name": "main.py", "content": "print('ok')", "language": "python", "is_main": True}]
        body = {
            "questions": [
                {"question_id": qid, "selected_language": "python", "files": files, "stdin": ""} for qid in question_ids
            ]
        }
        with patch("apps.exams.services.coding_runtime.execute_code", side_effect=_exec):
            return self.client.post(
                reverse("exams:coding_submit", kwargs={"slug": self.exam.slug, "attempt_id": self.attempt.id}),
                data=json.dumps(body),
                content_type="application/json",
                HTTP_X_REQUESTED_WITH="XMLHttpRequest",
            )

    def test_duplicated_solved_question_counts_once(self):
        response = self._submit([self.q1.id, self.q1.id])
        self.assertEqual(response.status_code, 200, response.content[:300])
        self.attempt.refresh_from_db()
        self.assertTrue(self.attempt.is_finished)
        # Only Q1 solved: 50/100, duplicates do not add.
        self.assertEqual(self.attempt.teacher_score, 50)
        self.assertEqual(_attempt_percent(self.attempt), 50.0)

    def test_quadrupled_entry_never_exceeds_exam_maximum(self):
        self._submit([self.q1.id] * 4)
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.teacher_score, 50)
