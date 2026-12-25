"""«İmtahan balının daxil edilməsi» — YAZI ARDICILLIĞI auditi (2026-12-25): gec / köhnə göndəriş təzə balı üstələmir.

1. Köhnə səhifə yoxlaması (``exam_score_stale``) bazanı sətir kilidindən ƏVVƏL oxuyurdu. O oxu ilə kilid arasında
   açılış kilidini götürməyən yazıcı (onlayn imtahanın körpüsü — ``finals.set_exam_score``) balı dəyişsə, forma təzə
   balı «köhnə bal» sayıb üstündən yazırdı. İndi yoxlama KİLİD ALTINDA təkrarlanır: sətir rədd olunur («səhifəni
   yeniləyin»), bazadakı bal qalır; göndərilən bal artıq bazadadırsa — sakit keçir (təkrar yazı yoxdur).
2. Server qaralaması cihaz yuvalarını YUVANIN vaxtına görə birləşdirirdi: A cihazı X-i əvvəl, B cihazı sonra yazıb,
   A sonradan BAŞQA tələbəyə bal yazanda A-nın köhnə X-i qalib gəlirdi. İndi hər sətrin öz «son dəyişmə» vaxtı var.
"""

from __future__ import annotations

import json
from decimal import Decimal
from unittest import mock

from django.core.cache import cache
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar import exam_score_appeal, finals
from apps.registrar.models import ExamScoreEntry, FinalGrade
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

_LOCMEM = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA, CACHES=_LOCMEM)
class WriteOrderTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("wro")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
        cls.x, cls.y = cls.enrollments

    def setUp(self):
        cache.clear()
        self.client = Client(REMOTE_ADDR="10.0.2.50")
        self.client.force_login(self.staff)
        session = self.client.session
        session["active_organization"] = self.org.slug
        session.save()

    def post(self, cells):
        payload = {
            "action": "save_scores",
            "offering_id": str(self.offering.pk),
            "assessment": "final",
            "question_maxes": "10,10,10,10,10",
            "checked_on": timezone.localdate().isoformat(),
        }
        for enrollment, (value, orig) in cells.items():
            payload[f"score__{enrollment.pk}"] = value
            payload[f"orig__score__{enrollment.pk}"] = orig
        return self.client.post(reverse("accounts:exam_score_entry"), payload, follow=True)

    def exam(self, enrollment):
        with bypass_rls():
            return FinalGrade.objects.get(enrollment=enrollment).exam_score

    def entries(self, enrollment):
        with bypass_rls():
            return ExamScoreEntry.objects.filter(enrollment=enrollment).count()

    def racing(self, score):
        """Köhnə səhifə yoxlaması keçəndən SONRA, sətir kilidindən ƏVVƏL başqa yazıcı X-in balını dəyişir."""
        original = exam_score_appeal._stale_filter

        def filter_then_other_writer(rows, **kwargs):
            result = original(rows, **kwargs)
            finals.set_exam_score(
                enrollment=self.x, score=score, by_user=None, source_note="imtahan mərkəzi · avtomatik"
            )
            return result

        return mock.patch.object(exam_score_appeal, "_stale_filter", filter_then_other_writer)

    # ── 1. kilid altında təkrar yoxlama ─────────────────────────────────────
    def test_write_landing_between_stale_check_and_row_lock_is_not_overwritten(self):
        self.post({self.x: ("35", ""), self.y: ("20", "")})
        before = self.entries(self.x)
        with self.racing(38):
            response = self.post({self.x: ("36", "35"), self.y: ("22", "20")})
        self.assertEqual(self.exam(self.x), Decimal("38"))  # aradakı yazı itmir
        self.assertEqual(self.entries(self.x), before)
        self.assertContains(response, "səhifəni yeniləyin")  # sətir adı ilə rədd — «yazıldı» deyilmir
        self.assertEqual(self.exam(self.y), Decimal("22"))  # qalan sətir yazılır

    def test_same_value_already_stored_by_the_other_writer_is_a_quiet_skip(self):
        self.post({self.x: ("35", "")})
        before = self.entries(self.x)
        with self.racing(36):
            response = self.post({self.x: ("36", "35")})
        self.assertEqual(self.exam(self.x), Decimal("36"))
        self.assertEqual(self.entries(self.x), before)  # təkrar sətir / audit yoxdur
        self.assertNotContains(response, "səhifəni yeniləyin")

    def test_first_entry_does_not_replace_a_score_written_meanwhile(self):
        with self.racing(41):
            response = self.post({self.x: ("12", "")})
        self.assertEqual(self.exam(self.x), Decimal("41"))
        self.assertContains(response, "səhifəni yeniləyin")

    def test_zero_is_a_score_and_empty_is_untouched(self):
        self.post({self.x: ("0", ""), self.y: ("", "")})
        self.assertEqual(self.exam(self.x), Decimal("0"))
        with bypass_rls():
            self.assertFalse(FinalGrade.objects.filter(enrollment=self.y, exam_score__isnull=False).exists())
        # 0 yazılmış xananın köhnə səhifədən (orig boş) yenidən göndərilməsi — 0 «boş» sayılıb üstələnmir.
        response = self.post({self.x: ("7", "")})
        self.assertEqual(self.exam(self.x), Decimal("0"))
        self.assertContains(response, "səhifəni yeniləyin")

    # ── 2. qaralama: sətrin öz vaxtı ───────────────────────────────────────
    def draft_post(self, device, values):
        url = reverse("accounts:exam_score_draft") + f"?device={device}"
        body = {"offering": str(self.offering.pk), "assessment": "final", "payload": {"values": values}}
        return self.client.post(url, json.dumps(body), content_type="application/json")

    def draft(self):
        query = {"offering": str(self.offering.pk), "assessment": "final"}
        return self.client.get(reverse("accounts:exam_score_draft"), query).json()["draft"]["values"]

    def test_draft_merge_keeps_the_row_typed_last_not_the_device_saved_last(self):
        x, y = str(self.x.pk), str(self.y.pk)
        self.assertEqual(self.draft_post("deva", {x: {"score": "55"}}).status_code, 200)
        self.assertEqual(self.draft_post("devb", {x: {"score": "60"}}).status_code, 200)  # X-i SON yazan B-dir
        # A sonradan BAŞQA tələbəyə bal yazır — qaralaması köhnə X = 55-i də daşıyır.
        self.assertEqual(self.draft_post("deva", {x: {"score": "55"}, y: {"score": "70"}}).status_code, 200)
        merged = self.draft()
        self.assertEqual(merged[x]["score"], "60")
        self.assertEqual(merged[y]["score"], "70")
        # A X-i həqiqətən yenidən dəyişəndə — onunku ən sondur.
        self.draft_post("deva", {x: {"score": "58"}, y: {"score": "70"}})
        self.assertEqual(self.draft()[x]["score"], "58")
