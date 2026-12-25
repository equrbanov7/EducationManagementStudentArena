"""Laboratoriya yarışı (2026-12-25): xal, ilk tapanlar, reytinqin məxfiliyi, viktorina, açar və tenant izolyasiyası."""

import json
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from io import StringIO
from pathlib import Path
from unittest import mock

from django.core.cache import cache
from django.core.management import call_command
from django.db import DatabaseError, close_old_connections, connection, transaction
from django.test import RequestFactory, TestCase, TransactionTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

import pytest

from apps.announcements.tests.world import build_world, member
from apps.audit.models import AuditLog
from apps.labs import race as race_package
from apps.labs.models import (
    RaceAward,
    RacePlayer,
    RaceQuiz,
    RaceResult,
    ScienceChallengeProgress,
    ScienceRoomSave,
)
from apps.labs.models.science_room import SCIENCE_EXPERIMENTS
from apps.labs.race import awards
from apps.labs.race import board as board_module
from apps.labs.race import catalog, players, quiz, stats
from apps.labs.race.quiz_bank import BANK, BY_ID
from apps.labs.science import ctf
from apps.organizations.models import Membership
from apps.registrar.models import StudentAcademicRecord
from core.rls import bypass_rls

LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "lab-race"}}
CARDS = Path(race_package.__file__).resolve().parents[1] / "templates" / "labs" / "science_room"
PENDULUM = [f"t{n}" for n in range(6)]


def _switch(value):
    return mock.patch("apps.labs.race.catalog.enabled", return_value=value), mock.patch(
        "apps.labs.race.service.enabled", return_value=value
    )


