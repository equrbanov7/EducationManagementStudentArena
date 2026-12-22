"""«Struktur üzvləri» menyusu səhifənin öz qapısı ilə (sahib 2026-12-22: «access denied»-ə aparan link olmaz).

İmtahan mərkəzi İŞÇİSİ (``exam_center_staff``: səviyyə 60, ORGANIZATION, ``member.view``) menyuda «Struktur üzvləri»
linkini görürdü, səhifə isə ``resolve_members_access`` ilə rədd edirdi (bölmə əhatəsi yox, səviyyə < 65). İndi menyu
``members_access_granted`` (səhifə ilə EYNİ funksiya) keçməyənə linki göstərmir; rəhbər (85) linki saxlayır və
səhifə ona açılır. Kimin nəyə girişi var — DƏYİŞMİR.
"""

from django.contrib.auth import get_user_model
from django.test import Client, TestCase
from django.urls import reverse

from apps.organizations.models import Membership, Organization
from apps.organizations.public import members_access_granted
from core.constants import OrganizationType
from core.rls import bypass_rls

User = get_user_model()


class ExamStaffMembersMenuTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.owner = User.objects.create_user("esm_owner", "esm_owner@qku.edu.az", "pw")
        with bypass_rls():
            cls.org = Organization.objects.create(
                name="ESM Univ",
                slug="esm-univ",
                org_type=OrganizationType.UNIVERSITY,
                owner=cls.owner,
                status="active",
                is_active=True,
            )
            cls.staff = cls._member("esm_staff", "exam_center_staff")
            cls.head = cls._member("esm_head", "exam_center_head")

    @classmethod
    def _member(cls, username, role_name):
        user = User.objects.create_user(username, f"{username}@qku.edu.az", "pw")
        Membership.objects.create(
            user=user, organization=cls.org, role=cls.org.roles.get(name=role_name), is_primary=True, is_active=True
        )
        return user

    def _client(self, user):
        client = Client()
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _sections(self, user):
        response = self._client(user).get(reverse("accounts:profile"))
        self.assertEqual(response.status_code, 200)
        return set(response.context["allowed_sections"])

    def _members_page(self, user):
        url = reverse("accounts:profile_section_fragment", kwargs={"section": "org-members"})
        return self._client(user).get(url, HTTP_X_REQUESTED_WITH="XMLHttpRequest")

    def test_exam_center_staff_does_not_get_the_members_link(self):
        self.assertNotIn("org-members", self._sections(self.staff))

    def test_staff_link_follows_the_page_gate(self):
        """Menyu ilə səhifə EYNİ qapıdır: işçi üçün qapı bağlıdır (səhifə də onu buraxmır)."""
        perms = list(self.org.roles.get(name="exam_center_staff").permissions)
        self.assertIn("member.view", perms)  # açar var — rədd səviyyə/əhatədən gəlir, açarsızlıqdan yox
        self.assertFalse(members_access_granted(self.staff, self.org, perms))

    def test_exam_center_head_keeps_the_link_and_the_page_opens(self):
        self.assertIn("org-members", self._sections(self.head))
        perms = list(self.org.roles.get(name="exam_center_head").permissions)
        self.assertTrue(members_access_granted(self.head, self.org, perms))
        response = self._members_page(self.head)
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.context["org_members_section"]["has_access"])
