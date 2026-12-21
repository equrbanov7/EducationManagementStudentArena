"""Kabinet filminin məcburi elanı (miqrasiya 0007): bir dəfə yaranır, popup-da çıxır, FAQ-a aparır."""

from __future__ import annotations

from importlib import import_module

from django.apps import apps as live_apps
from django.db import connection
from django.test import TestCase

from apps.announcements.models import Announcement
from apps.announcements.services import snapshot
from apps.organizations.models import Organization
from core.rls import bypass_rls

from .world import build_world, client_for

notice = import_module("apps.announcements.migrations.0007_cabinet_film_notice")


class CabinetFilmNoticeTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.world = build_world("film")

    def setUp(self):
        for _ in range(2):  # təkrar işə düşsə ikinci elan yaranmır
            with connection.schema_editor(atomic=False) as editor:
                notice.publish(live_apps, editor)

    def test_one_mandatory_notice_per_organization_reaches_the_popup(self):
        with bypass_rls():
            item = Announcement.objects.get(organization=self.world["org"], title=notice.TITLE)
            organization = Organization.objects.get(pk=self.world["org"].pk)
        self.assertTrue(item.requires_ack and item.show_as_popup)
        rows = [row for row in snapshot.active_items(organization) if row["id"] == str(item.pk)]
        self.assertEqual([(row["req"], row["pop"]) for row in rows], [(True, True)])

    def test_popup_links_to_the_film_and_stays_off_the_film_page(self):
        client = client_for(self.world["org"], self.world["s1"])
        self.assertContains(client.get("/accounts/profile/?section=dashboard"), notice.TITLE)
        film_page = client.get("/accounts/profile/?section=faq")
        self.assertEqual(film_page.status_code, 200)
        self.assertNotContains(film_page, "Elanı oxudum və tanış oldum")
