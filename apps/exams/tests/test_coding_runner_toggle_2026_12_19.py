"""Sahib 2026-12-19 — kod icra serveri (Piston): «söndürüb yandırmaq olsun», 200 nəfər eyni anda.

* «Sistem tənzimləmələri» → ``exam.practical_enabled`` praktiki imtahanları yandırır / söndürür
  (defolt ``settings.PRACTICAL_EXAMS_ENABLED`` — prod-da False); ``manage.py coding_exams`` eyni yazı yolu;
* ümumi icra qapısı (``coding_runner_gate``): bütün replikalar üzrə Piston-a ən çox ``cap`` sorğu; dolu
  olanda «İşlət» 429 + ``retry_after_seconds`` qaytarır (Piston çağırılmır), «Təhvil ver» isə gözləyir.
"""

from __future__ import annotations

import json
from io import StringIO
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import CommandError, call_command
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse

from apps.accounts.models import ProfileRole
from apps.audit.models import AuditLog
from apps.exams.features import practical_exams_enabled
from apps.exams.models import CodingSubmission, CodingTestCase, Exam, ExamAnswer, ExamAttempt
from apps.exams.services import coding_runner_gate as gate
from apps.exams.services.coding_definition import upsert_coding_question
from apps.exams.services.coding_runtime import ExecutionResult, execute_code
from apps.exams.services.coding_runtime.finalize import RunnerUnavailable, grade_deferred_attempt
from apps.exams.tests.test_coding_exam import assign_user_to_org
from apps.organizations.models import Organization
from core import runtime_settings
from core.constants import OrganizationType
from core.runtime_settings_coding import KEY_PRACTICAL_ENABLED

User = get_user_model()
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "coding-runner-gate"}}
PISTON = "apps.exams.services.coding_runtime.execution._execute_via_piston"
FILES = [{"name": "main.py", "content": "print(1)\n", "is_main": True}]


def _run(**overrides):
    kwargs = {"language": "python", "files": FILES, "stdin": "", "time_limit_seconds": 2, "memory_limit_mb": 128}
    kwargs.update(overrides)
    return execute_code(**kwargs)


@override_settings(CACHES=LOCMEM, CODING_EXECUTION_BACKEND="piston", CODING_RUNNER_MAX_CONCURRENT=1)
class RunnerGateTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def _occupy_only_slot(self):
        self.assertTrue(cache.add(f"{gate.GATE_PREFIX}0", "other-replica", timeout=60))

    @override_settings(CODING_RUNNER_MAX_CONCURRENT=0)
    def test_cap_zero_disables_gate(self):
        with gate.runner_slot() as acquired:
            self.assertTrue(acquired)
        self.assertIsNone(cache.get(f"{gate.GATE_PREFIX}0"))

    def test_slot_is_held_during_run_and_released_after(self):
        def fake_piston(**_kwargs):
            self.assertIsNotNone(cache.get(f"{gate.GATE_PREFIX}0"))
            return ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output="1\n")

        with patch(PISTON, side_effect=fake_piston) as piston:
            result = _run()
        self.assertEqual(result.status, CodingSubmission.STATUS_SUCCESS)
        piston.assert_called_once()
        self.assertIsNone(cache.get(f"{gate.GATE_PREFIX}0"))

    @override_settings(CODING_RUNNER_MAX_CONCURRENT=4, CODING_RUNNER_LANGUAGE_WEIGHTS="java:3, cpp:x")
    def test_language_weight_takes_several_slots_and_never_holds_partial(self):
        self.assertEqual(gate.language_weight("java"), 3)
        self.assertEqual(gate.language_weight("cpp"), 1)  # pozuq dəyər → 1
        self.assertEqual(gate.language_weight("python"), 1)
        with gate.runner_slot("java") as acquired:
            self.assertTrue(acquired)
            held = [i for i in range(4) if cache.get(f"{gate.GATE_PREFIX}{i}")]
            self.assertEqual(len(held), 3)
            with gate.wait_budget(0), gate.runner_slot("java") as second:
                self.assertFalse(second)  # 1 yer boşdur, 3 lazımdır
            self.assertEqual(len([i for i in range(4) if cache.get(f"{gate.GATE_PREFIX}{i}")]), 3)
            with gate.wait_budget(0), gate.runner_slot("python") as small:
                self.assertTrue(small)
        self.assertFalse([i for i in range(4) if cache.get(f"{gate.GATE_PREFIX}{i}")])

    def test_full_gate_short_budget_reports_busy_without_calling_piston(self):
        self._occupy_only_slot()
        with patch(PISTON) as piston, gate.wait_budget(0) as state:
            result = _run()
        piston.assert_not_called()
        self.assertTrue(state.busy)
        self.assertEqual(result.status, CodingSubmission.STATUS_SANDBOX_UNAVAILABLE)
        # Başqasının yeri toxunulmur.
        self.assertEqual(cache.get(f"{gate.GATE_PREFIX}0"), "other-replica")

    def test_waiter_gets_slot_once_it_frees(self):
        self._occupy_only_slot()
        calls = {"n": 0}
        real_add = cache.add

        def add_then_free(key, value, timeout=None):
            calls["n"] += 1
            if calls["n"] == 2:  # ilk uğursuz cəhddən sonra «digər replika» işini bitirir
                cache.delete(f"{gate.GATE_PREFIX}0")
            return real_add(key, value, timeout=timeout)

        with (
            patch.object(cache, "add", side_effect=add_then_free),
            patch(PISTON, return_value=ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output="1\n")),
            gate.wait_budget(5) as state,
        ):
            result = _run()
        self.assertFalse(state.busy)
        self.assertEqual(result.status, CodingSubmission.STATUS_SUCCESS)


