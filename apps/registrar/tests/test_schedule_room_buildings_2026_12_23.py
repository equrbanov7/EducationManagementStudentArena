"""Bir otaq eyni vaxtda bir dərsindir — otaq = ad + KORPUS (sahib 2026-12-23).

Nəyi qoruyur
------------
* «203» 1-ci korpusda tutulubsa 2-ci korpusun «203»-ü boşdur; korpusu bilinməyən köhnə dərs hər ikisini tutur;
* xəbərdarlıq otağı KİMİN tutduğunu yazır (qrup + müəllim + fənn; axında bütün qruplar), əhatədən kənar dərsdə də;
* boş otaqların sırası, tutulmuşların siyahısı; seçilmiş korpus; axın və əcnəbi qruplar otağı «tutmur»;
* korpus dərsdə saxlanır, köçürmədə və parkdan qayıdışda qalır, məcburi yerləşdirmə işləyir;
* server klientin göndərdiyi tutulmuş otağı rədd edir (409 + boş otaqlar); sorğu sayı slot sayından asılı deyil.
"""

from __future__ import annotations

import json

from django.db import connection
from django.test import SimpleTestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from apps.registrar import (
    schedule,
    schedule_conflicts,
    schedule_editor,
    schedule_editor_actions,
    schedule_manage,
    schedule_manage_actions,
    schedule_publish,
    schedule_rooms,
    schedule_suggest,
)
from apps.registrar.models import CourseOffering, ScheduleSlot, SlotKind, WeekType
from apps.registrar.schedule_buildings import BuildingIndex, building_label, room_label
from apps.registrar.tests.test_schedule_slot_instructor import _t
from apps.registrar.tests.test_schedule_suggest_2026_10_17 import _cell, _SuggestBase
from core.rls import bypass_rls

K1, K2 = "Korpus 1", "Korpus 2"


class LabelTest(SimpleTestCase):
    def test_numeric_building_is_named(self):
        self.assertEqual(building_label("1"), "Korpus 1")
        self.assertEqual(room_label("203", "1"), "203 (Korpus 1)")
        self.assertEqual(room_label("203", ""), "203")
        self.assertEqual(room_label("", "1"), "")


class _RoomBase(_SuggestBase):
    code = "srb"

    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls._room("203", 40, K1)
            other = cls._room("203x", 35, K2)  # kod təkrarsızdır — ad sonra eyniləşdirilir
            type(other).objects.filter(pk=other.pk).update(name="203")
            cls.teacher_b.first_name, cls.teacher_b.last_name = "Aysel", "Məmmədova"
            cls.teacher_b.save(update_fields=["first_name", "last_name"])

    def _detect(self, **overrides):
        params = {
            "organization": self.org,
            "weekday": 1,
            "start_time": _t("10:10"),
            "end_time": _t("11:40"),
            "week_type": WeekType.ALL,
            "room": "203",
            "group_id": self.groups[0].pk,
            "instructor_id": self.teacher_a.pk,
            "period_id": self.period.pk,
            "subject_id": self.subject.pk,
            "kind": SlotKind.SEMINAR,
        }
        params.update(overrides)
        with bypass_rls():
            return schedule_conflicts.detect(**params)

    def _hold(self, offering=None, **kw):
        params = {"room": "203", "room_building": K1, "kind": SlotKind.SEMINAR, **kw}
        with bypass_rls():
            return self._slot(offering or self.offering_b, **params)


