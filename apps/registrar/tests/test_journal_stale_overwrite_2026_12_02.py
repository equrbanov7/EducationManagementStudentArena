"""Sahib 2026-12-02: «qiymət yazmışam itib», «q/b yazmışam i/e olub».

Prod izi (235 İ-1 az, 01.12): müəllim 7 bal yazdı, 4 dəqiqə sonra köhnə vərəq / ikinci cihaz / brauzer qaralaması
həmin xanaları balsız göndərdi və server üzərinə yazdı. İndi:

* xananın gizli ``orig__`` sahəsi (vərəqin gördüyü dəyər) bazadakı ilə üst-üstə düşmürsə xana YAZILMIR,
  cavabda ``conflict_cells`` qayıdır («Yadda saxla»da xəbərdarlıq);
* ``orig__`` göndərilməyibsə (köhnə klient) davranış dəyişmir;
* bal sahəsi ümumiyyətlə göndərilməyibsə mövcud bal SAXLANIR (boş sahə isə açıq «sil»);
* jurnal şablonu hər yazıla bilən xanaya ``orig__`` sahəsi qoyur.
"""

from __future__ import annotations

from decimal import Decimal

from django.contrib.messages import get_messages
from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook, journal_mark_version
from apps.registrar.models import AttendanceStatus, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls


class StaleOverwriteTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jso")
            cls.lesson = gradebook.create_lesson(
                allow_past=True, offering=cls.offering, date=timezone.localdate(), kind=LessonKind.SEMINAR
            )

    def _client(self):
        client = Client()
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _url(self):
        return reverse("registrar:journal_detail", args=[self.offering.id])

    def _keys(self):
        suffix = f"{self.lesson.id}__{self.enrollment.id}"
        return f"att__{suffix}", f"score__{suffix}", f"orig__{suffix}"

    def _post(self, client, autosave=True, **cells):
        data = {"action": "save_marks"}
        if autosave:
            data["autosave"] = "1"
        data.update(cells)
        return client.post(self._url(), data)

    def _mark(self):
        with bypass_rls():
            return LessonMark.objects.get(lesson=self.lesson, enrollment=self.enrollment)

    def test_stale_page_cannot_wipe_newer_score(self):
        client = self._client()
        att, score, orig = self._keys()
        # vərəq 1: i/e yazır (vərəq boş görürdü)
        self.assertEqual(self._post(client, **{att: "present", score: "", orig: ""}).json()["written"], 1)
        # vərəq 1 (təzə): bal 7 yazır — gördüyü «present|»
        body = self._post(client, **{att: "present", score: "7", orig: "present|"}).json()
        self.assertEqual((body["written"], body["conflict"]), (1, 0))
        self.assertEqual(self._mark().score, Decimal("7"))
        # vərəq 2 (KÖHNƏ, i/e balsız görür): eyni xananı balsız göndərir → yazılmır
        body = self._post(client, **{att: "present", score: "", orig: "present|"}).json()
        self.assertEqual(body["written"], 0)
        self.assertEqual(body["conflict"], 1)
        self.assertEqual(body["conflict_cells"], [f"{self.lesson.id}__{self.enrollment.id}"])
        self.assertEqual(self._mark().score, Decimal("7"))

    def test_stale_page_cannot_turn_absent_into_present(self):
        client = self._client()
        att, score, orig = self._keys()
        self._post(client, **{att: "present", score: "", orig: ""})
        self._post(client, **{att: "absent", score: "", orig: "present|"})
        self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)
        body = self._post(client, **{att: "present", score: "", orig: "present|"}).json()
        self.assertEqual(body["conflict"], 1)
        self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)

    def test_full_save_reports_conflict_message(self):
        client = self._client()
        att, score, orig = self._keys()
        self._post(client, **{att: "present", score: "9", orig: ""})
        resp = self._post(client, autosave=False, **{att: "present", score: "", orig: ""})
        self.assertEqual(resp.status_code, 302)
        texts = [str(m) for m in get_messages(resp.wsgi_request)]
        self.assertTrue(any("başqa vərəqdə" in t for t in texts), texts)
        self.assertEqual(self._mark().score, Decimal("9"))

    def test_without_orig_behaviour_unchanged(self):
        client = self._client()
        att, score, _orig = self._keys()
        self._post(client, **{att: "present", score: "8"})
        self._post(client, **{att: "present", score: ""})  # açıq boş bal — köhnə qayda: silinir
        self.assertIsNone(self._mark().score)

    def test_missing_score_field_keeps_score(self):
        client = self._client()
        att, score, _orig = self._keys()
        self._post(client, **{att: "present", score: "6"})
        self._post(client, **{att: "present"})  # bal sahəsi heç göndərilməyib (mühazirə kimi açılmış vərəq)
        self.assertEqual(self._mark().score, Decimal("6"))

    def test_matches_helper(self):
        self.assertTrue(journal_mark_version.matches(None, ""))
        self.assertFalse(journal_mark_version.matches(None, "present|"))
        mark = LessonMark(status=AttendanceStatus.PRESENT, score=Decimal("7"))
        self.assertTrue(journal_mark_version.matches(mark, "present|7"))
        self.assertTrue(journal_mark_version.matches(mark, "present|7.00"))
        self.assertFalse(journal_mark_version.matches(mark, "present|"))
        self.assertFalse(journal_mark_version.matches(mark, "absent|"))
        self.assertFalse(journal_mark_version.matches(mark, ""))

    def test_grid_renders_orig_field(self):
        client = self._client()
        att, score, orig = self._keys()
        self._post(client, **{att: "present", score: "7", orig: ""})
        html = client.get(self._url()).content.decode()
        self.assertIn(f'name="{orig}"', html)
        self.assertIn('value="present|7"', html)
