"""Laboratoriya materialları (2026-12-25): müəllim yükləyir, kafedra müdiri / dekan / RİM təsdiqləyir."""

import io
import shutil
import tempfile
import zipfile
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse

from apps.announcements.tests.world import build_world, member
from apps.labs.exhibition import images, materials, service
from apps.labs.models import LabMaterial
from core.rls import bypass_rls

from .test_science_room_exhibition_2026_12_25 import LOCMEM, picture

MEDIA = tempfile.mkdtemp(prefix="materials-test-")
PLACE = "exhibit:heroes-albert"


@override_settings(MEDIA_ROOT=MEDIA, CACHES=LOCMEM)
class MaterialApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.world = build_world("mat")
        cls.org = cls.world["org"]
        cls.teacher, cls.dean, cls.student = cls.world["t1"], cls.world["dean"], cls.world["s1"]
        with bypass_rls():
            cls.head = member(cls.org, "mat_head", "chair_head", unit=cls.world["chair_a"])
            cls.dean2 = member(cls.org, "mat_dean2", "dean", unit=cls.world["f2"])
            cls.teacher2 = member(cls.org, "mat_t2", "teacher", unit=cls.world["chair_a"])
            cls.rim = member(cls.org, "mat_rim", "ikt_rehber")

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        patcher = mock.patch("apps.accounts.views.science_room_saves.profile_section_allowed", return_value=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        cache.clear()

    def url(self, name, *args):
        return reverse(f"accounts:science_{name}", args=args)

    def get(self, user, **query):
        self.client.force_login(user)
        return self.client.get(self.url("materials"), query)

    def titles(self, user, **query):
        return [row["title"] for row in self.get(user, **query).json()["materials"]]

    def post(self, user, name, pk, **data):
        self.client.force_login(user)
        return self.client.post(self.url(name, pk), data=data, content_type="application/json")

    def add(self, user, **data):
        self.client.force_login(user)
        payload = {"kind": "text", "place": PLACE, "title": "Xatirə", "body": "Mətn", "source": "Kitab", **data}
        return self.client.post(self.url("materials"), payload)

    def added(self, user, **data):
        res = self.add(user, **data)
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()["material"]

    # ── təsdiq qaydası ──
    def test_teacher_material_is_hidden_until_approved(self):
        with mock.patch.object(service, "create_notification") as notify:
            row = self.added(self.teacher)
            self.assertEqual(notify.call_args.kwargs["recipient"], self.head)
            self.added(self.teacher, title="İkinci")
            self.assertEqual(notify.call_count, 1)  # hər material üçün ayrıca bildiriş getmir
        self.assertEqual((row["status"], row["own"], row["can_approve"]), ("pending", True, False))
        for user in (self.student, self.teacher2, self.dean2):
            self.assertEqual(self.titles(user, place=PLACE), [])
            self.assertEqual(self.titles(user, hall="heroes"), [])
        self.assertEqual(len(self.titles(self.head, place=PLACE)), 2)
        ok = {"status": "approved"}
        for user, code in ((self.teacher, 403), (self.student, 404), (self.teacher2, 404), (self.dean2, 404)):
            self.assertEqual(self.post(user, "material_review", row["id"], **ok).status_code, code)
        self.assertEqual(self.post(self.head, "material_review", row["id"], **ok).status_code, 200)
        self.assertEqual(self.titles(self.student, place=PLACE), ["Xatirə"])
        seen = self.get(self.student, place=PLACE).json()["materials"][0]
        self.assertEqual((seen["submitted_by"], seen["can_edit"], seen["unit_name"]), ("", False, ""))

    def test_changed_material_waits_again_and_rejection_reaches_the_teacher(self):
        row = self.added(self.teacher)
        self.post(self.dean, "material_review", row["id"], status="approved")
        self.assertEqual(
            self.post(self.teacher, "material", row["id"], body="Dəyişdi").json()["material"]["status"], "pending"
        )
        self.assertEqual(self.titles(self.student, place=PLACE), [])
        res = self.post(self.head, "material_review", row["id"], status="rejected", note="Mənbə yazın")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.get(self.teacher, view="mine").json()["materials"][0]["review_note"], "Mənbə yazın")
        self.assertEqual(self.titles(self.head, view="queue"), [])

    def test_approver_and_owner_uploads_open_at_once(self):
        for user, title in ((self.head, "Kafedra"), (self.dean, "Dekan"), (self.rim, "RİM")):
            self.assertEqual(self.added(user, title=title)["status"], "approved")
        self.assertEqual(len(self.titles(self.student, place=PLACE)), 3)

    def test_queue_has_only_own_scope_and_waiting_halls(self):
        self.added(self.teacher)
        self.client.force_login(self.teacher)
        self.client.post(self.url("exhibitions"), {"title": "Zal", "is_open": True}, content_type="application/json")
        for user, total in (
            (self.head, 1),
            (self.dean, 1),
            (self.rim, 1),
            (self.dean2, 0),
            (self.teacher, 0),
        ):
            data = self.get(user, view="queue").json()
            self.assertEqual((len(data["materials"]), len(data["halls"])), (total, total), user.username)
            self.assertEqual(self.get(user).json()["waiting"], total * 2)

    # ── növlər ──
    def test_image_file_video_and_link(self):
        image = self.added(self.head, kind="image", file=picture(), is_main="1")
        self.assertEqual((image["ratio"], image["is_main"]), (0.75, True))
        res = self.client.get(self.url("material_file", image["id"]) + "?size=thumb")
        self.assertEqual((res["Content-Type"], res["X-Content-Type-Options"]), ("image/jpeg", "nosniff"))
        self.assertFalse(
            self.added(self.head, kind="image", file=picture(), is_main="1", place="lab:pendulum")["is_main"]
        )
        pdf = SimpleUploadedFile("kitab.pdf", b"%PDF-1.4\n%%EOF", content_type="application/pdf")
        book = self.added(self.head, kind="file", file=pdf)
        res = self.client.get(self.url("material_file", book["id"]))
        self.assertIn("attachment", res["Content-Disposition"])
        video = self.added(self.head, kind="video", url="https://youtu.be/dQw4w9WgXcQ")
        self.assertTrue(video["embed"].startswith("https://www.youtube-nocookie.com/embed/"))
        self.assertEqual(self.added(self.head, kind="link", url="https://az.wikipedia.org/wiki/Şuşa")["kind"], "link")

    # ── səhifədən lövhə ──
    def test_new_plaque_and_edit_of_ready_plaque(self):
        plaque = {"is_main": "1", "years": "1885–1948", "role": "Bəstəkar"}
        row = self.added(self.head, place="hall:history", after="history-nizami", **plaque)
        self.assertEqual((row["is_main"], row["after"], row["role"]), (True, "history-nizami", "Bəstəkar"))
        self.assertEqual(self.added(self.head, place="hall:ai", after="", **plaque)["after"], "")
        edit = self.added(self.head, place="exhibit:ai-siri", after="ai-eliza", **plaque)
        self.assertEqual((edit["is_main"], edit["years"], edit["after"]), (True, "1885–1948", ""))
        for after in ("heroes-elif", "history-../x", "yoxdur"):
            self.assertEqual(self.add(self.head, place="hall:history", after=after, **plaque).status_code, 400, after)
        plain = self.added(self.head, place="hall:history", years="1900", role="X")
        self.assertEqual((plain["is_main"], plain["years"], plain["role"]), (False, "", ""))
        self.assertFalse(self.added(self.head, kind="link", url="https://wcu.edu.az", is_main="1")["is_main"])
        self.assertTrue(self.get(self.head, hall="history").json()["is_approver"])
        for user in (self.teacher, self.student):
            self.assertFalse(self.get(user, hall="history").json()["is_approver"])

    def test_teacher_plaque_waits_for_approval(self):
        row = self.added(self.teacher, place="hall:history", is_main="1", years="1900")
        self.assertEqual((row["status"], self.titles(self.student, hall="history")), ("pending", []))
        self.post(self.head, "material_review", row["id"], status="approved")
        self.assertEqual(self.titles(self.student, hall="history"), ["Xatirə"])

    def test_new_plaque_is_announced_to_rim(self):
        plaque = {"place": "hall:history", "is_main": "1"}
        with mock.patch.object(service, "create_notification") as notify:
            to = lambda: [call.kwargs["recipient"] for call in notify.call_args_list]  # noqa: E731
            self.added(self.teacher)  # adi material: yalnız kafedra müdiri
            self.assertEqual(to(), [self.head])
            self.added(self.teacher, **plaque)
            self.added(self.teacher, title="İkinci", **plaque)
            self.assertEqual(to(), [self.head, self.rim])
            self.assertEqual(notify.call_args.kwargs["link"], materials.LINK)
            self.added(self.rim, **plaque)
            self.added(self.head, **plaque)
            self.assertEqual(notify.call_count, 2)  # təsdiqləyənin öz lövhəsi üçün xəbər getmir
        rows = self.get(self.rim, hall="history").json()["materials"]
        self.assertEqual(len([row for row in rows if row["status"] == "pending" and row["can_approve"]]), 2)

    def test_plaque_picture_is_added_and_replaced(self):
        row = self.added(self.head, place="hall:history", is_main="1", body="Mətn")
        url = self.url("material", row["id"])
        first = self.client.post(url, {"title": "Yeni", "years": "", "file": picture()}).json()["material"]
        self.assertEqual((first["kind"], first["title"], first["body"]), ("image", "Yeni", "Mətn"))
        with bypass_rls():
            old = LabMaterial.objects.get(pk=row["id"])
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.client.post(url, {"file": picture()}).status_code, 200)
        with bypass_rls():
            new = LabMaterial.objects.get(pk=row["id"])
        exists = new.file.storage.exists
        self.assertEqual((exists(old.file.name), exists(old.thumb.name), exists(new.file.name)), (False, False, True))
        with self.captureOnCommitCallbacks(execute=True):
            bad = self.client.post(url, {"file": SimpleUploadedFile("x.jpg", b"<svg/>")})
        self.assertEqual((bad.status_code, exists(new.file.name)), (400, True))
        self.client.force_login(self.teacher2)
        self.assertEqual(self.client.post(url, {"file": picture()}).status_code, 404)
        text = self.added(self.head)
        self.assertEqual(self.client.post(self.url("material", text["id"]), {"file": picture()}).status_code, 400)

    def test_busy_server_asks_to_retry(self):
        with mock.patch.object(images, "BUSY_WAIT", 0.01), images._one_at_a_time:
            self.assertEqual(self.add(self.head, kind="image", file=picture()).status_code, 429)
        self.assertEqual(self.add(self.head, kind="image", file=picture()).status_code, 200)

    def test_bad_input_is_refused(self):
        page = SimpleUploadedFile("x.pdf", b"<html><script>1</script></html>", content_type="application/pdf")
        macro = io.BytesIO()
        with zipfile.ZipFile(macro, "w") as archive:
            archive.writestr("word/vbaProject.bin", b"x")
        bad = (
            {"kind": "file", "file": page},
            {"kind": "file", "file": SimpleUploadedFile("x.docx", macro.getvalue())},
            {"kind": "file", "file": SimpleUploadedFile("x.exe", b"MZ")},
            {"kind": "file"},
            {"kind": "image", "file": SimpleUploadedFile("x.jpg", b"<svg/>")},
            {"kind": "link", "url": "javascript:alert(1)"},
            {"kind": "link", "url": "http://example.com"},
            {"kind": "video", "url": "https://evil.example/v"},
            {"kind": "zzz"},
            {"title": " "},
            {"body": ""},
            {"place": "lab:yoxdur"},
            {"place": "exhibit:heroes-../x"},
            {"place": ""},
        )
        for data in bad:
            self.assertEqual(self.add(self.head, **data).status_code, 400, data)
        with bypass_rls():
            self.assertEqual(LabMaterial.objects.count(), 0)

    def test_student_cannot_upload_and_limits_hold(self):
        self.assertEqual(self.add(self.student).status_code, 403)
        with mock.patch.object(materials, "MAX_PENDING_PER_USER", 1):
            self.added(self.teacher)
            self.assertEqual(self.add(self.teacher).status_code, 400)
        with mock.patch.object(materials, "MAX_PER_PLACE", 1):
            self.assertEqual(self.add(self.head).status_code, 400)
        viewer = service.Viewer(self.head, self.org, mock.Mock(is_view_as=True))
        with self.assertRaises(service.Refused):
            materials.add_material(viewer, {"kind": "text", "place": PLACE, "title": "X", "body": "Y"})
        self.assertEqual(materials.list_queue(viewer)["materials"], [])

    def test_work_place_follows_the_work_and_delete_removes_the_file(self):
        self.client.force_login(self.head)
        hall = self.client.post(
            self.url("exhibitions"), {"title": "Zal", "is_open": True}, content_type="application/json"
        ).json()["hall"]
        work = self.client.post(
            self.url("exhibition_add", hall["id"]), {"title": "Nar", "author": "A", "image": picture()}
        ).json()["work"]
        place = f"work:{work['id']}"
        self.assertEqual(self.add(self.teacher, place=place).status_code, 403)
        row = self.added(self.head, kind="image", file=picture(), place=place)
        self.assertEqual(self.titles(self.student, place=place), ["Xatirə"])
        self.assertEqual(self.post(self.teacher, "material_delete", row["id"]).status_code, 404)
        with bypass_rls():
            saved = LabMaterial.objects.get(pk=row["id"])
        self.assertTrue(saved.file.storage.exists(saved.file.name))
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.post(self.head, "work_delete", work["id"]).status_code, 200)
        self.assertFalse(saved.file.storage.exists(saved.file.name))
        with bypass_rls():
            self.assertFalse(LabMaterial.objects.exists())

    def test_other_tenant_sees_nothing(self):
        row = self.added(self.head)
        other = build_world("matb")
        self.assertEqual(self.titles(other["owner"], place=PLACE), [])
        self.assertEqual(self.client.get(self.url("material_file", row["id"])).status_code, 404)
        self.assertEqual(self.post(other["owner"], "material_delete", row["id"]).status_code, 404)

    def test_panel_carries_the_address(self):
        self.client.force_login(self.teacher)
        self.assertContains(self.client.get(self.url("room_page")), f'data-materials-url="{self.url("materials")}"')
