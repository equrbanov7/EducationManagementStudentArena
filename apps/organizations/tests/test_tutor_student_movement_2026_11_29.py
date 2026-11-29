"""Tyutor / proqram koordinatoru / dekanlıq — beş əməl öz əhatəsində (sahib 2026-11-29).

Sahib: «tyutorlara qrupa tələbə əlavə etmək, tələbəni çıxarmaq, dondurmaq, uzaqlaşdırmaq, məzun etmək rollarını
verək … dekanlıq işçisində də, dekanlıq laborantında da … proqram koordinatoruna da aiddir».

Qurğu (``SubgroupFixture``): ``Fakültə → Kafedra → {G1, G2}`` + ``Uzaq fakültə → GX``. Hər rol REAL şablon rolu ilə
bağlanır. «Fakültə» sinifləri aktoru fakültəyə, «qrup» sinifləri yalnız G1-ə bağlayır (tyutor öz qrupunda) — G2 və
uzaq fakültə hər ikisi üçün əhatədən kənardır (404, heç nə dəyişmir).
"""

from __future__ import annotations

import importlib

from django.apps import apps as django_apps
from django.test import TestCase
from django.urls import reverse

from apps.audit.models import AuditLog
from apps.organizations.default_roles_tutor_movement import TUTOR_MOVEMENT_GRANTS
from apps.organizations.default_roles_university import UNIVERSITY_ROLES
from apps.organizations.models import Membership
from apps.registrar.models import StudentAcademicRecord, StudentMovement
from apps.registrar.tests.subgroup_base import SubgroupFixture
from core.rls import bypass_rls

MIGRATION = importlib.import_module("apps.organizations.migrations.0093_tutor_student_movement")
ACTION_URL = "accounts:student_registry_action"
GRADUATE_URL = "accounts:student_group_graduate"
REASON = "Tyutorun qərarı ilə — sahib 2026-11-29 qaydası"
ROLE_NAMES = ("tutor", "program_coordinator", "vice_dean", "dean_office_assistant", "dean")


