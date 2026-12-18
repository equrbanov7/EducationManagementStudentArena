"""«Fənn təhvili» — fənnin saatı, jurnalın yükü və yeni müəllimin yükü «indi → sonra» (sahib 2026-12-18).

Sahib: «fənn özü 60 saatdır, qruplar bölünəndə 90 saat; müəllimin yükü nədir, nə qədər artacaq … fənn təhvilində nə
qədər case varsa, yük bölgüsündəki bütün mümkün versiyalarla birlikdə hər şeyi yoxla». Matris:

* tam jurnal / yalnız mühazirə / yalnız seminar / yalnız lab / kombinasiya;
* paylaşılan jurnal (mühazirə A, seminar B) və «Kimdən» süzgəci;
* seminar 2 alt qrupa, lab 4 lab qrupuna bölünmüş (60 → 90 / 120);
* patok: ayrı tərəfdaş sətir (``lecture_total = 0``) və çox qruplu axın sətri — mühazirə bir dəfə sayılır;
* intensiv sətir (öz açılışı), praktiki məşğələ bayrağı, vakant və bölünməmiş saat;
* qrupu bilinməyən qeyd, artıq bölgü (təkrar sətir), ləğv edilmiş tapşırıq, sətri olmayan açılış;
* toplu seçimdə təkrarsız cəm və illik yükün norma ilə müqayisəsi.
"""

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.organizations.models import OrgUnit
from apps.registrar.models import CourseOffering, Subject
from apps.workload.constants import RowKind, TaskStatus
from apps.workload.models import TeacherAssignment, TeachingTaskRow
from apps.workload.services.handover_load import offering_loads
from apps.workload.services.handover_preview import handover_load_preview
from apps.workload.services.handover_projection import project
from apps.workload.tests.factories import TEACHER_PERMS, activate_member, make_org, make_row, make_structure, make_task
from core.constants import OrgUnitType
from core.rls import bypass_rls

User = get_user_model()


class HandoverLoadTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.org = make_org("ho-load")
            cls.stack = make_structure(cls.org, code="HL")
            cls.task = make_task(cls.org, cls.stack["chair"], status=TaskStatus.AMENDED)
            cls.a, cls.b, cls.c, cls.d = (User.objects.create_user(f"hl-{n}") for n in "abcd")
            for user in (cls.a, cls.b, cls.c, cls.d):
                activate_member(cls.org, user, "teacher", permissions=TEACHER_PERMS)

    # ── Qurucular ───────────────────────────────────────────────────────────

    def _group(self, name):
        return OrgUnit.objects.create(
            organization=self.org,
            name=name,
            slug=f"hl-{name.lower().replace(' ', '-')}",
            unit_type=OrgUnitType.GROUP,
            parent=self.stack["specialty"],
        )

    def _row(self, groups=None, *, lecture=30, seminar=30, lab=0, subgroups=1, lab_groups=0, **fields):
        row = make_row(self.task, self.stack, lecture_total=lecture, seminar_total=seminar * subgroups, lab_total=0)
        updates = {
            "seminar_plan": seminar,
            "subgroup_count": subgroups,
            "lab_plan": lab,
            "lab_group_count": lab_groups,
            "lab_total": lab * (lab_groups or subgroups),
            **fields,
        }
        TeachingTaskRow.objects.filter(pk=row.pk).update(**updates)
        row.refresh_from_db()
        if groups is not None:
            row.groups.set(groups)
        return row

    def _assign(self, row, teacher, activity, hours, **extra):
        return TeacherAssignment.objects.create(
            organization=self.org, row=row, teacher=teacher, activity=activity, hours=hours, **extra
        )

    def _offering(self, group=None, **extra):
        return CourseOffering.objects.create(
            organization=self.org,
            subject=self.stack["subject"],
            period=self.stack["period"],
            group=group or self.stack["group"],
            **extra,
        )

    def _load(self, offering):
        with bypass_rls():
            return offering_loads([offering])[offering.pk]

    def _who(self, load, kind):
        return sorted((e["teacher_id"] or 0, e["hours"], e["unassigned"]) for e in load["entries"][kind])

    # ── Saat: fənn 60, bölünəndə 90 ─────────────────────────────────────────

    def test_subject_hours_and_split_hours(self):
        with bypass_rls():
            row = self._row(subgroups=2)
            self._assign(row, self.a, "lecture", 30)
            self._assign(row, self.a, "seminar", 30, sub_number=1)
            self._assign(row, self.b, "seminar", 30, sub_number=2)
            load = self._load(self._offering())
        self.assertEqual(load["hours"], {"lecture": 30, "seminar": 30, "lab": 0})
        self.assertEqual(sum(load["hours"].values()), 60)
        self.assertEqual(load["effective"], {"lecture": 30, "seminar": 60, "lab": 0})
        self.assertEqual(sum(load["effective"].values()), 90)
        self.assertEqual(load["split"]["seminar"], 2)
        self.assertEqual(self._who(load, "seminar"), [(self.a.pk, 30, False), (self.b.pk, 30, False)])
        self.assertEqual(load["rows"][0]["id"], str(row.pk))
        self.assertEqual(load["rows"][0]["chair_id"], str(self.stack["chair"].pk))

    def test_lab_groups_multiply_separately(self):
        with bypass_rls():
            row = self._row(subgroups=2, lab=15, lab_groups=4)
            self._assign(row, self.a, "lab", 60)
            load = self._load(self._offering())
        self.assertEqual(load["hours"]["lab"], 15)
        self.assertEqual(load["effective"]["lab"], 60)
        self.assertEqual(load["split"]["lab"], 4)
        self.assertEqual(self._who(load, "lab"), [(self.a.pk, 60, False)])

    def test_official_hours_and_practical_flag(self):
        with bypass_rls():
            self._row(official_lecture_hours=30, official_seminar_hours=15, seminar_is_practical=True, seminar_plan=10)
            load = self._load(self._offering())
        self.assertEqual(load["official"], {"lecture": 30, "seminar": 15, "lab": 0})
        self.assertEqual(load["hours"]["seminar"], 10)
        self.assertTrue(load["practical"])

    # ── Vakant / bölünməmiş ─────────────────────────────────────────────────

    def test_vacant_and_unassigned_hours(self):
        with bypass_rls():
            row = self._row(subgroups=2)
            TeacherAssignment.objects.create(organization=self.org, row=row, teacher=None, activity="lecture", hours=30)
            self._assign(row, self.a, "seminar", 30, sub_number=1)
            load = self._load(self._offering())
        self.assertEqual(self._who(load, "lecture"), [(0, 30, False)])
        self.assertTrue(load["entries"]["lecture"][0]["vacant"])
        self.assertEqual(self._who(load, "seminar"), [(0, 30, True), (self.a.pk, 30, False)])

    # ── Patok ───────────────────────────────────────────────────────────────

    def test_patok_partner_row_takes_lecture_from_lead_once(self):
        with bypass_rls():
            lead = self._row()
            partner_group = self._group("236 KE")
            partner = self._row([partner_group], lecture=0, seminar=15, lecture_plan=30)
            self._assign(lead, self.a, "lecture", 30)
            self._assign(lead, self.a, "seminar", 30)
            self._assign(partner, self.b, "seminar", 15)
            lead_offering, partner_offering = self._offering(), self._offering(partner_group)
            loads = offering_loads([lead_offering, partner_offering])
        partner_load = loads[partner_offering.pk]
        self.assertEqual(partner_load["hours"]["lecture"], 30)
        self.assertEqual(self._who(partner_load, "lecture"), [(self.a.pk, 30, False)])
        self.assertTrue(partner_load["entries"]["lecture"][0]["shared"])
        self.assertEqual(partner_load["patok"], self.stack["group"].name)
        lead_load = loads[lead_offering.pk]
        self.assertTrue(lead_load["entries"]["lecture"][0]["shared"])
        self.assertIn("236 KE", lead_load["patok"])
        # Toplu təhvil: patok mühazirəsi yalnız BİR dəfə köçür.
        result = project(loads, target_id=self.c.pk, kinds=["lecture"])
        self.assertEqual(result["gain"], {"2026/2027": 30})
        self.assertEqual(result["loss"][self.a.pk], {"2026/2027": 30})

    def test_union_row_shares_lecture_and_splits_unbound_seminar(self):
        with bypass_rls():
            other = self._group("236 X")
            row = self._row([self.stack["group"], other], subgroups=2)
            self._assign(row, self.a, "lecture", 30)
            self._assign(row, self.b, "seminar", 60)  # iki qrupun seminarı, qrup bağı yoxdur
            first, second = self._offering(), self._offering(other)
            loads = offering_loads([first, second])
        for offering in (first, second):
            load = loads[offering.pk]
            self.assertEqual(load["effective"], {"lecture": 30, "seminar": 30, "lab": 0})
            self.assertEqual(self._who(load, "seminar"), [(self.b.pk, 30, False)])
            self.assertTrue(load["entries"]["lecture"][0]["shared"])
        result = project(loads, target_id=self.c.pk, kinds=None)
        self.assertEqual(result["gain"], {"2026/2027": 90})  # 30 mühazirə (bir dəfə) + 2 × 30 seminar

    def test_group_bound_assignment_on_union_row(self):
        with bypass_rls():
            other = self._group("236 Y")
            row = self._row([self.stack["group"], other], subgroups=2)
            self._assign(row, self.a, "seminar", 30, group=self.stack["group"])
            self._assign(row, self.b, "seminar", 30, group=other)
            load = self._load(self._offering())
        self.assertEqual(self._who(load, "seminar"), [(self.a.pk, 30, False)])

    def test_unclear_note_is_reported_not_counted(self):
        with bypass_rls():
            other = self._group("236 Z")
            row = self._row([self.stack["group"], other], subgroups=2)
            self._assign(row, self.a, "seminar", 30, groups_note="naməlum yarımqrup")
            load = self._load(self._offering())
        self.assertEqual(load["unclear"]["seminar"], 30)
        self.assertEqual(self._who(load, "seminar"), [(0, 30, True)])

    # ── Alt qrup (qeydiyyatlı) ──────────────────────────────────────────────

    def test_registered_subgroup_journal_reads_the_parent_row(self):
        with bypass_rls():
            row = self._row(subgroups=2)
            child = self._group("HL-236/1")
            OrgUnit.objects.filter(pk=child.pk).update(settings={"parent_group": str(self.stack["group"].pk)})
            child.refresh_from_db()
            self._assign(row, self.a, "lecture", 30)
            self._assign(row, self.b, "seminar", 30, group=child)
            self._assign(row, self.c, "seminar", 30, sub_number=2)
            load = self._load(self._offering(child))
        self.assertEqual(load["effective"]["seminar"], 30)  # alt qrupun öz bölməsi
        self.assertIn((self.b.pk, 30, False), self._who(load, "seminar"))

    # ── İntensiv ────────────────────────────────────────────────────────────

    def test_intensive_row_belongs_only_to_its_offering(self):
        with bypass_rls():
            regular = self._row()
            self._assign(regular, self.a, "lecture", 30)
            offering = CourseOffering.objects.create(
                organization=self.org,
                subject=self.stack["subject"],
                period=self.stack["period"],
                group=None,
                course_format="intensive",
                starts_on="2026-10-01",
                ends_on="2026-11-01",
            )
            row = self._row([], lecture=10, seminar=5, row_kind=RowKind.INTENSIVE, intensive_offering=offering)
            self._assign(row, self.b, "lecture", 10)
            self._assign(row, self.b, "seminar", 5)
            load = self._load(offering)
            plain = self._load(self._offering())
        self.assertTrue(load["intensive"])
        self.assertEqual(load["effective"], {"lecture": 10, "seminar": 5, "lab": 0})
        self.assertEqual(self._who(load, "lecture"), [(self.b.pk, 10, False)])
        self.assertEqual(self._who(plain, "lecture"), [(self.a.pk, 30, False)])

    # ── Səhv yük, ləğv, sətirsiz ────────────────────────────────────────────

    def test_duplicate_rows_are_flagged_as_overcount(self):
        with bypass_rls():
            first, second = self._row(), self._row()
            self._assign(first, self.a, "lecture", 30)
            self._assign(second, self.b, "lecture", 30)
            load = self._load(self._offering())
        self.assertIn("lecture", load["overcount"])
        self.assertEqual(len(load["rows"]), 2)

    def test_cancelled_task_and_missing_rows(self):
        with bypass_rls():
            row = self._row()
            self._assign(row, self.a, "lecture", 30)
            type(self.task).objects.filter(pk=self.task.pk).update(status=TaskStatus.CANCELLED)
            load = self._load(self._offering())
            other_subject = Subject.objects.create(organization=self.org, code="HL999", name="Başqa")
            lonely = CourseOffering.objects.create(
                organization=self.org, subject=other_subject, period=self.stack["period"], group=self.stack["group"]
            )
            empty = self._load(lonely)
        self.assertEqual(load["rows"], [])
        self.assertEqual(empty["rows"], [])
        self.assertEqual(sum(empty["effective"].values()), 0)

    # ── Proyeksiya: növ seçimi, «Kimdən», hədəfin öz payı ───────────────────

    def _split_journal(self):
        row = self._row(subgroups=2, lab=15)
        self._assign(row, self.a, "lecture", 30)
        self._assign(row, self.b, "seminar", 30, sub_number=1)
        self._assign(row, self.c, "seminar", 30, sub_number=2)
        self._assign(row, self.a, "lab", 30)
        return self._offering()

    def test_kind_matrix(self):
        with bypass_rls():
            offering = self._split_journal()
            loads = offering_loads([offering])
        cases = {
            ("lecture",): 30,
            ("seminar",): 60,
            ("lab",): 30,
            ("lecture", "seminar"): 90,
            ("seminar", "lab"): 90,
            (): 120,  # boş = tam jurnal
        }
        for kinds, gain in cases.items():
            with self.subTest(kinds=kinds):
                result = project(loads, target_id=self.d.pk, kinds=list(kinds))
                self.assertEqual(sum(result["gain"].values()), gain)
                lines = result["lines"][offering.pk]
                self.assertEqual([line["kind"] for line in lines], list(kinds) or ["lecture", "seminar", "lab"])

    def test_from_teacher_moves_only_that_subgroup(self):
        with bypass_rls():
            offering = self._split_journal()
            loads = offering_loads([offering])
        result = project(loads, target_id=self.d.pk, kinds=["seminar"], from_teacher_id=self.b.pk)
        self.assertEqual(result["gain"], {"2026/2027": 30})
        self.assertEqual(set(result["loss"]), {self.b.pk})

    def test_target_already_holding_part_gets_only_the_rest(self):
        with bypass_rls():
            offering = self._split_journal()
            loads = offering_loads([offering])
        result = project(loads, target_id=self.c.pk, kinds=["seminar"])
        line = result["lines"][offering.pk][0]
        self.assertEqual((line["target_before"], line["target_after"], line["moved"]), (30, 60, 30))

    def test_shared_journal_lecture_a_seminar_b(self):
        with bypass_rls():
            row = self._row()
            self._assign(row, self.a, "lecture", 30)
            self._assign(row, self.b, "seminar", 30)
            loads = offering_loads([self._offering()])
        result = project(loads, target_id=self.c.pk, kinds=["seminar"])
        self.assertEqual(set(result["loss"]), {self.b.pk})
        self.assertEqual(sum(result["gain"].values()), 30)

    def test_vacant_handover_counts_vacant_hours(self):
        with bypass_rls():
            row = self._row()
            TeacherAssignment.objects.create(organization=self.org, row=row, teacher=None, activity="lecture", hours=30)
            loads = offering_loads([self._offering()])
        result = project(loads, target_id=self.c.pk, kinds=None)
        self.assertEqual(sum(result["gain"].values()), 60)  # 30 vakant + 30 bölünməmiş seminar
        self.assertEqual(result["loss"]["vacant"], {"2026/2027": 60})

    # ── Tam önizləmə: illik yük və norma ────────────────────────────────────

    def test_preview_target_and_source_annual_load(self):
        with bypass_rls():
            offering = self._split_journal()
            other = self._row([self._group("236 Q")], lecture=100, seminar=0)
            self._assign(other, self.d, "lecture", 100)
            data = handover_load_preview(
                user=self.a, organization=self.org, offerings=[offering], target_id=self.d.pk, kinds=["seminar"]
            )
        target = data["target"]["years"][0]
        self.assertEqual(
            (target["year"], target["before"], target["after"], target["delta"]), ("2026/2027", 100, 160, 60)
        )
        losers = {line["id"]: (line["before"], line["after"]) for line in data["sources"]}
        self.assertEqual(losers, {self.b.pk: (30, 0), self.c.pk: (30, 0)})
        item = data["offerings"][offering.pk]
        self.assertEqual(item["hours_total"], 75)
        self.assertEqual(item["effective_total"], 120)
        self.assertEqual(item["rows"][0]["url"], "")  # müəllimin yük bölgüsü icazəsi yoxdur → keçid yoxdur
