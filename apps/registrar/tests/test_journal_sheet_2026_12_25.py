"""Jurnal bir yerdən yazılır (sahib 2026-12-25): eyni müəllimin KÖHNƏ səhifəsi yaza bilmir.

«Vərəq» — səhifənin server render anı (``sheet_ms``). Başqa vərəq bu səhifə açılandan SONRA yazıbsa göndəriş 409
``moved`` ilə rədd olunur: heç nə yazılmır və «Yazılmamış qeydlər»ə sətir düşmür (dəyərlər brauzer seyfindədir).
"""

from __future__ import annotations

import datetime
from types import SimpleNamespace
from unittest import mock

from django.contrib.messages import get_messages
from django.contrib.messages.storage.fallback import FallbackStorage
from django.core.cache import cache
from django.test import Client, RequestFactory, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.registrar import gradebook, journal_extras, journal_sheet
from apps.registrar.models import ComponentScore, JournalUnwrittenCell, KollokviumWindow, LessonKind, LessonMark
from apps.registrar.tests.test_journal_rules import _setup_offering
from core.rls import bypass_rls

T = 1_800_000_000_000  # server saatı (ms) — testdə əl ilə idarə olunur
LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "jd-sheet-tests"}}


def at(ms):
    """Serverin «indi»si — ``journal_sheet.claim`` yazı anını buradan götürür."""
    return mock.patch.object(journal_sheet, "time", SimpleNamespace(time=lambda: ms / 1000))


