"""«Fənn təhvili» təsdiq pəncərəsinin SAAT + YÜK endpoint-i (``accounts:handover_preview``, sahib 2026-12-18).

Yoxlanılır: icazə/əhatə fail-closed; fənnin saatı + bölünmüş yük; «Praktiki məşğələ» adı; tədris planı ilə
uyğunsuzluq («45 olmalıdır, 60 yazılıb») xəbərdarlığı; işdən çıxmış müəllimin «yetim» jurnalı (jurnal sahibi yükdə
yoxdur); kafedra müdirinə «Yük bölgüsü» sətrinə keçid, dekana yox; sətri olmayan fənn; bölmədə URL.
"""

from django.contrib.auth import get_user_model
from django.urls import reverse

from apps.organizations.models import Membership
from apps.registrar.models import Curriculum, CurriculumSubject, PlanStatus, Program
from apps.registrar.tests.test_teaching_handover import HandoverBase
from apps.workload.constants import TaskStatus
from apps.workload.models import TeacherAssignment, TeachingTask, TeachingTaskRow
from apps.workload.tests.factories import activate_member
from core.rls import bypass_rls


class HandoverPreviewTests(HandoverBase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.task = TeachingTask.objects.create(
                organization=cls.org, chair=cls.chair_a, academic_year="2024/2025", status=TaskStatus.AMENDED
            )
            cls.row = TeachingTaskRow.objects.create(
                organization=cls.org,
                task=cls.task,
                period=cls.period,
                subject=cls.offering_a.subject,
                faculty=cls.faculty_a,
                lecture_plan=30,
                lecture_total=30,
                seminar_plan=30,
                seminar_total=60,
                subgroup_count=2,
                total_hours=90,
                seminar_is_practical=True,
            )
            cls.row.groups.set([cls.group_a])
            for teacher, activity, hours, sub in (
                (cls.other_teacher, "lecture", 30, None),
                (cls.other_teacher, "seminar", 30, 1),
                (cls.new_teacher, "seminar", 30, 2),
            ):
                TeacherAssignment.objects.create(
                    organization=cls.org, row=cls.row, teacher=teacher, activity=activity, hours=hours, sub_number=sub
                )
            cls.head = cls._chair_head()

    @classmethod
    def _chair_head(cls):
        head = get_user_model().objects.create_user("th_head", "th_head@qku.edu.az", "pw")
        Membership.objects.create(
            user=head,
            organization=cls.org,
            role=cls.org.roles.get(name="chair_head"),
            scope_unit=cls.chair_a,
            is_primary=True,
            is_active=True,
        )
        return head

    def _get(self, user, **params):
        params.setdefault("offering_ids", [str(self.offering_a.pk)])
        return self._login(user).get(reverse("accounts:handover_preview"), params).json()

    def test_hours_split_and_practical_label(self):
        with bypass_rls():
            data = self._get(self.rim, target=self.dean.pk, kinds=["seminar"])
        self.assertTrue(data["has_access"])
        item = data["offerings"][0]
        self.assertEqual(item["hours"], {"lecture": 30, "seminar": 30, "lab": 0})
        self.assertEqual(item["hours_total"], 60)
        self.assertEqual(item["effective_total"], 90)
        self.assertEqual(item["kind_labels"]["seminar"], "Praktiki məşğələ")
        self.assertEqual([line["kind"] for line in item["lines"]], ["seminar"])
        self.assertEqual(item["lines"][0]["moved"], 60)
        self.assertEqual(data["target"]["years"][0]["delta"], 60)
        self.assertIn("projection_note", data["text"])

    def test_from_teacher_and_target_holding_a_subgroup(self):
        with bypass_rls():
            data = self._get(
                self.rim, target=self.new_teacher.pk, kinds=["seminar"], from_teacher_id=self.other_teacher.pk
            )
        line = data["offerings"][0]["lines"][0]
        self.assertEqual((line["target_before"], line["target_after"]), (30, 60))
        self.assertEqual([source["id"] for source in data["sources"]], [self.other_teacher.pk])

    def test_orphan_journal_owner_not_in_load_is_flagged(self):
        # offering_a.instructor = old_teacher (işdən çıxıb), yükdə mühazirə other_teacher-dədir.
        with bypass_rls():
            notes = self._get(self.rim)["offerings"][0]["notes"]
        texts = " ".join(note["text"] for note in notes)
        self.assertIn("th_elvin", texts)
        self.assertIn("th_other", texts)

    def test_curriculum_mismatch_warns(self):
        with bypass_rls():
            program = Program.objects.get(code="HIST101")
            Program.objects.filter(pk=program.pk).update(specialty_unit=self.chair_a)
            curriculum = Curriculum.objects.get(program=program)
            Curriculum.objects.filter(pk=curriculum.pk).update(status=PlanStatus.APPROVED)
            CurriculumSubject.objects.filter(curriculum=curriculum).update(
                lecture_hours=30, seminar_hours=15, lab_hours=0
            )
            item = self._get(self.rim)["offerings"][0]
        self.assertEqual(item["curriculum"], {"lecture": 30, "seminar": 15, "lab": 0})
        self.assertTrue(any("Tədris planında" in note["text"] for note in item["notes"]))

    def test_qiyabi_group_compares_with_its_own_program(self):
        """Eyni ixtisasda əyani (30 + 30) və qiyabi (16 + 8) plan — qiyabi qrupun yükü qiyabi planla tutuşdurulur."""
        with bypass_rls():
            full = Program.objects.get(code="HIST101")
            Program.objects.filter(pk=full.pk).update(specialty_unit=self.chair_a, education_form="full_time")
            Curriculum.objects.filter(program=full).update(status=PlanStatus.APPROVED)
            part = Program.objects.create(
                organization=self.org,
                code="HIST101Q",
                name="Qiyabi",
                specialty_unit=self.chair_a,
                education_form="part_time",
            )
            plan = Curriculum.objects.create(
                organization=self.org, program=part, admission_year=2024, status=PlanStatus.APPROVED
            )
            CurriculumSubject.objects.create(
                organization=self.org,
                curriculum=plan,
                subject=self.offering_a.subject,
                semester_number=1,
                lecture_hours=16,
                seminar_hours=8,
            )
            self.group_a.settings = {**(self.group_a.settings or {}), "education_form": "part_time"}
            self.group_a.save(update_fields=["settings"])
            item = self._get(self.rim)["offerings"][0]
        self.assertEqual(item["curriculum"], {"lecture": 16, "seminar": 8, "lab": 0})
        self.assertTrue(any("16" in note["text"] and "Tədris planında" in note["text"] for note in item["notes"]))

    def test_link_only_for_actor_who_can_edit_the_load(self):
        with bypass_rls():
            head_rows = self._get(self.head)["offerings"][0]["rows"]
            handover_only = get_user_model().objects.create_user("th_only", "th_only@qku.edu.az", "pw")
            activate_member(self.org, handover_only, "ho_only", permissions=["journal.reassign"])
            plain_rows = self._get(handover_only)["offerings"][0]["rows"]
        self.assertIn(f"row={self.row.pk}", head_rows[0]["url"])
        self.assertIn("section=workload-distribution", head_rows[0]["url"])
        self.assertEqual(plain_rows[0]["url"], "")  # «Yük bölgüsü» açarı yoxdur → keçid yox, yalnız ad
        self.assertTrue(plain_rows[0]["label"])

    def test_scope_and_access_fail_closed(self):
        with bypass_rls():
            outside = self._get(self.dean, offering_ids=[str(self.offering_b.pk)])
            teacher = self._get(self.old_teacher)
        self.assertEqual(outside["offerings"], [])
        self.assertFalse(teacher["has_access"])

    def test_offering_without_load_row(self):
        with bypass_rls():
            item = self._get(self.rim, offering_ids=[str(self.offering_b.pk)])["offerings"][0]
        self.assertFalse(item["has_load"])
        self.assertEqual(item["notes"][0]["tone"], "warning")

    def test_section_exposes_preview_url(self):
        with bypass_rls():
            response = self._login(self.rim).get(reverse("accounts:profile"), {"section": "teaching-handover"})
        self.assertContains(response, reverse("accounts:handover_preview"))
        self.assertContains(response, "teaching_handover_load.js")
