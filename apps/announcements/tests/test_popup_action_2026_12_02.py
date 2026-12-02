"""Elan popup-unun əsas düyməsi (sahib, 2026-12-02).

* elanda keçid (``apply_mode=url``) və ya daxili müraciət (``internal``) varsa düymə BİRBAŞA modalda
  görünür — «Ətraflı bax»-a keçmək lazım deyil; keçid yeni pəncərədə açılır (həm xarici, həm saytın
  öz yolu, məs. /sorgu/s/…); müraciət bağlıdırsa (son tarix keçib) və ya keçid yoxdursa düymə yoxdur;
* düyməyə klik OXU TƏSDİQİDİR: məcburi elanda eyni ``ack`` ucu (confirm) — qəbz bir dəfə yazılır,
  təkrar klik ilk təsdiq vaxtını dəyişmir, modal bir daha açılmır; adi elanda ``popup_seen``;
* modalda mətn abzasları saxlanılır, son tarix gg.aa.iiii, sənədlər siyahısı var;
* popup aktivləri xarici fayldır (inline JS/CSS yoxdur).
"""

from __future__ import annotations

import datetime
import json
import pathlib
import re

from django.test import SimpleTestCase, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.announcements.models import AnnouncementReceipt
from apps.announcements.services.popup import popup_action
from apps.applications.models import ApplicationKind
from core.rls import bypass_rls

from .world import build_world, client_for, days, make_announcement

PROFILE = "/accounts/profile/"
SURVEY_PATH = "/sorgu/s/0b6f2f5e-7d5c-4b7e-9a51-2a1c3e4d5f60/"
APP = pathlib.Path(__file__).resolve().parents[1]
MOUNT = APP / "templates" / "announcements" / "popup" / "_mount.html"
POPUP_JS = APP / "static" / "announcements" / "js" / "popup.js"


def _ack(client, item):
    return client.post(
        reverse("announcements:ack", args=[item.pk]),
        data=json.dumps({"confirm": True}),
        content_type="application/json",
    )


def _seen(client, item):
    return client.post(
        reverse("announcements:popup_seen"),
        data=json.dumps({"ids": [str(item.pk)]}),
        content_type="application/json",
    )


def _action_links(page: str) -> list[str]:
    return re.findall(r"<a [^>]*data-ann-popup-action[^>]*>", page)


class PopupActionRenderTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annpact")

    def _page(self, user=None):
        client = client_for(self.w["org"], user or self.w["s1"])
        return client, client.get(PROFILE).content.decode()

    def test_url_action_is_rendered_in_popup_and_opens_new_tab(self):
        item = make_announcement(
            self.w,
            title="Sorğu: WCU E-Universitet sistemini qiymətləndirin",
            show_as_popup=True,
            apply_mode="url",
            apply_url=SURVEY_PATH,
            apply_label="Sorğunu doldur",
        )
        _client, page = self._page()
        links = _action_links(page)
        self.assertEqual(len(links), 1, links)
        self.assertIn(f'href="{SURVEY_PATH}"', links[0])
        self.assertIn('target="_blank"', links[0])
        self.assertIn("noopener", links[0])
        self.assertIn(f'data-for="{item.pk}"', links[0])
        self.assertIn("Sorğunu doldur", page)
        self.assertIn('data-action="url"', page)
        self.assertIn(reverse("announcements:apply", args=[item.pk]), page)
        self.assertIn("ann-popup__btn--primary ann-popup__action", page)

    def test_external_url_action_uses_default_label(self):
        make_announcement(
            self.w, title="Xarici forma", show_as_popup=True, apply_mode="url", apply_url="https://forms.example.org/x"
        )
        _client, page = self._page()
        links = _action_links(page)
        self.assertEqual(len(links), 1)
        self.assertIn('href="https://forms.example.org/x"', links[0])
        self.assertIn('target="_blank"', links[0])
        self.assertIn("Müraciət et", page)

    def test_internal_action_points_to_detail_apply_form(self):
        with bypass_rls():
            kind = ApplicationKind.objects.get(organization=self.w["org"], code="arayis")
        item = make_announcement(
            self.w, title="Təqaüd müsabiqəsi", show_as_popup=True, apply_mode="internal", apply_kind=kind.pk
        )
        _client, page = self._page()
        links = _action_links(page)
        self.assertEqual(len(links), 1)
        self.assertIn(f"elan={item.pk}#ann-apply-title", links[0])
        self.assertNotIn("target=", links[0])
        self.assertIn('data-action="internal"', page)

    def test_no_action_without_link(self):
        make_announcement(self.w, title="Sadə elan", show_as_popup=True)
        _client, page = self._page()
        self.assertIn("data-ann-popup", page)
        self.assertEqual(_action_links(page), [])
        self.assertNotIn("data-action=", page)

    def test_closed_apply_has_no_action(self):
        item = make_announcement(
            self.w,
            title="Bitmiş sorğu",
            show_as_popup=True,
            apply_mode="url",
            apply_url=SURVEY_PATH,
            deadline_at=days(3),
        )
        self.assertEqual(popup_action(item), "url")
        item.deadline_at = timezone.now() - datetime.timedelta(minutes=1)
        self.assertEqual(popup_action(item), "")
        item.deadline_at = None
        item.apply_url = ""
        self.assertEqual(popup_action(item), "")
        item.apply_mode = "none"
        self.assertEqual(popup_action(item), "")

    def test_body_line_breaks_deadline_and_dates_render(self):
        make_announcement(
            self.w,
            title="Çoxsətirli elan",
            show_as_popup=True,
            body="Birinci sətir\nİkinci sətir\n\nYeni abzas",
            deadline_at=days(4),
        )
        _client, page = self._page()
        self.assertIn("Birinci sətir<br>İkinci sətir", page)
        self.assertIn("<p>Yeni abzas</p>", page)
        self.assertIn("ann-popup__fact--deadline", page)
        self.assertRegex(page, r"\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2}")


class PopupActionAckTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annpack")
        cls.item = make_announcement(
            cls.w,
            title="Məcburi sorğu",
            requires_ack=True,
            apply_mode="url",
            apply_url=SURVEY_PATH,
            apply_label="Sorğunu doldur",
        )

    def test_mandatory_action_renders_with_ack_url(self):
        client = client_for(self.w["org"], self.w["s1"])
        page = client.get(PROFILE).content.decode()
        self.assertIn("is-locked", page)
        self.assertEqual(len(_action_links(page)), 1)
        self.assertIn(reverse("announcements:ack", args=[self.item.pk]), page)
        self.assertIn("aşağıdakı düymə ilə keçid etdikdə", page)

    def test_link_click_path_records_ack_once_and_popup_stops(self):
        client = client_for(self.w["org"], self.w["s1"])
        # Popup JS-in klikdə göndərdiyi iki sorğu: keçid qəbzi (`apply`) + təsdiq (`ack`).
        self.assertEqual(client.post(reverse("announcements:apply", args=[self.item.pk])).status_code, 200)
        first = _ack(client, self.item)
        self.assertEqual(first.status_code, 200, first.content)
        self.assertTrue(first.json()["newly"])
        with bypass_rls():
            receipt = AnnouncementReceipt.objects.get(announcement=self.item, user=self.w["s1"])
        self.assertIsNotNone(receipt.acknowledged_at)
        self.assertIsNotNone(receipt.applied_at)
        self.assertIsNotNone(receipt.popup_seen_at)
        # Təkrar klik (yeni pəncərə yenidən açılıb) — ikinci yazı yoxdur, ilk vaxt qalır.
        second = _ack(client, self.item)
        self.assertFalse(second.json()["newly"])
        with bypass_rls():
            rows = list(AnnouncementReceipt.objects.filter(announcement=self.item, user=self.w["s1"]))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0].acknowledged_at, receipt.acknowledged_at)
        for _ in range(2):
            self.assertNotIn("data-ann-popup", client.get(PROFILE).content.decode())
        other = client_for(self.w["org"], self.w["s1"])  # başqa cihaz — təsdiq DB-dədir
        self.assertNotIn("data-ann-popup", other.get(PROFILE).content.decode())

    def test_once_action_marks_seen(self):
        item = make_announcement(
            self.w, title="Birdəfəlik sorğu", show_as_popup=True, apply_mode="url", apply_url=SURVEY_PATH
        )
        client = client_for(self.w["org"], self.w["s2"])
        self.assertEqual(_ack(client, self.item).status_code, 200)  # məcburi elan təsdiqlənib
        self.assertIn("Birdəfəlik sorğu", client.get(PROFILE).content.decode())
        # Adi elan üçün `ack` 409 verir — JS ona görə `popup_seen` göndərir.
        self.assertEqual(_ack(client, item).status_code, 409)
        self.assertEqual(_seen(client, item).json()["recorded"], 1)
        self.assertEqual(_seen(client, item).json()["recorded"], 0)  # idempotent
        self.assertNotIn("data-ann-popup", client.get(PROFILE).content.decode())


