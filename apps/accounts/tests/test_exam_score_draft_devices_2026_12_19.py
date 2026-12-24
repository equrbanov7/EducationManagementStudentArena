"""QA 2026-12-19 (J/B1): eyni istifadəçinin iki cihazı/tabı bir-birinin qaralamasını silmir."""

from __future__ import annotations

import json

from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=_LOCMEM)
class ExamScoreDraftDevicesTest(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("esd")

    def setUp(self):
        cache.clear()

    def _client(self, user):
        client = Client(REMOTE_ADDR="10.0.2.50")
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _post(self, client, device, values):
        url = reverse("accounts:exam_score_draft") + f"?device={device}"
        body = {"offering": str(self.offering.pk), "assessment": "midterm", "payload": {"values": values}}
        return client.post(url, json.dumps(body), content_type="application/json")

    def _get(self, client, device=""):
        query = {"offering": str(self.offering.pk), "assessment": "midterm", "device": device}
        return client.get(reverse("accounts:exam_score_draft"), query).json()["draft"]

    def test_two_devices_keep_their_own_rows(self):
        first, second = (str(e.pk) for e in self.enrollments[:2])
        client = self._client(self.center)
        self.assertEqual(self._post(client, "devb", {first: {"score": "30"}}).status_code, 200)
        self.assertEqual(self._post(client, "deva", {second: {"score": "35"}}).status_code, 200)
        merged = self._get(client, "devb")
        self.assertEqual(merged["values"][first]["score"], "30")  # B-nin sətri A-nın yazısından sonra da qalır
        self.assertEqual(merged["values"][second]["score"], "35")

    def test_newest_device_wins_for_the_same_row_and_delete_is_per_device(self):
        first = str(self.enrollments[0].pk)
        client = self._client(self.center)
        self._post(client, "devb", {first: {"score": "30"}})
        self._post(client, "deva", {first: {"score": "12"}})
        self.assertEqual(self._get(client)["values"][first]["score"], "12")
        url = reverse("accounts:exam_score_draft") + f"?offering={self.offering.pk}&assessment=midterm&device=deva"
        self.assertEqual(client.delete(url).status_code, 200)
        self.assertEqual(self._get(client)["values"][first]["score"], "30")  # yalnız A-nın yuvası silindi

    def test_bad_device_id_falls_back_to_shared_slot(self):
        first = str(self.enrollments[0].pk)
        client = self._client(self.center)
        self.assertEqual(self._post(client, "<script>", {first: {"score": "5"}}).status_code, 200)
        self.assertEqual(self._get(client)["values"][first]["score"], "5")

    def test_saving_part_of_the_sheet_keeps_the_other_drafts(self):
        """2026-12-24: süzülmüş vərəq / başqa kompüter — yalnız yazılan sətirlərin qaralaması silinir."""
        first, second = (str(e.pk) for e in self.enrollments[:2])
        client = self._client(self.center)
        self._post(client, "deva", {first: {"score": "10"}, second: {"score": "12"}})
        self._post(client, "devb", {second: {"score": "14"}})
        with bypass_rls():
            response = client.post(
                reverse("accounts:exam_score_entry"),
                {
                    "action": "save_scores",
                    "offering_id": str(self.offering.pk),
                    "assessment": "midterm",
                    "question_maxes": "30",
                    "checked_on": timezone.localdate().isoformat(),
                    f"score__{first}": "10",
                    f"q__{first}__1": "10",
                    f"score__{second}": "",  # vərəqdədir, amma toxunulmayıb
                },
            )
        self.assertEqual(response.status_code, 302)
        self.assertEqual(self._get(client)["values"], {second: {"score": "14"}})