class _MovementBase(SubgroupFixture):
    PREFIX = "tsm"
    ROLE = "tutor"
    #: «faculty» — aktor fakültəyə bağlıdır; «group» — yalnız G1-ə.
    SCOPE = "faculty"

    @classmethod
    def setUpTestData(cls):
        cls.build_world()
        with bypass_rls():
            role = cls.org.roles.get(name=cls.ROLE)
            cls.actor = cls._member(
                f"tsm_act_{cls.ROLE[:8]}_{cls.SCOPE[:1]}", role, cls.faculty if cls.SCOPE == "faculty" else cls.group1
            )
            for user in (cls.host, cls.student, cls.far_student):
                user.profile.organization = cls.org
                user.profile.save(update_fields=["organization"])
            # Qrupsuz tələbələr — yeri ixtisas bölməsidir (``program.specialty_unit``): öz kafedra / uzaq fakültə /
            # bölməsiz ixtisas (2026-11-29: «Qrupu dəyiş» qrupsuz tələbəni də əhatə ilə yoxlayır).
            cls.loose = cls._loose("own", cls.chair)
            cls.far_loose = cls._loose("far", cls.far_faculty)
            cls.bare_loose = cls._loose("bare", None)

    @classmethod
    def _loose(cls, tag, specialty_unit):
        from apps.registrar.models import Curriculum, Program

        program = Program.objects.create(
            organization=cls.org,
            code=f"TSM{tag.upper()}{cls.ROLE[:3].upper()}{cls.SCOPE[:1].upper()}",
            name=f"İxtisas {tag}",
            specialty_unit=specialty_unit,
        )
        curriculum = Curriculum.objects.create(organization=cls.org, program=program, admission_year=2025)
        student = cls._member(f"tsm_{tag}_{cls.ROLE[:8]}_{cls.SCOPE[:1]}", cls.org.roles.get(name="student"))
        StudentAcademicRecord.objects.create(
            organization=cls.org,
            student=student,
            program=program,
            curriculum=curriculum,
            group=None,
            admission_year=2025,
        )
        return student

    # ── köməkçilər ──────────────────────────────────────────────────────────

    def record_of(self, student):
        with bypass_rls():
            return StudentAcademicRecord.objects.select_related("group").get(organization=self.org, student=student)

    def move(self, student, kind, **extra):
        data = {
            "record_id": str(self.record_of(student).pk),
            "kind": kind,
            "order_number": "29/T",
            "order_date": "2026-11-29",
            "reason": REASON,
        }
        if kind == "academic_leave":
            data.update(effective_until="2030-06-30", leave_reason="maternity")
        data.update(extra)
        with bypass_rls():
            return self.client_for(self.actor).post(reverse(ACTION_URL), data)

    def group_action(self, **data):
        with bypass_rls():
            return self.client_for(self.actor).post(
                reverse("organizations:group_action", kwargs={"slug": self.org.slug}), data
            )

    def graduate_group(self, group):
        data = {"id": str(group.pk), "order_number": "29/M", "order_date": "2026-11-29", "reason": REASON}
        with bypass_rls():
            return self.client_for(self.actor).post(reverse(GRADUATE_URL), data)

    def drawer(self, group):
        with bypass_rls():
            return self.client_for(self.actor).get(
                reverse("organizations:group_students", args=[self.org.slug, group.pk])
            )

    def assert_ok(self, response):
        self.assertEqual(response.status_code, 200, response.content)

    def assert_status(self, student, status):
        self.assertEqual(self.record_of(student).status, status)

    # ── beş əməl ÖZ əhatəsində ──────────────────────────────────────────────

    def test_remove_from_group(self):
        removed = self.group_action(
            action="remove_student", id=str(self.group1.pk), record_id=str(self.record_of(self.host).pk), reason=REASON
        )
        self.assert_ok(removed)
        record = self.record_of(self.host)
        self.assertEqual((record.status, record.group_id), ("enrolled", None))

    def pull_loose(self, student):
        return self.group_action(
            action="move_student", id=str(self.group1.pk), record_id=str(self.record_of(student).pk), reason=REASON
        )

    def test_add_groupless_student_to_own_group(self):
        # Bir DB tranzaksiyasında qeyd başına BİR köçürmə (``uniq_group_transfer_record_transaction``) — ayrıca test.
        added = self.pull_loose(self.loose)
        if self.SCOPE == "group":
            # Yalnız G1-ə bağlı aktor: kafedra ixtisasının qrupsuz tələbəsi əhatədən kənardır (namizəd siyahısı kimi).
            self.assertEqual(added.status_code, 404, added.content)
            self.assertIsNone(self.record_of(self.loose).group_id)
            return
        self.assert_ok(added)
        self.assertEqual(self.record_of(self.loose).group_id, self.group1.pk)

    def test_groupless_student_outside_scope_cannot_be_pulled_by_id(self):
        for student in (self.far_loose, self.bare_loose):
            response = self.pull_loose(student)
            self.assertEqual(response.status_code, 404, (student.username, response.content))
            self.assertIsNone(self.record_of(student).group_id)

    def test_freeze_expel_graduate_each_with_movement_and_audit(self):
        for kind, status in (
            ("academic_leave", "academic_leave"),
            ("expulsion", "expelled"),
            ("graduation", "graduated"),
        ):
            self.assert_ok(self.move(self.host, kind))
            self.assert_status(self.host, status)
            # Bərpa (qrupu seçilir) — növbəti əməl üçün; DB funksiyası (accounts/0021) rolu qəbul etməlidir.
            self.assert_ok(self.move(self.host, "reinstatement", target_group=str(self.group1.pk)))
            self.assert_status(self.host, "enrolled")
        with bypass_rls():
            kinds = list(
                StudentMovement.objects.filter(record__student=self.host, actor=self.actor)
                .order_by("created_at")
                .values_list("kind", flat=True)
            )
            audited = AuditLog.objects.filter(user=self.actor, changes__action="people.student_movement").count()
        self.assertEqual(
            kinds,
            ["academic_leave", "reinstatement", "expulsion", "reinstatement", "graduation", "reinstatement"],
        )
        self.assertEqual(audited, 6)

    def test_graduate_whole_own_group(self):
        self.assert_ok(self.graduate_group(self.group1))
        self.assert_status(self.host, "graduated")

    def test_drawer_shows_movement_buttons_in_own_group(self):
        response = self.drawer(self.group1)
        self.assert_ok(response)
        body = response.json()
        self.assertTrue(body["can_move_students"])
        self.assertTrue(body["can_manage"])

    # ── əhatədən kənar — 404, heç nə dəyişmir ───────────────────────────────

    def _outside(self):
        """(tələbə, onun qrupu) — aktorun əhatəsindən kənar."""
        pairs = [(self.far_student, self.far_group)]
        if self.SCOPE == "group":
            pairs.append((self.student, self.group2))
        return pairs

    def test_out_of_scope_student_is_refused(self):
        for student, group in self._outside():
            for kind in ("academic_leave", "expulsion", "graduation"):
                self.assertEqual(self.move(student, kind).status_code, 404, (student.username, kind))
            record = str(self.record_of(student).pk)
            removed = self.group_action(action="remove_student", id=str(group.pk), record_id=record, reason=REASON)
            self.assertEqual(removed.status_code, 404, student.username)
            pulled = self.group_action(action="move_student", id=str(self.group1.pk), record_id=record, reason=REASON)
            self.assertEqual(pulled.status_code, 404, student.username)
            self.assertEqual(self.graduate_group(group).status_code, 404, group.name)
            record = self.record_of(student)
            self.assertEqual((record.status, record.group_id), ("enrolled", group.pk))

    def test_cannot_push_own_student_into_other_group(self):
        target = self.far_group if self.SCOPE == "faculty" else self.group2
        response = self.group_action(
            action="move_student", id=str(target.pk), record_id=str(self.record_of(self.host).pk), reason=REASON
        )
        self.assertEqual(response.status_code, 404, response.content)
        response = self.move(self.host, "reinstatement", target_group=str(self.far_group.pk))
        self.assertIn(response.status_code, (400, 404, 409), response.content)
        self.assertEqual(self.record_of(self.host).group_id, self.group1.pk)


