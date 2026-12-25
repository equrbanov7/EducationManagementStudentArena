"""``journal_own_history.offering_ids`` — same journals as ``recorded_lessons``, never a walk over every lesson.

Live 2026-12-25: the cabinet home page took 6.6 s because the planner probed the marks of every lesson one by one.
"""

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from apps.organizations.models import OrgUnit
from apps.registrar.journal_own_history import offering_ids, recorded_lessons
from apps.registrar.models import CourseOffering
from apps.registrar.teacher_journal_list import own_visible_queryset
from apps.registrar.tests import test_own_history_table_2026_11_26 as table
from apps.registrar.tests import test_teacher_journal_visibility as fixtures


class OwnOfferingIdsTests(TestCase):
    setUpTestData = classmethod(fixtures.TeacherJournalVisibilityTests.setUpTestData.__func__)
    lesson = table.OwnHistoryTableTests.lesson
    student = table.OwnHistoryTableTests.student
    mark = table.OwnHistoryTableTests.mark

    def offering(self, *, instructor=None):
        """A journal in its own group (one journal per subject + period + group)."""
        base = self.stack["group"]
        group = OrgUnit.objects.create(
            organization=self.org,
            parent=base.parent,
            unit_type=base.unit_type,
            name=f"Qrup {OrgUnit.objects.count()}",
            code=f"own-ids-{OrgUnit.objects.count()}",
        )
        return CourseOffering.objects.create(
            organization=self.org,
            subject=self.stack["subject"],
            group=group,
            period=self.stack["period"],
            instructor=instructor,
        )

    def build(self):
        """One lesson per rule; each journal belongs to the other teacher."""
        journals = {
            name: self.offering(instructor=self.other)
            for name in ("taught", "created", "marked", "auto", "auto_marked", "future", "foreign")
        }
        self.lesson(journals["taught"], instructor=self.teacher)
        self.lesson(journals["created"], instructor=self.other, created_by=self.teacher)
        for name, extra in (
            ("marked", {}),
            ("auto_marked", {"auto_passive": True}),
            ("future", {"days_ago": -2}),
            ("foreign", {}),
        ):
            lesson = self.lesson(journals[name], instructor=self.other, **extra)
            author = self.other if name == "foreign" else self.teacher
            self.mark(lesson, self.student(journals[name], f"Tələbə{name}"), entered_by=author, score=8)
        self.lesson(journals["auto"], instructor=self.teacher, auto_passive=True)
        self.lesson(journals["future"], instructor=self.teacher, days_ago=-3)
        return journals

    def test_same_journals_as_recorded_lessons(self):
        journals = self.build()
        ids = offering_ids(self.teacher, self.org)
        expected = {journals[name].pk for name in ("taught", "created", "marked", "auto_marked")}
        self.assertEqual(set(ids), expected)
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(
            set(recorded_lessons(self.teacher).filter(organization=self.org).values_list("offering_id", flat=True)),
            expected,
        )

    def test_user_without_authority_gets_nothing(self):
        self.build()
        outsider = self.student(self.offering(instructor=self.other), "Kənar").student
        self.assertEqual(offering_ids(outsider, self.org), [])

    def test_list_query_has_no_subquery_over_all_lessons(self):
        """The ids are evaluated once; the list query itself must not carry an ``IN (SELECT … lesson …)``."""
        self.build()
        with CaptureQueriesContext(connection) as queries:
            offering_ids(self.teacher, self.org)
        self.assertEqual(sum("registrar_lessonmark" in q["sql"] for q in queries), 1)
        sql = str(own_visible_queryset(CourseOffering.objects.all(), self.teacher, self.org).query)
        self.assertNotRegex(sql, r'IN \(SELECT \w+\."offering_id"[^)]*FROM "registrar_lesson"')
