"""Kurslar 2026-12-01 (sahib): fənn seçimi + avtomatik qruplar, «Bütün universitet», nəzarət kataloqu, kart oxu.

* yaradılışda fənn seçilir (2026-12-03-dən istəyə bağlı); seçilən fənnin qrupları bildirişsiz əlavə olunur, kursun
  kafedrası fənnin kafedrasıdır;
* «Bütün universitet» — yayımlanmış kurs üzv olmayana yalnız-oxu açılır; qaralama tələbə üzvə də açılmır;
* ``course.oversee`` əhatəsi: kafedra müdiri öz kafedrasını, dekanlıq laborantı öz fakültəsini, rektor hamısını görür;
* «Kurslarım» kartındakı ox kursu açan keçiddir; «Fənn» süzgəci UUID ilə işləyir.
"""

from __future__ import annotations

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.courses.models import Course, CourseMembership
from apps.notifications.models import InAppNotification
from apps.organizations.models import AcademicPeriod, Membership, OrgUnit
from apps.organizations.permissions_course_oversee import COURSE_OVERSEE_ROLES, PERM_COURSE_OVERSEE
from apps.registrar.models import CourseOffering, Curriculum, Program, StudentAcademicRecord, Subject
from core.constants import AcademicPeriodType, OrgUnitType

from .test_course_panel_2026_09_28 import _PanelBase

User = get_user_model()
AJAX = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"}


class _CatalogBase(_PanelBase):
    def setUp(self):
        super().setUp()
        today = timezone.localdate()
        self.period = AcademicPeriod.objects.create(
            organization=self.org,
            name="Cari",
            period_type=AcademicPeriodType.SEMESTER,
            academic_year=f"{today.year}/{today.year + 1}",
            start_date=today - timedelta(days=10),
            end_date=today + timedelta(days=90),
            is_current=True,
        )
        self.faculty = self._unit(OrgUnitType.FACULTY, "Dizayn məktəbi", "cc-fac")
        self.deanery = self._unit(OrgUnitType.DEANERY, "Dizayn dekanlığı", "cc-dean", parent=self.faculty)
        self.chair = self._unit(OrgUnitType.CHAIR, "Dizayn kafedrası", "cc-chair", parent=self.faculty)
        self.other_faculty = self._unit(OrgUnitType.FACULTY, "Digər məktəb", "cc-fac2")
        self.other_chair = self._unit(OrgUnitType.CHAIR, "Digər kafedra", "cc-chair2", parent=self.other_faculty)
        self.program = Program.objects.create(organization=self.org, code="CC-PRG", name="CC ixtisas")
        self.curriculum = Curriculum.objects.create(organization=self.org, program=self.program, admission_year=2025)
        self.subject = Subject.objects.create(
            organization=self.org, code="CC-101", name="Kompüter qrafikası", chair_unit=self.chair
        )
        self.group = self._unit(OrgUnitType.GROUP, "636/2 az", "cc-g1")
        self.other_group = self._unit(OrgUnitType.GROUP, "633 (İ)", "cc-g2")
        CourseOffering.objects.create(
            organization=self.org, subject=self.subject, period=self.period, group=self.group, instructor=self.teacher
        )
        self.student = self._student("cc_st1", self.group)
        self.outsider = self._student("cc_st2", self.other_group)

    def _unit(self, unit_type, name, slug, parent=None):
        return OrgUnit.objects.create(organization=self.org, unit_type=unit_type, name=name, slug=slug, parent=parent)

    def _student(self, username, group):
        user = User.objects.create_user(username, f"{username}@example.com", "pw")
        self._join(user, ProfileRole.STUDENT, "student")
        StudentAcademicRecord.objects.create(
            organization=self.org,
            student=user,
            program=self.program,
            curriculum=self.curriculum,
            group=group,
            admission_year=2025,
        )
        return user

    def _staff(self, username, role_name, scope_unit):
        user = User.objects.create_user(username, f"{username}@example.com", "pw")
        self._join(user, ProfileRole.TEACHER, "teacher")
        Membership.objects.create(
            user=user,
            organization=self.org,
            role=self.org.roles.get(name=role_name),
            scope_unit=scope_unit,
            is_active=True,
        )
        return user

    def _login(self, user):
        self.client.force_login(user)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()

    def _dashboard(self, course):
        return self.client.get(reverse("courses:course_dashboard", args=[course.pk]))

    def _catalog_ids(self, **params):
        response = self.client.get(reverse("courses:catalog"), params)
        self.assertEqual(response.status_code, 200)
        return {course.pk for course in response.context["catalog"]["courses"]}


