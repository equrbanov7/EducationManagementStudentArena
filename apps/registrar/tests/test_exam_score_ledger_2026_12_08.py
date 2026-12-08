"""İmtahan balının bölgüsü (imtahan / apellyasiya / güzəşt) + 25 % bölgüsü + ``main_total`` (sahib 2026-12-08)."""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

from django.test import SimpleTestCase

from apps.registrar import exam_score_ledger as ledger
from apps.registrar import finals, retake_decisions, retake_results, retake_services
from apps.registrar.models import ExamScoreEntry, ExamScoreEntryKind, ResitReason, ResitRecord, ResitStatus
from core.rls import bypass_rls

from .retake_fixture import RetakeBase, pdf

D = Decimal


def _row(kind, old, new, pk="x"):
    return {"id": pk, "kind": kind, "old_score": None if old is None else D(old), "new_score": D(new)}


class SplitHistoryTest(SimpleTestCase):
    """Sırf funksiya — siyahı ƏN YENİDƏN KÖHNƏYƏ."""

    def test_empty(self):
        split = ledger.split_history([])
        self.assertEqual((split.exam, split.appeal, split.concession, split.base), (None, None, D(0), None))

    def test_plain_exam_and_correction(self):
        split = ledger.split_history([_row("correction", 30, 35), _row("initial", None, 30)])
        self.assertEqual((split.exam, split.appeal, split.base, split.appeal_delta), (D(35), None, D(35), None))
        self.assertEqual(split.concession_entry_id, "")

    def test_appeal(self):
        split = ledger.split_history([_row("appeal", 30, 38), _row("initial", None, 30)])
        self.assertEqual((split.exam, split.appeal, split.base, split.appeal_delta), (D(30), D(38), D(38), D(8)))

    def test_appeal_then_concession(self):
        split = ledger.split_history(
            [_row("concession", 38, 41, pk="c1"), _row("appeal", 30, 38), _row("initial", None, 30)]
        )
        self.assertEqual((split.exam, split.appeal, split.concession), (D(30), D(38), D(3)))
        self.assertEqual(split.base + split.concession, D(41))
        self.assertEqual(split.concession_entry_id, "c1")

    def test_revoke_negative_delta_cancels(self):
        split = ledger.split_history(
            [_row("concession", 33, 30, pk="c2"), _row("concession", 30, 33, pk="c1"), _row("initial", None, 30)]
        )
        self.assertEqual((split.exam, split.concession, split.concession_entry_id), (D(30), D(0), ""))

    def test_partial_revoke_keeps_latest_id(self):
        split = ledger.split_history(
            [_row("concession", 35, 33, pk="c2"), _row("concession", 30, 35, pk="c1"), _row("initial", None, 30)]
        )
        self.assertEqual((split.concession, split.concession_entry_id), (D(3), "c2"))

    def test_correction_after_concession_resets_it(self):
        split = ledger.split_history(
            [_row("correction", 33, 20), _row("concession", 30, 33), _row("initial", None, 30)]
        )
        self.assertEqual((split.exam, split.appeal, split.concession), (D(20), None, D(0)))

    def test_appeal_after_concession_skips_concession_as_exam(self):
        split = ledger.split_history([_row("appeal", 33, 40), _row("concession", 30, 33), _row("initial", None, 30)])
        self.assertEqual((split.exam, split.appeal, split.concession), (D(30), D(40), D(0)))

    def test_online_exam_only_concession_rows(self):
        # Onlayn imtahan: bal FinalGrade-dədir, jurnalda yalnız güzəşt — imtahan = ilk sətrin old_score-u.
        split = ledger.split_history([_row("concession", 42, 45)])
        self.assertEqual((split.exam, split.appeal, split.concession, split.base), (D(42), None, D(3), D(42)))

    def test_entry_row_display_dicts(self):
        # ``exam_score_entry.entry_row`` lüğətləri (``old`` / ``new``, mətn dəyərləri) də oxunur.
        split = ledger.split_history(
            [{"kind": "appeal", "old": "30", "new": "36"}, {"kind": "initial", "old": "—", "new": "30"}]
        )
        self.assertEqual((split.exam, split.appeal), (D(30), D(36)))

    def test_appeal_without_exam(self):
        split = ledger.split_history([_row("appeal", None, 25)])
        self.assertEqual((split.exam, split.appeal, split.base, split.appeal_delta), (None, D(25), D(25), None))


