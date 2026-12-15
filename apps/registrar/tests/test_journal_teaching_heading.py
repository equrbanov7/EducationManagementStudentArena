"""Current teaching share headings never misattribute anonymous historical lessons."""

from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.template.loader import render_to_string
from django.test import TestCase
from django.utils import timezone

from apps.registrar.journal_assignment_sources import teacher_journal_plan_hours
from apps.registrar.journal_extras import journal_teaching_summary
from apps.registrar.journal_shares import FULL, Scope, journal_scope
from apps.registrar.models import CourseOffering, JournalShare, Lesson
from apps.workload.models import TeacherAssignment
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task
from core.constants import RoleScopeType


class JournalTeachingHeadingTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("heading-scope")
        cls.stack = make_structure(cls.org, code="HEADING")
        cls.task = make_task(cls.org, cls.stack["chair"], status="amended")
        cls.row = make_row(cls.task, cls.stack, lecture_total=30, seminar_total=30)
        cls.lecture = get_user_model().objects.create_user("heading-lecture", first_name="Lecture", last_name="Teacher")
        cls.seminar = get_user_model().objects.create_user("heading-seminar", first_name="Seminar", last_name="Teacher")
        for teacher, kind in ((cls.lecture, "lecture"), (cls.seminar, "seminar")):
            activate_member(cls.org, teacher, "teacher", permissions=TEACHER_PERMS)
            TeacherAssignment.objects.create(
                organization=cls.org, row=cls.row, teacher=teacher, activity=kind, hours=30
            )
        cls.course = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            group=cls.stack["group"],
            period=cls.stack["period"],
            instructor=cls.lecture,
            lesson_hours=60,
        )
        JournalShare.objects.create(organization=cls.org, offering=cls.course, teacher=cls.lecture, kinds=["lecture"])
        JournalShare.objects.create(organization=cls.org, offering=cls.course, teacher=cls.seminar, kinds=["seminar"])
        for kind, instructor, hours in (("lecture", cls.lecture, 4), ("seminar", cls.seminar, 6), ("lecture", None, 2)):
            Lesson.objects.create(
                organization=cls.org,
                offering=cls.course,
                kind=kind,
                instructor=instructor,
                hours=hours,
                date=timezone.localdate(),
            )

    def own(self, teacher):
        return journal_teaching_summary(self.course, personal_actor=teacher, scope=journal_scope(teacher, self.course))

    def test_lecture_only_heading_uses_own30_plan_and_restricted_history(self):
        former = get_user_model().objects.create_user("heading-former", first_name="Former", last_name="Owner")
        activate_member(self.org, former, "teacher", permissions=TEACHER_PERMS)
        Lesson.objects.filter(offering=self.course, kind="lecture", instructor=self.lecture).update(instructor=former)
        summary = self.own(self.lecture)
        self.assertEqual(30, summary["total"])
        self.assertEqual(6, summary["held_total"])
        self.assertEqual(["lecture"], [row["kind"] for row in summary["kinds"]])
        self.assertEqual(30, summary["kinds"][0]["planned"])
        self.assertEqual(["lecture"], [row["kind"] for row in summary["history"]["kinds"]])
        html = render_to_string(
            "registrar/partials/_journal_teaching_heading.html", {"teaching_summary": summary, "offering": self.course}
        )
        # Sahib 2026-11-09: seminarın KİMƏ təyin olunduğu görünür (oxu çipi), amma cəmlər öz payıdır.
        self.assertEqual(
            summary["others"],
            [{"kind": "seminar", "label": "Seminar", "planned": 30, "held": 6, "teachers": ["Seminar Teacher"]}],
        )
        self.assertIn("Seminar Teacher", html)
        self.assertEqual("Lecture Teacher", summary["kinds"][0]["teachers"][0])
        self.assertNotIn("Former Owner", summary["kinds"][0]["teachers"])
        self.assertIn("Former Owner", summary["history"]["kinds"][0]["teachers"])
        self.assertIn("jd2-teach-kind--other", html)
        self.assertNotIn("/ 60", html)
        self.assertIn("/ 30", html)

    def test_seminar_teacher_sees_only_seminar30_and_own_actual_author(self):
        summary = self.own(self.seminar)
        self.assertEqual((30, 6), (summary["total"], summary["held_total"]))
        self.assertEqual(["Seminar Teacher"], summary["kinds"][0]["teachers"])
        self.assertEqual("seminar", summary["kinds"][0]["kind"])
        self.assertEqual(
            [("lecture", 30, 6, ["Lecture Teacher"])],
            [(o["kind"], o["planned"], o["held"], o["teachers"]) for o in summary["others"]],
        )

    def test_admin_full_history_with_unknown_author_not_owner_fallback(self):
        summary = journal_teaching_summary(self.course)
        self.assertFalse(summary["personal"])
        self.assertNotIn("others", summary)
        self.assertEqual((60, 12), (summary["total"], summary["held_total"]))
        lecture = next(row for row in summary["kinds"] if row["kind"] == "lecture")
        self.assertEqual(2, len(lecture["teachers"]))
        self.assertIn("Lecture Teacher", lecture["teachers"])
        self.assertIn("Müəllifi göstərilməyən tarixçə", lecture["teachers"])
        self.assertEqual(3, Lesson.objects.filter(offering=self.course).count())

    def test_anonymous_own_entered_lesson_remains_unknown_teaching_author(self):
        Lesson.objects.filter(offering=self.course, instructor=None).update(created_by=self.lecture)
        summary = self.own(self.lecture)
        self.assertIn("Müəllifi göstərilməyən tarixçə", summary["kinds"][0]["teachers"])
        self.assertEqual(4, Lesson.objects.filter(offering=self.course, instructor=self.lecture).first().hours)

    def test_draft_assignment_never_supplies_personal_official_plan(self):
        type(self.task).objects.filter(pk=self.task.pk).update(status="draft")
        plans = teacher_journal_plan_hours(organization=self.org, teacher_id=self.lecture.pk)
        self.assertEqual({}, plans)
        summary = self.own(self.lecture)
        self.assertEqual(0, summary["total"])
        self.assertEqual(6, summary["held_total"])

    def test_scope_is_honored_even_if_current_assignment_has_other_kind(self):
        narrow = Scope(full=False, kinds=frozenset({"seminar"}), teacher_id=self.lecture.pk)
        summary = journal_teaching_summary(self.course, personal_actor=self.lecture, scope=narrow)
        # Existing own lecture columns remain readable under the established scope override.
        self.assertEqual(4, summary["held_total"])
        self.assertNotIn("Müəllifi göstərilməyən tarixçə", summary["kinds"][0]["teachers"])

    def test_foreign_teacher_with_no_plan_never_receives_full_course60_as_own_plan(self):
        other = get_user_model().objects.create_user("heading-other")
        summary = journal_teaching_summary(
            self.course, personal_actor=other, scope=Scope(full=False, kinds=frozenset(), teacher_id=other.pk)
        )
        self.assertEqual((0, 0), (summary["total"], summary["held_total"]))
        self.assertEqual([], summary["kinds"])

    def test_explicit_language_cohort_plan_stays_independent_of_imported_workload(self):
        with (
            patch(
                "apps.registrar.language_cohort_journal.teacher_assignments",
                return_value={(None, None, self.course.pk): {"seminar"}},
            ),
            patch("apps.registrar.language_cohort_journal.hours_for_offering", return_value={"seminar": 75}),
        ):
            summary = journal_teaching_summary(self.course, personal_actor=self.seminar, scope=FULL)
        self.assertEqual((75, 6), (summary["total"], summary["held_total"]))
        self.assertEqual(["seminar"], [kind["kind"] for kind in summary["kinds"]])

    def test_tutor_seminar_teacher_journal_page_shows_own30_not_course60(self):
        """MR-651 (2026-11-23): seminarı aparan tyutor (``journal.roster``) öz 30 saatını görür, 60-ı yox."""
        from django.test import Client
        from django.urls import reverse

        from apps.registrar import guest_roster

        activate_member(
            self.org,
            self.seminar,
            "tutor",
            permissions=[*TEACHER_PERMS, "journal.roster"],
            scope_unit=self.stack["faculty"],
            scope_type=RoleScopeType.UNIT,
        )
        tutor = get_user_model().objects.get(pk=self.seminar.pk)
        self.assertTrue(
            guest_roster.can_manage_offering_roster(tutor, self.course)
        )  # öz qrupunun siyahısını idarə edir
        client = Client()
        client.force_login(self.seminar)
        response = client.get(reverse("registrar:journal_detail", args=[self.course.pk]))
        self.assertEqual(200, response.status_code)
        summary = response.context["teaching_summary"]
        self.assertTrue(summary["personal"])
        self.assertEqual((30, 6), (summary["total"], summary["held_total"]))
        self.assertNotContains(response, "/ 60 saat")


