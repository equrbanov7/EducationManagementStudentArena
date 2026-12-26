"""Sərgi zalının musiqisi və əsərin şəklini dəyişmək (2026-12-26): kim yükləyir, kim eşidir, nə qəbul olunur."""

import io
import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import IntegrityError, transaction
from django.test import override_settings

from PIL import Image

from apps.accounts.tests import test_science_room_exhibition_2026_12_25 as base
from apps.labs.models import Exhibition, ExhibitionMusic, ExhibitionWork
from core.rls import bypass_rls

MEDIA = tempfile.mkdtemp(prefix="hall-music-test-")
MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + bytes(range(256)) * 8


def song(name="Bayati.mp3", body=MP3, kind="audio/mpeg"):
    return SimpleUploadedFile(name, body, content_type=kind)


@override_settings(MEDIA_ROOT=MEDIA)
class HallMusicTests(base.ExhibitionApiTests):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        with bypass_rls():
            cls.rim = base.member(cls.org, "exh_rim", "ikt_rehber")

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def put(self, user, place, upload=None, **data):
        self.client.force_login(user)
        payload = {"title": "Bayatı-Şiraz", "source": "Tar", **data}
        if upload is not None:
            payload["file"] = upload
        return self.client.post(self.url("hall_music", place), payload)

    def read(self, user, place, **headers):
        self.client.force_login(user)
        return self.client.get(self.url("hall_music_file", place), **headers)

    def stored(self):
        with bypass_rls():
            return ExhibitionMusic.objects.get()

    def test_teacher_uploads_and_members_hear_it_only_after_approval(self):
        hall = self.open_hall()
        self.assertIsNone(hall["music"])
        res = self.put(self.teacher, hall["id"], song())
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual((res.json()["music"]["title"], res.json()["music"]["source"]), ("Bayatı-Şiraz", "Tar"))
        # müəllim açıq zalın musiqisini dəyişdi — zal yenidən təsdiq gözləyir
        self.assertEqual(self.read(self.student, hall["id"]).status_code, 404)
        self.assertEqual(self.read(self.teacher, hall["id"]).status_code, 200)
        self.assertEqual(self.call(self.head, "exhibition_approve", hall["id"], data={}).status_code, 200)
        self.assertEqual(
            self.call(self.student, "exhibition", hall["id"]).json()["hall"]["music"]["title"], "Bayatı-Şiraz"
        )
        whole = self.read(self.student, hall["id"])
        self.assertEqual((whole.status_code, whole["Content-Type"]), (200, "audio/mpeg"))
        self.assertEqual(whole["X-Content-Type-Options"], "nosniff")
        self.assertEqual(b"".join(whole.streaming_content), MP3)
        part = self.read(self.student, hall["id"], HTTP_RANGE="bytes=10-19")
        self.assertEqual((part.status_code, part["Content-Range"]), (206, f"bytes 10-19/{len(MP3)}"))
        self.assertEqual(b"".join(part.streaming_content), MP3[10:20])

    def test_only_the_hall_managers_change_music(self):
        hall = self.open_hall()
        for user in (self.student, self.teacher3, self.dean2):
            self.assertEqual(self.put(user, hall["id"], song()).status_code, 403)
            self.assertEqual(self.call(user, "hall_music_delete", hall["id"], data={}).status_code, 403)
        closed = self.hall(is_open=False, title="Bağlı")
        self.assertEqual(self.put(self.student, closed["id"], song()).status_code, 404)
        self.assertEqual(self.put(self.head, hall["id"], song()).status_code, 200)
        self.assertEqual(self.read(self.student, hall["id"]).status_code, 200)  # təsdiqləyən dəyişəndə zal açıq qalır

    def test_text_edit_replacement_and_removal(self):
        hall = self.hall(self.head)
        self.assertEqual(self.put(self.head, hall["id"]).status_code, 400)  # fayl hələ yoxdur
        self.put(self.head, hall["id"], song())
        first = self.stored()
        self.assertEqual(self.put(self.head, hall["id"], title="Segah").status_code, 200)
        row = self.stored()
        self.assertEqual((row.title, row.file.name), ("Segah", first.file.name))
        self.assertEqual(self.put(self.head, hall["id"], title=" ").status_code, 400)
        with self.captureOnCommitCallbacks(execute=True):
            ogg = song("yeni.ogg", b"OggS" + b"\0" * 64, "audio/ogg")
            self.assertEqual(self.put(self.head, hall["id"], ogg).status_code, 200)
        self.assertFalse(first.file.storage.exists(first.file.name))
        self.assertEqual(self.read(self.head, hall["id"])["Content-Type"], "audio/ogg")
        name = self.stored().file.name
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.call(self.head, "hall_music_delete", hall["id"], data={}).status_code, 200)
        self.assertFalse(first.file.storage.exists(name))
        self.assertEqual(self.read(self.head, hall["id"]).status_code, 404)
        self.assertEqual(self.call(self.head, "hall_music_delete", hall["id"], data={}).status_code, 404)

    def test_wrong_files_are_refused(self):
        hall = self.hall(self.head)
        wrong = (
            song("a.wav", b"RIFF" + b"\0" * 64, "audio/wav"),
            song("a.mp3", b"<html><script>1</script>", "audio/mpeg"),
            song("a.m4a", MP3, "audio/mp4"),
            song("a.php.mp3"),
            song("a.mp3", MP3 + b"\0" * (15 * 1024 * 1024)),
        )
        for upload in wrong:
            self.assertEqual(self.put(self.head, hall["id"], upload).status_code, 400, upload.name)
        with bypass_rls():
            self.assertFalse(ExhibitionMusic.objects.exists())

    def test_builtin_hall_music_belongs_to_rim(self):
        for user in (self.teacher, self.head, self.dean, self.student):
            self.assertEqual(self.put(user, "heroes", song()).status_code, 403)
        self.assertEqual(self.put(self.rim, "heroes", song()).status_code, 200)
        self.assertEqual(self.put(self.rim, "heroes", title="Segah").status_code, 200)
        self.assertIn(self.put(self.rim, "nohall", song()).status_code, (400, 404))
        mine = self.call(self.rim, "exhibitions").json()
        other = self.call(self.student, "exhibitions").json()
        self.assertEqual((mine["can_music"], other["can_music"]), (True, False))
        self.assertEqual(other["music"]["heroes"]["title"], "Segah")
        self.assertEqual(self.read(self.student, "heroes").status_code, 200)
        self.assertEqual(self.read(self.student, "history").status_code, 404)

    def test_database_keeps_one_owner_per_row(self):
        with bypass_rls():
            hall = Exhibition.objects.create(organization=self.org, title="X")
            for keys in ({}, {"exhibition": hall, "builtin": "heroes"}):
                with self.assertRaises(IntegrityError), transaction.atomic():
                    ExhibitionMusic.objects.create(organization=self.org, title="X", file="x.mp3", **keys)

    def test_work_picture_can_be_replaced(self):
        hall = self.open_hall()
        work = self.upload(self.teacher, hall["id"]).json()["work"]
        self.call(self.head, "work_review", work["id"], data={"status": "approved"})
        with bypass_rls():
            old = ExhibitionWork.objects.get(pk=work["id"])
        change = {"title": "Yeni nar", "author": "Aysel", "image": base.picture("b.png", (300, 600))}
        self.client.force_login(self.teacher3)
        self.assertEqual(self.client.post(self.url("work", work["id"]), change).status_code, 403)
        change["image"] = base.picture("b.png", (300, 600))
        self.client.force_login(self.teacher)
        with self.captureOnCommitCallbacks(execute=True):
            res = self.client.post(self.url("work", work["id"]), change)
        self.assertEqual(res.status_code, 200, res.content)
        fresh = res.json()["work"]
        self.assertEqual((fresh["title"], fresh["ratio"], fresh["status"]), ("Yeni nar", 2.0, "pending"))
        self.assertFalse(old.image.storage.exists(old.image.name))
        body = b"".join(self.client.get(self.url("work_image", work["id"])).streaming_content)
        with Image.open(io.BytesIO(body)) as image:
            self.assertEqual(image.size, (300, 600))


# Əsas sinfin öz testləri burada təkrar işləməsin.
for _name in [name for name in dir(base.ExhibitionApiTests) if name.startswith("test_")]:
    if _name not in HallMusicTests.__dict__:
        setattr(HallMusicTests, _name, None)
