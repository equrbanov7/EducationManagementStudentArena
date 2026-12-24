"""«Əcnəbi tələbələr üzrə level qrupları əməkdaşı» (sahib 2026-12-24, MR-002344): baxış + tərkib, bal YOX."""

from apps.organizations.default_roles_foreign_office import FOREIGN_LEVEL_PERMISSIONS, FOREIGN_LEVEL_STAFF_ROLE
from apps.organizations.models import OrgUnit
from apps.registrar import guest_roster, journal_access
from apps.registrar.models import CourseOffering, Subject
from apps.registrar.roster_source_scope import source_group_queryset
from apps.registrar.tests import test_journal_group_reach_2026_11_22 as reach
from core.constants import OrgUnitType
from core.rls import bypass_rls


class ForeignLevelStaffTests(reach.JournalGroupReachTest):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.staff = cls._member("fl_staff", FOREIGN_LEVEL_STAFF_ROLE, cls.chair_y)
            cls.foreign_group = OrgUnit.objects.create(
                organization=cls.org,
                name="06-əcnəbilər2026",
                slug="fl-foreign",
                unit_type=OrgUnitType.GROUP,
                parent=cls.school_b,
            )
            cls.plain = cls._offering("FL-PLAIN", cls.group_b1, cls.student_b)

    @classmethod
    def _offering(cls, code, group, student):
        subject = Subject.objects.create(organization=cls.org, code=code, name=code, chair_unit=cls.chair_x)
        row = CourseOffering.objects.create(
            organization=cls.org, subject=subject, period=cls.period, group=group, instructor=cls.teacher_x
        )
        cls._enroll(student, row)
        return row

    def test_role_is_narrow(self):
        with bypass_rls():
            role = self.org.roles.get(name=FOREIGN_LEVEL_STAFF_ROLE)
        self.assertEqual(set(role.permissions) - {"application.create"}, set(FOREIGN_LEVEL_PERMISSIONS))

    def test_sees_chair_journals_and_manages_level_roster_without_marks(self):
        self.assertIn("GR-EN", self._listed(self.staff))
        self.assertNotIn("GR-MK", self._listed(self.staff))
        user = self._fresh(self.staff)
        with bypass_rls():
            self.assertTrue(guest_roster.can_manage_offering_roster(user, self.level))
            self.assertFalse(guest_roster.can_manage_offering_roster(user, self.own_chair))
            self.assertFalse(journal_access.can_edit_journal(user, self.level))
            self.assertFalse(journal_access.is_direct_editor(user, self.level))
            self.assertIn(self.group_a1, source_group_queryset(user, self.level))  # bütün universitetdən
        self.assertEqual(self._detail(self.staff, self.level).status_code, 200)

    def test_reads_other_chairs_journals_of_foreign_students_only(self):
        self.assertFalse(self._observes(self.staff, self.own_chair))
        with bypass_rls():
            self._offering("FL-AZ", self.foreign_group, self.student_a)
        self.assertTrue(self._observes(self.staff, self.own_chair))
        self.assertIn("GR-MK", self._listed(self.staff))
        self.assertFalse(self._observes(self.staff, self.plain))
        self.assertFalse(self._observes(self.staff, self.college))
        self.assertFalse(self._observes(self.dean_b, self.own_chair))  # başqa rollara təsir etmir

    def test_foreign_citizenship_counts_and_a_local_or_empty_one_does_not(self):
        profile = self.student_b.profile
        for value, seen in (("", False), ("Azərbaycan", False), ("AZ", False), ("Azerbaijan", False), ("İran", True)):
            with bypass_rls():
                profile.citizenship = value
                profile.save(update_fields=["citizenship"])
            self.assertIs(self._observes(self.staff, self.plain), seen, value)


for _name in [name for name in dir(reach.JournalGroupReachTest) if name.startswith("test_")]:
    setattr(ForeignLevelStaffTests, _name, None)  # yalnız fikstur miras alınır, ana sinfin testləri təkrar qaçmır
