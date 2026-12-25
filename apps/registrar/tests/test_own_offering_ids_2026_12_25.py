"""``journal_own_history.recorded_pairs`` — same journals as ``recorded_lessons``, never a walk over every lesson.

Live 2026-12-25: the cabinet home page took 6.6 s because the planner probed the marks of every lesson one by one.
"""

from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from apps.organizations.models import OrgUnit
from apps.registrar.journal_own_history import recorded_lessons, recorded_pairs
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
        lab = self.offering(instructor=self.other)
        self.lesson(lab, kind="lab", instructor=self.teacher)
        self.lesson(lab, kind="lab", instructor=self.teacher, days_ago=4)
        expected = {(journals[name].pk, "seminar") for name in ("taught", "created", "marked", "auto_marked")}
        expected.add((lab.pk, "lab"))
        self.assertEqual(recorded_pairs(self.teacher), {(*pair, self.org.pk) for pair in expected})
        self.assertEqual(set(recorded_lessons(self.teacher).values_list("offering_id", "kind")), expected)
        rows = {o.pk: o for o in own_visible_queryset(CourseOffering.objects.all(), self.teacher, self.org)}
        self.assertEqual(set(rows), {pk for pk, _kind in expected})
        self.assertTrue(all(o.journal_has_records for o in rows.values()))
        self.assertTrue(rows[lab.pk].journal_recorded_lab)
        self.assertFalse(rows[lab.pk].journal_recorded_seminar)

    def test_user_without_authority_gets_nothing(self):
        self.build()
        outsider = self.student(self.offering(instructor=self.other), "Kənar").student
        self.assertFalse(own_visible_queryset(CourseOffering.objects.all(), outsider, self.org).exists())

    def test_list_query_reads_no_marks_and_no_attempts(self):
        """Own records are read once beforehand; the list query itself never touches marks or exam attempts."""
        self.build()
        with CaptureQueriesContext(connection) as queries:
            visible = own_visible_queryset(CourseOffering.objects.all(), self.teacher, self.org)
            list(visible)
        self.assertEqual(sum("registrar_lessonmark" in q["sql"] for q in queries), 1)
        listing = queries[len(queries) - 1]["sql"]
        self.assertNotIn("registrar_lessonmark", listing)
        self.assertNotIn("exams_examattempt", listing)
