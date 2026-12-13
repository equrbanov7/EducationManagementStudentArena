"""Təkrar imtahanın apellyasiya modalı (müəllim attribusiyası) + «İmtahan şansı»nın ödəniş çeki (sahib 2026-12-13).

Yoxlanır:
* apellyasiya yazısında düzəlişi edən müəllim sətir-sətir sahədən gəlir, hadisənin ``metadata``-sında saxlanır və
  tarixçədə görünür; icazəli çoxluqdan (açılış müəllimi + paylaşımlar) kənar müəllim rədd olunur;
* apellyasiya səbəbi (yazılı) sətir-sətir modaldan gələ bilir (ortaq «Qeyd»-dən asılı deyil);
* «İmtahan şansı»na İSTƏYƏ BAĞLI ödəniş çeki əlavə olunur, ``ExamChanceGrant.payment_receipt``-də saxlanır və bal
  ekranının 25 % vəziyyətində (icazə sənədi + çek keçidləri) görünür.
"""

from __future__ import annotations

from decimal import Decimal
from unittest import mock

from django.core.exceptions import ValidationError

from apps.registrar import exam_score_retake, exam_score_retake_write, exam_score_roster, finals, retake_chance
from apps.registrar.models import (
    Enrollment,
    ExamAssessment,
    ExamScoreEntry,
    ExamScoreEntryKind,
    RetakeEventAction,
)
from apps.registrar.tests.subgroup_evidence_fixture import attach_guest_document
from core.rls import bypass_rls

from .retake_fixture import RetakeBase, User, pdf
from .test_exam_score_retake_2026_12_09 import RetakeColumnBase