class SameRoomTest(_RoomBase):
    code = "srbc"

    def test_same_name_in_another_building_is_free(self):
        self._hold()
        self.assertEqual(self._detect(room_building=K2), [])
        self.assertEqual([row["kind"] for row in self._detect(room_building=K1)], ["room"])

    def test_unknown_building_counts_as_the_same_room(self):
        self._hold(room_building="")
        self.assertEqual(len(self._detect(room_building=K1)), 1)
        self.assertEqual(len(self._detect(room_building=K2)), 1)
        ScheduleSlot.objects.all().update(room_building=K1)
        self.assertEqual(len(self._detect()), 1, "yoxlanan otağın korpusu bilinmir")

    def test_message_names_room_time_group_teacher_and_subject(self):
        self._hold()
        row = self._detect(room_building=K1)[0]
        self.assertIn("203 (Korpus 1) bu saatda tutulub", row["message"])
        self.assertIn("10:10–11:40", row["message"])
        self.assertIn(
            f"{self.groups[1].name} qrupu, müəllim Aysel Məmmədova — {self.offering_b.subject.name}.", row["message"]
        )
        self.assertEqual(row["room_building"], K1)
        self.assertEqual(
            row["holders"],
            [{"groups": [self.groups[1].name], "teacher": "Aysel Məmmədova", "subject": self.offering_b.subject.name}],
        )

    def test_out_of_scope_room_clash_names_the_teacher_but_stays_closed(self):
        self._hold()
        row = self._detect(room_building=K1, visible=lambda slot: False)[0]
        self.assertIn("Aysel Məmmədova", row["message"])
        self.assertEqual(row["instructor"], "Aysel Məmmədova")
        self.assertEqual((row["slot_id"], row["can_force"], row["in_scope"]), ("", False, False))

    def test_week_parity(self):
        self._hold(week_type=WeekType.ODD)
        self.assertEqual(self._detect(room_building=K1, week_type=WeekType.EVEN), [])
        found = self._detect(room_building=K1, week_type=WeekType.ODD)
        self.assertIn("üst həftə", found[0]["message"])

    def test_joint_lecture_is_one_lesson_and_all_its_groups_are_listed(self):
        self._hold(self.offering_b, instructor=self.teacher_d, kind=SlotKind.LECTURE)
        self._hold(self.offering_c, instructor=self.teacher_d, kind=SlotKind.LECTURE)
        # Üçüncü qrup eyni müəllimin eyni mühazirəsinə qoşulur — toqquşma deyil …
        joint = {
            "instructor_id": self.teacher_d.pk,
            "kind": SlotKind.LECTURE,
            "subject_id": self.offering_b.subject_id,
        }
        self.assertEqual(self._detect(room_building=K1, **joint), [])
        # … amma başqa korpusun «203»-ü artıq eyni otaq deyil.
        apart = self._detect(room_building=K2, **joint)
        self.assertEqual([row["kind"] for row in apart], ["teacher"])
        self.assertIn("203 (Korpus 1)", apart[0]["message"])
        # Başqa müəllim üçün otaq tutulub — axının hər iki qrupu yazılır.
        row = self._detect(room_building=K1)[-1]
        self.assertEqual(row["kind"], "room")
        self.assertIn(", ".join(sorted([self.groups[1].name, self.groups[2].name])), row["message"])
        self.assertEqual(len(row["holders"]), 1)

    def test_legacy_find_conflict_and_create_slot(self):
        self._hold()
        args = {
            "offering": self.offering,
            "weekday": 1,
            "start_time": _t("10:10"),
            "end_time": _t("11:40"),
            "room": "203",
            "kind": SlotKind.SEMINAR,
        }
        with bypass_rls():
            with self.assertRaises(schedule.ScheduleConflict):
                schedule.create_slot(**args)
            with self.assertRaises(schedule.ScheduleConflict):
                schedule.create_slot(**args, room_building=K1)
            slot = schedule.create_slot(**args, room_building=K2)
            unique = schedule.create_slot(**{**args, "weekday": 2, "room": "Uzaq"})
        self.assertEqual(slot.room_building, K2)
        self.assertEqual(unique.room_building, "Korpus A", "otaq bir korpusdadır — reyestrdən yazılır")

    def test_suggest_skips_only_the_hours_of_that_building(self):
        self._hold()
        args = {
            "organization": self.org,
            "group_id": self.groups[0].pk,
            "instructor_id": self.teacher_a.pk,
            "room": "203",
            "period_id": self.period.pk,
            "limit": 60,
        }
        with bypass_rls():
            first = schedule_conflicts.suggest(**args, room_building=K1)
            second = schedule_conflicts.suggest(**args, room_building=K2)
        key = (1, "10:10|11:40")
        self.assertNotIn(key, [(row["weekday"], row["time_slot"]) for row in first])
        self.assertIn(key, [(row["weekday"], row["time_slot"]) for row in second])