@override_settings(CACHES=LOCMEM)
class RaceBase(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.world = build_world("race")
        cls.org = cls.world["org"]
        cls.s1, cls.s2, cls.teacher = cls.world["s1"], cls.world["s2"], cls.world["t1"]

    def setUp(self):
        patcher = mock.patch("apps.accounts.views.science_room_saves.profile_section_allowed", return_value=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        cache.clear()
        self.addCleanup(cache.clear)

    def call(self, user, name, *args, data=None, query=None):
        self.client.force_login(user)
        url = reverse(f"accounts:science_{name}", args=args)
        with self.captureOnCommitCallbacks(execute=True):
            if data is None:
                return self.client.get(url, query or {})
            return self.client.post(url, data=json.dumps(data), content_type="application/json")

    def save(self, user, tasks, experiment="pendulum"):
        body = {"experiment": experiment, "autosave": True, "state": {"v": 1, "data": {}, "tasks": tasks}}
        res = self.call(user, "saves", data=body)
        self.assertEqual(res.status_code, 200, res.content)
        return res.json().get("race")

    def finish(self, user, experiment="pendulum", minutes=10):
        """Təcrübə ``minutes`` dəqiqə əvvəl açılıb, indi hamısı bitir."""
        key = awards._open_key(user, self.org, experiment)
        cache.set(key, timezone.now() - timedelta(minutes=minutes), 600)
        return self.save(user, [f"t{n}" for n in range(catalog.EXPERIMENTS[experiment][1])], experiment)

    def join(self, user, **data):
        res = self.call(user, "race_join", data={"display": "name", **data})
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()

    def board(self, user, **query):
        return self.call(user, "race_board", query=query).json()


class AwardTests(RaceBase):
    def test_tasks_finish_and_first_place_are_awarded_once(self):
        cache.set(awards._open_key(self.s1, self.org, "pendulum"), timezone.now() - timedelta(minutes=5), 600)
        self.assertEqual(self.save(self.s1, ["a", "b", "b"])["earned"], 20)
        self.assertIsNone(self.save(self.s1, ["a", "b"]))
        self.assertIsNone(self.save(self.s1, []))
        done = self.save(self.s1, PENDULUM)
        self.assertEqual((done["earned"], done["finished"], done["place"]), (40 + 40 + 50, True, 1))
        cache.clear()  # keş itəndə də təkrar xal yoxdur
        self.assertIsNone(self.save(self.s1, PENDULUM))
        player = RacePlayer.objects.get(user=self.s1)
        self.assertEqual(player.points, 150)
        self.assertEqual(sum(player.awards.values_list("points", flat=True)), 150)

    def test_claims_are_capped_and_junk_is_ignored(self):
        many = [f"x{n}" for n in range(500)] + [None, 5, {"a": 1}]
        self.assertEqual(self.save(self.s1, many)["earned"], 6 * 10 + 40)
        for junk in (None, "abc", {"a": 1}, [[1]], 7):
            self.assertIsNone(self.save(self.s1, junk, "circuit"))
        self.assertIsNone(self.save(self.s1, ["a"], "code_free"))

    def test_places_go_to_three_students_and_not_to_the_implausibly_fast(self):
        with bypass_rls():
            others = [member(self.org, f"race_x{n}", "student") for n in range(4)]
        fast = self.finish(self.s1, minutes=0)
        self.assertEqual((fast["finished"], fast["place"], fast["earned"]), (True, None, 100))
        self.assertEqual([self.finish(user)["place"] for user in others], [1, 2, 3, None])

    def test_one_student_cannot_take_every_first_place(self):
        names = [name for name in catalog.EXPERIMENTS if not name.startswith(("code_", "ctf_"))][:5]
        got = [self.finish(self.s1, name)["place"] for name in names]
        self.assertEqual(got, [1, 1, 1, None, None])
        self.assertEqual(self.finish(self.s2, names[4])["place"], 1)

    def test_work_finished_before_the_race_earns_points_but_no_place(self):
        state = {"v": 1, "data": {}, "tasks": PENDULUM}
        ScienceRoomSave.objects.create(user=self.s1, experiment="pendulum", is_autosave=True, state=state)
        old = self.finish(self.s1)
        self.assertEqual((old["earned"], old["place"]), (100, None))
        self.assertEqual(self.finish(self.s2)["place"], 1)

    def test_ctf_solved_before_the_race_gets_no_place(self):
        past = timezone.now() - timedelta(days=2)
        for item in ctf.CHALLENGES:
            if item.category == "crypto":
                ScienceChallengeProgress.objects.create(user=self.s1, challenge=f"ctf:{item.id}", solved_at=past)
        old = self.finish(self.s1, "ctf_crypto")
        self.assertEqual((old["finished"], old["place"]), (True, None))

    def test_forged_points_can_be_voided(self):
        self.finish(self.s1)
        self.join(self.s1)
        player = RacePlayer.objects.get(user=self.s1)
        args = ["lab_race_void", str(player.pk), "--reason", "skript"]
        call_command(*args, stdout=StringIO())
        player.refresh_from_db()
        self.assertEqual(player.points, 150)
        with self.captureOnCommitCallbacks(execute=True):
            call_command(*args, "--apply", stdout=StringIO())
        player.refresh_from_db()
        self.assertEqual((player.points, player.awards.count()), (0, 0))
        self.assertTrue(AuditLog.objects.filter(resource_type="RacePlayer", reason="skript").exists())
        cache.clear()
        self.assertIsNone(self.save(self.s1, PENDULUM))
        self.assertEqual(self.finish(self.s2)["place"], 1)

    def test_opening_time_comes_from_the_server(self):
        self.call(self.s1, "saves", query={"experiment": "pendulum"})
        opened = cache.get(awards._open_key(self.s1, self.org, "pendulum"))
        self.assertIsNotNone(opened)
        self.save(self.s1, ["a"])
        self.assertEqual(RaceResult.objects.get().started_at, opened)

    def test_ctf_and_code_count_only_what_the_server_checked(self):
        self.assertIsNone(self.save(self.s1, ["caesar", "onion", "xor", "vigenere", "rsa"], "ctf_crypto"))
        challenge = ctf.BY_ID["caesar"]
        flag = challenge.answer(challenge.puzzle(self.s1.pk))
        wrong = self.call(self.s1, "ctf_answer", "caesar", data={"answer": "WCU{x}"}).json()
        self.assertNotIn("race", wrong)
        right = self.call(self.s1, "ctf_answer", "caesar", data={"answer": flag}).json()
        self.assertEqual((right["result"], right["race"]["earned"]), ("correct", 10))
        again = self.call(self.s1, "ctf_answer", "caesar", data={"answer": flag}).json()
        self.assertNotIn("race", again)

    def test_staff_never_gets_a_row(self):
        with bypass_rls():
            mixed = member(self.org, "race_mixed", "student")
            Membership.objects.create(
                user=mixed, organization=self.org, role=self.org.roles.get(name="teacher"), is_active=True
            )
        for user in (self.teacher, self.world["dean"], mixed):
            self.assertIsNone(self.save(user, PENDULUM))
            self.assertEqual(self.call(user, "race_join", data={"display": "name"}).status_code, 403)
            self.assertEqual(self.call(user, "race_quiz_start", data={}).status_code, 403)
        self.assertFalse(RacePlayer.objects.exists())

    def test_a_failure_in_the_race_does_not_lose_the_work(self):
        def broken(*args, **kwargs):
            with connection.cursor() as cursor:
                cursor.execute("SELECT * FROM no_such_table")

        with transaction.atomic(), mock.patch.object(awards, "_award", side_effect=broken):
            self.assertIsNone(self.save(self.s1, PENDULUM))
            self.assertEqual(len(ScienceRoomSave.objects.get(user=self.s1).state["tasks"]), 6)
        with mock.patch.object(players, "who", side_effect=DatabaseError("x")):
            self.assertIsNone(self.save(self.s2, PENDULUM))
        self.assertTrue(ScienceRoomSave.objects.filter(user=self.s2).exists())

    def test_repeated_autosave_makes_no_race_queries(self):
        self.save(self.s1, ["a", "b"])
        with CaptureQueriesContext(connection) as queries:
            self.save(self.s1, ["a", "b"])
        self.assertFalse([q for q in queries if "labs_race" in q["sql"]])

    def test_totals_match_the_cards(self):
        html = "\n".join(path.read_text(encoding="utf-8") for path in CARDS.glob("_cards_*.html"))
        html = re.sub(r"{% comment %}.*?{% endcomment %}", "", html, flags=re.S)
        cards = {}
        for tag in re.findall(r"<article[^>]*>", html):
            data = dict(re.findall(r'data-([a-z-]+)="([^"]*)"', tag))
            if data.get("experiment") in SCIENCE_EXPERIMENTS and int(data.get("task-total") or 0):
                cards[data["experiment"]] = (data["subject"], int(data["task-total"]))
        self.assertEqual({key: catalog.EXPERIMENTS.get(key) for key in cards}, cards)
        self.assertEqual(set(catalog.EXPERIMENTS) - set(cards), set(), "kartı olmayan təcrübə xal vermir")


class PrivacyTests(RaceBase):
    def test_only_joined_students_are_listed_and_leaving_is_immediate(self):
        self.finish(self.s1)
        self.finish(self.s2)
        mine = self.board(self.s1)
        self.assertEqual((mine["rows"], mine["total"]), ([], 0))
        self.assertEqual((mine["me"]["joined"], mine["me"]["points"], mine["me"]["rank"]), (False, 150, 1))
        firsts = self.call(self.s2, "race_firsts").json()["firsts"]["pendulum"]
        self.assertEqual((firsts["places"], firsts["free"]), ([], [3]))
        self.join(self.s1)
        rows = self.board(self.s2)["rows"]
        self.assertEqual(
            [(r["name"], r["points"], r["group"], r["me"]) for r in rows], [("Ad race_s1", 150, "Qrup G1", False)]
        )
        self.assertEqual(len(self.call(self.s2, "race_firsts").json()["firsts"]["pendulum"]["places"]), 1)
        self.assertEqual(self.call(self.s1, "race_leave", data={}).status_code, 200)
        self.assertEqual(self.board(self.s2)["rows"], [])
        self.assertEqual(self.call(self.s2, "race_firsts").json()["firsts"]["pendulum"]["places"], [])
        self.assertEqual(RacePlayer.objects.get(user=self.s1).points, 150)

    def test_nickname_hides_the_name_everywhere(self):
        self.finish(self.s1)
        self.join(self.s1, display="nick", nickname="  Neytron   7 ")
        for user in (self.s2, self.teacher):
            for name in ("race", "race_board", "race_firsts"):
                body = self.call(user, name).content.decode()
                self.assertIn("Neytron 7", body)
                self.assertNotIn("race_s1", body)

    def test_nickname_validation_and_uniqueness(self):
        bad = (
            "",
            "ab",
            "x" * 21,
            "<b>a</b>",
            "a&b c",
            "12345",
            "Rektor",
            "Dekan 1",
            "Admin_1",
            "RIM",
            "Rim 1",
            "SISTEM",
            "WCU rəsmi",
            None,
            "a\u202eb",
        )
        for nickname in bad:
            res = self.call(self.s1, "race_join", data={"display": "nick", "nickname": nickname})
            self.assertEqual(res.status_code, 400, nickname)
        self.assertEqual(self.call(self.s1, "race_join", data={"display": "root"}).status_code, 400)
        self.join(self.s1, display="nick", nickname="Kvant")
        taken = self.call(self.s2, "race_join", data={"display": "nick", "nickname": "kvant"})
        self.assertEqual(taken.status_code, 400)
        self.assertIsNone(players.find_player(self.s2, self.org))

    def test_moderator_resets_a_nickname_without_revealing_the_name(self):
        self.finish(self.s1)
        self.join(self.s1, display="nick", nickname="Kvant")
        row = self.board(self.teacher)["rows"][0]
        self.assertTrue(row["nick"])
        self.assertNotIn("id", self.board(self.s2)["rows"][0])
        self.assertEqual(self.call(self.s2, "race_reset", row["id"], data={}).status_code, 403)
        with mock.patch.object(players, "create_notification") as notify:
            self.assertEqual(self.call(self.teacher, "race_reset", row["id"], data={}).status_code, 200)
        self.assertEqual(notify.call_args.kwargs["recipient"], self.s1)
        self.assertEqual(self.board(self.s2)["rows"][0]["name"], "Adsız iştirakçı")
        self.assertEqual(self.call(self.teacher, "race_reset", row["id"], data={}).status_code, 404)

    def test_other_university_sees_nothing(self):
        other = build_world("raceb")
        self.finish(self.s1)
        self.join(self.s1, display="nick", nickname="Kvant")
        player = RacePlayer.objects.get(user=self.s1)
        self.assertEqual(self.board(other["s1"])["rows"], [])
        self.assertEqual(self.call(other["s1"], "race_firsts").json()["firsts"], {})
        self.assertEqual(self.call(other["t1"], "race_reset", player.pk, data={}).status_code, 404)
        self.assertEqual(self.call(other["t1"], "race_staff").json()["people"]["players"], 0)
        # Eyni təcrübədə birinci yer hər universitetdə ayrıdır.
        cache.set(awards._open_key(other["s1"], other["org"], "pendulum"), timezone.now() - timedelta(hours=1), 600)
        self.assertEqual(self.save(other["s1"], PENDULUM)["place"], 1)

    def test_staff_totals_have_no_names_and_need_the_key(self):
        self.finish(self.s1)
        res = self.call(self.teacher, "race_staff")
        self.assertEqual(res.json()["rooms"], [{"room": "physics", "students": 1, "finished": 1, "tasks": 6}])
        self.assertNotIn("race_s1", res.content.decode())
        self.assertEqual(self.call(self.s1, "race_staff").status_code, 403)
        self.assertEqual(self.call(self.teacher, "race_stats").status_code, 403)

    def test_view_as_does_not_write(self):
        from apps.accounts.views import science_room_race as views
        from apps.accounts.views.science_room_saves import science_saves

        def mark(request):
            request.is_view_as = True

        for view in (views.race_join, views.race_leave, views.race_quiz_start, views.race_quiz_answer):
            request = RequestFactory().post("/", data="{}", content_type="application/json")
            request.user, request.organization = self.s1, self.org
            mark(request)
            self.assertEqual(view(request).status_code, 403)
        request = RequestFactory().get("/", {"experiment": "pendulum"})
        request.user, request.organization = self.s1, self.org
        mark(request)
        science_saves(request)
        self.assertIsNone(cache.get(awards._open_key(self.s1, self.org, "pendulum")))
        self.assertFalse(RacePlayer.objects.exists())


class BoardTests(RaceBase):
    def test_scopes_periods_rooms_and_own_row(self):
        with bypass_rls():
            mate = member(self.org, "race_mate", "student")
            base = StudentAcademicRecord.objects.get(student=self.s1)
            StudentAcademicRecord.objects.create(
                organization=self.org, student=mate, program=base.program, curriculum=base.curriculum,
                group=base.group, admission_year=2025,
            )  # fmt: skip
        for user in (self.s1, self.s2, mate):
            self.join(user)
        self.finish(self.s2)
        self.finish(mate, "titration")
        self.save(self.s1, ["a"])
        names = lambda **q: [r["name"].split()[-1] for r in self.board(self.s1, **q)["rows"]]  # noqa: E731
        self.assertEqual(names(), ["race_s2", "race_mate", "race_s1"])
        self.assertEqual(names(scope="group"), ["race_mate", "race_s1"])
        self.assertEqual(names(scope="faculty"), ["race_mate", "race_s1"])
        self.assertEqual(names(room="chemistry"), ["race_mate"])
        me = self.board(self.s1)["me"]
        self.assertEqual((me["rank"], me["points"], me["gap"]), (3, 10, 141))
        RaceAward.objects.filter(player__user=self.s2).update(created_at=timezone.now() - timedelta(days=60))
        cache.clear()
        self.assertEqual(names(period="month"), ["race_mate", "race_s1"])
        self.assertEqual(names(period="all"), ["race_s2", "race_mate", "race_s1"])
        self.assertEqual(self.board(self.s1, period="x", scope="y", room="z")["period"], "week")

    def test_own_points_are_live_while_the_list_is_cached(self):
        for user in (self.s1, self.s2):
            self.join(user)
        self.save(self.s2, ["a", "b"])
        self.save(self.s1, ["a"])
        self.assertEqual(self.board(self.s1)["me"]["rank"], 2)
        self.save(self.s1, ["a", "b", "c"])
        again = self.board(self.s1)
        self.assertEqual((again["me"]["rank"], again["rows"][0]["me"], again["rows"][0]["points"]), (1, True, 30))

    def test_empty_cache_is_built_once_and_idle_leave_keeps_it(self):
        built = []

        def build():
            built.append(1)
            time.sleep(0.2)
            return ["x"]

        with ThreadPoolExecutor(12) as pool:
            rows = list(pool.map(lambda _n: board_module.cached("lab-race-test", 60, build), range(12)))
        self.assertEqual((len(built), rows), (1, [["x"]] * 12))
        version = players.board_version(self.org.pk)
        self.call(self.s1, "race_leave", data={})
        self.assertEqual(players.board_version(self.org.pk), version)

    def test_movement_compares_with_the_start_of_the_day(self):
        for user in (self.s1, self.s2):
            self.join(user)
        self.finish(self.s1)
        self.save(self.s2, ["a"])
        RaceAward.objects.update(created_at=timezone.now() - timedelta(days=1, minutes=1))
        self.finish(self.s2, "titration")
        self.finish(self.s2, "circuit")
        rows = self.board(self.s1, period="all")["rows"]
        self.assertEqual([(r["name"][-2:], r["move"]) for r in rows], [("s2", 1), ("s1", -1)])
        mine = self.board(self.s2, period="all")["me"]
        self.assertEqual((mine["rank"], mine["move"]), (1, 1))

    def test_query_count_does_not_grow_with_players(self):
        def measure():
            cache.clear()
            self.board(self.s1)  # kimlik keşi isinsin
            players.bump_board(self.org.pk)
            cache.set(f"labs:race:v:{self.org.pk}", timezone.now().timestamp(), None)
            self.client.force_login(self.s1)
            with CaptureQueriesContext(connection) as queries:
                self.client.get(reverse("accounts:science_race_board"))
                self.client.get(reverse("accounts:science_race_firsts"))
            return len([q for q in queries if "labs_race" in q["sql"]])

        self.join(self.s1)
        self.finish(self.s1)
        few = measure()
        with bypass_rls():
            people = [member(self.org, f"race_many{n}", "student") for n in range(8)]
        for user in people:
            self.join(user)
            self.finish(user, "titration")
        self.assertEqual(measure(), few)
        self.assertLessEqual(few, 6)


class QuizTests(RaceBase):
    def start(self, user=None):
        return self.call(user or self.s1, "race_quiz_start", data={}).json()["quiz"]

    def right_pick(self, user=None):
        row = RaceQuiz.objects.get(player__user=user or self.s1)
        return quiz.option_order(row.pk, row.questions[len(row.answers)]).index(0)

    def answer(self, number, pick, user=None):
        return self.call(user or self.s1, "race_quiz_answer", data={"number": number, "pick": pick})

    def test_bank_is_large_valid_and_covers_the_rooms(self):
        self.assertGreaterEqual(len(BANK), 150)
        self.assertEqual((len(BY_ID), len({q.text for q in BANK})), (len(BANK), len(BANK)))
        for question in BANK:
            self.assertEqual(len(set(question.options)), 4, question.id)
            self.assertTrue(question.why and question.text)
            self.assertIn(question.room, catalog.ROOMS)
        self.assertGreaterEqual(len({q.room for q in BANK}), 18)
        today = timezone.localdate()
        cycle = [i for n in range(len(BANK) // quiz.SIZE) for i in quiz.daily_ids(today + timedelta(days=n))]
        self.assertEqual(quiz.daily_ids(today), quiz.daily_ids(today))
        self.assertGreater(len(set(cycle)), len(cycle) * 0.6)
        self.assertGreaterEqual(len({BY_ID[i].room for i in quiz.daily_ids(today)}), 7)

    def test_answer_is_never_sent_before_it_is_given(self):
        ready = self.call(self.s1, "race_quiz").json()["quiz"]
        self.assertNotIn("question", ready)
        started = self.start()
        self.assertEqual(set(started["question"]), {"room", "text", "options", "elapsed"})
        row = RaceQuiz.objects.get()
        question = BY_ID[row.questions[0]]
        for name in ("race_quiz", "race", "race_stats"):
            body = self.call(self.s1, name).content.decode()
            for secret in (question.id, json.dumps(question.why)[1:-1], '"right"', '"why"'):
                self.assertNotIn(secret, body)
            for later in row.questions[1:]:
                self.assertNotIn(json.dumps(BY_ID[later].text)[1:-1], body)
        data = self.answer(0, self.right_pick()).json()
        self.assertEqual((data["result"]["ok"], data["result"]["why"]), (True, question.why))
        self.assertNotIn("question", data["quiz"])
        self.assertNotIn("review", data["quiz"])

    def test_each_question_once_and_one_attempt_a_day(self):
        self.start()
        self.assertEqual(self.answer(0, 9).status_code, 400)
        self.assertEqual(self.answer(0, True).status_code, 400)
        wrong = (self.right_pick() + 1) % 4
        data = self.answer(0, wrong).json()
        self.assertEqual((data["result"]["ok"], data["result"]["points"]), (False, 0))
        self.assertEqual(data["result"]["right"] == wrong, False)
        self.assertEqual(self.answer(0, data["result"]["right"]).status_code, 409)
        self.assertEqual(self.answer(1, 0).status_code, 409)  # növbəti sual hələ açılmayıb
        for number in range(1, 10):
            self.call(self.s1, "race_quiz_next", data={})
            self.assertEqual(self.answer(number, self.right_pick()).status_code, 200)
        final = self.start()
        self.assertEqual((final["state"], final["correct"], final["points"]), ("done", 9, 90))
        self.assertEqual(len(final["review"]), 10)
        self.assertEqual(self.answer(10, 0).status_code, 409)
        self.assertEqual(RaceQuiz.objects.count(), 1)
        self.assertEqual(RaceAward.objects.get().points, 90)
        self.assertEqual(RacePlayer.objects.get().points, 90)

    def test_server_time_decides_the_speed_bonus(self):
        self.start()
        row = RaceQuiz.objects.get()
        shown = timezone.now() - timedelta(seconds=100)
        RaceQuiz.objects.filter(pk=row.pk).update(shown_at=shown)
        self.call(self.s1, "race_quiz_next", data={})  # açıq sualın vaxtını sıfırlamır
        self.assertEqual(RaceQuiz.objects.get().shown_at, shown)
        self.assertEqual(self.answer(0, self.right_pick()).json()["result"]["points"], 6)
        self.assertEqual([quiz.speed_points(s) for s in (1, 15, 25, 39, 41)], [10, 9, 8, 7, 6])

    def test_order_differs_between_students(self):
        self.start()
        self.start(self.s2)
        one, two = RaceQuiz.objects.get(player__user=self.s1), RaceQuiz.objects.get(player__user=self.s2)
        self.assertEqual(set(one.questions), set(two.questions))
        orders = lambda row: [quiz.option_order(row.pk, q) for q in sorted(row.questions)]  # noqa: E731
        self.assertNotEqual(orders(one), orders(two))

    def test_rate_limit(self):
        self.start()
        with mock.patch("apps.accounts.views.science_room_race.WRITES_PER_MINUTE", 1):
            self.assertEqual(self.answer(0, 0).status_code, 429)


class SwitchAndStatsTests(RaceBase):
    def test_switch_off_hides_everything_and_the_lab_still_saves(self):
        page = reverse("accounts:science_room_page")
        self.client.force_login(self.s1)
        self.assertContains(self.client.get(page), "data-race-url")
        first, second = _switch(False)
        with first, second:
            self.assertIsNone(self.finish(self.s1))
            self.assertTrue(ScienceRoomSave.objects.filter(user=self.s1).exists())
            for name in ("race", "race_board", "race_firsts", "race_stats", "race_staff", "race_quiz"):
                res = self.call(self.s1, name)
                self.assertEqual((res.status_code, res.json()["error"]), (404, "off"))
            self.assertEqual(self.call(self.s1, "race_join", data={"display": "name"}).status_code, 404)
            body = self.client.get(page).content.decode()
            self.assertNotIn("data-race", body)
            self.assertNotIn("race/app.js", body)
            self.assertNotIn("race.css", body)
        self.assertFalse(RacePlayer.objects.exists())

    def test_switch_is_a_runtime_setting(self):
        from core import runtime_settings
        from core.runtime_settings_labs import KEY_RACE_ENABLED

        self.assertTrue(catalog.enabled())
        with mock.patch.object(runtime_settings, "get_bool", return_value=False) as read:
            self.assertFalse(catalog.enabled())
        read.assert_called_once_with(KEY_RACE_ENABLED)

    def test_statistics_and_badges(self):
        empty = self.call(self.s1, "race_stats").json()
        self.assertEqual((empty["points"], len(empty["days"]), len(empty["badges"])), (0, 28, 12))
        self.finish(self.s1)
        data = self.call(self.s1, "race_stats").json()
        got = {b["id"] for b in data["badges"] if b["value"] >= b["target"]}
        self.assertEqual(got, {"first_task", "first_lab", "finder"})
        self.assertEqual((data["points"], data["days"][-1]["points"], data["streak"]["now"]), (150, 150, 1))
        physics = next(r for r in data["rooms"] if r["room"] == "physics")
        self.assertEqual((physics["done"], physics["total"]), (1, catalog.ROOM_SIZES["physics"]))

    def test_streak(self):
        today = timezone.localdate()
        days = lambda *ago: {today - timedelta(days=n) for n in ago}  # noqa: E731
        self.assertEqual(stats.streak(set(), today), (0, 0))
        self.assertEqual(stats.streak(days(1, 2, 3), today), (3, 3))
        self.assertEqual(stats.streak(days(0, 2, 3, 4), today), (1, 3))
        self.assertEqual(stats.streak(days(2, 3), today), (0, 2))


@pytest.mark.postgres
class RacePolicyTests(RaceBase):
    def test_row_level_security_separates_universities(self):
        if connection.vendor != "postgresql":
            self.skipTest("RLS yalnız PostgreSQL-dədir")
        other = build_world("racec")
        self.finish(self.s1)
        self.start = self.call(self.s1, "race_quiz_start", data={})

        def visible(org):
            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SELECT set_config('app.bypass_rls', 'off', true)")
                    cursor.execute("SELECT set_config('app.current_org_id', %s, true)", [str(org.pk)])
                    cursor.execute("SET LOCAL ROLE rls_app_role")
                    counts = []
                    for table in ("raceplayer", "raceresult", "raceaward", "racequiz"):
                        cursor.execute(f"SELECT count(*) FROM labs_{table}")
                        counts.append(cursor.fetchone()[0])
                    cursor.execute("RESET ROLE")
            return counts

        self.assertTrue(all(visible(self.org)))
        self.assertEqual(visible(other["org"]), [0, 0, 0, 0])


@pytest.mark.postgres
@override_settings(CACHES=LOCMEM)
class SimultaneousTests(TransactionTestCase):
    def _run(self, jobs):
        barrier = threading.Barrier(len(jobs))

        def work(user):
            close_old_connections()
            try:
                with bypass_rls():
                    barrier.wait(timeout=10)
                    return awards.record(user, self.org, "pendulum", PENDULUM)
            finally:
                connection.close()

        with ThreadPoolExecutor(max_workers=len(jobs)) as pool:
            return [f.result(timeout=30) for f in [pool.submit(work, user) for user in jobs]]

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("Real row locks require PostgreSQL")
        cache.clear()
        self.world = build_world("racet")
        self.org = self.world["org"]

    def test_five_finishers_share_exactly_three_places(self):
        with bypass_rls():
            people = [member(self.org, f"racet_{n}", "student") for n in range(5)]
        for user in people:
            cache.set(awards._open_key(user, self.org, "pendulum"), timezone.now() - timedelta(minutes=9), 600)
        results = self._run(people)
        self.assertEqual(sorted(r["place"] or 9 for r in results), [1, 2, 3, 9, 9])
        self.assertEqual(sorted(r["earned"] for r in results), [100, 100, 120, 130, 150])

    def test_one_student_in_four_tabs_is_paid_once(self):
        user = self.world["s1"]
        cache.set(awards._open_key(user, self.org, "pendulum"), timezone.now() - timedelta(minutes=9), 600)
        results = [r for r in self._run([user] * 4) if r]
        self.assertEqual([r["earned"] for r in results], [150])
        with bypass_rls():
            self.assertEqual(RacePlayer.objects.get(user=user).points, 150)
            self.assertEqual(RaceAward.objects.count(), 3)
