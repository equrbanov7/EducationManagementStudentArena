"""QA 2026-12-20 — praktiki imtahan: təhvilsiz bağlanan cəhd, uzun sönülü qalan icra serveri, vaxtı bitən test."""

from __future__ import annotations

import shutil
import subprocess
import tempfile
from pathlib import Path
from unittest import skipUnless
from unittest.mock import Mock, patch

from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

import requests

from apps.exams.coding_tasks import MAX_RETRIES, RETRY_CAP_SECONDS, grade_coding_attempt, retry_delay
from apps.exams.models import CodingSubmission, CodingTestCase
from apps.exams.services.coding_runtime import ExecutionResult, create_or_update_draft_submission
from apps.exams.services.coding_runtime.execution import _execute_via_piston, _piston_files_payload
from apps.exams.services.coding_runtime.files import prepare_files_for_execution
from apps.exams.services.coding_runtime.finalize import grade_deferred_attempt, promote_unsent_drafts
from apps.exams.services.coding_runtime.grading import grade_files_against_tests
from apps.exams.services.coding_runtime.piston_result import interpret_response
from apps.exams.services.empty_attempt_review import can_finish_review
from apps.exams.tests.test_coding_runner_toggle_2026_12_19 import FILES, LOCMEM, _CodingFixture

FACADE_EXECUTE = "apps.exams.services.coding_runtime.execute_code"
DELAY = "apps.exams.coding_tasks.grade_coding_attempt.delay"


class _Case(_CodingFixture, TestCase):
    def _add_tests(self, *visibilities):
        for order, visibility in enumerate(visibilities, start=1):
            CodingTestCase.objects.create(
                coding_question=self.coding_question,
                input_data=str(order),
                expected_output="1",
                visibility=visibility,
                point_value=20,
                order=order,
            )

    def _draft(self, content="print(1)\n"):
        return create_or_update_draft_submission(
            attempt=self.attempt,
            coding_question=self.coding_question,
            selected_language="python",
            files=[{"name": "main.py", "content": content, "is_main": True}],
        )


@override_settings(CACHES=LOCMEM, CODING_SUBMIT_DEFERRED_GRADING=True)
class PromoteUnsentDraftTests(_Case):
    def setUp(self):
        self._build("promote")
        self._add_tests("visible", "hidden")

    def _finals(self):
        return CodingSubmission.objects.filter(attempt=self.attempt, is_final=True)

    def test_autosaved_code_becomes_final_is_graded_and_visible_to_teacher(self):
        self._draft()
        with patch(DELAY) as delay, self.captureOnCommitCallbacks(execute=True):
            self.attempt.mark_finished(status="expired")  # qoşulma: services/attempt_finish.finalize_by_type
        delay.assert_called_once_with(self.attempt.pk)
        self.assertEqual(self._finals().get().submitted_code, "print(1)\n")
        self.assertFalse(can_finish_review(self.attempt))  # müəllim kodu görmədən 0 ilə bağlaya bilməz

        with patch(FACADE_EXECUTE, return_value=ExecutionResult(status="success", output="1\n")):
            self.assertEqual(grade_deferred_attempt(self.attempt.pk), "graded")
        self.attempt.refresh_from_db()
        self.assertEqual((self.attempt.status, self.attempt.teacher_score), ("expired", 40))

        self.client.force_login(self.teacher)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()
        page = self.client.get(reverse("exams:teacher_check_attempt", args=[self.exam.slug, self.attempt.pk]))
        self.assertContains(page, "print(1)")

    def test_second_call_and_student_submission_are_left_alone(self):
        self._draft()
        with patch(DELAY):
            self.assertEqual(promote_unsent_drafts(self.attempt), 1)
            self.assertEqual(promote_unsent_drafts(self.attempt), 0)
        self.assertEqual(self._finals().count(), 1)

    def test_attempt_without_saved_code_stays_empty(self):
        with patch(DELAY) as delay, self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(promote_unsent_drafts(self.attempt), 0)
        delay.assert_not_called()
        self.assertFalse(self._finals().exists())


