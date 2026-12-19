"""Qrup reyestrinin əmrsiz qrup dəyişikliyi «Tarixçə»yə yazılır (sahib 2026-12-19).

Sahib: «Əmr nömrəsi ehtiyac yoxdu qrupunu dəyişərkən, amma tarixçə yazılsın». «Qrupu dəyiş» və «Tələbə əlavə et»
(başqa qrupdan məcburi köçürmə, ana qrup → alt qrup) əmr nömrəsiz ``group_transfer`` ledger sətri yazır: hər iki
qrup, tarix, icraçı, səbəb. Qrupsuz tələbənin yerləşdirilməsi qrup DƏYİŞİKLİYİ deyil — sətir yazılmır. Rəsmi əmrli
hərəkət dəyişmir (əmr № məcburi, bir sətir).

Qeyd: bir DB tranzaksiyasında qeyd başına BİR köçürmə (``uniq_group_transfer_record_transaction``) — hər test bir
qeydi bir dəfə köçürür.
"""

from __future__ import annotations

from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import movements
from apps.registrar.models import Curriculum, Program, StudentAcademicRecord, StudentMovement
from apps.registrar.tests.subgroup_base import SubgroupFixture
from core.rls import bypass_rls

REASON = "Tələbənin ərizəsi ilə qrup dəyişdi"


class GroupChangeHistoryBase(SubgroupFixture, TestCase):
    PREFIX = "gch"

    @classmethod
    def setUpTestData(cls):
        cls.build_world()
        with bypass_rls():
            cls.actor = cls._member("gch_rdean", cls.org.roles.get(name="dean"), cls.faculty)
            for user in (cls.host, cls.student):
                user.profile.organization = cls.org
                user.profile.save(update_fields=["organization"])
            program = Program.objects.create(
                organization=cls.org, code="GCHL", name="İxtisas", specialty_unit=cls.chair
            )
            curriculum = Curriculum.objects.create(organization=cls.org, program=program, admission_year=2025)
            cls.loose = cls._member("gch_loose", cls.org.roles.get(name="student"))
            StudentAcademicRecord.objects.create(
                organization=cls.org, student=cls.loose, program=program, curriculum=curriculum, admission_year=2025
            )

    def record_of(self, student):
        with bypass_rls():
            return StudentAcademicRecord.objects.select_related("group").get(organization=self.org, student=student)

    def group_action(self, **data):
        with bypass_rls():
            return self.client_for(self.actor).post(
                reverse("organizations:group_action", kwargs={"slug": self.org.slug}), data
            )

    def ledger(self, student):
        with bypass_rls():
            return list(StudentMovement.objects.filter(record__student=student).order_by("created_at"))


class MoveStudentWritesHistoryTest(GroupChangeHistoryBase):
    def test_move_writes_orderless_entry_shown_in_both_histories(self):
        record = self.record_of(self.host)
        response = self.group_action(
            action="move_student", id=str(self.group2.pk), record_id=str(record.pk), reason=REASON
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.record_of(self.host).group_id, self.group2.pk)

        [entry] = self.ledger(self.host)
        self.assertEqual(entry.kind, "group_transfer")
        self.assertEqual(entry.order_number, "")
        self.assertEqual((entry.from_group_id, entry.to_group_id), (self.group1.pk, self.group2.pk))
        self.assertEqual((entry.from_label, entry.to_label), (self.group1.name, self.group2.name))
        self.assertEqual(entry.reason, REASON)
        self.assertEqual(entry.actor_id, self.actor.pk)
        [peer_entry] = self.ledger(peer)
        self.assertEqual(peer_entry.to_label, "GCH alt qrup 2")
        self.assertTrue(entry.actor_name)
        self.assertEqual(entry.order_date, timezone.localdate())
        self.assertEqual((entry.from_status, entry.to_status), ("enrolled", "enrolled"))

        # Qrup çekmecəsinin «Tarixçə»si (yeni qrupdan baxılır).
        with bypass_rls():
            history = self.client_for(self.actor).get(
                reverse("organizations:group_student_history", args=[self.org.slug, self.group2.pk, record.pk])
            )
        self.assertEqual(history.status_code, 200, history.content)
        [row] = history.json()["movements"]
        self.assertEqual(row["kind"], "group_transfer")
        self.assertEqual(row["order_number"], "")
        self.assertEqual((row["from_group"], row["to_group"]), (self.group1.name, self.group2.name))
        self.assertTrue(row["order_date"])

        # Tələbə reyestrinin kartı («Hərəkət tarixçəsi»).
        with bypass_rls():
            card = self.client_for(self.actor).get(reverse("accounts:student_registry_card", args=[record.pk]))
        self.assertEqual(card.status_code, 200, card.content)
        [item] = card.json()["movements"]
        self.assertEqual(item["order_number"], "")
        self.assertEqual((item["from_label"], item["to_label"]), (self.group1.name, self.group2.name))
        self.assertEqual(item["reason"], REASON)
        self.assertTrue(item["actor_name"])

    def test_groupless_placement_writes_nothing(self):
        response = self.group_action(
            action="move_student", id=str(self.group1.pk), record_id=str(self.record_of(self.loose).pk), reason=REASON
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.record_of(self.loose).group_id, self.group1.pk)
        self.assertEqual(self.ledger(self.loose), [])

    def test_rejected_move_writes_nothing(self):
        response = self.group_action(
            action="move_student", id=str(self.group2.pk), record_id=str(self.record_of(self.host).pk), reason="x"
        )
        self.assertEqual(response.status_code, 400, response.content)
        self.assertEqual(self.ledger(self.host), [])