class _CodingFixture:
    def _build(self, tag):
        self.teacher = User.objects.create_user(f"{tag}_t", f"{tag}_t@example.com", "StrongPass123!")
        self.student = User.objects.create_user(f"{tag}_s", f"{tag}_s@example.com", "StrongPass123!")
        self.org = Organization.objects.create(
            name=f"{tag} org", org_type=OrganizationType.SCHOOL, owner=self.teacher, status="active", is_active=True
        )
        assign_user_to_org(self.teacher, self.org, ProfileRole.TEACHER)
        assign_user_to_org(self.student, self.org, ProfileRole.STUDENT)
        self.exam = Exam.objects.create(
            author=self.teacher,
            organization=self.org,
            title=f"{tag} exam",
            exam_type="coding",
            random_question_count=0,
            is_active=True,
        )
        _, self.coding_question = upsert_coding_question(
            self.exam,
            payload={
                "language": "python",
                "title": "Sum",
                "problem_statement": "Print 1.",
                "input_description": "",
                "output_description": "",
                "example_input": "",
                "example_output": "1",
                "time_limit_seconds": 2,
                "memory_limit_mb": 128,
                "max_score": 100,
                "starter_code": "print(1)\n",
                "allow_file_creation": True,
                "allow_multiple_files": True,
                "enable_code_execution": True,
            },
            visible_cases=[],
            hidden_cases=[],
        )
        self.attempt = ExamAttempt.objects.create(user=self.student, exam=self.exam, attempt_number=1)
        ExamAnswer.objects.create(attempt=self.attempt, question=self.coding_question.question)
        self.client.force_login(self.student)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()

    def _post_run(self):
        payload = {"selected_language": "python", "files": FILES, "stdin": ""}
        return self.client.post(
            reverse("exams:coding_run", kwargs={"slug": self.exam.slug, "attempt_id": self.attempt.id}),
            data=json.dumps(payload),
            content_type="application/json",
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )


@override_settings(
    CACHES=LOCMEM, CODING_EXECUTION_BACKEND="piston", CODING_RUNNER_MAX_CONCURRENT=1, CODING_RUN_SLOT_WAIT_SECONDS=0
)
class RunEndpointBusyTests(_CodingFixture, TestCase):
    def setUp(self):
        cache.clear()
        self._build("gatebusy")

    def test_run_returns_429_with_retry_when_runner_is_full(self):
        cache.add(f"{gate.GATE_PREFIX}0", "other-replica", timeout=60)
        with patch(PISTON) as piston:
            response = self._post_run()
        piston.assert_not_called()
        self.assertEqual(response.status_code, 429)
        self.assertEqual(response.json()["retry_after_seconds"], gate.RETRY_AFTER_SECONDS)
        self.assertLessEqual(gate.RETRY_AFTER_SECONDS, 5)  # runner.js yalnız ≤ 5 s-i avtomatik təkrar edir
        self.assertEqual(response["Retry-After"], str(gate.RETRY_AFTER_SECONDS))

    def test_run_executes_when_slot_free(self):
        ok = ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output="1\n", execution_time_ms=5)
        with patch(PISTON, return_value=ok) as piston:
            response = self._post_run()
        piston.assert_called_once()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["submission"]["output"], "1\n")