@override_settings(CACHES=LOCMEM, JOURNAL_TEACHER_FULL_EDIT=True)
class JournalSheetTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            _setup_offering(cls, "sheet")
            cls.lesson = gradebook.create_lesson(
                offering=cls.offering,
                date=timezone.localdate(),
                kind=LessonKind.SEMINAR,
                start_time="08:30",
                end_time="10:00",
                topic="Mövzu",
                created_by=cls.teacher,
                allow_past=True,
            )
            KollokviumWindow.objects.create(
                organization=cls.org,
                period=cls.period,
                k_index=0,
                opens_on=timezone.localdate() - datetime.timedelta(days=1),
                closes_on=timezone.localdate() + datetime.timedelta(days=5),
                is_active=True,
            )
            cls.midterm = journal_extras.ensure_kollokviums(cls.offering)[0]

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def _client(self, user):
        client = Client(raise_request_exception=False)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _mark(self, score, seen, *, sheet=None, now=T, user=None, autosave=True):
        key = f"{self.lesson.pk}__{self.enrollment.pk}"
        user = user or self.teacher
        data = {"action": "save_marks", f"att__{key}": "present", f"score__{key}": score, f"orig__{key}": seen}
        if autosave:
            data |= {"autosave": "1", "page_user": str(user.pk)}
        if sheet is not None:
            data["sheet_ms"] = str(sheet)
        with at(now):
            return self._client(user).post(reverse("registrar:journal_detail", args=[self.offering.pk]), data)

    def _midterm(self, score, *, sheet, now):
        key = f"{self.midterm.id}__{self.enrollment.id}"
        data = {f"kscore__{key}": score, f"korig__{key}": "", "autosave": "1", "sheet_ms": str(sheet)}
        with at(now):
            return self._client(self.teacher).post(
                reverse("registrar:journal_kollokvium_save", args=[self.offering.id]), data
            )

    def _score(self):
        with bypass_rls():
            row = LessonMark.objects.filter(lesson=self.lesson, enrollment=self.enrollment).first()
        return None if row is None else int(row.score)

    def _unwritten(self):
        with bypass_rls():
            return JournalUnwrittenCell.objects.filter(offering=self.offering).count()

    def assertMoved(self, response):
        self.assertEqual(response.status_code, 409)
        body = response.json()
        self.assertEqual((body["ok"], body["code"]), (False, "moved"))
        self.assertIn("başqa yerdə", body["message"])
        self.assertNotIn("safe", body)  # seyf qeydi silmir — yeniləndikdən sonra özü göndərir

    def test_post_without_sheet_is_written_and_claims_nothing(self):
        self.assertEqual(self._mark("8", "", sheet=T, now=T + 10).status_code, 200)
        # Köhnə açıq səhifə (sahə yoxdur) və pozuq dəyər — əvvəlki kimi yazılır, növbəni də götürmür.
        self.assertEqual(self._mark("9", "present|8", now=T + 20).status_code, 200)
        self.assertEqual(self._mark("7", "present|9", sheet="abc", now=T + 30).status_code, 200)
        self.assertEqual(self._score(), 7)
        self.assertEqual(self._mark("6", "present|7", sheet=T, now=T + 40).status_code, 200)

    def test_same_sheet_keeps_writing(self):
        for step, (score, seen) in enumerate([("8", ""), ("9", "present|8"), ("7", "present|9")]):
            self.assertEqual(self._mark(score, seen, sheet=T, now=T + 10 * (step + 1)).status_code, 200)
        self.assertEqual(self._score(), 7)

    def test_newer_page_takes_over_and_old_page_is_refused(self):
        self.assertEqual(self._mark("8", "", sheet=T, now=T + 10).status_code, 200)  # A yazır
        # B səhifəsi A-nın son yazısından SONRA açılıb — hamısını görüb, yazır.
        self.assertEqual(self._mark("9", "present|8", sheet=T + 20, now=T + 30).status_code, 200)
        self.assertEqual(self._score(), 9)
        # A-nın növbəti yazısı: B ondan sonra yazıb — A köhnədir.
        self.assertMoved(self._mark("7", "present|9", sheet=T, now=T + 40))
        self.assertEqual(self._score(), 9)
        self.assertEqual(self._unwritten(), 0)
        # B yazmağa davam edir; A yeniləndikdən (yeni vərəq) sonra yenə yazır.
        self.assertEqual(self._mark("6", "present|9", sheet=T + 20, now=T + 50).status_code, 200)
        self.assertEqual(self._mark("5", "present|6", sheet=T + 60, now=T + 70).status_code, 200)
        self.assertEqual(self._score(), 5)

    def test_page_rendered_before_other_pages_write_is_refused(self):
        self.assertEqual(self._mark("8", "", sheet=T, now=T + 10).status_code, 200)  # A yazır
        # B səhifəsi A-nın yazısından ƏVVƏL açılıb (T+5 < T+10) — o yazını görməyib.
        self.assertMoved(self._mark("9", "present|8", sheet=T + 5, now=T + 20))
        self.assertEqual(self._score(), 8)
        self.assertEqual(self._unwritten(), 0)
        self.assertEqual(self._mark("7", "present|8", sheet=T, now=T + 30).status_code, 200)  # A dayanmır

    def test_refused_form_post_warns_and_returns_to_the_journal(self):
        self._mark("8", "", sheet=T, now=T + 10)
        response = self._mark("9", "present|8", sheet=T + 5, now=T + 20, autosave=False)
        self.assertEqual(response.status_code, 302)
        self.assertEqual(response["Location"], reverse("registrar:journal_detail", args=[self.offering.pk]))
        self.assertIn("başqa yerdə", " ".join(str(m) for m in get_messages(response.wsgi_request)))
        self.assertEqual(self._score(), 8)
        self.assertEqual(self._unwritten(), 0)

    def test_users_do_not_stop_each_other(self):
        first = self._mark("8", "", sheet=T + 5, now=T + 10, user=self.owner)
        self.assertEqual((first.status_code, self._score()), (200, 8), first.content)
        # Müəllimin səhifəsi sahibin yazısından əvvəl açılıb — qayda istifadəçi üzrədir: «moved» deyilmir (xananı
        # burada başqa qayda — rəsmi düzəliş kilidi — saxlayır) və növbə müəllimin öz vərəqinə keçir.
        second = self._mark("9", "present|8", sheet=T, now=T + 20)
        self.assertEqual(second.json()["code"], "mark_locked", second.content)
        self.assertMoved(self._mark("9", "present|8", sheet=T + 15, now=T + 30))  # müəllimin öz köhnə səhifəsi
        third = self._mark("7", "present|8", sheet=T + 5, now=T + 40, user=self.owner)  # sahibin vərəqi dayanmır
        self.assertEqual((third.status_code, self._score()), (200, 7), third.content)

    def test_kollokvium_save_is_gated(self):
        self.assertEqual(self._midterm("10", sheet=T, now=T + 10).status_code, 200)
        with bypass_rls():
            ComponentScore.objects.filter(component=self.midterm).delete()
        self.assertMoved(self._midterm("5", sheet=T + 5, now=T + 20))
        with bypass_rls():
            self.assertFalse(ComponentScore.objects.filter(component=self.midterm).exists())
        self.assertEqual(self._unwritten(), 0)

    def test_grid_and_kollokvium_share_the_page_sheet(self):
        self.assertEqual(self._midterm("10", sheet=T, now=T + 10).status_code, 200)
        self.assertMoved(self._mark("8", "", sheet=T + 5, now=T + 20))
        self.assertEqual(self._mark("8", "", sheet=T, now=T + 30).status_code, 200)

    def test_pages_render_the_sheet_field(self):
        html = self._client(self.teacher).get(reverse("registrar:journal_detail", args=[self.offering.pk]))
        seen = html.wsgi_request.jd_seen_ms
        self.assertContains(html, f'name="sheet_ms" value="{seen}" data-jd-autosave-extra')
        self.assertContains(html, "data-jd-sheet-moved")