class RetakeAppealTeacherTests(RetakeColumnBase):
    def _appeal(self, user, *, score, teacher=None, note="Apellyasiya ərizəsi №7"):
        post = {
            f"retake_appeal__{self.enrollment.pk}": str(score),
            f"retake_appeal_note__{self.enrollment.pk}": note,
        }
        if teacher is not None:
            post[f"retake_appeal_teacher__{self.enrollment.pk}"] = str(teacher)
        with (
            bypass_rls(),
            mock.patch("apps.registrar.exam_score_assessment.appeal_document_required", return_value=False),
        ):
            return exam_score_retake_write.save_cells(
                offering=self.offering, post=post, by_user=user, assessment="final"
            )

    def test_appeal_records_attributed_teacher(self):
        app = self.granted()
        self.save(self.teacher, score=30)
        result = self._appeal(self.center, score=48, teacher=self.teacher.pk)
        self.assertEqual(result["written"], 1, result)
        with bypass_rls():
            app.refresh_from_db()
            event = app.events.filter(action=RetakeEventAction.RESULT_RECORDED, metadata__appeal=True).latest(
                "created_at"
            )
        self.assertEqual(app.result_score, Decimal("48"))
        self.assertEqual(event.metadata.get("appeal_teacher_id"), str(self.teacher.pk))
        self.assertEqual(
            event.metadata.get("appeal_teacher_name"), self.teacher.get_full_name() or self.teacher.username
        )
        # Tarixçədə düzəlişi edən müəllim görünür.
        events = self.row(self.center, can_appeal=True)["events"]
        self.assertTrue(any(e["appeal"] and e["appeal_teacher"] for e in events))

    def test_appeal_rejects_teacher_outside_offering(self):
        self.granted()
        self.save(self.teacher, score=30)
        result = self._appeal(self.center, score=48, teacher=self.accountant.pk)  # nə müəllim, nə paylaşım
        self.assertEqual(result["failed"], 1)
        self.assertIn(exam_score_retake.appeal_teacher_message(), result["errors"][0][1])

    def test_appeal_note_from_modal_satisfies_reason(self):
        # Ortaq «Qeyd» yoxdur — modalın sətir qeydi EXAMSCORE-02 tələbini ödəyir.
        self.granted()
        self.save(self.teacher, score=30)
        result = self._appeal(self.center, score=50, teacher=self.teacher.pk, note="Komissiya qərarı ilə düzəldildi")
        self.assertEqual(result["written"], 1, result)

    def test_appeal_teacher_choices_lists_offering_instructor(self):
        with bypass_rls():
            choices = exam_score_retake.appeal_teacher_choices(self.offering)
        self.assertIn(str(self.teacher.pk), {c["id"] for c in choices})

    def test_appeal_notifies_chair_head_and_lab_assistant(self):
        """8-ci tələb: düzəlişi edən müəllim seçiləndə kafedranın müdirinə + laborantına in-app bildiriş."""
        from apps.notifications.models import InAppNotification

        with bypass_rls():
            head = User.objects.create_user("rc_chairhead", "rc_chairhead@qku.edu.az", "pw")
            self._member(head, self.org.roles.get(name="chair_head"), self.chair)
            lab = User.objects.create_user("rc_lab", "rc_lab@qku.edu.az", "pw")
            self._member(lab, self.org.roles.get(name="lab_assistant"), self.chair)
        self.granted()
        self.save(self.teacher, score=30)
        with self.captureOnCommitCallbacks(execute=True):
            result = self._appeal(self.center, score=48, teacher=self.teacher.pk)
        self.assertEqual(result["written"], 1, result)
        with bypass_rls():
            head_note = InAppNotification.objects.filter(recipient=head).order_by("-created_at").first()
            self.assertIsNotNone(head_note)
            self.assertTrue(InAppNotification.objects.filter(recipient=lab).exists())
        self.assertIn(self.teacher.get_full_name() or self.teacher.username, head_note.message)
        self.assertIn("48", head_note.message)

    def test_manual_teacher_name_is_recorded_and_notified(self):
        """Ardı (sahib 2026-12-13): müəllim siyahıda yoxdursa ad, soyad modalda əl ilə yazılır — id-siz saxlanır."""
        from apps.notifications.models import InAppNotification

        with bypass_rls():
            head = User.objects.create_user("rc_chairhead2", "rc_chairhead2@qku.edu.az", "pw")
            self._member(head, self.org.roles.get(name="chair_head"), self.chair)
        app = self.granted()
        self.save(self.teacher, score=30)
        post = {
            f"retake_appeal__{self.enrollment.pk}": "44",
            f"retake_appeal_note__{self.enrollment.pk}": "Komissiya qərarı №3",
            f"retake_appeal_teacher__{self.enrollment.pk}": "",
            f"retake_appeal_teacher_name__{self.enrollment.pk}": "  Səbinə   Əliyeva ",
        }
        with (
            self.captureOnCommitCallbacks(execute=True),
            bypass_rls(),
            mock.patch("apps.registrar.exam_score_assessment.appeal_document_required", return_value=False),
        ):
            result = exam_score_retake_write.save_cells(
                offering=self.offering, post=post, by_user=self.center, assessment="final"
            )
        self.assertEqual(result["written"], 1, result)
        with bypass_rls():
            event = app.events.filter(action=RetakeEventAction.RESULT_RECORDED, metadata__appeal=True).latest(
                "created_at"
            )
            note = InAppNotification.objects.filter(recipient=head).order_by("-created_at").first()
        self.assertEqual(event.metadata.get("appeal_teacher_name"), "Səbinə Əliyeva")
        self.assertNotIn("appeal_teacher_id", event.metadata)
        self.assertIsNotNone(note)
        self.assertIn("Səbinə Əliyeva", note.message)

    def test_teacher_name_prefix_does_not_shadow_teacher_id(self):
        # «retake_appeal_teacher_name__» «retake_appeal_teacher__» ilə başlayır — ayrıca oxunmalıdır.
        cells = exam_score_retake_write.cells_from_post(
            {
                f"retake_appeal__{self.enrollment.pk}": "40",
                f"retake_appeal_teacher__{self.enrollment.pk}": str(self.teacher.pk),
                f"retake_appeal_teacher_name__{self.enrollment.pk}": "",
            }
        )
        cell = cells[str(self.enrollment.pk)]
        self.assertEqual(cell["appeal_teacher"], str(self.teacher.pk))
        self.assertEqual(cell["appeal_teacher_name"], "")


class RetakeChanceReceiptTests(RetakeColumnBase):
    def test_grant_stores_optional_payment_receipt_and_screen_shows_it(self):
        self.admit()
        exam = {
            "id": 902,
            "title": "INF101 yekun",
            "exam_type": "written",
            "category": "final",
            "subject_id": self.subject.pk,
        }
        with bypass_rls():
            cleaned = retake_chance.validate(
                organization=self.org,
                exam=exam,
                students=[self.student],
                reason="retake_25",
                document=pdf("emr.pdf"),
                payment_receipt=pdf("cek.pdf"),
                actor=self.center,
            )
            rows = retake_chance.record(
                organization=self.org, exam=exam, students=[self.student], cleaned=cleaned, extra=1, actor=self.center
            )
        grant = rows[0]
        self.assertTrue(grant.payment_receipt)
        self.assertEqual(grant.payment_receipt_name, "cek.pdf")
        with bypass_rls():
            state = exam_score_retake.states_for([self.enrollment.pk])[str(self.enrollment.pk)]
        self.assertTrue(state.grant_document_url)
        self.assertTrue(state.receipt_url)
        # Çek qorunan mediadır (``retake_receipts/``): əvvəl müraciət qəbzi kimi axtarılırdı → heç kimə açılmırdı.
        from apps.registrar.retake_media import check_receipt_access

        path = grant.payment_receipt.name
        with bypass_rls():
            self.assertTrue(check_receipt_access(self.center, path))
            self.assertTrue(check_receipt_access(self.student, path))
            self.assertFalse(check_receipt_access(self.far, path))
            self.assertFalse(check_receipt_access(self.teacher, path))

    def test_payment_receipt_is_optional(self):
        self.admit()
        exam = {
            "id": 903,
            "title": "INF101 yekun",
            "exam_type": "written",
            "category": "final",
            "subject_id": self.subject.pk,
        }
        with bypass_rls():
            cleaned = retake_chance.validate(
                organization=self.org,
                exam=exam,
                students=[self.student],
                reason="retake_25",
                document=pdf("emr.pdf"),
                actor=self.center,
            )
            rows = retake_chance.record(
                organization=self.org, exam=exam, students=[self.student], cleaned=cleaned, extra=1, actor=self.center
            )
        self.assertFalse(rows[0].payment_receipt)

    def test_payment_receipt_rejects_word_document(self):
        self.admit()
        exam = {"id": 904, "title": "x", "exam_type": "written", "category": "final", "subject_id": self.subject.pk}
        with bypass_rls(), self.assertRaises(ValidationError):
            retake_chance.validate(
                organization=self.org,
                exam=exam,
                students=[self.student],
                reason="retake_25",
                document=pdf("emr.pdf"),
                payment_receipt=pdf("cek.docx", content=b"PK\x03\x04 fake"),
                actor=self.center,
            )


