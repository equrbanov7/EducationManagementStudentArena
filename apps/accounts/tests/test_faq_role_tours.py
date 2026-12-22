"""A role tour belongs to an active role in the current tenant."""

from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase

from apps.accounts.views.profile.faq import faq_page
from apps.accounts.views.profile.faq_tours import tour_catalog, tour_key, tour_roles


class RoleTourTests(SimpleTestCase):
    def setUp(self):
        self.org = SimpleNamespace(pk=9)
        self.user = SimpleNamespace(is_authenticated=True, is_active=True, is_superuser=False)
        self.request = SimpleNamespace(user=self.user, organization=self.org)

    def membership(self, name, org, active=True):
        return SimpleNamespace(
            organization_id=org, role=SimpleNamespace(name=name, organization_id=org, is_active=active)
        )

    def test_other_tenant_and_inactive_roles_do_not_grant_tours(self):
        members = [
            self.membership("student", 9),
            self.membership("chair_head", 11),
            self.membership("rim_staff", 9, False),
        ]
        with patch("apps.accounts.views.profile.faq_editor_catalog.memberships", return_value=members):
            self.assertEqual(tour_roles(self.request), ("telebe",))

    def test_direct_links_obey_the_same_role_scope_as_search(self):
        student_tour = tour_catalog()["telebe"]
        allowed = set(student_tour["sections"])
        caps = {f: True for f in (*student_tour.get("required_flags", ()), "tour_member_telebe")}
        student = faq_page({"faq_guide": "tour-telebe"}, allowed, caps)
        self.assertEqual([g.key for g in student["page"]], ["tour-telebe"])
        self.assertFalse(list(faq_page({"faq_guide": "tour-rehber"}, allowed, caps)["page"]))
        self.assertFalse(list(faq_page({"faq_guide": "laborant-journal"}, allowed, caps)["page"]))
        # The role film stays even without an everyday menu item, but never outside the cabinet shell.
        self.assertTrue(list(faq_page({"faq_guide": "tour-telebe"}, allowed - {"my-journal"}, caps)["page"]))
        self.assertFalse(list(faq_page({"faq_guide": "tour-telebe"}, allowed - {"dashboard"}, caps)["page"]))

    def test_teacher_who_also_works_in_rim_or_exam_centre_keeps_the_teacher_film(self):
        # Mərkəz heyətində «Suallarım» ünvanı mərkəzin qutusudur (faq_submit_own_questions=False).
        tour = tour_catalog()["muellim"]
        caps = {f: True for f in (*tour["required_flags"], "tour_member_muellim")}
        caps["faq_submit_own_questions"] = False
        page = faq_page({"faq_guide": "tour-muellim"}, set(tour["sections"]) - {"question-submissions"}, caps)
        self.assertEqual([g.key for g in page["page"]], ["tour-muellim"])

    def test_each_menu_link_points_at_a_recorded_chapter(self):
        from apps.accounts.views.profile.faq_catalog import media_metadata

        for role, item in tour_catalog().items():
            chapters = media_metadata()[tour_key(role)]["chapters"]
            menu = {c["section"]: c["title"] for c in chapters if c.get("menu")}
            self.assertEqual(menu, item["sections"], role)
            self.assertIn("dashboard", menu, role)
            self.assertIn("faq", menu, role)

    def test_each_published_role_has_an_independent_tour(self):
        from apps.accounts.views.profile.faq_catalog import GUIDES, media_metadata

        role_guides = {g.key: g for g in GUIDES if g.key.startswith("tour-")}
        keys = {tour_key(role) for role in tour_catalog()}
        self.assertEqual(set(role_guides), keys)
        self.assertEqual({k for k in media_metadata() if k.startswith("tour-")}, keys)
        for role in tour_catalog():
            self.assertEqual(role_guides[tour_key(role)].flags, ("tour_member_" + role,))

    def test_system_settings_group_has_its_own_chapter(self):
        from apps.accounts.views.profile.faq_catalog import media_metadata

        # RİM filmində (2026-12-21) jurnal qaydaları «Sistemin qaydaları» fəslinin içində göstərilir.
        self.assertIn("system-settings", tour_catalog()["ikt_rehber"]["sections"])
        for role in ("rehber",):
            sections = tour_catalog()[role]["sections"]
            chapters = {c["section"]: c for c in media_metadata()[tour_key(role)]["chapters"] if c.get("menu")}
            subgroup = chapters["system-settings-journal"]
            self.assertEqual(sections["system-settings-journal"], subgroup["title"])
            self.assertNotEqual(subgroup["start"], chapters["system-settings"]["start"])


class FilmRoleMembershipDecidesTests(SimpleTestCase):
    """Owner 2026-12-22: a student without an appealable exam saw the old clips, not the film."""

    def test_film_role_member_sees_film_without_recorded_flags(self):
        from apps.accounts.cabinet_film import FILM_ROLES
        from apps.accounts.views.profile.faq_catalog import BUILTIN_BY_KEY
        from apps.accounts.views.profile.faq_visibility import guide_allowed

        guide = BUILTIN_BY_KEY["tour-telebe"]
        self.assertIn("telebe", FILM_ROLES)
        sections = {"dashboard", "faq"}
        self.assertTrue(guide_allowed(guide, sections, {"tour_member_telebe": True}))
        self.assertFalse(guide_allowed(guide, sections, {}))
        self.assertFalse(guide_allowed(guide, {"dashboard"}, {"tour_member_telebe": True}))
