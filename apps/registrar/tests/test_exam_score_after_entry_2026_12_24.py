"""Bal yazıldıqdan sonrakı yol (yoxlama 2026-12-24): jurnaldan kənar yazılan bal, RİM düzəlişi, 25 % üzərinə güzəşt."""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

from django.core.exceptions import ValidationError
from django.test import SimpleTestCase, TestCase, override_settings

from apps.registrar import exam_score_concession as concession
from apps.registrar import exam_score_entry as service
from apps.registrar import finals
from apps.registrar.exam_score_appeal import attach_row
from apps.registrar.exam_score_ledger import ScoreSplit, reconcile, split_history
from apps.registrar.models import CorrectionReason, ResitRecord, ResitStatus
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture, _pdf
from apps.registrar.tests.test_exam_score_concession_2026_12_08 import FINAL, _Helpers
from core.rls import bypass_rls


def _row(kind, old, new, pk="x"):
    return {"id": pk, "kind": kind, "old_score": old, "new_score": new}


def _d(value):
    return None if value is None else Decimal(value)


class BrokenChainTest(SimpleTestCase):
    """Əl yazısı 10 → onlayn cəhd 35 (jurnal sətri yoxdur) → güzəşt / apellyasiya."""

    def _check(self, rows, exam, appeal, given):
        split = split_history(rows)
        self.assertEqual((split.exam, split.appeal, split.concession), (_d(exam), _d(appeal), _d(given)))

    def test_concession_over_an_unledgered_score(self):
        self._check([_row("concession", 35, 37), _row("initial", None, 10)], 35, None, 2)
        self._check([_row("concession", 35, 37), _row("appeal", 10, 15), _row("initial", None, 10)], 35, None, 2)

    def test_appeal_over_an_unledgered_score(self):
        self._check([_row("appeal", 35, 40), _row("initial", None, 10)], 35, 40, 0)

    def test_unbroken_history_is_unchanged(self):
        rows = [
            _row("concession", 40, 42),
            _row("appeal", 35, 40),
            _row("correction", 10, 35),
            _row("initial", None, 10),
        ]
        self._check(rows, 35, 40, 2)
        self._check([_row("appeal", 40, 44), _row("appeal", 35, 40), _row("initial", None, 35)], 35, 44, 0)

    def test_reconcile_shows_the_score_that_counts(self):
        stale = split_history([_row("appeal", 10, 15), _row("initial", None, 10)])
        self.assertEqual(reconcile(stale, 35), ScoreSplit(exam=Decimal(35), appeal=None))
        self.assertEqual(reconcile(stale, 15), stale)
        self.assertEqual(reconcile(None, None).exam, None)

    def test_screen_row_drops_a_concession_that_no_longer_counts(self):
        entries = [
            {"id": "c", "kind": "concession", "old": "10", "new": "12"},
            {"id": "i", "kind": "initial", "old": "—", "new": "10"},
        ]
        row = {"entries": entries, "has_score": True, "exam_score": Decimal(35)}
        attach_row(row)
        self.assertFalse(row["concession_set"])
        row = {"entries": entries, "has_score": True, "exam_score": Decimal(12)}
        attach_row(row)
        self.assertEqual((row["concession_set"], row["exam_base_display"]), (True, "10"))


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class AfterEntryTest(_Helpers, MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("eae")

    def _online(self, score):
        """Onlayn cəhdin körpüsü kimi: ``FinalGrade`` dəyişir, bal jurnalına sətir düşmür."""
        finals.set_exam_score(enrollment=self.enrollments[0], score=score, by_user=self.teacher)

    def test_concession_over_an_online_score_can_be_revoked(self):
        with bypass_rls():
            self._save([self._exam(10)])
            self._online(35)
            self._grant(2)
            self.assertEqual(self._final(), Decimal("37"))
            concession.revoke_concession(
                enrollment=self.enrollments[0], assessment=FINAL, note="Qərar geri alındı", by_user=self.center
            )
            self.assertEqual(self._final(), Decimal("35"))

    def test_new_concession_after_the_old_one_was_overwritten(self):
        with bypass_rls():
            self._save([self._exam(10)])
            self._grant(2)
            self._online(35)
            self._grant(3)
            self.assertEqual(self._final(), Decimal("38"))
            self.assertEqual(concession.active_concessions([self.enrollments[0].pk], FINAL).popitem()[1].concession, 3)

    def test_concession_on_the_main_exam_is_refused_when_the_retake_counts(self):
        with bypass_rls():
            self._save([self._exam(10)])
            ResitRecord.objects.update_or_create(
                enrollment=self.enrollments[0],
                defaults={
                    "organization": self.org,
                    "original_score": Decimal("10"),
                    "resit_score": Decimal("16"),
                    "status": ResitStatus.COMPLETED,
                },
            )
            with self.assertRaisesMessage(ValidationError, "25% təkrar imtahan balı qüvvədədir"):
                self._grant(2)
            self.assertEqual(self._final(), Decimal("10"))

    def test_rim_correction_closes_the_first_writers_window(self):
        with bypass_rls():
            self._save([self._exam(30)], user=self.staff)
            self._save([self._exam(31)], user=self.staff)  # öz pəncərəsi — sənədsiz
            service.save_roster_scores(
                offering=self.offering,
                rows=[
                    self._exam(36)
                    | {
                        "kind": "correction",
                        "reason": CorrectionReason.TECHNICAL,
                        "note": "Vərəq yenidən yoxlanıldı",
                        "evidence": _pdf("teqdimat.pdf"),
                    }
                ],
                by_user=self.rim,
                sheet=self._sheet(self.rim),
            )
            self.assertEqual(self._final(), Decimal("36"))
            result = self._save([self._exam(12)], user=self.staff)
            self.assertEqual((result["written"], result["failed"]), (0, 1), result)
            self.assertEqual(self._final(), Decimal("36"))


class LiveRetakeResultTest(SimpleTestCase):
    def test_only_the_last_attempt_is_recomputed(self):
        from unittest import mock

        from apps.registrar import retake_queries

        def app(score):
            return SimpleNamespace(
                kind="retake_25", result_score=score, enrollment_id=1, enrollment=object(), result_total=Decimal(49),
                result_letter="F", result_passed=False,
            )  # fmt: skip

        newest, older = app(Decimal(20)), app(Decimal(10))
        live = {"resit_done": True, "total": Decimal(51), "letter": "E", "passed": True}
        with mock.patch("apps.registrar.finals.compute_final_result", return_value=live):
            retake_queries._refresh_results([newest, older])
        self.assertEqual((newest.result_total, newest.result_letter, newest.result_passed), (Decimal(51), "E", True))
        self.assertEqual((older.result_total, older.result_passed), (Decimal(49), False))