class LedgerAndRetakeDbTest(RetakeBase):
    def _entry(self, kind, old, new, *, enrollment=None, assessment="final"):
        return ExamScoreEntry.objects.create(
            organization=self.org,
            enrollment=enrollment or self.enrollment,
            kind=kind,
            assessment=assessment,
            old_score=old,
            new_score=new,
            entered_by=self.teacher,
            entered_by_name="Müəllim",
        )

    def _other_enrollment(self):
        return self.other.enrollments.get(offering__subject=self.subject)

    def _admitted(self):
        app = retake_services.apply(
            student=self.student,
            organization=self.org,
            enrollment_id=self.enrollment.id,
            kind="retake_25",
            receipt=pdf(),
        )
        retake_decisions.verify_payment(
            actor=self.accountant, organization=self.org, application_id=app.id, paid_amount="100"
        )
        return retake_decisions.admit(actor=self.dean, organization=self.org, application_id=app.id)

    def test_concession_kind_is_not_a_dialog_change_kind(self):
        self.assertNotIn(ExamScoreEntryKind.CONCESSION, ExamScoreEntryKind.change_kinds())

    def test_ledger_for_one_query_and_keys(self):
        other = self._other_enrollment()
        with bypass_rls():
            self._entry("initial", None, 30)
            self._entry("appeal", 30, 38)
            concession = self._entry("concession", 38, 41)
            self._entry("initial", None, 20, assessment="midterm")
            self._entry("initial", None, 44, enrollment=other)
            self._entry("initial", None, 90, enrollment=other, assessment="exempt")
            with self.assertNumQueries(1):
                result = ledger.ledger_for([self.enrollment.id, str(other.id), "zibil"])
            with self.assertNumQueries(1):
                changed = ledger.ledger_for([self.enrollment.id, other.id], only_changed=True)
        key = (str(self.enrollment.id), "final")
        self.assertEqual(result[key], ledger.ScoreSplit(D(30), D(38), D(3), str(concession.pk)))
        self.assertEqual(result[(str(self.enrollment.id), "midterm")].exam, D(20))
        self.assertEqual(result[(str(other.id), "final")].base, D(44))
        self.assertNotIn((str(other.id), "exempt"), result)
        self.assertEqual(set(changed), {key})
        self.assertEqual(ledger.ledger_for([]), {})

    def test_concession_fields_persist(self):
        with bypass_rls():
            self._entry("initial", None, 30)
            row = ExamScoreEntry.objects.create(
                organization=self.org,
                enrollment=self.enrollment,
                kind=ExamScoreEntryKind.CONCESSION,
                old_score=30,
                new_score=33,
                entered_by=self.teacher,
                entered_by_name="Müəllim",
                decided_by=self.dean,
                decided_by_name="Dekan",
            )
            row.refresh_from_db()
        self.assertEqual((row.kind, row.decided_by_id, row.decided_by_name), ("concession", self.dean.pk, "Dekan"))

    def test_retake_for_application_appeal_and_legacy(self):
        self.fail_exam(score=10)
        legacy = self._other_enrollment()
        with bypass_rls():
            app = self._admitted()
            retake_decisions.record_result(actor=self.dean, organization=self.org, application_id=app.id, score=40)
            app.refresh_from_db()
            retake_results.record_attempt_result(
                application=app, score=48, attempt=SimpleNamespace(pk=1, exam_id=2), by_user=self.dean, appeal_id=7
            )
            ResitRecord.objects.create(
                organization=self.org,
                enrollment=legacy,
                reason=ResitReason.EXAM,
                status=ResitStatus.COMPLETED,
                resit_score=D(33),
            )
            with self.assertNumQueries(2):
                result = ledger.retake_for([self.enrollment.id, legacy.id])
        self.assertEqual(result[str(self.enrollment.id)], ledger.RetakeSplit(True, D(40), D(48), str(app.pk)))
        self.assertEqual(result[str(legacy.id)], ledger.RetakeSplit(True, D(33), None, ""))

    def test_retake_for_without_appeal_and_not_taken(self):
        self.fail_exam(score=10)
        pending = self._other_enrollment()
        with bypass_rls():
            app = self._admitted()
            retake_decisions.record_result(actor=self.dean, organization=self.org, application_id=app.id, score=40)
            ResitRecord.objects.create(organization=self.org, enrollment=pending, reason=ResitReason.EXAM)
            result = ledger.retake_for([self.enrollment.id, pending.id])
            with self.assertNumQueries(1):  # ResitRecord yoxdur → hadisə sorğusu da yoxdur
                self.assertEqual(ledger.retake_for([self.offering.pk]), {})
        self.assertEqual(result[str(self.enrollment.id)], ledger.RetakeSplit(True, D(40), None, str(app.pk)))
        self.assertEqual(result[str(pending.id)], ledger.RetakeSplit(False, None, None, ""))

    def test_main_total_before_retake(self):
        self.fail_exam(score=10)
        with bypass_rls():
            before = finals.compute_final_result(enrollment=self.enrollment)
            app = self._admitted()
            retake_decisions.record_result(actor=self.dean, organization=self.org, application_id=app.id, score=45)
            after = finals.compute_final_result(enrollment=self.enrollment)
            untouched = finals.compute_final_result(enrollment=self._other_enrollment())
        self.assertEqual(before["main_total"], before["total"])
        self.assertTrue(after["resit_done"])
        self.assertEqual(after["main_total"], finals.total_for(after["entry_score"], D(10), after["bonus"]))
        self.assertEqual(after["total"], finals.total_for(after["entry_score"], D(45), after["bonus"]))
        self.assertEqual(after["total"] - after["main_total"], D(35))
        self.assertIsNone(untouched["exam_score"])
        self.assertIsNone(untouched["main_total"])

    def test_total_for_clamps_and_rounds(self):
        self.assertEqual(finals.total_for(D("40.5"), D(10), D(0)), D(51))
        self.assertEqual(finals.total_for(D(50), D(50), D(5)), D(100))
        self.assertEqual(finals.total_for(D(0), None, D(-3)), D(0))
