"""«Bütün elanlar» açarı (sahib 2026-12-18): elan idarə edən kabinetdə ünvanlanmamış elanları da görür.

Qapı serverdədir: icazəsiz istifadəçinin ``scope=all`` sorğusu «mənə ünvanlananlar»a düşür, açar render
olunmur, detal tapılmır. Əhatəli menecer (dekan) yalnız öz əhatəsindəki elanları görür. Ünvanlanmamış
elanın detalı oxu qəbzi yazmır (statistika pozulmur).
"""

from __future__ import annotations

from django.test import TestCase
from django.urls import reverse

from apps.announcements.models import AnnouncementReceipt
from core.rls import bypass_rls

from .world import build_world, client_for, make_announcement

CABINET = "/accounts/profile/?section=announcements"
SWITCH = "data-ann-scope-field"
FOREIGN_NOTE = "Bu elan sizə ünvanlanmayıb"


class BrowseAllTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annall")
        cls.f1 = make_announcement(cls.w, title="F1 tələbələrinə elan", units=[cls.w["f1"].pk])
        cls.f2 = make_announcement(cls.w, title="F2 tələbələrinə elan", units=[cls.w["f2"].pk])
        cls.teachers = make_announcement(cls.w, title="Yalnız müəllimlərə elan", families=["teachers"])
        cls.draft = make_announcement(cls.w, title="Qaralama elan", publish=False)

    def _list(self, user, **params):
        response = client_for(self.w["org"], user).get(reverse("announcements:list"), params)
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_org_wide_manager_sees_every_published_announcement(self):
        payload = self._list(self.w["owner"], scope="all")
        html = payload["html"]
        for title in ("F1 tələbələrinə elan", "F2 tələbələrinə elan", "Yalnız müəllimlərə elan"):
            self.assertIn(title, html)
        self.assertNotIn("Qaralama elan", html)
        self.assertEqual(payload["total"], 3)
        self.assertIn("Sizə ünvanlanmayıb", html)
        self.assertIn("scope=all", html)  # kart keçidi əhatəni saxlayır

    def test_default_view_is_unchanged_for_manager(self):
        html = self._list(self.w["owner"])["html"]
        self.assertNotIn("Yalnız müəllimlərə elan", html)

    def test_student_scope_all_falls_back_to_own(self):
        html = self._list(self.w["s1"], scope="all")["html"]
        self.assertIn("F1 tələbələrinə elan", html)
        self.assertNotIn("F2 tələbələrinə elan", html)
        self.assertNotIn("Yalnız müəllimlərə elan", html)
        self.assertNotIn("Sizə ünvanlanmayıb", html)

    def test_teacher_scope_all_falls_back_to_own(self):
        html = self._list(self.w["t1"], scope="all")["html"]
        self.assertIn("Yalnız müəllimlərə elan", html)
        self.assertNotIn("F1 tələbələrinə elan", html)

    def test_switch_rendered_only_for_managers(self):
        owner_page = client_for(self.w["org"], self.w["owner"]).get(CABINET).content.decode()
        self.assertIn(SWITCH, owner_page)
        self.assertIn("Bütün elanlar", owner_page)
        for key in ("s1", "t1"):
            page = client_for(self.w["org"], self.w[key]).get(f"{CABINET}&scope=all").content.decode()
            self.assertNotIn(SWITCH, page)
            self.assertNotIn("F2 tələbələrinə elan", page)

    def test_initial_render_honours_scope_all(self):
        page = client_for(self.w["org"], self.w["owner"]).get(f"{CABINET}&scope=all").content.decode()
        self.assertIn("Yalnız müəllimlərə elan", page)

    def test_unit_manager_sees_only_own_scope(self):
        html = self._list(self.w["dean"], scope="all")["html"]
        self.assertIn("F1 tələbələrinə elan", html)
        self.assertNotIn("F2 tələbələrinə elan", html)
        self.assertNotIn("Yalnız müəllimlərə elan", html)

    def test_detail_of_unaddressed_for_manager_is_read_only(self):
        client = client_for(self.w["org"], self.w["owner"])
        page = client.get(f"{CABINET}&elan={self.teachers.pk}&scope=all").content.decode()
        self.assertIn("Yalnız müəllimlərə elan", page)
        self.assertIn(FOREIGN_NOTE, page)
        self.assertNotIn("data-read-url", page)
        self.assertIn("Müəllimlər", page)  # auditoriya sətri
        # JSON uçları ünvanlanmamış elana yazmır — statistika pozulmur.
        self.assertEqual(client.post(reverse("announcements:read", args=[self.teachers.pk])).status_code, 404)
        with bypass_rls():
            self.assertFalse(AnnouncementReceipt.objects.filter(announcement=self.teachers).exists())

    def test_detail_hidden_from_student_even_with_scope_all(self):
        page = client_for(self.w["org"], self.w["s1"]).get(f"{CABINET}&elan={self.teachers.pk}&scope=all")
        self.assertNotIn("Yalnız müəllimlərə elan", page.content.decode())

    def test_dean_cannot_open_out_of_scope_detail(self):
        page = client_for(self.w["org"], self.w["dean"]).get(f"{CABINET}&elan={self.f2.pk}&scope=all")
        self.assertNotIn("F2 tələbələrinə elan", page.content.decode())

    def test_personal_filters_skip_unaddressed(self):
        html = self._list(self.w["owner"], scope="all", unread="1")["html"]
        self.assertNotIn("Yalnız müəllimlərə elan", html)