class SubgroupPlanHoursTests(TestCase):
    """Sahib 2026-11-12 (135 TSPX): mühazirə 30 + seminar iki alt qrup (30 + 30) → başlıq 90, 60 yox."""

    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("heading-subgroups")
        cls.stack = make_structure(cls.org, code="HSUB")
        cls.task = make_task(cls.org, cls.stack["chair"], status="amended")
        cls.teacher = get_user_model().objects.create_user("heading-sub", first_name="Sub", last_name="Teacher")
        activate_member(cls.org, cls.teacher, "teacher", permissions=TEACHER_PERMS)

    def plan(self):
        hours = teacher_journal_plan_hours(organization=self.org, teacher_id=self.teacher.pk)
        key = (self.stack["subject"].pk, self.stack["period"].pk, self.stack["group"].pk)
        return dict(hours[key])

    def row(self, seminar_total, subgroups=1):
        row = make_row(self.task, self.stack, lecture_total=30, seminar_total=seminar_total)
        row.seminar_plan, row.subgroup_count = 30, subgroups
        row.save(update_fields=["seminar_plan", "subgroup_count"])
        return row

    def assign(self, row, activity, hours, sub_number=None):
        TeacherAssignment.objects.create(
            organization=self.org, row=row, teacher=self.teacher, activity=activity, hours=hours, sub_number=sub_number
        )

    def test_two_numbered_seminar_subgroups_sum_in_one_journal(self):
        row = self.row(60)
        self.assign(row, "lecture", 30)
        self.assign(row, "seminar", 30, sub_number=1)
        self.assign(row, "seminar", 30, sub_number=2)
        self.assertEqual({"lecture": 30, "seminar": 60}, self.plan())

    def test_unnumbered_seminar_uses_row_subgroup_count(self):
        row = self.row(60, subgroups=2)
        self.assign(row, "lecture", 30)
        self.assign(row, "seminar", 60)
        self.assertEqual({"lecture": 30, "seminar": 60}, self.plan())

    def test_single_subgroup_is_still_capped_at_the_group_plan(self):
        row = self.row(45)
        self.assign(row, "seminar", 45)
        self.assertEqual({"seminar": 30}, self.plan())

    def test_seminar_split_across_two_rows_of_one_group_sums(self):
        lead = self.row(30)
        self.assign(lead, "lecture", 30)
        self.assign(lead, "seminar", 30)
        second = make_row(self.task, self.stack, lecture_total=0, seminar_total=30)
        self.assign(second, "seminar", 30)
        self.assertEqual({"lecture": 30, "seminar": 60}, self.plan())

    def test_heading_shows_each_seminar_subgroup_separately(self):
        from apps.registrar.journal_teaching_heading import _split_parts

        kinds = [{"kind": "seminar", "label": "Seminar", "held": 10, "planned": 60, "teachers": []}]
        today = timezone.localdate()
        lessons = [
            Lesson(kind="seminar", hours=2, date=today, seminar_group=1),
            Lesson(kind="seminar", hours=4, date=today, seminar_group=2),
            Lesson(kind="lecture", hours=2, date=today),
        ]
        _split_parts(None, kinds, lessons)
        self.assertEqual([2, 4], [part["held"] for part in kinds[0]["parts"]])
        self.assertEqual([30, 30], [part["planned"] for part in kinds[0]["parts"]])

    def test_whole_group_lab_before_split_counts_toward_every_lab_part(self):
        """MR-001015 (234 BİO az «Mikrobiologiya»): 15.09–13.11 bütün qrupla keçirilmiş (alt qrupsuz) lab dərsləri
        jurnal cəmində idi, «Lab-1» / «Lab-2» sətirlərində isə yox (hər biri yalnız 4 saat)."""
        from apps.registrar.journal_teaching_heading import _split_parts

        today = timezone.localdate()
        lessons = [
            *[Lesson(kind="lab", hours=2, date=today) for _ in range(5)],  # bölgüdən əvvəl, bütün qrup: 10 saat
            Lesson(kind="lab", hours=2, date=today, lab_group=1),
            Lesson(kind="lab", hours=2, date=today, lab_group=1),
            Lesson(kind="lab", hours=2, date=today, lab_group=2),
            Lesson(kind="lab", hours=2, date=today + timedelta(days=7), lab_group=2),  # gələcək — keçirilməyib
            Lesson(kind="lab", hours=2, date=today, seminar_group=1),  # başqa bölgü — ortaq deyil
            Lesson(kind="seminar", hours=2, date=today),  # başqa növ — lab hissələrinə düşmür
        ]
        kinds = [{"kind": "lab", "label": "Lab", "held": 0, "planned": 60, "teachers": []}]
        _split_parts(None, kinds, lessons)
        self.assertEqual([14, 12], [part["held"] for part in kinds[0]["parts"]])
        self.assertEqual([30, 30], [part["planned"] for part in kinds[0]["parts"]])

    def test_split_journal_shows_the_total_across_groups(self):
        """Sahib 2026-12-15 (234 BİO az): 30 + 30 + 30 = 90 — tələbənin 60 saatı ilə yanaşı ayrıca göstərilir."""
        from apps.registrar import journal_teaching_heading as heading

        def _groups_total(kinds, groups=(1, 2)):
            with (
                patch("apps.registrar.lab_groups.offering_groups", return_value=list(groups)),
                patch("apps.registrar.seminar_groups.offering_groups", return_value=[]),
            ):
                return heading._groups_total(None, kinds)

        lab = {"held": 26, "planned": 30}
        kinds = [{"kind": "lecture", "held": 24, "planned": 30}, {"kind": "lab", "held": 26, "parts": [lab, dict(lab)]}]
        self.assertEqual({"held": 76, "total": 90, "remaining": 14}, _groups_total(kinds))
        self.assertIsNone(_groups_total(kinds[:1]))  # bölünməyib — bir hesab kifayətdir
        self.assertIsNone(_groups_total([{"kind": "lecture", "held": 24}, kinds[1]]))  # plan natamamdır
        self.assertIsNone(_groups_total(kinds, groups=(1, 2, 3)))  # Lab-3-ün hələ dərsi yoxdur — yarımçıq cəm yazılmır
        over = [{"kind": "lab", "held": 30, "parts": [{"held": 40, "planned": 30}, {"held": 20, "planned": 30}]}]
        self.assertEqual(10, _groups_total(over)["remaining"])  # bir qrupun artığı başqasının qalanını örtmür
        ahead = [{"kind": "lab", "held": 20, "parts": [{"held": 20, "planned": 30, "ahead": 10}, dict(lab)]}]
        self.assertEqual(4, _groups_total(ahead)["remaining"])  # jurnala yazılmış gələcək dərs «qalan»dan çıxılır

    def test_whole_group_seminar_counts_toward_every_seminar_part(self):
        from apps.registrar.journal_teaching_heading import _split_parts

        today = timezone.localdate()
        lessons = [
            Lesson(kind="seminar", hours=2, date=today),
            Lesson(kind="seminar", hours=2, date=today, seminar_group=1),
            Lesson(kind="seminar", hours=4, date=today, seminar_group=2),
        ]
        kinds = [{"kind": "seminar", "label": "Seminar", "held": 0, "planned": None, "teachers": []}]
        _split_parts(None, kinds, lessons)
        self.assertEqual([4, 6], [part["held"] for part in kinds[0]["parts"]])
        self.assertEqual([None, None], [part["planned"] for part in kinds[0]["parts"]])

    def test_whole_group_lessons_alone_never_create_parts(self):
        from apps.registrar.journal_teaching_heading import _split_parts

        today = timezone.localdate()
        lessons = [Lesson(kind="lab", hours=2, date=today), Lesson(kind="lab", hours=2, date=today, lab_group=1)]
        kinds = [{"kind": "lab", "label": "Lab", "held": 4, "planned": 60, "teachers": []}]
        _split_parts(None, kinds, lessons)
        self.assertNotIn("parts", kinds[0])


