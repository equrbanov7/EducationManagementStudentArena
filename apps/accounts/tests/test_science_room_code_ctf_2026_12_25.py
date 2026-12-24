"""Kod otağı və CTF otağının API-si (2026-12-25).

Kod icrası: söndürmə açarı, imtahan önceliyi, açıq imtahan cəhdi, istifadəçi və ümumi hədlər, publik icra serverinə
göndərməmək, gizli testlərin sızmaması. CTF: cavabın serverdə yoxlanması, cəhd kilidi, ipucunun qiyməti, view-as.
"""

import json
from datetime import timedelta
from types import SimpleNamespace
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.exams.services import lab_runner
from apps.exams.services.coding_runtime import ExecutionResult
from apps.labs.models import ScienceChallengeProgress
from apps.labs.science import code_tasks, ctf

User = get_user_model()
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "lab-code-ctf"}}
EXECUTE = "apps.exams.services.coding_runtime.execute_code"


@override_settings(CACHES=LOCMEM)
class _Base(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sr_code", "sr_code@example.com", "StrongPass123!")
        self.client.force_login(self.user)
        patcher = mock.patch("apps.accounts.views.science_room_saves.profile_section_allowed", return_value=True)
        self.section_allowed = patcher.start()
        self.addCleanup(patcher.stop)
        cache.clear()
        self.addCleanup(cache.clear)

    def post(self, name, data, *args):
        return self.client.post(
            reverse(f"accounts:{name}", args=args), data=json.dumps(data), content_type="application/json"
        )


@override_settings(CODING_EXECUTION_BACKEND="piston", CODING_PISTON_URL="http://piston:2000/api/v2")
class CodeRoomApiTests(_Base):
    def setUp(self):
        super().setUp()
        patcher = mock.patch(EXECUTE, side_effect=self.execute)
        self.runner = patcher.start()
        self.addCleanup(patcher.stop)
        self.answer = lambda stdin: ExecutionResult(status="success", output=stdin.upper(), execution_time_ms=12)

    def execute(self, *, language, files, stdin, time_limit_seconds, memory_limit_mb):
        self.assertLessEqual(time_limit_seconds, 3)
        return self.answer(stdin)

    def run_code(self, **extra):
        return self.post("science_code_run", {"language": "python", "code": "print(1)", "stdin": "salam", **extra})

    def test_state_lists_tasks_without_hidden_tests(self):
        data = self.client.get(reverse("accounts:science_code")).json()
        self.assertEqual(len(data["tasks"]), len(code_tasks.TASKS))
        self.assertEqual(data["paused"], "")
        self.assertEqual(set(data["languages"]), {"python", "javascript", "cpp", "java"})
        self.assertIsInstance(data["tasks"][0]["tests"], int)

    def test_run_returns_the_sandbox_result(self):
        res = self.run_code()
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["result"]["output"], "SALAM")
        kwargs = self.runner.call_args.kwargs
        self.assertEqual(kwargs["files"][0]["name"], "main.py")

    def test_login_section_and_view_as(self):
        self.section_allowed.return_value = False
        self.assertEqual(self.run_code().status_code, 403)
        self.client.logout()
        self.assertEqual(self.run_code().status_code, 302)
        self.runner.assert_not_called()

    def test_validation_does_not_reach_the_runner(self):
        self.assertEqual(self.run_code(language="html").json()["error"], "language")
        self.assertEqual(self.run_code(code="  \n").json()["error"], "empty")
        self.assertEqual(self.run_code(code="ə" * lab_runner.MAX_CODE_BYTES).json()["error"], "too_long")
        self.assertEqual(self.run_code(stdin="a" * 9000).json()["error"], "stdin")
        self.runner.assert_not_called()

    def test_off_switch(self):
        with mock.patch.object(lab_runner, "lab_code_enabled", return_value=False):
            res = self.run_code()
            self.assertEqual((res.status_code, res.json()["error"]), (503, "paused"))
            self.assertTrue(self.client.get(reverse("accounts:science_code")).json()["paused"])
        with override_settings(LAB_CODE_RUNNER_ENABLED=False):
            self.assertEqual(self.run_code().status_code, 503)
        self.runner.assert_not_called()

    def test_running_exam_pauses_the_lab(self):
        lab_runner.mark_exam_activity()
        self.assertEqual(self.run_code().json()["error"], "paused")
        self.runner.assert_not_called()

    def test_exam_mark_never_raises(self):
        with mock.patch.object(lab_runner.cache, "set", side_effect=RuntimeError("redis")):
            lab_runner.mark_exam_activity()

    def test_user_with_an_open_exam_attempt_cannot_run(self):
        with mock.patch.object(lab_runner, "user_has_open_exam_attempt", return_value=True):
            self.assertEqual(self.run_code().json()["error"], "exam")
        self.runner.assert_not_called()

    def test_public_runner_is_never_used(self):
        with override_settings(CODING_PISTON_URL="https://emkc.org/api/v2/piston"):
            self.assertEqual(self.run_code().json()["error"], "unavailable")
        with override_settings(CODING_EXECUTION_BACKEND="disabled"):
            self.assertEqual(self.run_code().json()["error"], "unavailable")
        self.runner.assert_not_called()

    @override_settings(LAB_CODE_RUNS_PER_MINUTE=2)
    def test_rate_limit_is_per_user_and_does_not_touch_exam_counters(self):
        self.assertEqual([self.run_code().status_code for _ in range(3)], [200, 200, 429])
        self.assertGreater(int(self.run_code()["Retry-After"]), 0)
        self.client.force_login(User.objects.create_user("sr_two", "sr_two@example.com", "StrongPass123!"))
        self.assertEqual(self.run_code().status_code, 200)

    @override_settings(LAB_CODE_RUNS_PER_DAY=1)
    def test_daily_limit(self):
        self.run_code()
        self.assertEqual(self.run_code().json()["error"], "daily")

    def test_only_one_run_per_user_and_a_small_shared_cap(self):
        cache.add(f"{lab_runner._USER_LOCK_PREFIX}{self.user.pk}", "x", 30)
        self.assertEqual(self.run_code().json()["error"], "running")
        cache.delete(f"{lab_runner._USER_LOCK_PREFIX}{self.user.pk}")
        for n in range(lab_runner.max_concurrent()):
            cache.add(f"{lab_runner._SLOT_PREFIX}{n}", "x", 30)
        self.assertEqual(self.run_code().json()["error"], "busy")
        self.runner.assert_not_called()
        self.assertIsNone(cache.get(f"{lab_runner._USER_LOCK_PREFIX}{self.user.pk}"), "imtinada yer boşalır")

    def test_lab_takes_at_most_a_quarter_of_the_exam_capacity(self):
        with override_settings(CODING_RUNNER_MAX_CONCURRENT=16, LAB_CODE_MAX_CONCURRENT=50):
            self.assertEqual(lab_runner.max_concurrent(), 4)
        with override_settings(CODING_RUNNER_MAX_CONCURRENT=2, LAB_CODE_MAX_CONCURRENT=2):
            self.assertEqual(lab_runner.max_concurrent(), 1)

    def test_full_exam_gate_refuses_instead_of_waiting(self):
        def busy(_stdin):
            lab_runner.runner_gate._state.get().busy = True
            self.assertEqual(lab_runner.runner_gate._state.get().wait_seconds, 0)
            return ExecutionResult(status="sandbox_unavailable", error="busy")

        self.answer = busy
        res = self.run_code()
        self.assertEqual((res.status_code, res.json()["error"]), (429, "busy"))

    def test_slots_are_released_after_a_crash(self):
        def crash(_stdin):
            raise RuntimeError("boom")

        self.answer = crash
        with self.assertRaises(RuntimeError):
            self.run_code()
        self.answer = lambda stdin: ExecutionResult(status="success", output="ok")
        self.assertEqual(self.run_code().status_code, 200)

    def check(self, task="cem", **extra):
        return self.post("science_code_check", {"task": task, "language": "python", "code": "x = 1", **extra})

    def test_check_solves_and_records_once(self):
        task = code_tasks.TASKS_BY_ID["cem"]
        self.answer = lambda stdin: ExecutionResult(status="success", output=task.solve(stdin) + "\n")
        data = self.check().json()
        self.assertTrue(data["solved"])
        self.assertEqual((data["passed"], data["total"]), (3, 3))
        first = ScienceChallengeProgress.objects.get(user=self.user, challenge="code:cem")
        self.answer = lambda stdin: ExecutionResult(status="success", output="səhv")
        self.assertFalse(self.check().json()["solved"])
        again = ScienceChallengeProgress.objects.get(user=self.user, challenge="code:cem")
        self.assertEqual((again.solved_at, again.points, again.attempts), (first.solved_at, task.points, 2))

    def test_check_stops_at_the_first_failure_and_hides_the_test(self):
        self.answer = lambda stdin: ExecutionResult(status="success", output=f"gizli {stdin}")
        res = self.check()
        self.assertEqual(self.runner.call_count, 1)
        data = res.json()
        self.assertEqual((data["status"], data["passed"], data["error"]), ("wrong_answer", 0, ""))
        self.assertNotIn("-7 7", res.content.decode())
        self.answer = lambda stdin: ExecutionResult(status="runtime_error", error="NameError: a")
        self.assertEqual(self.check().json()["error"], "NameError: a")
        self.assertEqual(self.check(task="yoxdur").status_code, 404)