class RoomStatusTest(_RoomBase):
    code = "srbs"

    def _rooms(self, **overrides):
        return self._plan(weekday=1, time_slot="10:10|11:40", **overrides)["rooms"]

    def test_taken_and_free_lists(self):
        self._hold()
        rooms = self._rooms()
        self.assertEqual([row["value"] for row in rooms["taken"]], ["203|Korpus 1"])
        self.assertEqual(rooms["taken"][0]["taken_text"], f"tutulub: {self.groups[1].name}, Aysel Məmmədova")
        free = [(row["label"], row["building"]) for row in rooms["free"]]
        self.assertIn(("203", K2), free)
        self.assertNotIn(("203", K1), free)
        # `rank_rooms` sırası: qrupun korpusu (Korpus B) əvvəl, kiçik otaq siyahıda yoxdur.
        self.assertEqual(free[0], ("Uyğun", "Korpus B"))
        self.assertNotIn("Kiçik", [label for label, _building in free])
        self.assertFalse(rooms["free_elsewhere"])
        options = {row["value"] for row in schedule_rooms.dialog_rooms(self.org)["rooms"]}
        self.assertLessEqual({row["value"] for row in rooms["free"] + rooms["taken"]}, options)

    def test_twin_registry_rows_are_offered_once(self):
        """Reyestrdə eyni korpusda eyni adlı iki sətir var — boş otaqlarda bir düymə olur."""
        with bypass_rls():
            twin = self._room("203y", 40, K1)
            type(twin).objects.filter(pk=twin.pk).update(name="203")
        rooms = self._rooms(building=K1)
        self.assertEqual([row["value"] for row in rooms["free"]], ["203|Korpus 1"])
        self.assertEqual(len({row["value"] for row in rooms["rows"]}), len(rooms["rows"]))

    def test_free_rooms_follow_the_selected_building(self):
        self.assertEqual({row["building"] for row in self._rooms(building=K1)["free"]}, {K1})
        self._hold()
        moved = self._rooms(building=K1)
        self.assertTrue(moved["free_elsewhere"], "korpusda boş otaq qalmayıb")
        self.assertTrue(moved["free"])

    def test_unknown_building_takes_every_room_of_that_name(self):
        self._hold(room_building="")
        self.assertEqual({row["value"] for row in self._rooms()["taken"]}, {"203|Korpus 1", "203|Korpus 2"})

    def test_own_room_is_not_taken_and_grid_uses_the_building(self):
        own = self._hold(self.offering)
        self.assertEqual(self._rooms(exclude_ids=(str(own.pk),), room="203", room_building=K1)["taken"], [])
        self._hold(self.offering_b, weekday=2)
        key = (2, "10:10|11:40")
        first = _cell(self._plan(room="203", building=K1), *key)
        self.assertEqual(first["status"], schedule_suggest.STATUS_ROOM)
        self.assertIn("203 (Korpus 1)", first["reasons"][0])
        self.assertEqual(_cell(self._plan(room="203", building=K2), *key)["status"], schedule_suggest.STATUS_FREE)

    def test_all_buildings_filter_keeps_the_picked_rooms_own_building(self):
        self._hold()
        rooms = self._rooms(room="203", building="", room_building=K2)
        self.assertFalse(rooms["current_busy"])
        self.assertGreater(len({row["building"] for row in rooms["free"]}), 1)
        self.assertTrue(self._rooms(room="203", building="", room_building=K1)["current_busy"])

    def test_joint_lecture_room_is_offered_not_taken(self):
        self._hold(self.offering_c, kind=SlotKind.LECTURE)  # teacher_a-nın axını
        rooms = self._rooms(kind=SlotKind.LECTURE, subject_id=self.offering_c.subject_id)
        self.assertEqual(rooms["taken"], [])
        self.assertEqual([row["value"] for row in rooms["free"]], ["203|Korpus 1"])
        self.assertEqual(rooms["stream_building"], K1)