class TutorFacultyTest(_MovementBase, TestCase):
    ROLE = "tutor"


class TutorOwnGroupTest(_MovementBase, TestCase):
    ROLE = "tutor"
    SCOPE = "group"


class CoordinatorFacultyTest(_MovementBase, TestCase):
    ROLE = "program_coordinator"


class CoordinatorOwnGroupTest(_MovementBase, TestCase):
    ROLE = "program_coordinator"
    SCOPE = "group"


class ViceDeanTest(_MovementBase, TestCase):
    ROLE = "vice_dean"


class DeanOfficeAssistantTest(_MovementBase, TestCase):
    ROLE = "dean_office_assistant"


class DeanTest(_MovementBase, TestCase):
    ROLE = "dean"


class ScopelessTutorTest(SubgroupFixture, TestCase):
    """``scope_unit``-siz UNIT üzvlüyü heç nə vermir — universitet miqyasında əhatə təsadüfən yaranmır."""

    PREFIX = "tsn"

    @classmethod
    def setUpTestData(cls):
        cls.build_world()
        with bypass_rls():
            cls.actor = cls._member("tsn_tutor", cls.org.roles.get(name="tutor"))

    def test_scopeless_tutor_moves_nobody(self):
        with bypass_rls():
            record = StudentAcademicRecord.objects.get(organization=self.org, student=self.host)
            response = self.client_for(self.actor).post(
                reverse(ACTION_URL),
                {
                    "record_id": str(record.pk),
                    "kind": "expulsion",
                    "order_number": "29/T",
                    "order_date": "2026-11-29",
                    "reason": REASON,
                },
            )
            record.refresh_from_db()
        self.assertEqual(response.status_code, 404, response.content)
        self.assertEqual(record.status, "enrolled")


class TemplateAndMigrationTest(SubgroupFixture, TestCase):
    PREFIX = "tsg"

    @classmethod
    def setUpTestData(cls):
        cls.build_world()

    def test_templates_carry_both_movement_keys_in_one_unit_role(self):
        templates = {role["name"]: role for role in UNIVERSITY_ROLES}
        for name in ROLE_NAMES:
            permissions = set(templates[name]["permissions"])
            self.assertTrue({"student.movement", "people.manage_academic", "unit.group_manage"} <= permissions, name)
            self.assertEqual(templates[name]["scope_type"], "unit", name)
            self.assertNotIn("*", permissions, name)
            self.assertNotIn("student.*", permissions, name)
        self.assertEqual({k: list(v) for k, v in TUTOR_MOVEMENT_GRANTS.items()}, MIGRATION.GRANTS)

    def test_forward_grants_once_and_backward_takes_back_only_its_own(self):
        with bypass_rls():
            tutor = self.org.roles.get(name="tutor")
            coordinator = self.org.roles.get(name="program_coordinator")
            # Tyutorda açar yoxdur (köhnə tenant); koordinatorda tenant əl ilə vermişdi.
            tutor.permissions = [key for key in tutor.permissions if key != "student.movement"]
            tutor.save(update_fields=["permissions"])
            self.org.settings = {
                key: value for key, value in (self.org.settings or {}).items() if key != MIGRATION.MARK
            }
            self.org.save(update_fields=["settings"])
            MIGRATION.forward(django_apps, None)
            MIGRATION.forward(django_apps, None)
            tutor.refresh_from_db()
            self.assertEqual(tutor.permissions.count("student.movement"), 1)
            self.org.refresh_from_db()
            self.assertEqual(self.org.settings[MIGRATION.MARK], [str(tutor.pk)])
            MIGRATION.backward(django_apps, None)
            tutor.refresh_from_db()
            coordinator.refresh_from_db()
            self.org.refresh_from_db()
        self.assertNotIn("student.movement", tutor.permissions)
        self.assertIn("student.movement", coordinator.permissions)
        self.assertNotIn(MIGRATION.MARK, self.org.settings or {})

    def test_sidebar_flags_for_tutor(self):
        from apps.accounts.views._helpers.rbac_sections import apply_permission_section_gates

        with bypass_rls():
            user = self._member("tsg_tutor", self.org.roles.get(name="tutor"), self.faculty)
            sections: set = set()
            flags = apply_permission_section_gates(user, self.org, sections, is_superadmin=False, is_owner=False)
            self.assertTrue(Membership.objects.filter(user=user, scope_unit=self.faculty).exists())
        self.assertTrue(flags["can_move_students"])
        self.assertIn("groups-registry", sections)
        self.assertIn("student-registry", sections)