class CreateWithSubjectTest(_CatalogBase):
    URL = reverse("courses:create_course") + "?modal=1"

    def test_modal_lists_taught_subjects_and_note(self):
        html = self.client.get(self.URL).content.decode()
        self.assertIn('name="subject"', html)
        self.assertIn("Kompüter qrafikası (CC-101)", html)
        self.assertIn("emsCcSubjectGroups", html)
        self.assertIn("üzvlər bölməsindən", html)
        self.assertIn('name="visibility"', html)

    def test_subject_is_optional_when_teacher_has_load(self):
        # 2026-12-03 (sahib): fənn seçmək məcburi deyil — boş seçim ümumi kurs yaradır.
        response = self.client.post(self.URL, {"status": "draft", "title": "Layihə kursu"}, **AJAX)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(Course.objects.get(title="Layihə kursu").subject_id)

    def test_create_attaches_subject_groups_without_notifications(self):
        response = self.client.post(
            self.URL, {"status": "draft", "title": "Layihə kursu", "subject": str(self.subject.pk)}, **AJAX
        )
        self.assertEqual(response.status_code, 200, response.content)
        course = Course.objects.get(pk=response.json()["course_id"])
        self.assertEqual((course.subject_id, course.unit_id, course.status), (self.subject.pk, self.chair.pk, "draft"))
        member = CourseMembership.objects.get(course=course, user=self.student)
        self.assertEqual((member.role, member.group_name), ("student", "636/2 az"))
        self.assertFalse(CourseMembership.objects.filter(course=course, user=self.outsider).exists())
        self.assertFalse(InAppNotification.objects.filter(recipient=self.student).exists())

    def test_foreign_subject_id_is_rejected(self):
        foreign = Subject.objects.create(organization=self.org, code="CC-999", name="Başqa fənn")
        response = self.client.post(
            self.URL, {"status": "draft", "title": "Layihə kursu", "subject": str(foreign.pk)}, **AJAX
        )
        self.assertEqual(response.status_code, 400)

    def test_teacher_without_load_creates_without_subject(self):
        CourseOffering.objects.all().delete()
        html = self.client.get(self.URL).content.decode()
        self.assertNotIn('name="subject"', html)
        response = self.client.post(self.URL, {"status": "draft", "title": "Sərbəst kurs"}, **AJAX)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertIsNone(Course.objects.get(title="Sərbəst kurs").subject_id)

    def test_university_visibility_is_saved(self):
        response = self.client.post(
            self.URL,
            {"status": "draft", "title": "Açıq kurs", "subject": str(self.subject.pk), "visibility": "university"},
            **AJAX,
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(Course.objects.get(title="Açıq kurs").is_university_wide)

    def test_existing_group_add_still_works_after_create(self):
        self.client.post(
            self.URL, {"status": "draft", "title": "Layihə kursu", "subject": str(self.subject.pk)}, **AJAX
        )
        course = Course.objects.get(title="Layihə kursu")
        response = self.client.post(
            reverse("courses:add_members_bulk", kwargs={"course_id": course.pk}),
            {"group_ids": [str(self.other_group.pk)]},
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(CourseMembership.objects.filter(course=course, user=self.outsider).exists())


class VisibilityAccessTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.course.status = "published"
        self.course.save()

    def test_groups_only_course_is_closed_to_non_members(self):
        self._login(self.outsider)
        self.assertEqual(self._dashboard(self.course).status_code, 403)

    def test_university_course_opens_read_only_for_anyone(self):
        self.course.visibility = Course.VISIBILITY_UNIVERSITY
        self.course.save()
        self._login(self.outsider)
        response = self._dashboard(self.course)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.context["is_visitor"])
        self.assertFalse(response.context["can_manage_course"])
        self.assertEqual(response.context["profile_return_url"], reverse("courses:catalog"))
        self.assertIn(self.course.pk, self._catalog_ids())

    def test_university_draft_stays_hidden(self):
        self.course.visibility = Course.VISIBILITY_UNIVERSITY
        self.course.status = "draft"
        self.course.save()
        self._login(self.outsider)
        self.assertEqual(self._dashboard(self.course).status_code, 403)
        self.assertNotIn(self.course.pk, self._catalog_ids())

    def test_student_member_cannot_open_draft(self):
        CourseMembership.objects.create(course=self.course, user=self.student, role="student", group_name="636/2 az")
        self._login(self.student)
        self.assertEqual(self._dashboard(self.course).status_code, 200)
        self.course.status = "draft"
        self.course.save()
        self.assertEqual(self._dashboard(self.course).status_code, 403)


class OversightScopeTest(_CatalogBase):
    def setUp(self):
        super().setUp()
        self.author = User.objects.create_user("cc_author", "cc_author@example.com", "pw")
        self._join(self.author, ProfileRole.TEACHER, "teacher")
        self.in_chair = Course.objects.create(
            owner=self.author, title="Kafedra kursu", organization=self.org, status="published", unit=self.chair
        )
        self.other = Course.objects.create(
            owner=self.author, title="Digər kurs", organization=self.org, status="published", unit=self.other_chair
        )
        self.draft = Course.objects.create(
            owner=self.author, title="Qaralama", organization=self.org, status="draft", unit=self.chair
        )
        # Fənnsiz köhnə kurs (``unit`` boş): kafedra sahibinin aktiv üzvlüyünün ``scope_unit``-indən tapılır.
        self.legacy_owner = User.objects.create_user("cc_legacy", "cc_legacy@example.com", "pw")
        self._join(self.legacy_owner, ProfileRole.TEACHER, "teacher")
        Membership.objects.filter(user=self.legacy_owner, organization=self.org).update(scope_unit=self.chair)
        self.legacy = Course.objects.create(
            owner=self.legacy_owner, title="Köhnə kurs", organization=self.org, status="published"
        )

    def test_chair_head_sees_own_chair_only(self):
        head = self._staff("cc_head", "chair_head", self.chair)
        self._login(head)
        ids = self._catalog_ids()
        self.assertIn(self.in_chair.pk, ids)
        self.assertIn(self.legacy.pk, ids)
        self.assertNotIn(self.other.pk, ids)
        self.assertNotIn(self.draft.pk, ids)
        self.assertEqual(self._dashboard(self.in_chair).status_code, 200)
        self.assertEqual(self._dashboard(self.other).status_code, 403)
        self.assertEqual(self._dashboard(self.draft).status_code, 403)

    def test_chair_laborant_sees_own_chair(self):
        laborant = self._staff("cc_lab", "lab_assistant", self.chair)
        self._login(laborant)
        ids = self._catalog_ids()
        self.assertIn(self.in_chair.pk, ids)
        self.assertNotIn(self.other.pk, ids)

    def test_dean_office_assistant_on_deanery_sees_whole_faculty(self):
        assistant = self._staff("cc_dean_lab", "dean_office_assistant", self.deanery)
        self._login(assistant)
        ids = self._catalog_ids(cc_show="scope")
        self.assertIn(self.in_chair.pk, ids)
        self.assertNotIn(self.other.pk, ids)

    def test_rector_sees_all_published(self):
        rector = self._staff("cc_rector", "rector", None)
        self._login(rector)
        ids = self._catalog_ids()
        self.assertTrue({self.in_chair.pk, self.other.pk, self.legacy.pk} <= ids)
        self.assertNotIn(self.draft.pk, ids)

    def test_plain_teacher_sees_only_open_and_own(self):
        plain = User.objects.create_user("cc_plain", "cc_plain@example.com", "pw")
        self._join(plain, ProfileRole.TEACHER, "teacher")
        self._login(plain)  # `self.teacher` təşkilatın sahibidir (bütün təşkilat əhatəsi) — adi müəllim ayrıca
        own = Course.objects.create(owner=plain, title="Öz kursum", organization=self.org, status="published")
        ids = self._catalog_ids()
        self.assertEqual(ids, {own.pk})
        self.assertEqual(self._catalog_ids(cc_show="mine"), {own.pk})
        self.assertEqual(self._catalog_ids(cc_show="scope"), {own.pk})  # əhatəsizdə «scope» süzgəci yoxdur

    def test_catalog_filters_by_unit_and_search(self):
        rector = self._staff("cc_rector2", "rector", None)
        self._login(rector)
        self.assertEqual(self._catalog_ids(cc_unit=str(self.other_chair.pk)), {self.other.pk})
        self.assertEqual(self._catalog_ids(cc_q="Digər"), {self.other.pk})


class PermissionCatalogTest(TestCase):
    def test_key_registered_and_granted_to_templates(self):
        from apps.organizations.default_roles_university import UNIVERSITY_ROLES
        from apps.organizations.permissions import get_all_permissions

        self.assertIn(PERM_COURSE_OVERSEE, get_all_permissions())
        by_name = {role["name"]: role["permissions"] for role in UNIVERSITY_ROLES}
        for name in COURSE_OVERSEE_ROLES:
            self.assertIn(PERM_COURSE_OVERSEE, by_name[name], name)
        for name in ("student", "teacher", "member", "tutor"):
            self.assertNotIn(PERM_COURSE_OVERSEE, by_name[name], name)

    def test_migration_list_is_frozen_copy(self):
        import importlib

        migration = importlib.import_module("apps.organizations.migrations.0094_course_oversee")
        self.assertEqual(tuple(migration.ROLE_NAMES), COURSE_OVERSEE_ROLES)


class MyCoursesCardTest(_CatalogBase):
    def test_arrow_is_a_link_and_subject_filter_uses_uuid(self):
        self.course.subject = self.subject
        self.course.save()
        other = Course.objects.create(owner=self.teacher, title="Başqa", organization=self.org)
        url = reverse("accounts:profile")
        html = self.client.get(url, {"section": "my-courses"}).content.decode()
        dash = reverse("courses:course_dashboard", args=[self.course.pk])
        self.assertRegex(html, rf'<a href="{dash}\?from_section=my-courses[^"]*"\s+class="mcl-act mcl-act--open"')
        self.assertIn(reverse("courses:catalog"), html)
        response = self.client.get(url, {"section": "my-courses", "mc_subject": str(self.subject.pk)})
        ids = {course.pk for course in response.context["my_courses_section"]["courses"]}
        self.assertEqual(ids, {self.course.pk})
        self.assertNotIn(other.pk, ids)