class SaveRoomTest(_RoomBase):
    code = "srbw"

    def _body(self, **overrides):
        return {**self._payload(room="203", room_building=K1), "action": "save", **overrides}

    def test_save_stores_the_canonical_building(self):
        with bypass_rls():
            result = self._save(room="203", room_building="korpus  2")
            slot = ScheduleSlot.objects.get(pk=result["slot"]["id"])
        self.assertEqual(slot.room_building, K2)
        self.assertEqual(result["slot"]["room_text"], "203 (Korpus 2)")

    def test_building_without_that_room_is_not_trusted(self):
        with bypass_rls():
            index = BuildingIndex(self.org)
            self.assertEqual(index.canonical("203", "Korpus A"), "", "iki korpusda var — təxmin edilmir")
            self.assertEqual(index.canonical("Uzaq", K1), "Korpus A")
            self.assertEqual(index.canonical("Yox otaq", K1), "")
            self.assertEqual(index.canonical("", K1), "")

    def test_server_refuses_a_taken_room_with_free_rooms(self):
        self._hold()
        response = self._act(self.coordinator, self._body())
        self.assertEqual(response.status_code, 409, response.content)
        body = response.json()
        self.assertEqual(body["error"], "conflict")
        self.assertIn("203 (Korpus 1) bu saatda tutulub", body["message"])
        self.assertTrue(body["free_rooms"]["rows"])
        self.assertNotIn("203|Korpus 1", [row["value"] for row in body["free_rooms"]["rows"]])
        with bypass_rls():
            self.assertFalse(ScheduleSlot.objects.filter(offering=self.offering).exists())
        self.assertEqual(self._act(self.coordinator, self._body(room_building=K2)).status_code, 200)

    def test_check_has_free_rooms_only_for_a_room_clash(self):
        self.assertIsNone(self._act(self.coordinator, self._body(action="check")).json()["free_rooms"])
        self._hold()
        verdict = self._act(self.coordinator, self._body(action="check")).json()
        self.assertTrue(verdict["force_allowed"])
        self.assertTrue(verdict["free_rooms"]["rows"])

    def test_forced_placement_still_parks_the_other_lesson(self):
        other = self._hold()
        forced = self._body(force="1", reason="Dekanlığın yazılı göstərişi ilə")
        response = self._act(self.coordinator, forced)
        self.assertEqual(response.status_code, 200, response.content)
        with bypass_rls():
            other.refresh_from_db()
            mine = ScheduleSlot.objects.get(offering=self.offering)
        self.assertTrue(other.is_parked)
        self.assertEqual((other.room_building, mine.room_building), (K1, K1))

    def test_forced_placement_parks_every_group_of_a_joint_lecture(self):
        """Axının yalnız bir qrupu parklansa otaq yenə ikiqat tutulmuş qalardı."""
        joint = [
            self._hold(offering, instructor=self.teacher_d, kind=SlotKind.LECTURE)
            for offering in (self.offering_b, self.offering_c)
        ]
        forced = self._body(force="1", reason="Dekanlığın yazılı göstərişi ilə")
        response = self._act(self.coordinator, forced)
        self.assertEqual(response.status_code, 200, response.content)
        with bypass_rls():
            parked = ScheduleSlot.objects.filter(pk__in=[slot.pk for slot in joint], is_parked=True).count()
        self.assertEqual(parked, 2)

    def test_move_keeps_the_building_and_a_picked_room_brings_its_own(self):
        slot = self._hold(self.offering)
        self._hold(self.offering_b, weekday=2, room_building=K2)
        self._hold(self.offering_b, weekday=3)
        move = {"action": "move", "slot_id": str(slot.pk), "time_slot": "10:10|11:40"}
        self.assertEqual(self._act(self.coordinator, {**move, "weekday": 2}).status_code, 200)
        with bypass_rls():
            slot.refresh_from_db()
        self.assertEqual((slot.weekday, slot.room, slot.room_building), (2, "203", K1))
        check = self._act(self.coordinator, {**move, "action": "check_move", "weekday": 3}).json()
        self.assertEqual([row["kind"] for row in check["conflicts"]], ["room"])
        self.assertTrue(check["free_rooms"]["rows"])
        self.assertEqual(self._act(self.coordinator, {**move, "weekday": 3}).status_code, 409)
        picked = {**move, "weekday": 3, "room": "203", "room_building": K2}
        self.assertEqual(self._act(self.coordinator, picked).status_code, 200)
        with bypass_rls():
            slot.refresh_from_db()
        self.assertEqual((slot.weekday, slot.room_building), (3, K2))

    def test_unregistered_room_keeps_its_stored_building(self):
        slot = self._hold(self.offering, room="Köhnə zal", room_building="Köhnə korpus")
        with bypass_rls():
            payload = schedule_editor_actions.move_payload(slot, {"weekday": 4, "time_slot": "10:10|11:40"})
            cleaned, errors = schedule_editor.parse_cell(payload, organization=self.org, slot=slot)
        self.assertEqual((errors, cleaned["room_building"]), ({}, "Köhnə korpus"))

    def test_parked_lesson_returns_with_its_building(self):
        slot = self._hold(self.offering, is_parked=True)
        body = {"action": "place", "slot_id": str(slot.pk), "weekday": 4, "time_slot": "10:10|11:40"}
        self.assertEqual(self._act(self.coordinator, body).status_code, 200)
        with bypass_rls():
            slot.refresh_from_db()
        self.assertEqual((slot.is_parked, slot.room_building), (False, K1))

    def test_plain_form_rejects_and_stores(self):
        self._hold()
        data = {"weekday": 1, "time_slot": "10:10|11:40", "slot_kind": "seminar", "room": "203"}
        args = {"actor": self.coordinator, "organization": self.org, "offering": self.offering}
        with bypass_rls():
            with self.assertRaises(schedule_manage_actions.ScheduleManageError) as caught:
                schedule_manage_actions.create_slot(**args, data={**data, "room_building": K1})
            self.assertIn("Aysel Məmmədova", caught.exception.errors["conflict"])
            row = schedule_manage_actions.create_slot(**args, data={**data, "room_building": K2})
        self.assertEqual(row["room_building"], K2)

    def test_duplicate_without_a_room_is_still_a_duplicate(self):
        with bypass_rls():
            self._slot(self.offering)
            args = {"offering": self.offering, "weekday": 1, "week_type": WeekType.ALL}
            args.update({"start_time": _t("10:10"), "end_time": _t("11:40")})
            self.assertIsNotNone(schedule_manage.duplicate_slot(**args, room=""))
            self.assertIsNone(schedule_manage.duplicate_slot(**args, room="203"))

    def test_publish_compares_and_stores_the_building(self):
        self._hold()
        row = {
            "offering_id": str(self.offering.pk),
            "weekday": 1,
            "start_time": "10:10",
            "end_time": "11:40",
            "week_type": "all",
            "kind": "seminar",
            "room": "203",
        }
        args = {
            "actor": self.coordinator,
            "organization": self.org,
            "period": self.period,
            "offering_ids": [self.offering.pk],
        }
        with bypass_rls():
            with self.assertRaises(schedule_publish.PublishError):
                schedule_publish.publish_slots(**args, slots=[{**row, "room_building": K1}])
            schedule_publish.publish_slots(**args, slots=[{**row, "room_building": K2}])
            self.assertEqual(ScheduleSlot.objects.get(offering=self.offering).room_building, K2)