class DirectTotalRosterTests(RetakeColumnBase):
    """5-ci tələb (sahib 2026-12-13): komponentsiz (köhnə) sətirdə ``direct_total`` qalxır — RİM rejimində yekun bal
    birbaşa yazılır; sual bölgüsü olan sətirdə qalxmır; balsız sətirdə qalxmır."""

    def _rows(self):
        with bypass_rls():
            rows = exam_score_roster.roster_for_offering(offering=self.offering)["rows"]
        return {row["enrollment"].pk: row for row in rows}

    def _other_enrollment(self):
        with bypass_rls():
            return self.other.enrollments.get(offering__subject=self.subject)

    def test_legacy_scored_row_is_direct_total(self):
        self.fail_exam(score=40)  # FinalGrade.exam_score=40, sual (S1–Sn) bölgüsü yoxdur
        rows = self._rows()
        row = rows[self.enrollment.pk]
        self.assertTrue(row["has_score"])
        self.assertEqual(row["question_scores"], [])
        self.assertTrue(row["direct_total"])

    def test_empty_row_is_not_direct_total(self):
        rows = self._rows()
        self.assertFalse(rows[self._other_enrollment().pk]["direct_total"])

    def test_component_breakdown_disables_direct_total(self):
        self.fail_exam(score=40)
        with bypass_rls():
            ExamScoreEntry.objects.create(
                organization=self.org,
                enrollment=self.enrollment,
                kind=ExamScoreEntryKind.INITIAL,
                assessment=ExamAssessment.FINAL,
                new_score=40,
                question_scores=[8, 8, 8, 8, 8],
                entered_by=self.teacher,
                entered_by_name="Müəllim",
            )
        self.assertFalse(self._rows()[self.enrollment.pk]["direct_total"])


class SubgroupResultLinkTests(RetakeBase):
    """7-ci tələb (sahib 2026-12-13): tələbənin host (alt qrup) jurnalındakı yekun balı + keçid hədəfi; öz qrupunun
    ekranında (``self.offering``) görünür. Yalnız sənədli placement + hesablanmış nəticə."""

    def test_links_to_documented_host_placement(self):
        with bypass_rls():
            host = Enrollment.objects.create(
                organization=self.org, student=self.student, offering=self.target, source_group=self.group1
            )
            attach_guest_document(host)
            finals.set_exam_score(enrollment=host, score=45, by_user=self.teacher)
            rows = [{"enrollment": self.enrollment, "student": self.student, "name": "Tələbə"}]
            links = exam_score_roster.subgroup_result_links(rows, offering=self.offering)
        self.assertIn(self.student.id, links)
        self.assertEqual(links[self.student.id]["offering_id"], str(self.target.pk))
        self.assertEqual(links[self.student.id]["group_id"], str(self.group2.pk))
        self.assertTrue(links[self.student.id]["score"] > 0)

    def test_no_link_without_documented_placement(self):
        with bypass_rls():
            host = Enrollment.objects.create(
                organization=self.org, student=self.student, offering=self.target, source_group=self.group1
            )
            finals.set_exam_score(enrollment=host, score=45, by_user=self.teacher)  # sənəd YOXDUR
            rows = [{"enrollment": self.enrollment, "student": self.student, "name": "Tələbə"}]
            links = exam_score_roster.subgroup_result_links(rows, offering=self.offering)
        self.assertNotIn(self.student.id, links)
