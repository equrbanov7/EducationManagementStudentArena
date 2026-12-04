"""MR-1129: həm tələbə, həm laborant olan hesab heyət jurnal siyahısına çata bilməlidir."""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings

from apps.organizations.models import Membership, Organization
from apps.registrar.student_staff import has_staff_membership
from core.constants import OrganizationType
from core.rls import bypass_rls

User = get_user_model()


@override_settings(UNIVERSITY_MODE=True)
class StudentStaffJournalTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("ss_owner", "ss_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="SS Univ",
                slug="ss-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            cls.student = User.objects.create_user("ss_student", "ss_student@qku.edu.az", "pw")
            cls.mixed = User.objects.create_user("ss_mixed", "ss_mixed@qku.edu.az", "pw")
            for user in (cls.student, cls.mixed):
                Membership.objects.create(
                    user=user,
                    organization=cls.org,
                    role=cls.org.roles.get(name="student"),
                    is_primary=True,
                    is_active=True,
                )
            Membership.objects.create(
                user=cls.mixed,
                organization=cls.org,
                role=cls.org.roles.get(name="lab_assistant"),
                is_primary=False,
                is_active=True,
            )

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def test_has_staff_membership(self):
        with bypass_rls():
            self.assertTrue(has_staff_membership(self.org, self.mixed))
            self.assertFalse(has_staff_membership(self.org, self.student))
            self.assertFalse(has_staff_membership(None, self.mixed))

    def test_student_laborant_stays_on_the_staff_journal_list(self):
        response = self._client(self.mixed).get("/jurnal/")
        self.assertEqual(response.status_code, 200)

    def test_plain_student_is_still_redirected_to_own_journal(self):
        response = self._client(self.student).get("/jurnal/")
        self.assertEqual(response.status_code, 302)
        self.assertIn("section=my-journal", response["Location"])

    def test_sidebar_shows_staff_journal_link_only_for_the_mixed_account(self):
        mixed_html = self._client(self.mixed).get("/accounts/profile/").content.decode("utf-8")
        student_html = self._client(self.student).get("/accounts/profile/").content.decode("utf-8")
        self.assertIn('data-testid="sidebar-staff-journals"', mixed_html)
        self.assertNotIn('data-testid="sidebar-staff-journals"', student_html)
