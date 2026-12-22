"""Jurnalın sillabus banneri: əməl düyməsi yalnız onu işlədə bilənə (sahib 2026-12-22).

Monitorinq işçisi (yalnız-oxu: ``journal.view`` + ``syllabus.view``) qaralama sillabuslu jurnalda «Qaralamanı
tamamla» düyməsini və «mövcud sillabuslar» blokunu görürdü, halbuki sillabusu redaktə edə bilmir. Düymə indi
jurnalın «Sillabusu redaktə et» paneli ilə EYNİ servis qapısından (``edit_target``) keçir; oxu əməli («Sillabusa
bax») ``can_view`` ilə. Baxan status sətrini (başlıq + izah) görməyə davam edir.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import Client, RequestFactory, TestCase, override_settings
from django.urls import reverse

from apps.organizations.default_roles_monitoring import MONITORING_READ_PERMISSIONS, MONITORING_STAFF_ROLE
from apps.organizations.models import AcademicPeriod, Membership, Organization, OrgUnit, Role
from apps.registrar import services as registrar_services
from apps.registrar import syllabus_notice
from apps.registrar.models import Subject
from apps.syllabus import services as syllabus_services
from apps.syllabus.constants import SectionKey
from apps.syllabus.tests.factories import PLAN_HOURS, complete_section_data
from core.constants import AcademicPeriodType, OrganizationType, OrgUnitType, RoleScopeType
from core.rls import bypass_rls

User = get_user_model()

TEACHER_PERMS = ["syllabus.view", "syllabus.edit", "syllabus.submit", "grade.input"]
CTA_LABEL = "Qaralamanı tamamla"


# Fixture 8 bölməni doldurur (sərbəst iş daxil) — `test_journal_syllabus_bridge` kimi RİM açarı yanılı.
@override_settings(ACADEMIC_SELFWORK_ENABLED=True)
class SyllabusNoticeViewerTest(TestCase):
    def setUp(self):
        with bypass_rls():
            self.owner = User.objects.create_user("snv_owner", "snv_owner@qku.edu.az", "pw")
            self.org = Organization.objects.create(
                name="SNV Univ",
                slug="snv-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=self.owner,
                status="active",
                is_active=True,
            )
            self.chair_unit = OrgUnit.objects.create(
                organization=self.org, name="SNV Kafedra", slug="snv-chair", unit_type=OrgUnitType.DEPARTMENT
            )
            self.group = OrgUnit.objects.create(
                organization=self.org, name="SNV-G1", slug="snv-g1", unit_type=OrgUnitType.GROUP
            )
            self.period = AcademicPeriod.objects.create(
                organization=self.org,
                name="Payız",
                period_type=AcademicPeriodType.SEMESTER,
                academic_year="2025/2026",
                start_date="2025-09-01",
                end_date="2026-01-31",
                is_current=True,
            )
            self.subject = Subject.objects.create(organization=self.org, code="SNV101", name="Alqoritmlər")
            self.teacher = User.objects.create_user("snv_teacher", "snv_teacher@qku.edu.az", "pw")
            self.monitor = User.objects.create_user("snv_monitor", "snv_monitor@qku.edu.az", "pw")
            self._member(self.teacher, "teacher", TEACHER_PERMS)
            self._member(self.monitor, MONITORING_STAFF_ROLE, list(MONITORING_READ_PERMISSIONS), level=40)

            self.offering = registrar_services.get_or_create_offering(
                organization=self.org, subject=self.subject, period=self.period, group=self.group
            )
            self.offering.instructor = self.teacher
            self.offering.lesson_hours = sum(PLAN_HOURS.values())
            self.offering.save(update_fields=["instructor", "lesson_hours"])

    def _member(self, user, role_name, permissions, *, level=50):
        role, _created = Role.objects.get_or_create(
            organization=self.org,
            name=role_name,
            defaults={"display_name": role_name.title(), "level": level, "permissions": list(permissions)},
        )
        Role.objects.filter(pk=role.pk).update(
            is_active=True, permissions=list(permissions), level=level, scope_type=RoleScopeType.ORGANIZATION
        )
        Membership.objects.get_or_create(organization=self.org, user=user, role=role, defaults={"is_active": True})

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _draft(self):
        actor = syllabus_services.resolve_actor(self.teacher, self.org)
        _syllabus, version = syllabus_services.create_draft(
            organization=self.org,
            subject=self.subject,
            period=self.period,
            actor=actor,
            offering=self.offering,
            program=None,
            chair_unit=self.chair_unit,
            plan_hours=PLAN_HOURS,
        )
        return version, actor

    def _journal(self, user):
        response = self._client(user).get(reverse("registrar:journal_detail", args=[self.offering.id]))
        self.assertEqual(response.status_code, 200, user.username)
        return response

    def test_monitoring_viewer_sees_status_but_no_draft_action(self):
        self._draft()
        response = self._journal(self.monitor)
        notice = response.context["syllabus_notice"]
        self.assertEqual(notice["state"], "draft")
        self.assertTrue(notice["show_banner"])
        self.assertFalse(notice["can_act"])
        self.assertContains(response, "jd2-sylbar")  # status sətri qalır
        self.assertContains(response, str(notice["title"]))
        self.assertNotContains(response, CTA_LABEL)
        self.assertNotContains(response, "data-jd-syl-cta")
        self.assertNotContains(response, "data-jd-syl-peers")

    def test_instructor_keeps_the_draft_action_and_peers(self):
        self._draft()
        response = self._journal(self.teacher)
        notice = response.context["syllabus_notice"]
        self.assertEqual(notice["state"], "draft")
        self.assertTrue(notice["can_act"])
        self.assertContains(response, CTA_LABEL)
        self.assertContains(response, "data-jd-syl-cta")
        self.assertContains(response, "data-jd-syl-peers")

    def test_read_action_follows_view_right(self):
        """«Sillabusa bax» (gözləmədə) oxu əməlidir — baxış hüququ olan monitorinqə açıq qalır."""
        version, actor = self._draft()
        for section_id, data in complete_section_data().items():
            if section_id in {SectionKey.PREV.value, SectionKey.SEND.value}:
                continue
            syllabus_services.save_section(version=version, section_id=section_id, data=data, actor=actor)
        version.refresh_from_db()
        syllabus_services.submit(version=version, actor=actor)
        request = RequestFactory().get("/")
        request.user = self.monitor
        notice = syllabus_notice.journal_syllabus_notice(self.offering, has_lessons=True, request=request)
        self.assertEqual(notice["state"], "pending")
        self.assertTrue(notice["can_act"])

    def test_without_request_no_action(self):
        self._draft()
        notice = syllabus_notice.journal_syllabus_notice(self.offering, has_lessons=True)
        self.assertFalse(notice["can_act"])