class PracticalSpecTests(SimpleTestCase):
    def test_spec_registered_in_exam_group_with_settings_default(self):
        spec = runtime_settings.SPECS[KEY_PRACTICAL_ENABLED]
        self.assertEqual((spec.group, spec.kind), ("exam", "bool"))
        with override_settings(PRACTICAL_EXAMS_ENABLED=False):
            self.assertFalse(spec.default())
            self.assertFalse(practical_exams_enabled())


@override_settings(CACHES=LOCMEM, RUNTIME_SETTINGS_ENABLED=True, PRACTICAL_EXAMS_ENABLED=False)
class PracticalToggleCommandTests(_CodingFixture, TestCase):
    def setUp(self):
        cache.clear()
        runtime_settings.invalidate()
        self._build("toggle")

    def tearDown(self):
        runtime_settings.invalidate()

    def _cmd(self, *args):
        out = StringIO()
        call_command("coding_exams", *args, stdout=out)
        return out.getvalue()

    def test_off_by_default_blocks_run_endpoint(self):
        self.assertFalse(practical_exams_enabled())
        self.assertEqual(self._post_run().status_code, 403)

    def test_on_enables_endpoint_and_is_audited(self):
        out = self._cmd("--on")
        self.assertIn("practical_exams_enabled=True", out)
        self.assertTrue(practical_exams_enabled())
        self.assertTrue(
            AuditLog.objects.filter(resource_type="core.runtime_settings", reason="runtime settings changed").exists()
        )
        ok = ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output="1\n")
        with (
            override_settings(CODING_EXECUTION_BACKEND="piston"),
            patch(PISTON, return_value=ok),
        ):
            self.assertEqual(self._post_run().status_code, 200)

    def test_off_refuses_with_active_coding_attempt_unless_forced(self):
        self._cmd("--on")
        with self.assertRaises(CommandError):
            self._cmd("--off")
        self.assertTrue(practical_exams_enabled())
        out = self._cmd("--off", "--force")
        self.assertIn("practical_exams_enabled=False", out)
        self.assertIn("active_coding_attempts=1", out)
        self.assertFalse(practical_exams_enabled())


FACADE_EXECUTE = "apps.exams.services.coding_runtime.execute_code"


class _SubmitMixin(_CodingFixture):
    def _add_hidden_case(self):
        CodingTestCase.objects.create(
            coding_question=self.coding_question,
            input_data="",
            expected_output="1\n",
            visibility=CodingTestCase.VISIBILITY_HIDDEN,
            point_value=100,
        )

    def _post_submit(self):
        payload = {"selected_language": "python", "files": FILES, "stdin": ""}
        return self.client.post(
            reverse("exams:coding_submit", kwargs={"slug": self.exam.slug, "attempt_id": self.attempt.id}),
            data=json.dumps(payload),
            content_type="application/json",
            HTTP_X_REQUESTED_WITH="XMLHttpRequest",
        )