@override_settings(CACHES=LOCMEM, CODING_RUNNER_LANGUAGE_WEIGHTS="java:2", CODING_GRADING_PARALLEL_CASES=4)
class GradingLeavesRoomForRunTests(_Case):
    def test_heavy_language_is_graded_with_fewer_parallel_tests(self):
        self._build("room")
        submission = self._draft()
        for language, expected in (("java", 2), ("python", 4)):
            CodingSubmission.objects.filter(pk=submission.pk).update(is_final=True, selected_language=language)
            with patch("apps.exams.services.coding_runtime.finalize.grade_submission", return_value=None) as grade:
                grade_deferred_attempt(self.attempt.pk)
            self.assertEqual(grade.call_args.kwargs["parallel"], expected)


class GradingRetryTests(SimpleTestCase):
    def test_retries_cover_a_day_without_flooding_the_queue(self):
        delays = [retry_delay(n) for n in range(MAX_RETRIES)]
        self.assertEqual(delays[:5], [60, 120, 240, 480, RETRY_CAP_SECONDS])
        self.assertGreaterEqual(sum(delays), 23 * 3600)
        self.assertEqual(grade_coding_attempt.max_retries, MAX_RETRIES)


@override_settings(CACHES=LOCMEM)
class TimeoutDoesNotDropLaterTestsTests(_Case):
    def setUp(self):
        self._build("tmo")
        self._add_tests("visible", "hidden", "hidden")

    def _grade(self, *, include_hidden, parallel=1):
        def execute(*, stdin, **_kwargs):
            return (
                ExecutionResult(status="timeout") if stdin == "2" else ExecutionResult(status="success", output="1\n")
            )

        with patch(FACADE_EXECUTE, side_effect=execute):
            return grade_files_against_tests(
                coding_question=self.coding_question,
                selected_language="python",
                files=FILES,
                include_hidden=include_hidden,
                parallel=parallel,
            )

    def test_final_grading_counts_the_tests_after_a_timeout(self):
        for parallel in (1, 4):
            result = self._grade(include_hidden=True, parallel=parallel)
            self.assertEqual([case["passed"] for case in result["test_results"]], [True, False, True])
            self.assertEqual(result["score"], 40)
            self.assertNotEqual(result["status"], "success")


def _stage(**overrides):
    return {"signal": None, "stdout": "", "stderr": "", "code": 0, "status": None, **overrides}


class PistonReplyTests(SimpleTestCase):
    """Cavablar real Piston-dan götürülüb (bench/coding-e2e-20261220)."""

    def _read(self, **stages):
        return interpret_response(stages, elapsed_ms=5)

    def test_killed_program_is_never_a_success(self):
        killed = {"code": None, "signal": "SIGKILL"}
        loop = self._read(run=_stage(stdout="5\n", status="TO", **killed))
        self.assertEqual((loop.status, loop.output), ("timeout", "5\n"))
        self.assertIn("timed out", loop.error)
        flood = self._read(
            run=_stage(stdout="5\n", stderr="Sandbox keeper received fatal signal 6\n", status="OL", **killed)
        )
        self.assertEqual((flood.status, flood.error), ("runtime_error", "Output limit exceeded."))

    def test_memory_kill_is_explained(self):
        line = '/piston/packages/node/20.11.1/run: line 3:     3 Killed                  node "$@"\n'
        result = self._read(run=_stage(code=137, status="RE", stderr=line))
        self.assertEqual((result.status, result.error), ("runtime_error", "Memory limit exceeded."))

    def test_compile_stage(self):
        error = self._read(compile=_stage(code=1, stderr="main.cpp.cpp:1: error"), run=_stage(code=1))
        self.assertEqual((error.status, error.error), ("compile_error", "main.cpp:1: error"))
        bomb = self._read(compile=_stage(code=None, signal="SIGKILL", status="TO"), run=_stage())
        self.assertEqual((bomb.status, bomb.error), ("compile_error", "Execution timed out."))

    def test_ordinary_results_and_runner_fault(self):
        self.assertEqual(self._read(compile=_stage(), run=_stage(stdout="5\n")).status, "success")
        self.assertEqual(self._read(run=_stage(code=3, status="RE")).error, "Process exited with code 3.")
        self.assertEqual(self._read(run=_stage(code=1, stderr="boom")).error, "boom")
        for reply in ({"run": _stage(code=None, status="XX")}, {}):
            self.assertEqual(interpret_response(reply, elapsed_ms=1).status, "sandbox_unavailable")


