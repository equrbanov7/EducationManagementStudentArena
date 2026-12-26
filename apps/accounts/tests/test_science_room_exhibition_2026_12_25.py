"""«Dizayn» otağının virtual sərgisi (2026-12-25): kim yaradır, yükləyir, təsdiqləyir və görür."""

import io
import json
import shutil
import tempfile
from unittest import mock

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse

from PIL import Image

from apps.announcements.tests.world import build_world, member
from apps.labs.exhibition import images, service
from apps.labs.models import Exhibition, ExhibitionWork, LabMaterial
from apps.organizations.default_roles_university import UNIVERSITY_ROLES
from apps.organizations.permissions import PERMISSION_CATEGORIES, get_permission_label
from core.rls import bypass_rls

MEDIA = tempfile.mkdtemp(prefix="exhibition-test-")
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "lab-exhibition"}}


def picture(name="is.png", size=(400, 300), fmt="PNG", **save):
    buffer = io.BytesIO()
    Image.new("RGB", size, (180, 40, 60)).save(buffer, format=fmt, **save)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type="image/png")


@override_settings(MEDIA_ROOT=MEDIA, CACHES=LOCMEM)
class ExhibitionApiTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.world = build_world("exh")
        cls.org = cls.world["org"]
        with bypass_rls():
            cls.teacher = member(cls.org, "exh_teacher2", "teacher", unit=cls.world["chair_a"])
            cls.teacher3 = member(cls.org, "exh_teacher3", "teacher", unit=cls.world["chair_a"])
            cls.dean2 = member(cls.org, "exh_dean2", "dean", unit=cls.world["f2"])
            cls.student = member(cls.org, "exh_student", "student")
            cls.head = member(cls.org, "exh_head", "chair_head", unit=cls.world["chair_a"])
        cls.dean = cls.world["dean"]

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        patcher = mock.patch("apps.accounts.views.science_room_saves.profile_section_allowed", return_value=True)
        self.allowed = patcher.start()
        self.addCleanup(patcher.stop)
        cache.clear()

    def url(self, name, *args):
        return reverse(f"accounts:science_{name}", args=args)

    def call(self, user, name, *args, data=None):
        self.client.force_login(user)
        url = self.url(name, *args)
        if data is None:
            return self.client.get(url)
        return self.client.post(url, data=json.dumps(data), content_type="application/json")

    def hall(self, user=None, **data):
        payload = {"title": "Yaz sərgisi", "is_open": True, "unit": str(self.world["chair_a"].pk), **data}
        res = self.call(user or self.teacher, "exhibitions", data=payload)
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()["hall"]

    def open_hall(self, **data):
        """Müəllimin zalı, kafedra müdiri təsdiqləyib."""
        hall = self.hall(**data)
        res = self.call(self.head, "exhibition_approve", hall["id"], data={})
        self.assertEqual(res.status_code, 200, res.content)
        return res.json()["hall"]

    def upload(self, user, hall_id, image=None, **data):
        self.client.force_login(user)
        payload = {"title": "Nar", "author": "Aysel", "year": "2026", "width_cm": "120", **data}
        payload["image"] = image or picture()
        return self.client.post(self.url("exhibition_add", hall_id), payload)

    def works(self, user, hall_id):
        return self.call(user, "exhibition", hall_id).json()["works"]

    # ── zal ──
    def test_permission_is_in_the_catalogue_and_in_the_templates(self):
        self.assertIn(service.PERM, PERMISSION_CATEGORIES["exhibition"])
        self.assertTrue(get_permission_label(service.PERM))
        holders = {role["name"] for role in UNIVERSITY_ROLES if service.PERM in role["permissions"]}
        self.assertTrue({"teacher", "chair_head", "dean", "dean_office_assistant", "lab_assistant"} <= holders)
        self.assertFalse({"student", "alumni", "member"} & holders)
        approvers = {role["name"] for role in UNIVERSITY_ROLES if service.PERM_APPROVE in role["permissions"]}
        self.assertEqual(approvers, {"dean", "chair_head"})

    def test_student_cannot_create_and_does_not_see_closed_halls(self):
        self.assertEqual(self.call(self.student, "exhibitions", data={"title": "X"}).status_code, 403)
        hall = self.hall(is_open=False)
        listing = self.call(self.student, "exhibitions").json()
        self.assertEqual((listing["halls"], listing["can_create"]), ([], False))
        self.assertEqual(self.call(self.student, "exhibition", hall["id"]).status_code, 404)

    def test_teacher_manages_only_own_hall_and_the_dean_only_own_faculty(self):
        hall = self.open_hall()
        change = {"title": "Yeni ad", "theme": "night"}
        self.assertEqual(self.call(self.teacher3, "exhibition", hall["id"], data=change).status_code, 403)
        self.assertEqual(self.call(self.dean2, "exhibition", hall["id"], data=change).status_code, 403)
        res = self.call(self.dean, "exhibition", hall["id"], data=change)
        self.assertEqual((res.status_code, res.json()["hall"]["title"]), (200, "Yeni ad"))
        self.assertEqual(self.call(self.teacher, "exhibition_archive", hall["id"], data={}).status_code, 200)
        self.assertEqual(self.call(self.teacher, "exhibition", hall["id"]).status_code, 404)

    def test_unit_outside_the_scope_and_bad_theme_are_refused(self):
        foreign = {"title": "X", "unit": str(self.world["f2"].pk)}
        self.assertEqual(self.call(self.teacher, "exhibitions", data=foreign).status_code, 403)
        self.assertEqual(self.call(self.dean, "exhibitions", data=foreign).status_code, 403)
        self.assertEqual(self.call(self.teacher, "exhibitions", data={"title": "X", "theme": "no"}).status_code, 400)
        self.assertEqual(self.call(self.teacher, "exhibitions", data={"title": "  "}).status_code, 400)

    # ── əsər ──
    def test_portfolio_lists_only_own_works_of_reachable_halls(self):
        hall = self.open_hall()
        self.upload(self.student, hall["id"], title="Mənim işim")
        self.upload(self.teacher3, hall["id"], title="Başqasının işi")
        works = self.call(self.student, "my_works").json()["works"]
        self.assertEqual([(w["title"], w["status"], w["hall"]) for w in works], [("Mənim işim", "pending", hall["id"])])
        self.assertEqual(self.call(self.dean2, "my_works").json()["works"], [])
        self.call(self.teacher, "exhibition_archive", hall["id"], data={})
        self.assertEqual(self.call(self.student, "my_works").json()["works"], [])

    def test_teacher_hall_and_work_open_only_after_the_chair_head(self):
        hall = self.hall()
        self.assertEqual((hall["is_approved"], hall["can_approve"]), (False, False))
        first = self.upload(self.teacher, hall["id"]).json()["work"]
        self.assertEqual(first["status"], "pending")
        for user in (self.student, self.teacher3, self.dean2):
            self.assertEqual(self.call(user, "exhibition", hall["id"]).status_code, 404)
            self.assertEqual(self.call(user, "work_image", first["id"]).status_code, 404)
        for user in (self.teacher, self.student, self.dean2):
            res = self.call(user, "exhibition_approve", hall["id"], data={"works": [first["id"]]})
            self.assertIn(res.status_code, (403, 404))
        self.assertEqual(
            self.call(self.teacher, "work_review", first["id"], data={"status": "approved"}).status_code, 403
        )
        res = self.call(self.head, "exhibition_approve", hall["id"], data={"works": [first["id"], "x"]})
        self.assertTrue(res.json()["hall"]["is_approved"])
        self.assertEqual([w["id"] for w in self.works(self.student, hall["id"])], [first["id"]])
        # sonradan əlavə olunan və dəyişdirilən əsər yenidən təsdiq gözləyir
        second = self.upload(self.teacher, hall["id"], title="Yeni").json()["work"]
        self.assertEqual(len(self.works(self.student, hall["id"])), 1)
        self.call(self.teacher, "work", first["id"], data={"description": "başqa mətn"})
        self.assertEqual(self.works(self.student, hall["id"]), [])
        self.assertEqual(
            self.call(self.dean, "work_review", second["id"], data={"status": "approved"}).status_code, 200
        )
        self.assertEqual([w["title"] for w in self.works(self.student, hall["id"])], ["Yeni"])
        # zalın adı dəyişəndə zal bağlanır, görünüşü dəyişəndə yox
        self.call(self.teacher, "exhibition", hall["id"], data={"theme": "night"})
        self.assertEqual(self.call(self.student, "exhibition", hall["id"]).status_code, 200)
        self.call(self.teacher, "exhibition", hall["id"], data={"title": "Başqa ad"})
        self.assertEqual(self.call(self.student, "exhibition", hall["id"]).status_code, 404)

    def test_approvers_own_hall_and_work_are_open_at_once(self):
        hall = self.hall(self.head)
        self.assertTrue(hall["is_approved"])
        self.assertEqual(self.upload(self.head, hall["id"]).json()["work"]["status"], "approved")
        self.assertEqual(len(self.works(self.student, hall["id"])), 1)

    def test_work_is_reencoded(self):
        hall = self.hall()
        res = self.upload(self.teacher, hall["id"], picture("foto.jpg", (3000, 1500), "JPEG"))
        self.assertEqual(res.status_code, 200, res.content)
        work = res.json()["work"]
        self.assertEqual((work["status"], work["ratio"], work["width_cm"]), ("pending", 0.5, 120))
        for query, side in (("", 2000), ("?size=thumb", 720)):
            image = self.client.get(self.url("work_image", work["id"]) + query)
            self.assertEqual(image["Content-Type"], "image/jpeg")
            self.assertEqual(image["X-Content-Type-Options"], "nosniff")
            with Image.open(io.BytesIO(b"".join(image.streaming_content))) as opened:
                self.assertEqual((opened.format, max(opened.size)), ("JPEG", side))

    def test_video_link_is_limited_to_known_players(self):
        hall = self.hall(theme="heritage")
        work = self.upload(self.teacher, hall["id"]).json()["work"]
        self.assertEqual((hall["theme"], work["video"], work["embed"]), ("heritage", "", ""))
        bad = self.call(self.teacher, "work", work["id"], data={"video": "https://evil.example/x"})
        self.assertEqual(bad.status_code, 400)
        good = self.call(self.teacher, "work", work["id"], data={"video": "https://youtu.be/dQw4w9WgXcQ?t=5"})
        self.assertTrue(good.json()["work"]["embed"].startswith("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"))

    def test_student_work_waits_for_the_chair_head(self):
        hall = self.open_hall()
        with mock.patch.object(service, "create_notification") as notify:
            work = self.upload(self.student, hall["id"]).json()["work"]
            told = {call.kwargs["recipient"] for call in notify.call_args_list}
            self.assertEqual(told, {self.teacher, self.head})
            other = self.world["s1"]
            self.assertEqual(work["status"], "pending")
            self.assertEqual([w["id"] for w in self.works(self.student, hall["id"])], [work["id"]])
            self.assertEqual(self.works(other, hall["id"]), [])
            self.assertEqual(self.call(other, "work_image", work["id"]).status_code, 404)
            verdict = {"status": "approved", "note": "Gözəl"}
            self.assertEqual(self.call(self.student, "work_review", work["id"], data=verdict).status_code, 403)
            self.assertEqual(self.call(self.teacher3, "work_review", work["id"], data=verdict).status_code, 404)
            self.assertEqual(self.call(self.teacher, "work_review", work["id"], data=verdict).status_code, 403)
            self.assertEqual(self.call(self.head, "work_review", work["id"], data=verdict).status_code, 200)
            self.assertEqual(notify.call_args.kwargs["recipient"], self.student)
        self.assertEqual([w["title"] for w in self.works(other, hall["id"])], ["Nar"])
        self.assertEqual(self.works(other, hall["id"])[0]["review_note"], "")
        self.assertEqual(self.call(self.student, "work_delete", work["id"], data={}).status_code, 403)

    def test_student_withdraws_own_pending_work_and_the_file_goes_too(self):
        hall = self.open_hall()
        work_id = self.upload(self.student, hall["id"]).json()["work"]["id"]
        with bypass_rls():
            row = ExhibitionWork.objects.get(pk=work_id)
        storage, names = row.image.storage, (row.image.name, row.thumb.name)
        self.assertTrue(all(storage.exists(name) for name in names))
        self.assertEqual(self.call(self.world["s1"], "work_delete", work_id, data={}).status_code, 404)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.call(self.student, "work_delete", work_id, data={}).status_code, 200)
        self.assertFalse(any(storage.exists(name) for name in names))

    def test_bad_files_and_fields_are_refused(self):
        hall = self.open_hall()
        html = SimpleUploadedFile("x.jpg", b"<html><script>alert(1)</script></html>")
        for image in (html, picture("x.svg"), picture(size=(50, 50)), picture("x.png", fmt="GIF")):
            self.assertEqual(self.upload(self.teacher, hall["id"], image).status_code, 400)
        self.assertEqual(self.upload(self.teacher, hall["id"], title=" ").status_code, 400)
        self.assertEqual(self.upload(self.teacher, hall["id"], year="abc").status_code, 400)
        self.assertEqual(self.upload(self.teacher, hall["id"], width_cm="9000").status_code, 400)
        with bypass_rls():
            self.assertEqual(ExhibitionWork.objects.count(), 0)

    def test_closed_for_works_pending_limit_and_upload_rate(self):
        hall = self.open_hall(accepts_works=False)
        self.assertEqual(self.upload(self.student, hall["id"]).status_code, 403)
        hall = self.open_hall()
        with mock.patch.object(service, "MAX_PENDING_PER_USER", 1):
            self.assertEqual(self.upload(self.student, hall["id"]).status_code, 200)
            self.assertEqual(self.upload(self.student, hall["id"]).status_code, 400)
        with mock.patch("apps.accounts.views.science_room_exhibition.UPLOADS_PER_MINUTE", 0):
            self.assertEqual(self.upload(self.teacher, hall["id"]).status_code, 429)

    def test_big_plain_pictures_are_refused_and_encoding_is_queued(self):
        """4 KB-lıq PNG yüzlərlə MB yaddaş tuta bilər: hədd kiçikdir və şəkillər bir-bir açılır."""
        hall = self.hall()
        with mock.patch.object(images, "MAX_PIXELS_PLAIN", 100_000):
            self.assertEqual(self.upload(self.teacher, hall["id"]).status_code, 400)
            jpeg = picture("is.jpg", fmt="JPEG")
            self.assertEqual(self.upload(self.teacher, hall["id"], jpeg).status_code, 200)
        with mock.patch.object(images, "BUSY_WAIT", 0.01), images._one_at_a_time:
            self.assertEqual(self.upload(self.teacher, hall["id"]).status_code, 429)
        self.assertEqual(self.upload(self.teacher, hall["id"]).status_code, 200)
        with mock.patch.object(images, "encode") as encode, mock.patch.object(service, "MAX_WORKS", 2):
            self.assertEqual(self.upload(self.teacher, hall["id"]).status_code, 400)
            encode.assert_not_called()

    def test_waiting_works_do_not_block_the_curator_and_notice_is_hourly(self):
        hall = self.open_hall()
        with mock.patch.object(service, "MAX_WORKS", 1), mock.patch.object(service, "_notify") as notify:
            work = self.upload(self.student, hall["id"]).json()["work"]
            told = notify.call_count
            self.assertGreaterEqual(told, 1)
            self.assertEqual(self.call(self.student, "work_delete", work["id"], data={}).status_code, 200)
            work = self.upload(self.student, hall["id"]).json()["work"]
            self.assertEqual(notify.call_count, told)
            # Müəllimin yolunu tələbənin gözləyən əsəri bağlamır, öz gözləyəni isə sayılır.
            own = self.upload(self.teacher, hall["id"])
            self.assertEqual(own.json()["work"]["status"], "pending")
            self.assertEqual(self.upload(self.teacher, hall["id"]).status_code, 400)
            # Divar dolandan sonra təsdiq nə bir-bir, nə də zalla birlikdə həddi aşır.
            self.assertEqual(self.upload(self.head, hall["id"]).status_code, 200)
            both = {"works": [work["id"], own.json()["work"]["id"]]}
            self.assertEqual(self.call(self.head, "exhibition_approve", hall["id"], data=both).status_code, 400)
            review = self.call(self.head, "work_review", work["id"], data={"status": "approved"})
            self.assertEqual(review.status_code, 400)

    def test_late_student_edit_does_not_undo_the_decision(self):
        hall = self.open_hall()
        work = self.upload(self.student, hall["id"]).json()["work"]
        real = service.get_work

        def approved_meanwhile(viewer, pk, *args, **kwargs):
            found = real(viewer, pk, *args, **kwargs)
            ExhibitionWork.objects.filter(pk=pk).update(status="approved")
            return found

        with mock.patch.object(service, "get_work", approved_meanwhile):
            res = self.call(self.student, "work", work["id"], data={"title": "Başqa ad"})
        self.assertEqual(res.status_code, 403)
        with bypass_rls():
            self.assertEqual(ExhibitionWork.objects.get(pk=work["id"]).status, "approved")

    def test_order_on_the_wall(self):
        hall = self.hall()
        ids = [self.upload(self.teacher, hall["id"], title=t).json()["work"]["id"] for t in "ABC"]
        self.assertEqual(self.call(self.teacher, "work_move", ids[2], data={"step": -1}).status_code, 200)
        self.assertEqual([w["title"] for w in self.works(self.teacher, hall["id"])], ["A", "C", "B"])
        self.assertEqual(self.call(self.student, "work_move", ids[0], data={"step": 1}).status_code, 404)

    # ── sərhədlər ──
    def test_other_tenant_sees_nothing(self):
        hall = self.hall()
        work_id = self.upload(self.teacher, hall["id"]).json()["work"]["id"]
        other = build_world("exhb")
        for user in (other["t1"], other["owner"]):
            self.assertEqual(self.call(user, "exhibitions").json()["halls"], [])
            self.assertEqual(self.call(user, "exhibition", hall["id"]).status_code, 404)
            self.assertEqual(self.call(user, "work_image", work_id).status_code, 404)

    def test_closed_section_and_view_as_never_write(self):
        self.allowed.return_value = False
        self.assertEqual(self.call(self.student, "exhibitions").status_code, 403)
        viewer = service.Viewer(self.teacher, self.org, mock.Mock(is_view_as=True))
        self.assertFalse(viewer.holds_key)
        with self.assertRaises(service.Refused):
            service.create_hall(viewer, {"title": "X"})

    def test_rls_policies_exist(self):
        from django.db import connection

        with connection.cursor() as cursor:
            cursor.execute(
                "SELECT tablename FROM pg_policies WHERE policyname = 'rls_tenant_isolation' AND tablename LIKE %s",
                ["labs_%"],
            )
            tables = {row[0] for row in cursor.fetchall()}
        self.assertLessEqual({m._meta.db_table for m in (Exhibition, ExhibitionWork, LabMaterial)}, tables)