class AddStudentsHistoryTest(GroupChangeHistoryBase):
    def test_forced_transfer_from_other_group_writes_entry_groupless_does_not(self):
        other = self.record_of(self.student)
        loose = self.record_of(self.loose)
        response = self.group_action(
            action="add_students",
            id=str(self.group1.pk),
            record_ids=f"x:{other.pk},{loose.pk}",
            other_mode="transfer",
            reason=REASON,
        )
        self.assertEqual(response.status_code, 200, response.content)
        body = response.json()
        self.assertEqual((body["added"], body["transferred"]), (1, 1))
        [entry] = self.ledger(self.student)
        self.assertEqual(entry.order_number, "")
        self.assertEqual((entry.from_group_id, entry.to_group_id), (self.group2.pk, self.group1.pk))
        self.assertEqual(entry.reason, REASON)
        self.assertEqual(entry.actor_id, self.actor.pk)
        [peer_entry] = self.ledger(peer)
        self.assertEqual(peer_entry.to_label, "GCH alt qrup 2")
        self.assertEqual(self.ledger(self.loose), [])


class OfficialMovementUnchangedTest(GroupChangeHistoryBase):
    def test_official_order_transfer_keeps_single_numbered_entry(self):
        record = self.record_of(self.host)
        data = {
            "record_id": str(record.pk),
            "kind": "group_transfer",
            "target_group": str(self.group2.pk),
            "order_number": "19/Q",
            "order_date": "2026-12-19",
            "reason": REASON,
        }
        with bypass_rls():
            response = self.client_for(self.actor).post(reverse("accounts:student_registry_action"), data)
        self.assertEqual(response.status_code, 200, response.content)
        [entry] = self.ledger(self.host)
        self.assertEqual(entry.order_number, "19/Q")
        self.assertEqual(str(entry.order_date), "2026-12-19")
        self.assertEqual(entry.to_group_id, self.group2.pk)

    def test_official_order_number_still_mandatory(self):
        with self.assertRaises(movements.MovementError) as caught:
            movements.create_movement(
                record=self.record_of(self.host),
                kind="group_transfer",
                order_number="",
                order_date=timezone.localdate(),
                reason=REASON,
                actor=self.actor,
                new_group=self.group2,
            )
        self.assertEqual(caught.exception.code, "order_number_required")
        self.assertEqual(self.ledger(self.host), [])

    def test_record_group_change_skips_unchanged_or_groupless(self):
        record = self.record_of(self.host)
        with bypass_rls():
            self.assertIsNone(
                movements.record_group_change(record=record, from_group=None, to_group=self.group2, actor=self.actor)
            )
            self.assertIsNone(
                movements.record_group_change(
                    record=record, from_group=self.group1, to_group=self.group1, actor=self.actor
                )
            )
        self.assertEqual(self.ledger(self.host), [])


class SplitGroupWritesHistoryTest(GroupChangeHistoryBase):
    """Sahib 2026-12-20: «tarixçəyə yazılsın» — alt qruplara bölmə də hər köçən tələbə üçün əmrsiz sətir yazır."""

    def test_split_writes_orderless_entry_per_moved_student(self):
        import json

        with bypass_rls():
            peer = self._student("gch_peer", self.group1)
        record, peer_record = self.record_of(self.host), self.record_of(peer)
        self.assertEqual(record.group_id, self.group1.pk)
        response = self.group_action(
            action="split_group",
            id=str(self.group1.pk),
            reason="Laboratoriya dərsləri üçün alt qruplara bölünür.",
            subgroups=json.dumps(
                [
                    {"name": "GCH alt qrup 1", "record_ids": [str(record.pk)]},
                    {"name": "GCH alt qrup 2", "record_ids": [str(peer_record.pk)]},
                ]
            ),
        )
        self.assertEqual(response.status_code, 200, response.content)
        moved = self.record_of(self.host)
        self.assertNotEqual(moved.group_id, self.group1.pk)

        [entry] = self.ledger(self.host)
        self.assertEqual(entry.kind, "group_transfer")
        self.assertEqual(entry.order_number, "")
        self.assertEqual((entry.from_group_id, entry.to_group_id), (self.group1.pk, moved.group_id))
        self.assertEqual(entry.to_label, "GCH alt qrup 1")
        self.assertEqual(entry.reason, "Laboratoriya dərsləri üçün alt qruplara bölünür.")
        self.assertEqual(entry.actor_id, self.actor.pk)
        [peer_entry] = self.ledger(peer)
        self.assertEqual(peer_entry.to_label, "GCH alt qrup 2")
