"""«İmtahan balının daxil edilməsi» — KÖHNƏ SƏHİFƏ üstələməsi (server auditi, 2026-12-09).

Ssenari A: RİM düzəliş üçün səhifəni açıb (X = 35); İM işçisi öz pəncərəsində X-i 38 edir; RİM köhnə səhifədən
yalnız Y-ni düzəldir → X 38 qalır (əvvəl 35-ə «düzəliş» kimi geri yazılırdı). Köhnə səhifədən X-in özünü dəyişmək
rədd olunur («başqası dəyişib — səhifəni yeniləyin»), qalan sətirlər yazılır.
Ssenari B: apellyasiya 40 olan səhifə açıqdır, başqası onu 45 edir, köhnə səhifədən Z-yə apellyasiya yazılır → X 45
qalır. Cavabı itmiş göndərişin təkrarı (eyni orig + eyni dəyər) xəta vermir və ikinci sətir yazmır.
"""

from __future__ import annotations

from decimal import Decimal
from unittest import mock

from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar import exam_score_appeal, exam_score_stale
from apps.registrar.models import ExamScoreEntry, FinalGrade
from apps.registrar.tests.retake_fixture import pdf
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

INT = "10.0.2.50"
_DOC = "apps.registrar.exam_score_assessment.appeal_document_required"


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class StaleTabTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("stl")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            _assign_user_to_org(cls.rim, cls.org, ProfileRole.MEMBER, "ikt_rehber")
        cls.x, cls.y = cls.enrollments

    def setUp(self):
        cache.clear()

    def client_for(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def post(self, user, cells, **extra):
        """``cells`` — ``{(sahə, enrollment): (dəyər, orig)}``; orig ``None`` → sahə göndərilmir (köhnə klient)."""
        payload = {
            "action": "save_scores",
            "offering_id": str(self.offering.pk),
            "assessment": "final",
            "question_maxes": "10,10,10,10,10",
            "checked_on": timezone.localdate().isoformat(),
            **extra,
        }
        for (field, enrollment), (value, orig) in cells.items():
            payload[f"{field}__{enrollment.pk}"] = value
            if orig is not None:
                payload[f"orig__{field}__{enrollment.pk}"] = orig
            if field == "appeal" and value != orig:  # modal yalnız dəyişən xanada müəllimi yazır (2026-12-15)
                payload[f"appeal_teacher_name__{enrollment.pk}"] = "Aygün Məmmədova"
        return self.client_for(user).post(reverse("accounts:exam_score_entry"), payload, follow=True)

    def exam(self, enrollment):
        with bypass_rls():
            return FinalGrade.objects.get(enrollment=enrollment).exam_score

    def correction(self):
        return {"kind": "correction", "reason": "technical", "note": "Vərəqdə səhv", "justification_evidence": pdf()}

    # ── Ssenari A ───────────────────────────────────────────────────────────
    def test_stale_correction_tab_does_not_revert_other_rows(self):
        self.post(self.staff, {("score", self.x): ("35", ""), ("score", self.y): ("20", "")})
        self.assertEqual((self.exam(self.x), self.exam(self.y)), (Decimal("35"), Decimal("20")))
        # RİM səhifəni bu anda açıb: X = 35, Y = 20. İM işçisi öz pəncərəsində X-i 38 edir.
        self.post(self.staff, {("score", self.x): ("38", "35")})
        self.assertEqual(self.exam(self.x), Decimal("38"))
        # RİM köhnə səhifədən YALNIZ Y-ni düzəldir; forma X-in köhnə dəyərini də göndərir.
        response = self.post(
            self.rim, {("score", self.x): ("35", "35"), ("score", self.y): ("22", "20")}, **self.correction()
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.exam(self.x), Decimal("38"))  # 38 itmir
        self.assertEqual(self.exam(self.y), Decimal("22"))
        # Köhnə səhifədən X-in özünü dəyişmək — rədd, aydın mesaj; Y eyni göndərişdə yazılır.
        response = self.post(
            self.rim, {("score", self.x): ("30", "35"), ("score", self.y): ("24", "22")}, **self.correction()
        )
        self.assertContains(response, "səhifəni yeniləyin")
        self.assertEqual(self.exam(self.x), Decimal("38"))
        self.assertEqual(self.exam(self.y), Decimal("24"))

    def test_lost_response_retry_is_idempotent(self):
        self.post(self.staff, {("score", self.x): ("35", "")})
        self.post(self.staff, {("score", self.x): ("38", "35")})
        with bypass_rls():
            count = ExamScoreEntry.objects.filter(enrollment=self.x).count()
        response = self.post(self.staff, {("score", self.x): ("38", "35")})  # eyni göndəriş təkrar
        self.assertNotContains(response, "səhifəni yeniləyin")
        self.assertEqual(self.exam(self.x), Decimal("38"))
        with bypass_rls():
            self.assertEqual(ExamScoreEntry.objects.filter(enrollment=self.x).count(), count)

    def test_without_orig_behaviour_is_unchanged(self):
        self.post(self.staff, {("score", self.x): ("35", None)})
        self.post(self.staff, {("score", self.x): ("36", None)})
        self.assertEqual(self.exam(self.x), Decimal("36"))

    # ── Ssenari B ───────────────────────────────────────────────────────────
    def test_stale_appeal_tab_does_not_revert_appeal(self):
        self.post(self.staff, {("score", self.x): ("30", ""), ("score", self.y): ("20", "")})
        with mock.patch(_DOC, return_value=False):
            self.post(self.center, {("appeal", self.x): ("40", "")}, note="Apellyasiya komissiyası")
            # Səhifə bu anda açıqdır (apellyasiya X = 40); başqası onu 45 edir.
            self.post(self.rim, {("appeal", self.x): ("45", "40")}, note="Komissiyanın ikinci qərarı")
            # Köhnə səhifədən Y-yə apellyasiya — X-in köhnə 40-ı da göndərilir.
            self.post(
                self.center, {("appeal", self.x): ("40", "40"), ("appeal", self.y): ("25", "")}, note="Y apellyasiya"
            )
        with bypass_rls():
            appeals = exam_score_appeal.latest_appeals([self.x.pk, self.y.pk], "final")
        self.assertEqual(appeals[str(self.x.pk)], Decimal("45"))
        self.assertEqual(appeals[str(self.y.pk)], Decimal("25"))

    # ── qərar cədvəli ───────────────────────────────────────────────────────
    def test_decide_table(self):
        decide = exam_score_stale.decide
        self.assertEqual(decide(orig=None, submitted="5", current="9"), "write")
        self.assertEqual(decide(orig="5", submitted="5", current="9"), "skip")  # toxunulmayıb
        self.assertEqual(decide(orig="5", submitted="6", current="5"), "write")
        self.assertEqual(decide(orig="5", submitted="9", current="9"), "skip")  # artıq bazadadır
        self.assertEqual(decide(orig="", submitted="7", current=None), "write")
        with self.assertRaisesMessage(ValidationError, "səhifəni yeniləyin"):
            decide(orig="5", submitted="6", current="9")
        self.assertEqual(
            decide(orig="5", submitted="5", current="5", has_questions=True), "write"
        )  # bölgü dəyişə bilər
        with self.assertRaisesMessage(ValidationError, "səhifəni yeniləyin"):
            decide(orig="5", submitted="5", current="9", has_questions=True)
