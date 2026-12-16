"""MR-001835 (2026-12-16): «2529 T qrupu axtarışda görünmür, fənn ilə axtaranda görünür».

Qiyabi qrupun cari jurnalları intensivdir: açılış qrupsuzdur (``group=None``), qrup yalnız yük sətrindədir. Qrup
seçicisi və «Qrup» süzgəci intensiv jurnalı indi həmin sətrin qrupları ilə də tapır.
"""

from datetime import date

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from apps.organizations.models import OrgUnit
from apps.registrar.journal_group_identity import filter_group
from apps.registrar.models import CourseOffering, Curriculum, Enrollment, StudentAcademicRecord
from apps.registrar.models.offering_format import CourseFormat
from apps.workload.constants import RowKind, TaskStatus
from apps.workload.models import TeachingTaskRow
from apps.workload.tests.factories import activate_member, make_org, make_structure, make_task
from core.constants import OrgUnitType


class JournalListIntensiveGroupsTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("jl-intensive-groups")
        cls.stack = make_structure(cls.org, code="JIG")
        task = make_task(cls.org, cls.stack["chair"], status=TaskStatus.DISTRIBUTED)
        parent = cls.stack["group"].parent
        cls.part_time, cls.partner, cls.unused = (
            OrgUnit.objects.create(
                organization=cls.org, name=name, slug=slug, unit_type=OrgUnitType.GROUP, parent=parent
            )
            for name, slug in (("2529 T", "jig-2529t"), ("2529 M", "jig-2529m"), ("2529 X", "jig-2529x"))
        )
        cls.regular = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            period=cls.stack["period"],
            group=cls.stack["group"],
        )
        cls.intensive = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            period=cls.stack["period"],
            course_format=CourseFormat.INTENSIVE,
            starts_on=date(2026, 11, 17),
            ends_on=date(2027, 1, 31),
            lesson_hours=10,
        )
        row = TeachingTaskRow.objects.create(
            organization=cls.org,
            task=task,
            season="fall",
            period=cls.stack["period"],
            subject=cls.stack["subject"],
            row_kind=RowKind.INTENSIVE,
            lecture_plan=5,
            lecture_total=5,
            seminar_plan=5,
            seminar_total=5,
            total_hours=10,
            intensive_offering=cls.intensive,
        )
        row.groups.set([cls.part_time, cls.partner])
        cls.admin = get_user_model().objects.create_superuser("jig_admin", "jig_admin@x.test", "pw")

    def _found(self, group, queryset=None):
        base = CourseOffering.objects.filter(organization=self.org) if queryset is None else queryset
        filtered, _selected = filter_group(base, group.pk)
        return sorted(filtered.values_list("pk", flat=True))

    def test_group_filter_returns_the_intensive_journal_once(self):
        self.assertEqual(self._found(self.part_time), [self.intensive.pk])
        self.assertEqual(self._found(self.partner), [self.intensive.pk])

    def test_regular_and_unused_groups_are_unchanged(self):
        self.assertEqual(self._found(self.stack["group"]), [self.regular.pk])
        self.assertEqual(self._found(self.unused), [])

    def test_filter_never_leaves_the_visible_scope(self):
        visible = CourseOffering.objects.filter(pk=self.regular.pk)
        self.assertEqual(self._found(self.part_time, visible), [])

    def _search(self, query):
        self.client.force_login(self.admin)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()
        response = self.client.get(reverse("registrar:journal_list_groups"), {"q": query})
        self.assertEqual(response.status_code, 200)
        return [row["text"] for row in response.json()["results"]]

    def test_group_search_offers_the_groups_of_intensive_journals(self):
        self.assertEqual(self._search("2529T"), ["2529 T"])
        self.assertEqual(self._search("2529"), ["2529 M", "2529 T"])

    def test_row_without_group_links_is_found_by_the_students_home_group(self):
        """Prod: intensiv sətrin ``groups`` bağı boşdur («2529 T» yalnız mətndir) — tələbənin öz qrupu ilə tapılır."""
        TeachingTaskRow.objects.get(intensive_offering=self.intensive).groups.clear()
        self.assertEqual(self._found(self.part_time), [])
        student = get_user_model().objects.create_user("jig-student")
        activate_member(self.org, student, "student", permissions=[])
        curriculum, _created = Curriculum.objects.get_or_create(
            organization=self.org, program=self.stack["program"], defaults={"admission_year": 2025}
        )
        StudentAcademicRecord.objects.create(
            organization=self.org,
            student=student,
            program=self.stack["program"],
            curriculum=curriculum,
            group=self.part_time,
            admission_year=2025,
        )
        enrollment = Enrollment.objects.create(organization=self.org, offering=self.intensive, student=student)
        self.assertEqual(self._found(self.part_time), [self.intensive.pk])
        self.assertEqual(self._found(self.unused), [])
        self.assertEqual(self._search("2529T"), ["2529 T"])
        enrollment.status = Enrollment.Status.DROPPED
        enrollment.save(update_fields=["status"])
        self.assertEqual(self._found(self.part_time), [])