class CoTeacherSameKindHeadingTests(TestCase):
    """MR-000879 (2026-11-27, 435 R ing): iki müəllim eyni jurnalda seminarı öz tələbələrinə ayrıca keçir (105 + 105).

    Hər müəllimin şəxsi başlığı yalnız öz dərslərini sayır, planı alt qruplara bölünmür; təhvil verilmiş (cari planı
    olmayan) köhnə müəllimin dərsləri isə cari sahibin başlığında qalır."""

    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("heading-coteach")
        cls.stack = make_structure(cls.org, code="HCOT")
        cls.task = make_task(cls.org, cls.stack["chair"], status="amended")
        cls.row = make_row(cls.task, cls.stack, lecture_total=0, seminar_total=210)
        cls.aytac = get_user_model().objects.create_user("coteach-a", first_name="Aytac", last_name="A")
        cls.gunay = get_user_model().objects.create_user("coteach-g", first_name="Günay", last_name="G")
        for teacher in (cls.aytac, cls.gunay):
            activate_member(cls.org, teacher, "teacher", permissions=TEACHER_PERMS)
            TeacherAssignment.objects.create(
                organization=cls.org, row=cls.row, teacher=teacher, activity="seminar", hours=105
            )
        cls.course = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            group=cls.stack["group"],
            period=cls.stack["period"],
            instructor=cls.aytac,
            lesson_hours=210,
        )
        today = timezone.localdate()
        for instructor, group, count in ((cls.aytac, 1, 3), (cls.gunay, 2, 2)):
            for _ in range(count):
                Lesson.objects.create(
                    organization=cls.org,
                    offering=cls.course,
                    kind="seminar",
                    instructor=instructor,
                    hours=2,
                    date=today,
                    seminar_group=group,
                )

    def own(self, teacher):
        return journal_teaching_summary(self.course, personal_actor=teacher, scope=journal_scope(teacher, self.course))

    def test_each_teacher_counts_only_own_lessons_against_own_plan(self):
        for teacher, held in ((self.aytac, 6), (self.gunay, 4)):
            summary = self.own(teacher)
            self.assertEqual((105, held), (summary["total"], summary["held_total"]))
            seminar = summary["kinds"][0]
            self.assertEqual(105, seminar["planned"])
            self.assertNotIn("parts", seminar)  # öz planı 52 + 52 bölünmür

    def test_full_view_is_unchanged(self):
        summary = journal_teaching_summary(self.course)
        # Tam görünüş (RİM) tələbə başına sayır — alt qrupların ən çoxu (6), hər iki müəllimin hissəsi ayrıca çipdə.
        self.assertEqual((210, 6), (summary["total"], summary["kinds"][0]["held"]))
        self.assertEqual([6, 4], [part["held"] for part in summary["kinds"][0]["parts"]])

    def test_handed_over_teacher_lessons_stay_with_current_owner(self):
        TeacherAssignment.objects.filter(row=self.row, teacher=self.gunay).delete()
        summary = self.own(self.aytac)
        self.assertEqual(10, summary["held_total"])

    def test_co_teacher_lesson_with_own_students_marks_counts(self):
        """MR-000902 (935 BM): eyni dərs sütununda hər müəllim öz tələbələrini yazır — dərsin «müəllimi» Günaydır,
        amma Aytacın tələbəsinin qeydi varsa, dərs Aytacın da saatına düşür."""
        from apps.registrar.models import Enrollment, LessonMark

        student = get_user_model().objects.create_user("coteach-s", first_name="Tələbə", last_name="S")
        activate_member(self.org, student, "student")
        enrollment = Enrollment.objects.create(organization=self.org, student=student, offering=self.course)
        shared = Lesson.objects.create(
            organization=self.org,
            offering=self.course,
            kind="seminar",
            instructor=self.gunay,
            hours=2,
            date=timezone.localdate(),
        )
        LessonMark.objects.create(organization=self.org, lesson=shared, enrollment=enrollment, status="present")
        # Günayın ÖZ alt qrupunun (seminar_group=2) dərsində Aytacın tələbəsinin köhnə qeydi sayılmır (435 R ing).
        tagged = Lesson.objects.filter(offering=self.course, instructor=self.gunay, seminar_group=2).first()
        LessonMark.objects.create(organization=self.org, lesson=tagged, enrollment=enrollment, status="present")
        scope = Scope(enrollment_ids=frozenset({str(enrollment.pk)}), teacher_id=self.aytac.pk)
        summary = journal_teaching_summary(self.course, personal_actor=self.aytac, scope=scope)
        self.assertEqual((105, 8), (summary["total"], summary["held_total"]))

    def test_new_lesson_budget_counts_shared_lesson_with_own_students_marks(self):
        """MR-001698 (2026-12-14, 935 BM): başlıq «Aytac 67 / 75» deyirdi, «+ Yeni dərs» modalı və həddi isə yalnız
        Aytacın öz dərslərini sayırdı («37 / 75»). Paydakı tələbələrinin qeydi olan həmkar dərsi həddə də düşür."""
        from apps.registrar import lesson_hours_cap
        from apps.registrar.journal_teaching_heading import own_share_cap
        from apps.registrar.models import Enrollment, LessonMark

        student = get_user_model().objects.create_user("coteach-s2", first_name="Tələbə", last_name="S")
        activate_member(self.org, student, "student")
        enrollment = Enrollment.objects.create(organization=self.org, student=student, offering=self.course)
        share = JournalShare.objects.create(organization=self.org, offering=self.course, teacher=self.aytac)
        share.enrollments.add(enrollment)
        whole_group = Lesson.objects.create(
            organization=self.org,
            offering=self.course,
            kind="seminar",
            instructor=self.gunay,
            hours=2,
            date=timezone.localdate(),
        )
        LessonMark.objects.create(organization=self.org, lesson=whole_group, enrollment=enrollment, status="present")
        course = CourseOffering.objects.get(pk=self.course.pk)  # memo-suz
        self.assertEqual(8, own_share_cap(course, self.aytac)["held_total"])
        with patch("core.academic_rules.kind_hours_cap_enabled", return_value=True):
            budgets = lesson_hours_cap.modal_budgets(course, ["seminar"], teacher=self.aytac)
        self.assertIn("8 / 105", budgets[0]["text"])


