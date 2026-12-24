"""25 % balına güzəşt və bitmiş dövrdə 25 % apellyasiyası (sahib 2026-12-24: «açıq olsun»)."""

from __future__ import annotations

from decimal import Decimal
from types import SimpleNamespace

from django.core.exceptions import PermissionDenied, ValidationError

from apps.registrar import exam_score_concession as main
from apps.registrar import exam_score_concession_retake as concession
from apps.registrar import exam_score_ledger, exam_score_retake, final_results, final_sheet_rows, finals, retake_results
from apps.registrar.exam_score_period_lock import PeriodWritePolicy
from apps.registrar.models import FinalGrade
from core.rls import bypass_rls

from .test_exam_score_retake_2026_12_09 import RetakeColumnBase

FINISHED = PeriodWritePolicy(locked=True)


class RetakeConcessionTests(RetakeColumnBase):
    def setUp(self):
        self.app = self.granted()
        self.assertFalse(self.save(self.center, score=20)["errors"])

    def give(self, amount=2, user=None, **extra):
        with bypass_rls():
            return concession.record(
                enrollment=self.enrollment,
                amount=amount,
                evidence=None,
                by_user=user or self.center,
                granter_name="Aysu Məmmədova",
                note="Rektorun qərarı",
                **extra,
            )

    def take_back(self, note="Qərar geri alındı"):
        with bypass_rls():
            return concession.revoke(enrollment=self.enrollment, note=note, by_user=self.center)

    def split(self):
        with bypass_rls():
            return exam_score_ledger.retake_for([self.enrollment.pk])[str(self.enrollment.pk)]

    def total(self):
        with bypass_rls():
            return finals.compute_final_result(enrollment=self.enrollment)["total"]

    def test_concession_raises_the_retake_score_and_total_but_not_the_main_exam(self):
        before = self.total()
        self.give(2)
        split = self.split()
        self.assertEqual((split.score, split.appeal, split.concession), (20, None, 2))
        self.assertEqual((self.resit(), self.total() - before), (Decimal(22), 2))
        with bypass_rls():
            self.assertEqual(FinalGrade.objects.get(enrollment=self.enrollment).exam_score, 10)
        self.app.refresh_from_db()
        self.assertEqual((self.app.result_score, self.app.result_total), (22, self.total()))

    def test_only_one_at_a_time_and_revoke_returns_the_old_score(self):
        self.give(3)
        with self.assertRaisesMessage(ValidationError, "artıq güzəşt verilib"):
            self.give(1)
        self.take_back()
        self.assertEqual((self.resit(), self.split().concession), (20, 0))
        with self.assertRaisesMessage(ValidationError, "qüvvədə olan güzəşti yoxdur"):
            self.take_back()
        self.give(1)
        self.assertEqual((self.resit(), self.split().score, self.split().concession), (21, 20, 1))

    def test_limit_note_and_role(self):
        with self.assertRaisesMessage(ValidationError, "Ən çox"):
            self.give(31)
        with self.assertRaises(ValidationError):
            self.take_back(note=" ")
        with self.assertRaises(PermissionDenied):
            self.give(1, user=self.teacher)
        self.assertEqual(self.resit(), 20)

    def test_score_cells_are_closed_while_the_concession_counts(self):
        self.give(2)
        rt = self.row(self.center, can_appeal=True)
        self.assertEqual((rt["score"], rt["effective"], rt["concession"]), ("20", "22", "+2"))
        self.assertEqual((rt["score_on"], rt["appeal_on"]), (False, False))
        self.assertEqual(rt["concession_entry"]["decided_by"], "Aysu Məmmədova")
        result = self.save(self.center, appeal=30, teacher_name="Aysu Məmmədova")
        self.assertIn("əvvəl güzəşti ləğv edin", str(result["errors"]))
        self.assertEqual(self.resit(), 22)
        self.assertFalse(self.save(self.center, score=20)["errors"])  # dəyişməmiş xana xəta vermir

    def test_concession_on_top_of_an_appeal(self):
        self.save(self.center, appeal=25, teacher_name="Aysu Məmmədova")
        self.give(2)
        split = self.split()
        self.assertEqual((split.score, split.appeal, split.concession, self.resit()), (20, 25, 2, 27))

    def test_the_same_online_result_arriving_again_keeps_the_concession(self):
        self.give(2)
        attempt = SimpleNamespace(pk=5, exam_id=9, finished_at=None)
        with bypass_rls():
            retake_results.record_attempt_result(application=self.app, score=20, attempt=attempt)
        self.assertEqual(self.resit(), 22)

    def test_main_concession_points_to_the_retake_one(self):
        with bypass_rls(), self.assertRaisesMessage(ValidationError, "25% balının yanındakı düymə"):
            main.record_concession(
                enrollment=self.enrollment,
                assessment="final",
                amount=1,
                evidence=None,
                by_user=self.rim,
                granter_name="Aysu Məmmədova",
                note="x",
                correction_mode=True,
            )

    def test_official_sheet_shows_it_and_the_columns_add_up(self):
        from apps.registrar.journal_extras import get_final_breakdown

        self.give(2)
        with bypass_rls():
            table = final_sheet_rows.sheet_rows(
                breakdown=get_final_breakdown(self.offering), finals=finals.get_offering_results(offering=self.offering)
            )
            dataset = final_results.build_dataset(self.org, self.offering.period)
        row = next(line["values"] for line in table if line["values"]["retake"] not in ("", "—", None))
        self.assertEqual((str(row["retake"]), row["concession"]), ("20", "0 / 0 / 25%: 2"))
        self.assertEqual(int(row["after_retake"]), self.total())
        line = next(r for r in dataset["rows"] if r[final_results.IDX["id"]] == str(self.enrollment.pk))
        self.assertEqual((line[final_results.IDX["resit_score"]], line[final_results.IDX["con_resit"]]), (20, 2))
        self.assertEqual(len(line), len(final_results.ROW_FIELDS))

    def test_appeal_is_open_in_a_finished_period(self):
        with bypass_rls():
            rows = [{"enrollment": self.enrollment, "has_score": True}]
            exam_score_retake.attach_rows(rows, user=self.center, can_appeal=True, locked=True)
        self.assertTrue(rows[0]["rt"]["appeal_on"])
        result = self.save(self.center, appeal=26, teacher_name="Aysu Məmmədova", policy=FINISHED)
        self.assertEqual((result["errors"], self.resit()), ([], 26))
        # müəllimin adı və rol qaydası qalır; balın özü bitmiş dövrdə yenə bağlıdır
        self.assertTrue(self.save(self.center, appeal=27, policy=FINISHED)["errors"])
        self.assertTrue(self.save(self.teacher, appeal=28, teacher_name="Aysu Məmmədova", policy=FINISHED)["errors"])
        self.assertTrue(self.save(self.center, score=28, policy=FINISHED)["errors"])