class CtfRoomApiTests(_Base):
    def answer(self, pk, value):
        return self.post("science_ctf_answer", {"answer": value}, pk)

    def flag(self, pk):
        challenge = ctf.BY_ID[pk]
        return challenge.answer(challenge.puzzle(self.user.pk))

    def test_nothing_the_browser_can_fetch_contains_the_answer(self):
        for category in ctf.CATEGORIES:
            res = self.client.get(reverse("accounts:science_ctf"), {"category": category})
            data = res.json()
            self.assertEqual(len(data["challenges"]), sum(c.category == category for c in ctf.CHALLENGES))
            for item in data["challenges"]:
                self.assertNotIn(self.flag(item["id"]), res.content.decode())
                self.assertEqual(item["hints"], [])
                self.assertNotIn("why", item)
                detail = self.client.get(reverse("accounts:science_ctf_detail", args=[item["id"]]))
                self.assertEqual(detail.status_code, 200)
                self.assertNotIn(self.flag(item["id"]), detail.content.decode())
                file = self.client.get(reverse("accounts:science_ctf_file", args=[item["id"]]))
                self.assertEqual(file.status_code, 200 if item["has_file"] else 404)
                if item["has_file"]:
                    self.assertIn("attachment", file["Content-Disposition"])
                    self.assertIn("no-store", file["Cache-Control"])

    def test_correct_answer_opens_the_explanation_and_counts_once(self):
        data = self.answer("caesar", self.flag("caesar")).json()
        self.assertEqual(data["result"], "correct")
        self.assertTrue(data["state"]["why"] and data["state"]["protect"])
        self.assertEqual(self.answer("caesar", "WCU{x}").json()["result"], "already")
        listing = self.client.get(reverse("accounts:science_ctf"), {"category": "crypto"}).json()
        self.assertEqual((listing["score"], listing["solved"]), (50, 1))

    def test_five_wrong_answers_lock_the_challenge_even_for_the_right_one(self):
        results = [self.answer("safe", f"WCU{{000{n}}}").json() for n in range(5)]
        self.assertEqual({r["result"] for r in results}, {"wrong"})
        self.assertGreater(results[-1]["state"]["locked_for"], 500)
        self.assertEqual(self.answer("safe", self.flag("safe")).json()["result"], "locked")
        row = ScienceChallengeProgress.objects.get(user=self.user, challenge="ctf:safe")
        self.assertEqual(row.attempts, 5)
        row.locked_until = timezone.now() - timedelta(seconds=1)
        row.save()
        self.assertEqual(self.answer("safe", self.flag("safe")).json()["result"], "correct")

    def test_hints_open_one_by_one_and_cost_points(self):
        states = [self.post("science_ctf_hint", {}, "xor").json()["state"] for _ in range(4)]
        self.assertEqual([len(s["hints"]) for s in states], [1, 2, 3, 3])
        self.assertEqual([s["worth"] for s in states], [80, 60, 40, 40])
        self.answer("xor", self.flag("xor"))
        self.assertEqual(ScienceChallengeProgress.objects.get(user=self.user, challenge="ctf:xor").points, 40)

    def test_another_users_answer_does_not_work(self):
        other = User.objects.create_user("sr_ctf2", "sr_ctf2@example.com", "StrongPass123!")
        challenge = ctf.BY_ID["onion"]
        self.assertEqual(self.answer("onion", challenge.answer(challenge.puzzle(other.pk))).json()["result"], "wrong")

    def test_bad_requests(self):
        for value in ("", "   ", "a" * 200, 5, None):
            self.assertEqual(self.answer("xor", value).status_code, 400)
        self.assertEqual(self.answer("yoxdur", "a").status_code, 404)
        self.assertFalse(ScienceChallengeProgress.objects.exists())

    def test_simulated_site(self):
        res = self.post("science_ctf_sim", {"path": "/robots.txt"}, "robots")
        self.assertIn("Disallow", res.json()["page"]["source"])
        self.assertEqual(self.post("science_ctf_sim", {"path": "/"}, "xor").status_code, 404)
        odd = {"path": ["x"], "cookies": "x", "form": {"ad": 5}, "method": "POST"}
        self.assertEqual(self.post("science_ctf_sim", odd, "sqli").json()["page"]["status"], 200)

    def test_view_as_cannot_write(self):
        from apps.accounts.views import science_room_ctf

        request = SimpleNamespace(user=self.user, is_view_as=True)
        self.assertEqual(science_room_ctf._guard(request, write=True).status_code, 403)
        self.assertIsNone(science_room_ctf._guard(request))
        self.section_allowed.return_value = False
        cache.clear()
        self.assertEqual(self.client.get(reverse("accounts:science_ctf")).status_code, 403)