class JavaSeveralFilesTests(SimpleTestCase):
    def test_helper_classes_are_merged_into_the_main_file(self):
        main = "import java.util.Scanner;\npublic class Main {\n  public static void main(String[] a) {}\n}\n"
        helper = "package x;\nimport java.util.List;\n\npublic final class Helper {\n  public int n;\n}\n"
        files = [
            {"name": "Helper.java", "content": helper, "is_main": False},
            {"name": "Main.java", "content": main, "is_main": True},
            {"name": "data.txt", "content": "7", "is_main": False},
        ]
        merged, data = _piston_files_payload("java", files)
        lines = merged["content"].splitlines()
        self.assertEqual((merged["name"], data["name"]), ("Main.java", "data.txt"))
        self.assertEqual(lines[0], "import java.util.List;import java.util.Scanner;")
        self.assertEqual(lines[1], "public class Main {")
        self.assertIn("\nfinal class Helper {\n  public int n;\n}", merged["content"])
        self.assertNotIn("package", merged["content"])

    def test_single_file_is_untouched(self):
        files = [{"name": "Main.java", "content": "public class Main {}", "is_main": True}]
        self.assertEqual(_piston_files_payload("java", files)[0]["content"], "public class Main {}")


class PistonRequestTests(SimpleTestCase):
    POST = "apps.exams.services.coding_runtime.execution.requests.post"

    def _run(self, *, seconds=2, **mock):
        with patch(self.POST, **mock) as post:
            result = _execute_via_piston(
                language="python", files=FILES, stdin="", time_limit_seconds=seconds, memory_limit_mb=128
            )
        return result, post.call_args.kwargs

    def test_limits_never_exceed_what_piston_accepts(self):
        ok = Mock(status_code=200, json=lambda: {"run": _stage(stdout="1\n")})
        for seconds, expected in ((2, 7_000), (10, 15_000), (12, 15_000), (300, 15_000)):
            result, sent = self._run(seconds=seconds, return_value=ok)
            self.assertEqual(result.status, "success")
            self.assertEqual(sent["json"]["run_timeout"], expected)
            self.assertEqual(sent["json"]["run_cpu_time"], 3_000)
            self.assertGreater(sent["timeout"], (expected + sent["json"]["compile_timeout"]) / 1000)
            self.assertLess(sent["json"]["compile_memory_limit"], 1024**3)
        with override_settings(CODING_PISTON_MAX_RUN_CPU_MS=15_000):
            self.assertEqual(self._run(seconds=8, return_value=ok)[1]["json"]["run_cpu_time"], 9_000)

    def test_silent_runner_is_not_the_students_timeout(self):
        result, _ = self._run(side_effect=requests.ReadTimeout())
        self.assertEqual(result.status, "sandbox_unavailable")


@skipUnless(shutil.which("node"), "node yoxdur")
class NodePromptShimTests(SimpleTestCase):
    def _node(self, code, stdin):
        files = [{"name": "main.js", "content": code, "language": "javascript", "is_main": True}]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "main.js"
            path.write_text(prepare_files_for_execution("javascript", files)[0]["content"], encoding="utf-8")
            return subprocess.run(["node", str(path)], input=stdin, capture_output=True, text=True, timeout=30)

    def test_standard_ways_of_reading_stdin_work(self):
        programs = (
            "const [a, b] = require('fs').readFileSync(0, 'utf8').split(' ').map(Number);\nconsole.log(a + b);",
            "let s = ''; process.stdin.on('data', d => s += d).on('end', () => {\n"
            "const [a, b] = s.split(' ').map(Number); console.log(a + b); });",
            "const rl = require('readline').createInterface({input: process.stdin});\n"
            "rl.on('line', l => { const [a, b] = l.split(' ').map(Number); console.log(a + b); });",
            "const [a, b] = prompt().split(' ').map(Number);\nconsole.log(a + b); // son sətir şərhdir",
        )
        for code in programs:
            self.assertEqual(self._node(code, "2 3\n").stdout, "5\n", code)

    def test_error_points_at_the_students_own_line(self):
        self.assertIn("main.js:2", self._node("let x = 1;\nthrow new Error('boom');", "").stderr)
