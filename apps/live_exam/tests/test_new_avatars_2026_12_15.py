"""2026-12-15 — yeni seçilə bilən avatarlar (sahib: «Yeni ikonlar əlavə et live exam-ə. Dinozavr olsun, tısbağa
və s., bu əjdaha və s. — userlərin seçdiyi ikon üçün; özləri seçərsə göstər»).

* ``AVATARS``-a 6 növ əlavə olunub (avatar_17…avatar_22: dinozavr, əjdaha, tısbağa, bayquş, pinqvin, köpək balığı);
  açarlar sabitdir (DB-də saxlanır, ``LivePlayer.avatar_key`` CharField(32) — miqrasiya yoxdur).
* Qoşulma (``join/enter``) və gözləmə otağı profili (``wait/<pin>/profile``) yeni açarları qəbul edib saxlayır;
  naməlum açar əvvəlki kimi rədd olunur (profil 400, qoşulma təsadüfi etibarlı avatara düşür).
* Brauzer kataloqu (``live_avatar_catalog.js``) server siyahısı ilə eynidir; gözləmə otağında adlar tərcümə olunur.
"""

from __future__ import annotations

import re
from pathlib import Path

from django.contrib.auth import get_user_model
from django.test import Client, SimpleTestCase, TestCase
from django.urls import reverse

from apps.live_exam.auth import LIVE_CLIENT_ID_COOKIE_NAME
from apps.live_exam.constants import AVATAR_KEYS, AVATARS, build_wait_room_catalog
from apps.live_exam.models import LivePlayer

from .lx_sec_support import make_exam, make_org, make_session, make_teacher, player_client, reset_rate_limits

NEW_AVATARS = {
    "avatar_17": "dinosaur",
    "avatar_18": "dragon",
    "avatar_19": "turtle",
    "avatar_20": "owl",
    "avatar_21": "penguin",
    "avatar_22": "shark",
}
APP = Path(__file__).resolve().parents[1]


class NewAvatarCatalogTest(SimpleTestCase):
    def test_new_keys_are_registered_after_the_old_ones(self):
        species = dict(AVATARS)
        for key, name in NEW_AVATARS.items():
            with self.subTest(key=key):
                self.assertIn(key, AVATAR_KEYS)
                self.assertEqual(species[key], name)
        # köhnə açarların sırası / mənası dəyişmir (DB-dəki oyunçular eyni avatarı görür)
        self.assertEqual(AVATAR_KEYS[:16], [f"avatar_{i}" for i in range(1, 17)])
        self.assertEqual(len(AVATAR_KEYS), len(set(AVATAR_KEYS)))
        self.assertTrue(all(len(key) <= 32 for key in AVATAR_KEYS), "LivePlayer.avatar_key max_length=32")
        self.assertEqual(build_wait_room_catalog()["avatarKeys"], AVATAR_KEYS)

    def test_browser_catalog_matches_server_list_and_species(self):
        source = (APP / "static/js/live_avatar_catalog.js").read_text(encoding="utf-8")
        js_keys = re.findall(r"^\s+(avatar_\d+): avatar\(", source, flags=re.M)
        self.assertEqual(js_keys, AVATAR_KEYS, "JS kataloqu server AVATARS ilə eyni sırada olmalıdır")
        for key, name in NEW_AVATARS.items():
            self.assertRegex(source, rf'{key}: avatar\("[^"]+", "{name}"')
        art = (APP / "static/js/live_avatar_species.js").read_text(encoding="utf-8")
        for name in NEW_AVATARS.values():
            self.assertRegex(art, rf"\n        {name}\(p, h\) \{{", f"{name} rəsmi live_avatar_species.js-də")

    def test_wait_room_has_translated_names_for_new_avatars(self):
        template = (APP / "templates/liveExam/wait_room.html").read_text(encoding="utf-8")
        for key in NEW_AVATARS:
            self.assertIn(f'"ava:{key}"', template)
        self.assertIn("{% trans 'Dinozavr' context 'live_exam.wait_room.js' %}", template)
        self.assertIn("{% trans 'Əjdaha' context 'live_exam.wait_room.js' %}", template)
        self.assertIn("{% trans 'Tısbağa' context 'live_exam.wait_room.js' %}", template)

    def test_every_avatar_page_loads_the_species_art(self):
        for rel in (
            "templates/liveExam/join.html",
            "templates/liveExam/wait_room.html",
            "templates/liveExam/partials/_host_scripts.html",
        ):
            with self.subTest(page=rel):
                self.assertIn("js/live_avatar_species.js", (APP / rel).read_text(encoding="utf-8"))
        assets = (APP / "views/player/assets.py").read_text(encoding="utf-8")
        self.assertIn('("js/live_avatar_species.js"', assets)
        self.assertIn('("css/live_avatar_species.css"', assets)


class NewAvatarPersistenceTest(TestCase):
    def setUp(self):
        reset_rate_limits()
        owner = get_user_model().objects.create_user("lx_ava_owner", "lx_ava_owner@example.com", "StrongPass123!")
        self.org = make_org("LX Avatar Org", owner)
        self.host = make_teacher("lx_ava_host", self.org)
        self.exam = make_exam(self.host, self.org, "lx-new-avatars-exam")
        # avatar seçimi «Qeyri-rəsmi» üslubun xüsusiyyətidir («Rəsmi»də hamı defolt avatardadır)
        self.session = make_session(self.exam, self.host, presentation_style="playful")
        self.join_url = reverse("liveExam:join_enter", kwargs={"pin": self.session.pin})
        self.profile_url = reverse("liveExam:wait_room_profile", kwargs={"pin": self.session.pin})

    def _join(self, nickname, client_id, avatar_key):
        client = Client()
        client.cookies[LIVE_CLIENT_ID_COOKIE_NAME] = client_id
        data = {"nickname": nickname, "avatar_key": avatar_key, "accessory_key": "accessory_none"}
        return client.post(self.join_url, data, REMOTE_ADDR="10.61.0.1")

    def test_join_persists_each_new_avatar(self):
        for index, key in enumerate(NEW_AVATARS):
            with self.subTest(avatar=key):
                response = self._join(f"Oyunçu {index}", f"lx-ava-join-{index}", key)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(
                    LivePlayer.objects.get(session=self.session, client_id=f"lx-ava-join-{index}").avatar_key, key
                )

    def test_join_with_unknown_key_falls_back_to_a_valid_avatar(self):
        response = self._join("Naməlum", "lx-ava-unknown", "avatar_999")
        self.assertEqual(response.status_code, 200)
        self.assertIn(LivePlayer.objects.get(session=self.session, client_id="lx-ava-unknown").avatar_key, AVATAR_KEYS)

    def test_wait_room_profile_switches_to_dragon_and_rejects_unknown(self):
        player, client = player_client(self.session, "Aysel", "lx-ava-profile")
        ok = client.post(self.profile_url, {"nickname": "Aysel", "avatar_key": "avatar_18", "accessory_key": "crown"})
        self.assertEqual(ok.status_code, 200)
        player.refresh_from_db()
        self.assertEqual((player.avatar_key, player.accessory_key), ("avatar_18", "crown"))
        bad = client.post(self.profile_url, {"nickname": "Aysel", "avatar_key": "avatar_23", "accessory_key": "crown"})
        self.assertEqual(bad.status_code, 400)
        player.refresh_from_db()
        self.assertEqual(player.avatar_key, "avatar_18")