class WholeGroupLabBeforeSplitHeadingTests(TestCase):
    """MR-001015 (2026-12-01): bölgüdən əvvəl bütün qrupla keçirilmiş lab dərsləri hər «Lab-N» sətrinə sayılır;
    jurnal cəmi (tələbə başına: ortaq + ən çox saatlı lab qrupu) dəyişmir."""

    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("heading-labsplit")
        cls.stack = make_structure(cls.org, code="HLAB")
        cls.teacher = get_user_model().objects.create_user("labsplit-t", first_name="Sona", last_name="H")
        activate_member(cls.org, cls.teacher, "teacher", permissions=TEACHER_PERMS)
        cls.course = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            group=cls.stack["group"],
            period=cls.stack["period"],
            instructor=cls.teacher,
            lesson_hours=60,
        )
        past = timezone.localdate() - timedelta(days=30)
        rows = [(None, 22), (1, 2), (2, 2)]  # 22 ortaq dərs × 2 saat = 44, sonra hər lab qrupuna 2 × 2 = 4
        for group, count in rows:
            for _ in range(count):
                Lesson.objects.create(
                    organization=cls.org,
                    offering=cls.course,
                    kind="lab",
                    instructor=cls.teacher,
                    hours=2,
                    date=past,
                    lab_group=group,
                )

    def test_each_lab_part_is_shared_plus_own_and_totals_unchanged(self):
        summary = journal_teaching_summary(self.course)
        lab = summary["kinds"][0]
        self.assertEqual((60, 48, 48), (summary["total"], summary["held_total"], lab["held"]))
        self.assertEqual([48, 48], [part["held"] for part in lab["parts"]])


