"""Sahib 2026-12-08: «elektron jurnalla bağlı ssenarilər — q/b dəyişmə, bal dəyişmə, internet olmasa yazılsa nə olacaq».

Server tərəfinin ssenari matrisi (klient tərəfi: ``tests/js/journal_grid_autosave.test.js``):

* q/b ↔ i/e ↔ bal keçidləri bir xanada ardıcıl — hər addım yazılır, toqquşma / «yazılmadı» xəbərdarlığı yoxdur;
* i/e + bal → q/b: bal silinir (q/b-li tələbənin balı qalmır);
* cavabı itən sorğunun təkrarı (internet kəsildi, sorğu çatmışdı) — ikinci dəfə eyni dəyər: yalançı «toqquşma» və ya
  «N xana yazılmadı» yoxdur;
* cavabı itən sorğudan SONRA edilən düzəliş (``origsent__`` — bu vərəqin özünün təsdiqlənməmiş göndərişi) yazılır;
  ``origsent__`` başqa cihazın daha yeni dəyərini silməyə imkan vermir;
* ``sendBeacon`` (səhifə bağlananda, başlıqsız) — JSON cavab, xana yazılır;
* köhnə vərəq / ikinci cihaz daha yeni dəyəri silmir.
"""

from __future__ import annotations

from decimal import Decimal

from django.test import Client, TestCase
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook
from apps.registrar.models import AttendanceStatus, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls


class JournalScenarioTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "jsc")
            cls.lesson = gradebook.create_lesson(
                allow_past=True, offering=cls.offering, date=timezone.localdate(), kind=LessonKind.SEMINAR
            )

    def _client(self, **extra):
        client = Client(**extra)
        client.force_login(self.teacher)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _cell(self):
        return f"{self.lesson.id}__{self.enrollment.id}"

    def _post(self, client, att, score, orig, sent=None, ajax=True):
        cell = self._cell()
        data = {
            "action": "save_marks",
            "autosave": "1",
            f"att__{cell}": att,
            f"score__{cell}": score,
            f"orig__{cell}": orig,
        }
        if sent is not None:
            data[f"origsent__{cell}"] = sent
            data[f"age__{cell}"] = "0"
        headers = {"HTTP_X_REQUESTED_WITH": "XMLHttpRequest"} if ajax else {}
        resp = client.post(reverse("registrar:journal_detail", args=[self.offering.id]), data, **headers)
        self.assertEqual(resp.status_code, 200, resp.content[:300])
        return resp.json()

    def _mark(self):
        with bypass_rls():
            return LessonMark.objects.filter(lesson=self.lesson, enrollment=self.enrollment).first()

    def _assert_clean(self, body, written=1):
        self.assertEqual(
            (body["written"], body["conflict"], body["skipped"], body["rejected"], body["locked"]),
            (written, 0, 0, 0, 0),
            body,
        )

    def test_qb_ie_score_transitions_in_one_cell(self):
        client = self._client()
        # boş → q/b
        self._assert_clean(self._post(client, "absent", "", ""))
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.ABSENT, None))
        # q/b → i/e + 8
        self._assert_clean(self._post(client, "present", "8", "absent|"))
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.PRESENT, Decimal("8")))
        # 8 → 9
        self._assert_clean(self._post(client, "present", "9", "present|8"))
        self.assertEqual(self._mark().score, Decimal("9"))
        # 9 → q/b: bal silinir
        self._assert_clean(self._post(client, "absent", "", "present|9"))
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.ABSENT, None))
        # q/b → i/e (balsız)
        self._assert_clean(self._post(client, "present", "", "absent|"))
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.PRESENT, None))

    def test_resent_request_after_lost_reply_is_not_reported_as_a_problem(self):
        client = self._client()
        self._assert_clean(self._post(client, "present", "7", ""))
        # internet kəsildi, cavab gəlmədi — klient EYNİ gövdəni təkrar göndərir
        body = self._post(client, "present", "7", "")
        self._assert_clean(body, written=0)
        self.assertEqual(self._mark().score, Decimal("7"))

    def test_correction_after_lost_reply_is_written(self):
        client = self._client()
        self._post(client, "present", "7", "")  # çatdı, amma cavab itdi
        # müəllim oflayn ikən 7 → 8 düzəltdi; «gördüyüm dəyər» hələ köhnədir (""), göndərilmiş-amma-təsdiqlənməmiş = 7
        body = self._post(client, "present", "8", "", sent="present|7")
        self._assert_clean(body)
        self.assertEqual(self._mark().score, Decimal("8"))

    def test_correction_after_lost_reply_without_origsent_is_still_a_conflict(self):
        """Köhnə klient (``origsent__`` yoxdur) — davranış dəyişmir."""
        client = self._client()
        self._post(client, "present", "7", "")
        body = self._post(client, "present", "8", "")
        self.assertEqual((body["written"], body["conflict"]), (0, 1))
        self.assertEqual(self._mark().score, Decimal("7"))

    def test_several_lost_replies_all_count_as_own_writes(self):
        client = self._client()
        self._post(client, "present", "7", "")  # çatdı, cavab itdi
        body = self._post(client, "absent", "", "", sent="present|6;present|7")
        self._assert_clean(body)
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.ABSENT, None))

    def test_origsent_cannot_overwrite_a_newer_value_from_another_device(self):
        laptop, phone = self._client(), self._client()
        self._post(laptop, "present", "7", "")  # cavab itdi
        self._assert_clean(self._post(phone, "present", "5", "present|7"))  # telefonda 5 yazıldı
        body = self._post(laptop, "present", "8", "", sent="present|7")
        self.assertEqual((body["written"], body["conflict"]), (0, 1))
        self.assertEqual(self._mark().score, Decimal("5"))

    def test_page_close_beacon_without_ajax_header_saves(self):
        body = self._post(self._client(), "absent", "", "", ajax=False)
        self._assert_clean(body)
        self.assertEqual(self._mark().status, AttendanceStatus.ABSENT)

    def test_stale_second_device_cannot_wipe_score(self):
        laptop, phone = self._client(), self._client()
        self._assert_clean(self._post(laptop, "present", "9", ""))
        body = self._post(phone, "absent", "", "")  # telefon səhifəni əvvəl açmışdı — boş görürdü
        self.assertEqual((body["written"], body["conflict"]), (0, 1))
        self.assertEqual((self._mark().status, self._mark().score), (AttendanceStatus.PRESENT, Decimal("9")))
