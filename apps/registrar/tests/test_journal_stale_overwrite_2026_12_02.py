"""Sahib 2026-12-02: «qiymət yazmışam itib», «q/b yazmışam i/e olub».

Prod izi (235 İ-1 az, 01.12): müəllim 7 bal yazdı, 4 dəqiqə sonra köhnə vərəq / ikinci cihaz / brauzer qaralaması
həmin xanaları balsız göndərdi və server üzərinə yazdı. İndi:

* xananın gizli ``orig__`` sahəsi (vərəqin gördüyü dəyər) bazadakı ilə üst-üstə düşmürsə xana YAZILMIR,
  cavabda ``conflict_cells`` qayıdır («Yadda saxla»da xəbərdarlıq);
* ``orig__`` göndərilməyibsə (köhnə klient) mövcud bal qorunur;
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

    def test_without_orig_only_fills_empty_cell(self):
        client = self._client()
        att, score, _orig = self._keys()
        self._post(client, **{att: "present", score: "8"})
        for status, value in (("present", ""), ("present", "4"), ("absent", "")):
            body = self._post(client, **{att: status, score: value}).json()
            self.assertEqual((body["conflict"], self._mark().score), (1, 8))
        key = f"{self.lesson.id}__{self.enrollment.id}"
        self._post(client, **{f"cell__{key}": "1", score: ""})
        self.assertEqual(self._mark().score, 8)

    def test_lost_reply_never_authorizes_an_older_or_undated_replacement(self):
        client = self._client()
        att, score, orig = self._keys()
        key = f"{self.lesson.id}__{self.enrollment.id}"
        self._post(client, **{att: "present", score: "7", orig: ""})
        for status, value in (("present", ""), ("present", "6"), ("absent", "")):
            for timing in ({}, {f"age__{key}": "60"}):
                data = {att: status, score: value, orig: "present|5", f"origsent__{key}": "present|6;present|7"}
                body = self._post(client, **data, **timing).json()
                self.assertEqual((body["written"], body["conflict"], self._mark().score), (0, 1, 7))

    def test_late_same_value_retry_is_idempotent(self):
        client = self._client()
        att, score, orig = self._keys()
        key = f"{self.lesson.id}__{self.enrollment.id}"
        data = {att: "present", score: "0", orig: ""}
        self._post(client, **data)
        at = self._mark().updated_at
        body = self._post(client, **data, **{f"origsent__{key}": "present|0", f"age__{key}": "60"}).json()
        self.assertEqual((body["written"], body["conflict"], self._mark().updated_at), (0, 0, at))

    def test_attendance_requires_a_current_version_in_both_directions(self):
        client = self._client()
        att, score, orig = self._keys()
        self._post(client, **{att: "absent", score: "", orig: ""})
        for current, other in (("absent", "present"), ("present", "absent")):
            body = self._post(client, **{att: other, score: ""}).json()
            self.assertEqual((body["conflict"], self._mark().status), (1, current))
            body = self._post(client, **{att: other, score: "", orig: current + "|"}).json()
            self.assertEqual((body["written"], self._mark().status), (1, other))

    def test_missing_score_field_keeps_score(self):
        client = self._client()
        att, score, _orig = self._keys()
        self._post(client, **{att: "present", score: "6"})
        self._post(client, **{att: "present"})  # bal sahəsi heç göndərilməyib (mühazirə kimi açılmış vərəq)
        self.assertEqual(self._mark().score, Decimal("6"))

    def test_missing_score_in_versioned_post_does_not_report_a_phantom_clear(self):
        client = self._client()
        att, score, orig = self._keys()
        self._post(client, **{att: "present", score: "8", orig: ""})
        body = self._post(client, **{att: "present", orig: "present|8"}).json()
        self.assertEqual((body["unwritten_cells"], self._mark().score), ([], 8))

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