class FullViewOfficialPlanTests(TestCase):
    """MR-001342 (2026-12-09): tam görünüşdə növ çipi «keçirilib X / plan» göstərir — keçirilmiş saat yük kimi
    oxunmasın (235 EKO: «Mühazirə · 34 saat», yük isə 45 + 30 idi)."""

    @classmethod
    def setUpTestData(cls):
        cls.org = make_org("heading-official")
        cls.stack = make_structure(cls.org, code="HOFF")
        cls.teacher = get_user_model().objects.create_user("official-t", first_name="Leyla", last_name="C")
        activate_member(cls.org, cls.teacher, "teacher", permissions=TEACHER_PERMS)
        cls.course = CourseOffering.objects.create(
            organization=cls.org,
            subject=cls.stack["subject"],
            group=cls.stack["group"],
            period=cls.stack["period"],
            instructor=cls.teacher,
            lesson_hours=75,
        )
        today = timezone.localdate()
        for kind, count in (("lecture", 17), ("seminar", 12)):
            for _ in range(count):
                Lesson.objects.create(
                    organization=cls.org, offering=cls.course, kind=kind, instructor=cls.teacher, hours=2, date=today
                )

    def summary(self, plan):
        with patch("apps.registrar.plan_hours.plan_hours_for_offering", return_value=plan):
            return journal_teaching_summary(self.course)

    def test_full_view_chip_carries_official_plan(self):
        summary = self.summary({"lecture": 45, "seminar": 30})
        rows = [(row["kind"], row["held"], row["planned"]) for row in summary["kinds"]]
        self.assertEqual([("lecture", 34, 45), ("seminar", 24, 30)], rows)
        self.assertEqual((75, 58), (summary["total"], summary["held_total"]))

    def test_planned_kind_without_lessons_shows_zero_held(self):
        summary = self.summary({"lecture": 45, "seminar": 30, "lab": 15})
        lab = summary["kinds"][-1]
        self.assertEqual(("lab", 0, 15), (lab["kind"], lab["held"], lab["planned"]))

    def test_no_official_plan_keeps_held_only_chip(self):
        summary = self.summary({})
        self.assertTrue(all("planned" not in row for row in summary["kinds"]))

    def test_heading_template_says_held_of_plan(self):
        html = render_to_string(
            "registrar/partials/_journal_teaching_heading.html",
            {"teaching_summary": self.summary({"lecture": 45, "seminar": 30}), "offering": self.course},
        )
        text = " ".join(html.split())
        self.assertIn("keçirilib 34 / 45", text)
        self.assertIn("keçirilib 24 / 30", text)