@override_settings(CACHES=LOCMEM, CODING_SUBMIT_DEFERRED_GRADING=True)
class DeferredSubmitGradingTests(_SubmitMixin, TestCase):
    def setUp(self):
        cache.clear()
        self._build("deferred")
        self._add_hidden_case()

    def test_submit_finishes_at_once_and_celery_grades_after_commit(self):
        ok = ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output="1\n")
        with patch(FACADE_EXECUTE, return_value=ok) as execute:
            with self.captureOnCommitCallbacks(execute=False) as callbacks:
                response = self._post_submit()
            self.assertEqual(response.status_code, 200)
            self.assertTrue(response.json()["finished"])
            execute.assert_not_called()  # təhvil sorğusu Piston-u gözləmir
            self.attempt.refresh_from_db()
            self.assertTrue(self.attempt.is_finished)
            self.assertFalse(self.attempt.checked_by_teacher)
            self.assertTrue(callbacks)
            for callback in callbacks:  # jurnal sync + on_commit → Celery (testdə eager)
                callback()
        execute.assert_called_once()
        self.attempt.refresh_from_db()
        self.assertTrue(self.attempt.checked_by_teacher)
        self.assertEqual(self.attempt.teacher_score, 100)
        final = CodingSubmission.objects.get(attempt=self.attempt, is_final=True)
        self.assertEqual(final.score, 100)
        self.assertEqual(final.execution_status, CodingSubmission.STATUS_SUCCESS)

    @override_settings(CODING_GRADING_PARALLEL_CASES=3)
    def test_parallel_cases_keep_case_order_and_scores(self):
        CodingTestCase.objects.filter(coding_question=self.coding_question).delete()
        for value in ("1", "2", "3"):
            CodingTestCase.objects.create(
                coding_question=self.coding_question,
                input_data=value,
                expected_output=f"{value}\n",
                visibility=CodingTestCase.VISIBILITY_HIDDEN,
                point_value=10,
            )
        with self.captureOnCommitCallbacks(execute=False):
            self._post_submit()

        def echo(**kwargs):  # 2-ci keys səhv cavab verir
            out = "x" if kwargs["stdin"] == "2" else kwargs["stdin"]
            return ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output=f"{out}\n")

        with patch(FACADE_EXECUTE, side_effect=echo) as execute:
            self.assertEqual(grade_deferred_attempt(self.attempt.pk), "graded")
        self.assertEqual(execute.call_count, 3)
        final = CodingSubmission.objects.get(attempt=self.attempt, is_final=True)
        self.assertEqual([case["passed"] for case in final.test_results], [True, False, True])
        self.attempt.refresh_from_db()
        self.assertEqual((self.attempt.teacher_score, self.attempt.correct_count, self.attempt.wrong_count), (20, 2, 1))

    def test_deferred_grading_keeps_teacher_manual_score(self):
        with self.captureOnCommitCallbacks(execute=False):
            self._post_submit()
        ExamAttempt.objects.filter(pk=self.attempt.pk).update(checked_by_teacher=True, teacher_score=55)
        with patch(FACADE_EXECUTE) as execute:
            self.assertEqual(grade_deferred_attempt(self.attempt.pk), "skipped")
        execute.assert_not_called()
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.teacher_score, 55)

    def test_runner_down_raises_for_retry_and_writes_no_score(self):
        with self.captureOnCommitCallbacks(execute=False):
            self._post_submit()
        down = ExecutionResult(status=CodingSubmission.STATUS_SANDBOX_UNAVAILABLE, error="down")
        with patch(FACADE_EXECUTE, return_value=down), self.assertRaises(RunnerUnavailable):
            grade_deferred_attempt(self.attempt.pk)
        self.attempt.refresh_from_db()
        self.assertFalse(self.attempt.checked_by_teacher)
        self.assertIsNone(self.attempt.teacher_score)


@override_settings(CACHES=LOCMEM)
class SyncSubmitRunnerDownTests(_SubmitMixin, TestCase):
    def setUp(self):
        cache.clear()
        self._build("syncdown")
        self._add_hidden_case()

    def test_runner_down_does_not_auto_check_attempt_with_zero(self):
        down = ExecutionResult(status=CodingSubmission.STATUS_SANDBOX_UNAVAILABLE, error="down")
        with patch(FACADE_EXECUTE, return_value=down):
            response = self._post_submit()
        self.assertEqual(response.status_code, 200)
        self.attempt.refresh_from_db()
        self.assertTrue(self.attempt.is_finished)
        self.assertFalse(self.attempt.checked_by_teacher)
        self.assertIsNone(self.attempt.teacher_score)

    def test_sync_submit_still_grades_inline(self):
        ok = ExecutionResult(status=CodingSubmission.STATUS_SUCCESS, output="1\n")
        with patch(FACADE_EXECUTE, return_value=ok):
            self._post_submit()
        self.attempt.refresh_from_db()
        self.assertTrue(self.attempt.checked_by_teacher)
        self.assertEqual(self.attempt.teacher_score, 100)