class RenderAndQueriesTest(_RoomBase):
    code = "srbq"

    def _count(self, client, body):
        url = reverse("accounts:schedule_editor_action")
        with CaptureQueriesContext(connection) as ctx:
            response = client.post(url, data=json.dumps(body), content_type="application/json")
        self.assertIn(response.status_code, (200, 409), response.content)
        return len(ctx.captured_queries)

    def _busy_week(self, weekdays):
        for weekday in weekdays:
            self._hold(weekday=weekday, room_building="")
            self._hold(self.offering_d, weekday=weekday, room="Böyük", room_building="")

    def test_query_count_does_not_depend_on_the_number_of_lessons(self):
        plan = {**self._payload(room="203", room_building=K1), "action": "plan", "mode": "both"}
        check = {**plan, "action": "check"}
        client = self._client(self.coordinator)
        self._busy_week([1])
        self._count(client, plan)  # isinmə: sessiya / profil keşləri
        before = (self._count(client, plan), self._count(client, check))
        self._busy_week([2, 3, 4, 5])
        self.assertEqual((self._count(client, plan), self._count(client, check)), before)
        self.assertLessEqual(before[0], 30)

    def test_section_shows_the_building_on_the_card_and_in_the_select(self):
        with bypass_rls():
            self.assertTrue(CourseOffering.objects.filter(pk=self.offering.pk, is_active=True).exists())
        self._hold(self.offering)
        self._hold(self.offering, weekday=2, room_building="")
        url = "%s?section=schedule-manage&sm_group=%s" % (reverse("accounts:profile"), self.groups[0].pk)
        body = self._client(self.coordinator).get(url).content.decode()
        self.assertIn(f'data-room-building="{K1}"', body)
        self.assertIn('data-room-building=""', body, "korpusu bilinmir — təxmin edilmir")
        self.assertIn(f"203 ({K1})", body)
        self.assertIn(f'value="203|{K1}" data-room="203"', body)
        self.assertIn(f'value="203|{K2}" data-room="203"', body)
        self.assertIn("data-sedit-free", body)
