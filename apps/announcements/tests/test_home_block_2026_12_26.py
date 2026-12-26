"""Ana səhifədəki blok (sahib 2026-12-25): paneldən idarə, auditoriya, vaxt, sorğu büdcəsi, CSP."""

from __future__ import annotations

import re

from django.core.cache import cache
from django.template.loader import render_to_string
from django.test import TestCase
from django.urls import reverse
from django.utils import translation

from apps.announcements.models import Announcement
from apps.announcements.services import home, snapshot
from core.rls import bypass_rls

from .test_budget_rls import _request
from .world import build_world, client_for, days, make_announcement


class HomeBlockTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annhome")

    def setUp(self):
        cache.clear()

    def titles(self, user) -> list[str]:
        request = _request(self.w, user)
        with bypass_rls():
            return [row.title for row in home.home_blocks(request)]

    def test_no_block_costs_zero_queries(self):
        make_announcement(self.w, title="Adi elan")
        make_announcement(self.w, title="Müəllim bloku", families=["teachers"], home_style="blue")
        request = _request(self.w, self.w["s1"])
        with self.assertNumQueries(0):
            self.assertEqual(home.home_blocks(request), [])

    def test_block_costs_one_query(self):
        make_announcement(self.w, title="Blok 1", home_style="snow")
        make_announcement(self.w, title="Blok 2", home_style="green")
        request = _request(self.w, self.w["s1"])
        with self.assertNumQueries(1):
            self.assertEqual(len(home.home_blocks(request)), 2)

    def test_only_the_chosen_audience_sees_it(self):
        make_announcement(self.w, title="F1 bloku", home_style="blue", units=[self.w["f1"].pk])
        self.assertEqual(self.titles(self.w["s1"]), ["F1 bloku"])
        for other in ("s2", "t1", "dean"):
            self.assertEqual(self.titles(self.w[other]), [], other)

    def test_other_university_does_not_see_it(self):
        other = build_world("annhomeb")
        make_announcement(self.w, title="Yalnız A", home_style="blue")
        with bypass_rls():
            self.assertEqual(home.home_blocks(_request(other, other["s1"])), [])

    def test_time_window_draft_and_delete(self):
        make_announcement(self.w, title="Gələcək", home_style="blue", publish_at=days(2))
        make_announcement(self.w, title="Qaralama", home_style="blue", publish=False)
        gone = make_announcement(self.w, title="Bitmiş", home_style="blue")
        deleted = make_announcement(self.w, title="Silinmiş", home_style="blue")
        with bypass_rls():
            Announcement.objects.filter(pk=gone.pk).update(publish_at=days(-3), expires_at=days(-1))
            Announcement.objects.filter(pk=deleted.pk).update(is_deleted=True, deleted_at=days(0))
        # Xülasə hələ köhnədir — DB süzgəci yenə də gizlədir.
        self.assertEqual(self.titles(self.w["s1"]), [])

    def test_at_most_three_pinned_first(self):
        for index in range(4):
            make_announcement(self.w, title=f"Blok {index}", home_style="blue")
        make_announcement(self.w, title="Sancılmış", home_style="warm", is_pinned=True)
        titles = self.titles(self.w["s1"])
        self.assertEqual((len(titles), titles[0]), (3, "Sancılmış"))

    def test_button_and_translation(self):
        make_announcement(
            self.w,
            title="Təqvim",
            home_style="blue",
            apply_mode="url",
            apply_url="https://example.com/a",
            apply_label="Bax",
            languages=["en"],
            **{"tr-en-title": "Calendar"},
        )
        request = _request(self.w, self.w["s1"])
        with bypass_rls(), translation.override("en"):
            (row,) = home.home_blocks(request)
            html = render_to_string("announcements/home/_blocks.html", {"blocks": [row]})
        self.assertEqual((row.title, row.home_action, row.home_external), ("Calendar", "url", True))
        self.assertIn('href="https://example.com/a"', html)
        self.assertIn('rel="noopener noreferrer"', html)

    def test_home_page_shows_the_block_escaped_and_csp_clean(self):
        make_announcement(self.w, title="<b>Bayram</b> tədbiri", home_style="snow")
        make_announcement(self.w, title="Adi elan mətni")
        html = client_for(self.w["org"], self.w["s1"]).get(reverse("accounts:profile")).content.decode()
        block = html[html.index('<div class="ann-home-list">') :].split("</section>")[0]
        self.assertIn("ann-home--snow", block)
        self.assertIn("&lt;b&gt;Bayram&lt;/b&gt; tədbiri", block)
        self.assertNotIn("Adi elan mətni", block)
        self.assertIsNone(re.search(r"\s(style|on[a-z]+)\s*=", block))
        self.assertNotIn("<script", block)


class HomeBlockManageTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annhomem")

    BASE = {
        "title": "Paneldən blok",
        "category": "event",
        "priority": "0",
        "apply_mode": "none",
        "audience_families": ["students"],
        "popup_mode": "none",
    }

    def test_create_change_and_remove_from_the_panel(self):
        client = client_for(self.w["org"], self.w["owner"])
        create = reverse("announcements:manage_create")
        page = client.get(create).content.decode()
        self.assertIn('name="home_style" value="none" checked', page)
        self.assertNotIn('<select name="home_style"', page)
        res = client.post(create, {**self.BASE, "home_style": "green", "then": "publish"})
        self.assertEqual(res.status_code, 302)
        with bypass_rls():
            item = Announcement.objects.get(title="Paneldən blok")
        self.assertEqual(item.home_style, "green")
        edit = reverse("announcements:manage_edit", args=[item.pk])
        self.assertIn('name="home_style" value="green" checked', client.get(edit).content.decode())
        preview = client.get(reverse("announcements:manage_preview", args=[item.pk])).content.decode()
        self.assertIn("ann-home--green", preview)
        request = _request(self.w, self.w["s1"])
        self.assertTrue(snapshot.active_items(request.organization)[0]["home"])
        client.post(edit, {**self.BASE, "home_style": "none", "then": "save"})
        request = _request(self.w, self.w["s1"])
        self.assertNotIn("home", snapshot.active_items(request.organization)[0])
        self.assertEqual(home.home_blocks(request), [])

    def test_unknown_style_is_refused(self):
        client = client_for(self.w["org"], self.w["owner"])
        client.post(reverse("announcements:manage_create"), {**self.BASE, "home_style": "x' onload=1", "then": "save"})
        with bypass_rls():
            self.assertFalse(Announcement.objects.filter(title="Paneldən blok").exists())

    def test_student_cannot_create(self):
        client = client_for(self.w["org"], self.w["s1"])
        res = client.post(reverse("announcements:manage_create"), {**self.BASE, "home_style": "blue"})
        self.assertEqual(res.status_code, 403)
