"""«İmtahan şansı ver» — iki PARALEL 25% şansı (ikiqat klik iki işçidə; pentest 2026-12-09).

Əvvəl ``retake_chance.validate`` tranzaksiyadan və kilidsiz işləyirdi: iki sorğu eyni anda keçir, iki qeyd və +2 cəhd
yaranırdı. İndi tələbə sətri + 25% müraciəti ``FOR UPDATE`` kilidlənir, yoxlama kilidin altında təkrarlanır və eyni
şans 60 saniyə ərzində təkrar verilmir — ikinci sorğu birincinin commit-ini gözləyir və onun qeydini qaytarır.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, TimeoutError
from datetime import timedelta
from decimal import Decimal
from threading import Event
from unittest import mock

from django.db import close_old_connections, connection
from django.test import RequestFactory, TransactionTestCase, override_settings
from django.utils import timezone

import pytest

from apps.accounts.services import exam_chance_grant
from apps.exams.models import Exam, StudentExamAttemptGrant
from apps.registrar.models import ExamChanceGrant, RetakeApplication, RetakeKind, RetakeStatus
from apps.registrar.tests.retake_fixture import pdf
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls


@pytest.mark.postgres
@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ParallelRetake25GrantTests(MidtermPeriodFixture, TransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("PostgreSQL row locks required")
        with bypass_rls():
            self.build_fixture("race")
            self.enrollment = self.enrollments[0]
            self.student = self.enrollment.student
            now = timezone.now()
            self.exam = Exam.objects.create(
                title="CS201 yekun",
                exam_type_extended="final",
                author=self.center,
                organization=self.org,
                subject=self.offering.subject,
                exam_type="written",
                is_active=True,
                is_public=False,
                max_attempts_per_user=1,
                total_duration_minutes=60,
                start_datetime=now - timedelta(hours=1),
                end_datetime=now + timedelta(hours=3),
            )
            RetakeApplication.objects.create(
                organization=self.org,
                student=self.student,
                enrollment=self.enrollment,
                subject=self.offering.subject,
                period=self.period,
                kind=RetakeKind.RETAKE_25,
                status=RetakeStatus.ADMITTED,
                attempt_number=1,
                base_exam_score=Decimal("10"),
                payment_verified_by=self.center,
                payment_verified_at=now,
            )

    def _grant(self):
        request = RequestFactory().post("/accounts/imtahan-bali/sans/")
        request.user = self.center
        return exam_chance_grant.grant(
            request=request,
            organization=self.org,
            exam=self.exam,
            students=[self.student],
            reason="retake_25",
            note="Dekanlığın qərarı",
            document=pdf("emr.pdf"),
        )

    def _worker(self, function):
        def run():
            close_old_connections()
            try:
                with bypass_rls():
                    return function()
            finally:
                close_old_connections()

        return run

    def test_parallel_25_percent_grants_create_one_grant(self):
        inside, release = Event(), Event()
        original = exam_chance_grant.grant_second_chance
        calls = []

        def pause(**kwargs):
            calls.append(1)
            if len(calls) == 1:
                inside.set()
                if not release.wait(5):
                    raise RuntimeError("test release timeout")
            return original(**kwargs)

        with (
            mock.patch.object(exam_chance_grant, "grant_second_chance", side_effect=pause),
            ThreadPoolExecutor(2) as pool,
        ):
            first = pool.submit(self._worker(self._grant))
            self.assertTrue(inside.wait(5))
            second = pool.submit(self._worker(self._grant))
            try:
                with self.assertRaises(TimeoutError):
                    second.result(timeout=0.3)  # kilid: birincinin commit-ini gözləyir
            finally:
                release.set()
            one, two = first.result(timeout=10), second.result(timeout=10)
        self.assertFalse(one["duplicate"])
        self.assertTrue(two["duplicate"])
        self.assertEqual(len(calls), 1)
        with bypass_rls():
            self.assertEqual(ExamChanceGrant.objects.filter(student=self.student).count(), 1)
            self.assertEqual(
                StudentExamAttemptGrant.objects.get(exam=self.exam, student=self.student).extra_attempts, 1
            )