class PopupAssetsStaticTest(SimpleTestCase):
    def test_no_inline_script_or_style_in_mount(self):
        text = MOUNT.read_text()
        self.assertNotRegex(text, r"<script(?![^>]*\bsrc=)")
        self.assertNotIn("<style", text)
        self.assertNotRegex(text, r"\son[a-z]+\s*=")

    def test_js_acknowledges_on_action_click(self):
        js = POPUP_JS.read_text()
        self.assertIn("data-ann-popup-action", js)
        self.assertIn("confirm: true", js)
        self.assertIn("data-seen-url", js)
        self.assertIn("EMSReady", js)
        self.assertNotIn("DOMContentLoaded", js)


class PopupLinkCountsAsReadTest(TestCase):
    """Sahib 2026-12-02 (axşam): popup-dakı keçidə klik elanı OXUNMUŞ sayır (``read_at``), görüldü yox."""

    @classmethod
    def setUpTestData(cls):
        cls.w = build_world("annprd")

    def _post(self, client, item, **extra):
        return client.post(
            reverse("announcements:popup_seen"),
            data=json.dumps({"ids": [str(item.pk)], **extra}),
            content_type="application/json",
        )

    def test_read_flag_marks_read_once(self):
        item = make_announcement(
            self.w, title="Keçidli elan", show_as_popup=True, apply_mode="url", apply_url=SURVEY_PATH
        )
        client = client_for(self.w["org"], self.w["s1"])
        first = self._post(client, item, read=True).json()
        self.assertEqual(first["newly_read"], 1)
        with bypass_rls():
            receipt = AnnouncementReceipt.objects.get(user=self.w["s1"], announcement=item)
        self.assertIsNotNone(receipt.read_at)
        self.assertIsNotNone(receipt.popup_seen_at)
        self.assertEqual(self._post(client, item, read=True).json()["newly_read"], 0)

    def test_plain_close_is_only_seen(self):
        item = make_announcement(self.w, title="Adi elan", show_as_popup=True)
        client = client_for(self.w["org"], self.w["s1"])
        self._post(client, item)
        with bypass_rls():
            receipt = AnnouncementReceipt.objects.get(user=self.w["s1"], announcement=item)
        self.assertIsNotNone(receipt.popup_seen_at)
        self.assertIsNone(receipt.read_at)

    def test_js_sends_read_on_action_and_body_links(self):
        source = POPUP_JS.read_text(encoding="utf-8")
        self.assertIn("read: true", source)
        self.assertIn('closest("a[href]")', source)
        self.assertIn("data-ann-read", source)
