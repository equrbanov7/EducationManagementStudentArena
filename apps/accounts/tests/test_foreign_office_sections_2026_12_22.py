"""Əcnəbi tələbələr şöbəsi — «Sillabuslar», «İxtisaslar», «Tədris planı» boş idi, «Kafedra profili» mənasız idi.

Sahib 2026-12-22 («hamısını düzəlt»): şöbənin üzvlüyü hər əcnəbi QRUPUNA bağlıdır (``scope_unit`` = qrup, əhatə
fakültəyə genişlənmir). Sillabus kafedra ilə, ixtisas / plan ixtisas bölməsi ilə süzülürdü — qrup alt-ağacında heç
biri yoxdur. İndi qrup kökü olan aktor:

* öz qruplarına tədris olunan fənlərin sillabuslarını görür (hansı kafedra olursa olsun), başqa qrupunkunu yox;
* öz qruplarının ixtisaslarını və həmin ixtisasların planlarını YALNIZ OXU görür;
* «Kafedra profili»ni görmür (əhatəsində kafedra yoxdur).

Kafedra müdiri, dekan və org-wide aktorun nəticələri dəyişmir.

Qurğu: ``Lifelong fakültəsi → İxtisas → {01-əcnəbilər2026, Adi qrup}`` + ``Lifelong → İkinci ixtisas → Kənar qrup``;
kafedralar: ``Kafedra A`` (Lifelong altında), ``Kafedra B`` (başqa fakültədə).
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.db.models import Q
from django.test import Client, RequestFactory, TestCase
from django.urls import reverse

from apps.organizations.default_roles_foreign_office import FOREIGN_STUDENTS_HEAD_ROLE, FOREIGN_STUDENTS_STAFF_ROLE
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit, Role
from apps.registrar.catalog_registry import build_programs_registry
from apps.registrar.catalog_scope import program_visible
from apps.registrar.curriculum_registry import build_curriculum_editor
from apps.registrar.models import CourseOffering, Curriculum, Program, Subject
from apps.syllabus.models import Syllabus, SyllabusShare
from apps.syllabus.services import can_view, list_syllabi, resolve_actor
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType, RoleScopeType
from core.rls import bypass_rls

User = get_user_model()


class ForeignOfficeSectionsTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("fos_owner", "fos_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="FOS Univ",
                slug="fos-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            unit = OrgUnit.objects.create
            cls.faculty = unit(organization=cls.org, name="Lifelong", slug="fos-f", unit_type=OrgUnitType.FACULTY)
            cls.other_faculty = unit(organization=cls.org, name="Mühəndislik", slug="fos-f2", unit_type="faculty")
            cls.chair_a = unit(
                organization=cls.org, name="Kafedra A", slug="fos-ka", unit_type=OrgUnitType.CHAIR, parent=cls.faculty
            )
            cls.chair_b = unit(
                organization=cls.org,
                name="Kafedra B",
                slug="fos-kb",
                unit_type=OrgUnitType.CHAIR,
                parent=cls.other_faculty,
            )
            cls.specialty = unit(
                organization=cls.org,
                name="İxtisas",
                slug="fos-sp",
                unit_type=OrgUnitType.SPECIALTY,
                parent=cls.faculty,
            )
            cls.other_specialty = unit(
                organization=cls.org,
                name="İkinci ixtisas",
                slug="fos-sp2",
                unit_type=OrgUnitType.SPECIALTY,
                parent=cls.faculty,
            )
            cls.foreign = unit(
                organization=cls.org,
                name="01-əcnəbilər2026",
                slug="fos-ecn",
                unit_type=OrgUnitType.GROUP,
                parent=cls.specialty,
            )
            cls.plain_group = unit(
                organization=cls.org, name="Adi qrup", slug="fos-pg", unit_type=OrgUnitType.GROUP, parent=cls.specialty
            )
            cls.other_group = unit(
                organization=cls.org,
                name="Kənar qrup",
                slug="fos-og",
                unit_type=OrgUnitType.GROUP,
                parent=cls.other_specialty,
            )
            cls.office = unit(
                organization=cls.org,
                name="Əcnəbi tələbələrlə iş şöbəsi",
                slug="fos-office",
                unit_type=OrgUnitType.DEPARTMENT,
            )
            cls.period = AcademicPeriod.objects.create(
                organization=cls.org,
                name="Payız",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year="2025/2026",
                start_date="2025-09-01",
                end_date="2026-01-31",
                is_current=True,
            )

            cls.teacher = cls._member("fos_teacher", cls.org.roles.get(name="teacher"), cls.chair_a)
            cls.teacher_b = cls._member("fos_teacher_b", cls.org.roles.get(name="teacher"), cls.chair_b)
            cls.staff = cls._member("fos_staff", cls.org.roles.get(name=FOREIGN_STUDENTS_STAFF_ROLE), cls.foreign)
            # Real şöbə müdiri: şöbə bölməsindəki inzibati rol (``unit.view`` + ``catalog.view``) + qrup üzvlüyü.
            cls.head = cls._member("fos_head", cls.org.roles.get(name="admin_unit_head"), cls.office)
            Membership.objects.create(
                user=cls.head,
                organization=cls.org,
                role=cls.org.roles.get(name=FOREIGN_STUDENTS_HEAD_ROLE),
                scope_unit=cls.foreign,
                is_active=True,
            )
            cls.chair_head = cls._member("fos_chair", cls.org.roles.get(name="chair_head"), cls.chair_a)
            cls.dean = cls._member("fos_dean", cls.org.roles.get(name="dean"), cls.faculty)
            cls.office_role = Role.objects.create(
                organization=cls.org,
                name="fos_org_reader",
                display_name="Tədris şöbəsi (test)",
                level=60,
                scope_type=RoleScopeType.ORGANIZATION,
                permissions=["syllabus.view", "catalog.view", "plan.view", "unit.view"],
            )
            cls.org_reader = cls._member("fos_org", cls.office_role)

            subject = Subject.objects.create
            cls.subj_a = subject(organization=cls.org, code="FOSA", name="Tarix", ects=5, chair_unit=cls.chair_a)
            cls.subj_b = subject(organization=cls.org, code="FOSB", name="Fizika", ects=5, chair_unit=cls.chair_b)
            cls.subj_c = subject(organization=cls.org, code="FOSC", name="Kimya", ects=5, chair_unit=cls.chair_a)
            cls.subj_d = subject(organization=cls.org, code="FOSD", name="Biologiya", ects=5, chair_unit=cls.chair_b)

            offering = CourseOffering.objects.create
            cls.fg_a = offering(
                organization=cls.org, subject=cls.subj_a, period=cls.period, group=cls.foreign, instructor=cls.teacher
            )
            cls.fg_b = offering(
                organization=cls.org, subject=cls.subj_b, period=cls.period, group=cls.foreign, instructor=cls.teacher_b
            )
            cls.fg_d = offering(
                organization=cls.org, subject=cls.subj_d, period=cls.period, group=cls.foreign, instructor=cls.teacher_b
            )
            cls.pg_c = offering(
                organization=cls.org,
                subject=cls.subj_c,
                period=cls.period,
                group=cls.plain_group,
                instructor=cls.teacher,
            )
            cls.og_d = offering(
                organization=cls.org,
                subject=cls.subj_d,
                period=cls.period,
                group=cls.other_group,
                instructor=cls.teacher_b,
            )
            cls.og_c = offering(
                organization=cls.org,
                subject=cls.subj_c,
                period=cls.period,
                group=cls.other_group,
                instructor=cls.teacher,
            )

            syllabus = Syllabus.objects.create
            # Əcnəbi qrupunun açılışlarının öz dosyeləri — iki fərqli kafedradan.
            cls.s_fg_a = syllabus(
                organization=cls.org,
                subject=cls.subj_a,
                period=cls.period,
                offering=cls.fg_a,
                chair_unit=cls.chair_a,
                author=cls.teacher,
            )
            cls.s_fg_b = syllabus(
                organization=cls.org,
                subject=cls.subj_b,
                period=cls.period,
                offering=cls.fg_b,
                chair_unit=cls.chair_b,
                author=cls.teacher_b,
            )
            # Kənar qrupun dosyesi əcnəbi jurnalına PAYLAŞILIB (bir sillabus — bir neçə jurnal).
            cls.s_shared = syllabus(
                organization=cls.org,
                subject=cls.subj_d,
                period=cls.period,
                offering=cls.og_d,
                chair_unit=cls.chair_b,
                author=cls.teacher_b,
            )
            SyllabusShare.objects.create(organization=cls.org, syllabus=cls.s_shared, offering=cls.fg_d)
            # Başqa qrupların açılış dosyeləri — şöbəyə GÖRÜNMƏMƏLİ.
            cls.s_pg_c = syllabus(
                organization=cls.org,
                subject=cls.subj_c,
                period=cls.period,
                offering=cls.pg_c,
                chair_unit=cls.chair_a,
                author=cls.teacher,
            )
            cls.s_og_c = syllabus(
                organization=cls.org,
                subject=cls.subj_c,
                period=cls.period,
                offering=cls.og_c,
                chair_unit=cls.chair_a,
                author=cls.teacher,
            )

            cls.program = Program.objects.create(
                organization=cls.org, code="FOSP", name="Lifelong ixtisas", specialty_unit=cls.specialty
            )
            cls.other_program = Program.objects.create(
                organization=cls.org, code="FOSP2", name="İkinci ixtisas", specialty_unit=cls.other_specialty
            )
            cls.plan = Curriculum.objects.create(organization=cls.org, program=cls.program, admission_year=2025)
            cls.other_plan = Curriculum.objects.create(
                organization=cls.org, program=cls.other_program, admission_year=2025
            )

    @classmethod
    def _member(cls, username, role, unit=None):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw", first_name=username.title())
        Membership.objects.create(
            user=user, organization=cls.org, role=role, scope_unit=unit, is_primary=True, is_active=True
        )
        user.profile.organization = cls.org
        user.profile.save(update_fields=["organization"])
        return user

    # ── köməkçilər ──────────────────────────────────────────────────────────

    def _fresh(self, user):
        """Memoizasiyasız yeni user obyekti (üzvlük keşi istifadəçi obyektindədir)."""
        return User.objects.get(pk=user.pk)

    def _permissions(self, user):
        with bypass_rls():
            roles = Membership.objects.filter(user=user, organization=self.org, is_active=True).select_related("role")
            return sorted({key for row in roles for key in (row.role.permissions or [])})

    def _request(self, user, **params):
        request = RequestFactory().get("/accounts/profile/", params)
        request.user = self._fresh(user)
        request.organization = self.org
        request.org_permissions = self._permissions(user)
        return request

    def _syllabi(self, user):
        with bypass_rls():
            actor = resolve_actor(self._fresh(user), self.org)
            return set(list_syllabi(organization=self.org, actor=actor).values_list("pk", flat=True))

    def _can_view(self, user, syllabus):
        with bypass_rls():
            return can_view(resolve_actor(self._fresh(user), self.org), syllabus)

    def _sections(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        with bypass_rls():
            response = client.get(reverse("accounts:profile"))
        return set(response.context["allowed_sections"])

    # ── Sillabuslar ─────────────────────────────────────────────────────────

    def test_foreign_office_sees_syllabi_taught_to_its_groups_only(self):
        expected = {self.s_fg_a.pk, self.s_fg_b.pk, self.s_shared.pk}
        for user in (self.staff, self.head):
            with self.subTest(user=user.username):
                self.assertEqual(self._syllabi(user), expected)

    def test_semester_and_base_dossiers_of_group_subjects_are_visible(self):
        with bypass_rls():
            semester = Syllabus.objects.create(
                organization=self.org, subject=self.subj_c, period=self.period, chair_unit=self.chair_a
            )
            # Əcnəbi qrupunda Kimya yoxdur — semestr dosyesi görünmür; Tarixin semestr dosyesi isə görünür.
            history = Syllabus.objects.create(
                organization=self.org,
                subject=self.subj_a,
                period=self.period,
                chair_unit=self.chair_a,
                author=self.teacher,
            )
            base = Syllabus.objects.create(
                organization=self.org, subject=self.subj_b, author=self.teacher_b, chair_unit=self.chair_b
            )
            stranger_base = Syllabus.objects.create(
                organization=self.org, subject=self.subj_b, author=self.teacher, chair_unit=self.chair_b
            )
        visible = self._syllabi(self.staff)
        self.assertIn(history.pk, visible)
        self.assertIn(base.pk, visible)
        self.assertNotIn(semester.pk, visible)
        self.assertNotIn(stranger_base.pk, visible)

    def test_foreign_office_detail_gate_matches_list(self):
        for syllabus in (self.s_fg_a, self.s_fg_b, self.s_shared):
            self.assertTrue(self._can_view(self.staff, syllabus), syllabus.subject.name)
        for syllabus in (self.s_pg_c, self.s_og_c):
            self.assertFalse(self._can_view(self.staff, syllabus), syllabus.subject.name)

    def test_chair_head_dean_and_org_reader_results_unchanged(self):
        with bypass_rls():
            every = set(Syllabus.objects.filter(organization=self.org).values_list("pk", flat=True))
            chair_a = set(
                Syllabus.objects.filter(organization=self.org)
                .filter(Q(chair_unit=self.chair_a) | Q(author=self.chair_head))
                .values_list("pk", flat=True)
            )
        self.assertEqual(self._syllabi(self.chair_head), chair_a)
        # Dekanın fakültəsində yalnız Kafedra A var — B-nin dosyeləri əvvəlki kimi düşmür.
        self.assertEqual(self._syllabi(self.dean), chair_a)
        self.assertEqual(self._syllabi(self.org_reader), every)
        self.assertFalse(self._can_view(self.chair_head, self.s_fg_b))

    # ── İxtisaslar ──────────────────────────────────────────────────────────

    def _program_ids(self, user):
        with bypass_rls():
            payload = build_programs_registry(self._request(user), self.org)
        self.assertTrue(payload["has_access"])
        return {row["id"] for row in payload["rows"]}, payload

    def test_foreign_office_sees_programs_of_its_groups(self):
        for user in (self.staff, self.head):
            with self.subTest(user=user.username):
                ids, payload = self._program_ids(user)
                self.assertEqual(ids, {str(self.program.pk)})
                self.assertFalse(payload["can_manage"])
                with bypass_rls():
                    request = self._request(user)
                    self.assertTrue(program_visible(request, self.org, self.program.pk))
                    self.assertFalse(program_visible(request, self.org, self.other_program.pk))

    def test_programs_unchanged_for_other_scopes(self):
        both = {str(self.program.pk), str(self.other_program.pk)}
        # Kafedra müdiri / dekan — fakültəyə genişlənmiş əhatə: fakültənin hər iki ixtisası (əvvəlki kimi).
        self.assertEqual(self._program_ids(self.chair_head)[0], both)
        self.assertEqual(self._program_ids(self.dean)[0], both)
        self.assertEqual(self._program_ids(self.org_reader)[0], both)

    # ── Tədris planı ────────────────────────────────────────────────────────

    def _editor(self, user, **params):
        with bypass_rls():
            return build_curriculum_editor(self._request(user, **params), self.org)

    def test_foreign_office_reads_curricula_of_its_programs(self):
        payload = self._editor(self.staff)
        self.assertTrue(payload["has_access"])
        self.assertEqual({row["value"] for row in payload["plan_options"]}, {str(self.plan.pk)})
        self.assertEqual({row["value"] for row in payload["program_options"]}, {str(self.program.pk)})
        self.assertEqual(payload["plan"]["id"], str(self.plan.pk))
        self.assertFalse(payload["can_create"])
        self.assertFalse(payload["can_edit"])
        self.assertFalse(payload["plan"]["can_advance"])
        self.assertFalse(payload["plan"]["can_return"])
        # Keçid / qaytarma düymələri ümumiyyətlə çıxmır (``_plan_header_actions.html``).
        self.assertTrue(payload["plan"]["read_only"])
        self.assertEqual(payload["plan"]["next_action"], "")
        # Başqa ixtisasın planı birbaşa URL ilə də açılmır — əhatədəki ilk plana düşür.
        other = self._editor(self.staff, cu_plan=str(self.other_plan.pk))
        self.assertEqual(other["plan"]["id"], str(self.plan.pk))

    def test_curricula_unchanged_for_dean(self):
        payload = self._editor(self.dean)
        self.assertEqual(
            {row["value"] for row in payload["plan_options"]}, {str(self.plan.pk), str(self.other_plan.pk)}
        )
        self.assertNotIn("read_only", payload["plan"])
        self.assertEqual(payload["plan"]["next_action"], "submit")

    # ── Kafedra profili ─────────────────────────────────────────────────────

    def test_chair_profile_hidden_for_group_scoped_office(self):
        for user in (self.staff, self.head):
            with self.subTest(user=user.username):
                sections = self._sections(user)
                self.assertNotIn("chair-profile", sections)
                self.assertIn("syllabus-list", sections)
                self.assertIn("programs-registry", sections)
                self.assertIn("curriculum-editor", sections)

    def test_chair_profile_kept_for_chair_head_dean_and_org_reader(self):
        for user in (self.chair_head, self.dean, self.org_reader):
            with self.subTest(user=user.username):
                self.assertIn("chair-profile", self._sections(user))
