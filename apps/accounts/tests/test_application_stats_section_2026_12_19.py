"""«Müraciət statistikası» kabinet bölməsi — yalnız RİM rəhbəri / superadmin (sahib 2026-12-19).

* RİM rəhbəri menyuda bölməni, paneldə KPI-ları, cavabsızları və müraciətin özünə aparan linki görür;
* müəllim, tələbə, RİM əməkdaşı nə menyunu, nə paneli görür; ixrac onlara 403-dür;
* Excel ixracı audit olunur (``applications.statistics``);
* «Statistika» sidebar qrupu bütün statistika bəndlərini bir yerə toplayır.
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from apps.applications.services import submit
from apps.applications.services.catalog import seed_catalog
from apps.applications.tests.factories import make_tree
from apps.audit.models import AuditLog
from apps.organizations.models import Membership, Organization
from core.constants import OrganizationType
from core.rls import bypass_rls

User = get_user_model()
SECTION = "application-stats"


class ApplicationStatsSectionTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("as_owner", "as_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="as-univ",
                slug="as-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            tree = make_tree(cls.org, "a")
            _units, kinds = seed_catalog(cls.org)
            cls.rim = cls._member("as_rim", "ikt_rehber")
            cls.rim_staff = cls._member("as_rim_staff", "rim_staff")
            cls.teacher = cls._member("as_teacher", "teacher", scope_unit=tree["chair"])
            cls.student = cls._member(
                "as_student", "student", scope_unit=tree["group"], first_name="Murad", last_name="Tələbəyev"
            )
            cls.application = submit.submit_application(
                organization=cls.org,
                user=cls.student,
                kind=kinds["diger"],
                subject="Seçmə fənn bloku",
                body="Seçmə fənn bloku — statistika bölməsinin testi üçün kifayət qədər uzun mətn.",
            )

    @classmethod
    def _member(cls, username, role, scope_unit=None, **names):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw", **names)
        Membership.objects.create(
            user=user,
            organization=cls.org,
            role=cls.org.roles.get(name=role),
            scope_unit=scope_unit,
            is_primary=True,
            is_active=True,
        )
        return user

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def test_rim_head_sees_menu_panel_and_application_link(self):
        client = self._client(self.rim)
        page = client.get(reverse("accounts:profile"), {"section": SECTION})
        self.assertContains(page, f'data-profile-section-panel="{SECTION}"')
        self.assertContains(page, f'data-section="{SECTION}"')
        self.assertContains(page, 'data-sidebar-group="statistics"')
        html = client.get(reverse("accounts:profile_section_fragment", args=[SECTION])).json()["html"]
        self.assertIn("data-aps-root", html)
        self.assertIn("Murad Tələbəyev", html)
        self.assertIn(f"section=applications&amp;application={self.application.pk}", html)
        self.assertIn(reverse("accounts:application_stats_export"), html)

    def test_unanswered_filter_lists_the_waiting_application(self):
        client = self._client(self.rim)
        url = reverse("accounts:profile_section_fragment", args=[SECTION])
        html = client.get(url, {"as_from": "", "as_state": "unanswered"}).json()["html"]
        self.assertIn(self.application.number, html)

    def test_hidden_and_refused_for_others(self):
        for user in (self.teacher, self.student, self.rim_staff):
            with self.subTest(user=user.username):
                client = self._client(user)
                page = client.get(reverse("accounts:profile"), {"section": SECTION})
                self.assertNotContains(page, f'data-profile-section-panel="{SECTION}"')
                self.assertNotContains(page, f'data-section="{SECTION}"')
                self.assertEqual(client.get(reverse("accounts:application_stats_export")).status_code, 403)

    def test_export_is_xlsx_and_audited(self):
        response = self._client(self.rim).get(reverse("accounts:application_stats_export"), {"as_from": ""})
        self.assertEqual(response.status_code, 200)
        self.assertIn("spreadsheetml", response["Content-Type"])
        self.assertTrue(response.content.startswith(b"PK"))
        with bypass_rls():
            log = AuditLog.objects.get(resource_type="applications.statistics", user=self.rim)
        self.assertEqual(log.new_values["rows"], 1)
