"""«Avtomatik cədvəl» otağı korpusla birlikdə tanıyır (sahib 2026-12-23).

Əvvəl məşğul otaq yalnız adla tapılırdı: 2-ci korpusun «203»-ündəki dərs 1-ci korpusun «203»-ünü bağlayır,
öz otağı isə boş görünürdü.
"""

from __future__ import annotations

from django.test import TestCase, override_settings

from apps.exams.models import ExamRoom
from apps.registrar.models import ScheduleSlot
from apps.registrar.public import schedule_grid
from apps.timetable.constants import RunStatus
from apps.timetable.models import TimetableDraftSlot
from apps.timetable.services import review, runs
from apps.timetable.sources import context
from apps.timetable.sources.problem import build_problem
from apps.timetable.sources.scope import scope_groups
from apps.timetable.tests.fixtures import build_world, faculty_scope
from core.rls import bypass_rls

FAST = {"time_limit": 5, "max_iterations": 3000, "weekdays": [1, 2, 3, 4, 5]}


class RoomBuildingTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("rb")

    def _room(self, name, building, *, code="", **extra):
        return ExamRoom.objects.create(
            organization=self.w["org"], name=name, building=building, code=code or f"{building}-{name}", **extra
        )

    def _busy(self, room, building=""):
        """B-101 (əhatədən kənar) çərşənbə axşamı 1-ci cütdə ``room``-dadır."""
        first = schedule_grid.lesson_periods(self.w["org"])[0]
        ScheduleSlot.objects.create(
            organization=self.w["org"],
            offering=self.w["offerings"][("B-101", "ALQ")],
            weekday=2,
            start_time=first["start"],
            end_time=first["end"],
            room=room,
            room_building=building,
        )

    def _problem(self):
        groups = scope_groups(self.w["coordinator"], self.w["org"], faculty_scope(self.w))
        return build_problem(organization=self.w["org"], period=self.w["period"], groups=groups, params=FAST)

    def _held(self, problem) -> set:
        """Tutulmuş otaqların ``(ad, korpus)`` cütləri."""
        return {(problem.rooms[k]["label"], problem.rooms[k]["building"]) for k, _wk, _t in problem.instance.room_busy}

    def test_lesson_holds_the_room_of_its_own_building_only(self):
        with bypass_rls():
            self._room("203", "1")
            self._room("203", "2")
            self._busy("203", "2")
            problem = self._problem()
        self.assertEqual(self._held(problem), {("203", "2")})
        busy = {(problem.instance.buildings[b].label, n) for b, _wk, _t, n in problem.instance.building_busy}
        self.assertEqual(busy, {("2", 1)})

    def test_old_lesson_without_a_building_holds_every_namesake(self):
        with bypass_rls():
            self._room("203", "1")
            self._room("203", "2")
            self._room("204", "1")
            self._busy("203")
            problem = self._problem()
        self.assertEqual(self._held(problem), {("203", "1"), ("203", "2")})

    def test_old_lesson_in_a_unique_room_holds_it(self):
        with bypass_rls():
            self._room("203", "1")
            self._room("305", "2")
            self._busy("305")
            problem = self._problem()
        self.assertEqual(self._held(problem), {("305", "2")})

    def test_room_registered_twice_is_one_room(self):
        with bypass_rls():
            self._room("102", "1", code="a-102")
            self._room("102", "1", code="b-102", capacity=40)
            rooms = context.load_rooms(self.w["org"])
        self.assertEqual([(r["label"], r["building"], r["capacity"]) for r in rooms], [("102", "1", 40)])
        self.assertEqual(rooms[0]["keys"], {"102", "a-102", "b-102"})

    def test_group_building_matches_the_registry_despite_spelling(self):
        with bypass_rls():
            self._room("203", "korpus b")
            self._room("203", "Korpus A")
            org = self.w["org"]
            org.settings = {**(org.settings or {}), "campuses": [{"building": "Korpus B", "units": ["A-101", "A-102"]}]}
            org.save(update_fields=["settings"])
            problem = self._problem()
        labels = {b: building.label for b, building in enumerate(problem.instance.buildings)}
        seen = {
            labels.get(event.building)
            for event, meta in zip(problem.instance.events, problem.events)
            if str(self.w["groups"]["A-101"].pk) in {str(gid) for gid in meta["groups"]}
        }
        self.assertEqual(seen, {"korpus b"})

    @override_settings(CELERY_TASK_ALWAYS_EAGER=True)
    def test_review_shows_and_filters_rooms_with_their_building(self):
        with bypass_rls():
            one, two = self._room("203", "1"), self._room("203", "2")
            run = runs.create_run(
                actor=self.w["coordinator"],
                organization=self.w["org"],
                period=self.w["period"],
                scope=faculty_scope(self.w),
                params=FAST,
            )
            run = runs.start(run)
            self.assertEqual(run.status, RunStatus.DONE, run.error)
            keys = sorted(set(TimetableDraftSlot.objects.filter(run=run).values_list("event_key", flat=True)))[:2]
            TimetableDraftSlot.objects.filter(run=run).update(room="", room_ref="")
            for key, room in zip(keys, (one, two)):
                TimetableDraftSlot.objects.filter(run=run, event_key=key).update(room="203", room_ref=str(room.pk))
            events = review.events_of(review.draft_rows(run))
            options = [row["value"] for row in review.options(events)["rooms"]]
            chosen = review.select(events, run, review.VIEW_ROOM, "203 (Korpus 2)")
        self.assertEqual(options, ["203 (Korpus 1)", "203 (Korpus 2)"])
        self.assertEqual([event["key"] for event in chosen], [keys[1]])
