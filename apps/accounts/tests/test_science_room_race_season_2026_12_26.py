"""Laboratoriya yarışı (2026-12-26): semestrin qalibləri, fakültələrarası cədvəl, məxfilik və söndürmə açarı."""

from datetime import date, timedelta

from django.core.cache import cache
from django.utils import timezone

from apps.announcements.tests.world import member
from apps.labs.models import RaceAward, RacePlayer
from apps.labs.race import board, season
from core.rls import bypass_rls

from .test_science_room_race_2026_12_25 import RaceBase, _switch


class SeasonWindowTests(RaceBase):
    def test_semesters_follow_the_calendar(self):
        fall = season.season_of(date(2026, 12, 26))
        self.assertEqual(
            (fall.kind, fall.start, fall.end, fall.year), ("fall", date(2026, 9, 1), date(2027, 1, 31), "2026/2027")
        )
        self.assertEqual(season.season_of(date(2027, 1, 31)), fall)
        spring = season.season_of(date(2027, 2, 1))
        self.assertEqual(
            (spring.kind, spring.start, spring.end, spring.year),
            ("spring", date(2027, 2, 1), date(2027, 8, 31), "2026/2027"),
        )
        self.assertEqual(season.pick("previous", date(2027, 2, 1)), fall)
        self.assertEqual(season.pick("previous", date(2026, 12, 26)).start, date(2026, 2, 1))
        self.assertEqual(season.pick("nonsense", date(2026, 12, 26)), fall)

    def test_board_has_a_semester_period(self):
        self.assertIn("semester", board.PERIODS)
        start = board.period_start("semester")
        self.assertEqual(
            start.date() if hasattr(start, "date") else start, season.season_of(timezone.localdate()).start
        )
        self.finish(self.s1)
        self.join(self.s1)
        data = self.board(self.s1, period="semester")
        self.assertEqual((data["period"], [row["points"] for row in data["rows"]]), ("semester", [150]))


class SeasonWinnersTests(RaceBase):
    def winners(self, user, **query):
        res = self.call(user, "race_season", query=query)
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()

    def test_podium_shows_only_joined_students_and_faculties_count_everyone(self):
        self.finish(self.s1)  # 150 xal, 1-ci yer; qoşulmayıb
        self.finish(self.s2)  # 130 xal, 2-ci yer
        self.join(self.s2, display="nick", nickname="Neytron")
        data = self.winners(self.s1)
        self.assertEqual(
            [(row["rank"], row["name"], row["points"], row["me"]) for row in data["podium"]],
            [(1, "Neytron", 130, False)],
        )
        self.assertEqual([(row["room"], row["name"]) for row in data["rooms"]], [("physics", "Neytron")])
        faculties = data["faculties"]
        self.assertEqual(
            [(f["rank"], f["points"], f["players"], f["average"]) for f in faculties],
            [(1, 150, 1, 150), (2, 130, 1, 130)],
        )
        self.assertEqual([f["mine"] for f in faculties], [True, False])
        body = str(data)
        self.assertNotIn(self.s1.last_name, body, "qoşulmayan tələbənin adı heç yerdə yoxdur")
        self.assertNotIn(self.s2.last_name, body, "ləqəblə qoşulanın əsl adı görünmür")
        self.assertNotIn("user", data["podium"][0])
        self.assertNotIn("id", faculties[0])
        mine = self.winners(self.s2)
        self.assertTrue(mine["podium"][0]["me"])
        self.assertEqual([f["mine"] for f in mine["faculties"]], [False, True])

    def test_leaving_removes_the_name_at_once(self):
        self.finish(self.s1)
        self.join(self.s1)
        self.assertEqual(len(self.winners(self.s2)["podium"]), 1)
        self.call(self.s1, "race_leave", data={})
        data = self.winners(self.s2)
        self.assertEqual((data["podium"], data["rooms"]), ([], []))
        self.assertEqual(data["faculties"][0]["points"], 150)

    def test_points_outside_the_semester_are_not_counted(self):
        self.finish(self.s1)
        self.join(self.s1)
        current = season.pick("current")
        old = board.day_start(current.start - timedelta(days=10))
        with bypass_rls():
            RaceAward.objects.filter(player__user=self.s1).update(created_at=old)
        cache.clear()
        now = self.winners(self.s1)
        self.assertEqual((now["podium"], now["faculties"], now["season"]["which"]), ([], [], "current"))
        past = self.winners(self.s1, which="previous")
        self.assertEqual((past["season"]["over"], past["season"]["days_left"]), (True, 0))
        self.assertEqual([row["points"] for row in past["podium"]], [150])
        self.assertEqual(past["faculties"][0]["points"], 150)

    def test_podium_is_three_and_inactive_students_drop_out(self):
        with bypass_rls():
            extra = [member(self.org, f"season_x{n}", "student") for n in range(3)]
        for user in (self.s1, self.s2, *extra):
            self.finish(user)
            self.join(user)
        self.assertEqual([row["rank"] for row in self.winners(self.s1)["podium"]], [1, 2, 3])
        self.s1.is_active = False
        self.s1.save(update_fields=["is_active"])
        cache.clear()
        data = self.winners(self.s2)
        self.assertNotIn(self.s1.last_name, str(data))
        self.assertEqual(len(data["podium"]), 3)

    def test_staff_can_look_but_is_never_listed(self):
        self.finish(self.s1)
        data = self.winners(self.teacher)
        self.assertEqual([f["mine"] for f in data["faculties"]], [False])
        self.assertFalse(RacePlayer.objects.filter(user=self.teacher).exists())

    def test_switch_off_closes_the_screen(self):
        first, second = _switch(False)
        with first, second:
            res = self.call(self.s1, "race_season")
            self.assertEqual((res.status_code, res.json()["error"]), (404, "off"))
