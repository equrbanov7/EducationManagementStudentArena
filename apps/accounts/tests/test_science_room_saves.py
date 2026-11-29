"""Laboratoriya otağı v2 (2026-11-29) — saxlanmış təcrübələrin JSON API-si.

Yoxlanılır: yalnız sahibə görünmə, avtomatik saxlamanın təkliyi (upsert), ölçü / ad /
təcrübə yoxlaması, silmə, view-as altında yazının bağlı olması.
"""

import json
from unittest import mock

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.urls import reverse

from apps.labs.models import SCIENCE_SAVE_MAX_BYTES, SCIENCE_SAVE_MAX_PER_USER, ScienceRoomSave

User = get_user_model()


class ScienceRoomSavesApiTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user("sr_owner", "sr_owner@example.com", "StrongPass123!")
        self.other = User.objects.create_user("sr_other", "sr_other@example.com", "StrongPass123!")
        self.client.force_login(self.user)
        self.url = reverse("accounts:science_saves")
        # Bölmə görünürlüyü (sidebar qaydası) ayrıca testdə yoxlanılır.
        patcher = mock.patch("apps.accounts.views.science_room_saves.profile_section_allowed", return_value=True)
        self.section_allowed = patcher.start()
        self.addCleanup(patcher.stop)
        cache.clear()

    def post(self, url, data):
        return self.client.post(url, data=json.dumps(data), content_type="application/json")

    def test_login_required(self):
        self.client.logout()
        self.assertEqual(self.client.get(self.url).status_code, 302)

    def test_named_save_roundtrip(self):
        state = {"v": 1, "data": {"L": 1.2, "rows": [["1", "Yer"]]}, "notes": "T ~ √L"}
        res = self.post(self.url, {"experiment": "pendulum", "title": "  Birinci   sınaq ", "state": state})
        self.assertEqual(res.status_code, 201)
        save_id = res.json()["save"]["id"]
        self.assertEqual(ScienceRoomSave.objects.get(pk=save_id).title, "Birinci sınaq")

        listing = self.client.get(self.url, {"experiment": "pendulum"}).json()
        self.assertEqual([s["id"] for s in listing["saves"]], [save_id])
        self.assertIsNone(listing["autosave"])
        detail = self.client.get(reverse("accounts:science_save_detail", args=[save_id])).json()
        self.assertEqual(detail["save"]["state"], state)

    def test_autosave_is_single_row_per_experiment(self):
        for value in (1, 2, 3):
            res = self.post(self.url, {"experiment": "linear", "autosave": True, "state": {"data": {"k": value}}})
            self.assertEqual(res.status_code, 200)
        rows = ScienceRoomSave.objects.filter(user=self.user, experiment="linear", is_autosave=True)
        self.assertEqual(rows.count(), 1)
        listing = self.client.get(self.url, {"experiment": "linear"}).json()
        self.assertEqual(listing["autosave"]["state"], {"data": {"k": 3}})
        self.assertEqual(listing["saves"], [])
        overview = self.client.get(self.url).json()
        self.assertEqual([a["experiment"] for a in overview["autosaves"]], ["linear"])

    def test_autosave_summary_counts_completed_tasks(self):
        """Kataloq rozeti üçün: siyahıda ``tasks_done`` — ``state.tasks``-dakı unikal sətirlərin sayı."""
        self.post(
            self.url, {"experiment": "circuit", "autosave": True, "state": {"data": {}, "tasks": ["a", "b", "a", 7]}}
        )
        self.post(self.url, {"experiment": "optics", "autosave": True, "state": {"data": {}}})
        self.post(self.url, {"experiment": "kepler", "title": "Adlı", "state": {"data": {}, "tasks": ["x"]}})
        overview = self.client.get(self.url).json()
        done = {a["experiment"]: a["tasks_done"] for a in overview["autosaves"]}
        self.assertEqual(done, {"circuit": 2, "optics": 0})
        self.assertNotIn("tasks_done", overview["saves"][0])
        detail = self.client.get(self.url, {"experiment": "circuit"}).json()
        self.assertEqual(detail["autosave"]["tasks_done"], 2)

    def test_validation(self):
        bad_exp = self.post(self.url, {"experiment": "alchemy", "title": "x", "state": {}})
        self.assertEqual(bad_exp.json()["error"], "experiment")
        no_title = self.post(self.url, {"experiment": "pendulum", "title": "   ", "state": {}})
        self.assertEqual(no_title.json()["error"], "title")
        not_dict = self.post(self.url, {"experiment": "pendulum", "title": "x", "state": [1, 2]})
        self.assertEqual(not_dict.json()["error"], "state")
        huge = self.post(
            self.url, {"experiment": "pendulum", "title": "x", "state": {"blob": "a" * (SCIENCE_SAVE_MAX_BYTES + 1)}}
        )
        self.assertEqual(huge.json()["error"], "state")
        garbage = self.client.post(self.url, data="{not json", content_type="application/json")
        self.assertEqual(garbage.status_code, 400)
        self.assertFalse(ScienceRoomSave.objects.exists())

    def test_other_users_saves_are_invisible(self):
        foreign = ScienceRoomSave.objects.create(user=self.other, experiment="pendulum", title="Onun", state={"a": 1})
        self.assertEqual(self.client.get(self.url).json()["saves"], [])
        detail = reverse("accounts:science_save_detail", args=[foreign.pk])
        self.assertEqual(self.client.get(detail).status_code, 404)
        self.assertEqual(self.post(detail, {"title": "Mənim"}).status_code, 404)
        delete = reverse("accounts:science_save_delete", args=[foreign.pk])
        self.assertEqual(self.post(delete, {}).status_code, 404)
        self.assertTrue(ScienceRoomSave.objects.filter(pk=foreign.pk).exists())

    def test_rename_update_and_delete(self):
        save = ScienceRoomSave.objects.create(user=self.user, experiment="seasons", title="A", state={"x": 1})
        detail = reverse("accounts:science_save_detail", args=[save.pk])
        self.assertEqual(self.post(detail, {"title": "B", "state": {"x": 2}}).status_code, 200)
        save.refresh_from_db()
        self.assertEqual((save.title, save.state), ("B", {"x": 2}))
        self.assertEqual(self.post(reverse("accounts:science_save_delete", args=[save.pk]), {}).status_code, 200)
        self.assertFalse(ScienceRoomSave.objects.filter(pk=save.pk).exists())

    def test_view_as_cannot_write(self):
        from unittest import mock

        with mock.patch("apps.accounts.views.science_room_saves._write_blocked") as blocked:
            from django.http import JsonResponse

            blocked.return_value = JsonResponse({"success": False, "error": "view_as"}, status=403)
            res = self.post(self.url, {"experiment": "pendulum", "autosave": True, "state": {}})
        self.assertEqual(res.status_code, 403)
        self.assertFalse(ScienceRoomSave.objects.exists())

    def test_write_blocked_helper_reads_view_as_flag(self):
        from django.test import RequestFactory

        from apps.accounts.views.science_room_saves import _write_blocked

        request = RequestFactory().post(self.url)
        request.is_view_as = True
        self.assertEqual(_write_blocked(request).status_code, 403)
        request.is_view_as = False
        self.assertIsNone(_write_blocked(request))

    def test_section_visibility_gates_the_api(self):
        self.section_allowed.return_value = False
        cache.clear()
        res = self.post(self.url, {"experiment": "pendulum", "autosave": True, "state": {}})
        self.assertEqual((res.status_code, res.json()["error"]), (403, "forbidden"))
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertFalse(ScienceRoomSave.objects.exists())

    def test_malformed_payloads_are_400_not_500(self):
        deep = self.client.post(self.url, data="[" * 200000, content_type="application/json")
        self.assertEqual(deep.status_code, 400)
        nul = self.post(self.url, {"experiment": "pendulum", "title": "a\x00b", "state": {"s": "x\x00y"}})
        self.assertEqual(nul.json()["error"], "state")
        ok = self.post(self.url, {"experiment": "pendulum", "title": "a\x00b", "state": {}})
        self.assertEqual(ok.status_code, 201)
        self.assertEqual(ScienceRoomSave.objects.get().title, "ab")

    def test_named_save_limit(self):
        ScienceRoomSave.objects.bulk_create(
            ScienceRoomSave(user=self.user, experiment="linear", title=f"s{i}")
            for i in range(SCIENCE_SAVE_MAX_PER_USER)
        )
        res = self.post(self.url, {"experiment": "linear", "title": "one more", "state": {}})
        self.assertEqual(res.json()["error"], "limit")
        auto = self.post(self.url, {"experiment": "linear", "autosave": True, "state": {}})
        self.assertEqual(auto.status_code, 200)