@override_settings(CACHES=LOCMEM)
class JournalSheetRuleTests(TestCase):
    """Qaydanın özü (görünüşsüz): view-as, birgə jurnalın açarı, keş xətası."""

    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def _request(self, user_pk, sheet, *, real=None, autosave=True):
        data = {"sheet_ms": str(sheet)} | ({"autosave": "1"} if autosave else {})
        request = RequestFactory().post("/x/", data)
        request.user = SimpleNamespace(pk=user_pk)
        if real is not None:
            request.is_view_as, request.real_user = True, SimpleNamespace(pk=real)
        request.session = {}
        request._messages = FallbackStorage(request)
        return request

    def _gate(self, request, target, now, **extra):
        with at(now):
            return journal_sheet.gate(request, target, **extra)

    def test_view_as_uses_the_real_user(self):
        offering = SimpleNamespace(pk="o1")
        self.assertIsNone(self._gate(self._request(1, T, real=9), offering, T + 10))  # RİM müəllimin adına yazır
        self.assertIsNone(self._gate(self._request(1, T + 5), offering, T + 20))  # müəllimin öz səhifəsi dayanmır
        self.assertIsNotNone(self._gate(self._request(2, T + 5, real=9), offering, T + 30))  # RİM-in köhnə səhifəsi

    def test_joint_key_and_redirect_back(self):
        self.assertIsNone(self._gate(self._request(1, T), "joint:row:lecture", T + 10))
        self.assertIsNone(self._gate(self._request(1, T + 5), "joint:row:seminar", T + 20))  # başqa birgə jurnal
        denied = self._gate(self._request(1, T + 5, autosave=False), "joint:row:lecture", T + 30, back="/joint/")
        self.assertEqual((denied.status_code, denied["Location"]), (302, "/joint/"))

    def test_cache_failure_never_blocks(self):
        self._gate(self._request(1, T), "o1", T + 10)
        with mock.patch.object(journal_sheet.cache, "get", side_effect=RuntimeError("down")):
            with self.assertLogs("apps.registrar.journal_sheet", level="WARNING"):
                self.assertIsNone(journal_sheet.stale(self._request(1, T + 5), "o1"))
        with mock.patch.object(journal_sheet.cache, "set", side_effect=RuntimeError("down")):
            with self.assertLogs("apps.registrar.journal_sheet", level="WARNING"):
                journal_sheet.claim(self._request(1, T + 50), "o1")

    def test_sheet_field_must_be_plain_digits(self):
        for raw in ("", "123", "1" * 15, "18000000000०0", "-1800000000000", " 1800000000000"):
            self.assertIsNone(journal_sheet.sheet_of(RequestFactory().post("/x/", {"sheet_ms": raw})), raw)
        self.assertEqual(journal_sheet.sheet_of(RequestFactory().post("/x/", {"sheet_ms": str(T)})), T)
