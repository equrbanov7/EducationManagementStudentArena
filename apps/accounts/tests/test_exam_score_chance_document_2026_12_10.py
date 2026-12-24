"""«İmtahan şansı» dialoqu — «25% müraciəti» ÖDƏNİŞLİ MÜRACİƏT OLMADAN (sahib 2026-12-10).

Sahib: «burda 25% seçmək olsun, aşağıdakı sənədi yükləmək məcburi olsun amma»; 2026-12-23: sənəd artıq könüllüdür. Yoxlanır:

* ödənişli müraciət yoxdursa da 25 % seçilə bilir (``disabled`` yox, izah ``hint``-dədir);
* sənədsiz də verilir — əsas ``chance_decision``, «sənəd» nişanı yoxdur;
* sənədlə: ödənişsiz 25 % müraciəti (``payment_verified_at`` boş, əsas ``chance_document``) açılır, şans qeydi ona
  bağlanır, «Təkrar imtahan (25%)» xanası açılır, bal ekranın POST-u ilə yazılıb qüvvədə olan bal olur, körpü
  (``application_for_attempt`` + ``RESULT_ACCEPTING``) onlayn cəhdi bu müraciətə yönəldir;
* tələbənin ödənişsiz gözləyən müraciəti (``submitted``) yeni müraciət açılmadan sənədlə buraxılır;
* qaydalar qalır: kəsr olmayan fənnə və qəbzi yoxlanılan müraciətə 25 % yoxdur; «İmtahan şansı ver» bölməsi
  (qeydiyyat ötürmür) əvvəlki kimi ödənişli müraciət tələb edir.
"""

from __future__ import annotations

import json
from datetime import timedelta
from decimal import Decimal
from types import SimpleNamespace

from django.core.cache import cache
from django.core.exceptions import ValidationError
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.exams.models import Exam, StudentExamAttemptGrant
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar import finals, retake_chance, retake_document_chance, retake_eligibility, retake_results
from apps.registrar.models import (
    ExamChanceGrant,
    ResitRecord,
    RetakeApplication,
    RetakeApplicationEvent,
    RetakeEventAction,
    RetakeKind,
    RetakeStatus,
)
from apps.registrar.tests.retake_fixture import pdf
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

INT = "10.0.2.50"


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class DocumentRetakeChanceTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("rdc")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            _assign_user_to_org(cls.rim, cls.org, ProfileRole.MEMBER, "ikt_rehber")
            cls.enrollment = cls.enrollments[0]
            cls.student = cls.enrollment.student
            now = timezone.now()
            cls.final_exam = Exam.objects.create(
                title="CS201 yekun",
                exam_type_extended="final",
                author=cls.center,
                organization=cls.org,
                subject=cls.offering.subject,
                exam_type="written",
                is_active=True,
                is_public=False,
                max_attempts_per_user=1,
                total_duration_minutes=60,
                start_datetime=now - timedelta(hours=1),
                end_datetime=now + timedelta(hours=3),
            )
            cls.final_exam.allowed_users.add(cls.student)

    def setUp(self):
        cache.clear()

    # ── köməkçilər ──────────────────────────────────────────────────────────
    def client_for(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def fail_final(self, score=10):
        with bypass_rls():
            finals.set_exam_score(enrollment=self.enrollment, score=score, by_user=self.teacher)
            row = retake_eligibility.row_for_enrollment(
                student=self.student, organization=self.org, enrollment_id=self.enrollment.pk
            )
        self.assertIsNotNone(row, "ilkin şərt: fənn tələbənin kəsr siyahısındadır")
        with bypass_rls():
            scoped = retake_eligibility.row_for_enrollment(
                student=self.student,
                organization=self.org,
                enrollment_id=self.enrollment.pk,
                subject_id=self.offering.subject_id,
            )
        # Fənnə daraldılmış hesab (uzun tarixçədə vaxt limiti, 2026-12-10) eyni sətri verir.
        self.assertEqual(scoped["enrollment"].pk, row["enrollment"].pk)
        self.assertEqual(scoped["attempts_used"], row["attempts_used"])

    def chance(self, method="get", **data):
        params = {"offering": str(self.offering.pk), "enrollment": str(self.enrollment.pk), "assessment": "final"}
        client = self.client_for(self.center)
        url = reverse("accounts:exam_score_chance")
        response = client.get(url, params) if method == "get" else client.post(url, {**params, **data})
        return response, json.loads(response.content or b"{}")

    def grant(self, **data):
        return self.chance(
            "post", exam_id=str(self.final_exam.pk), **{"reason": "retake_25", "note": "Dekanlığın qərarı", **data}
        )

    def retake_option(self, data):
        return next(r for r in data["reasons"] if r["value"] == "retake_25")

    def application(self, status):
        with bypass_rls():
            return RetakeApplication.objects.create(
                organization=self.org,
                student=self.student,
                enrollment=self.enrollment,
                subject=self.offering.subject,
                period=self.period,
                kind=RetakeKind.RETAKE_25,
                status=status,
                attempt_number=0,
                base_exam_score=Decimal("10"),
            )

    def assert_nothing_written(self):
        self.assertFalse(ExamChanceGrant.objects.filter(student=self.student).exists())
        self.assertFalse(StudentExamAttemptGrant.objects.filter(exam=self.final_exam, student=self.student).exists())

    # ── seçim ───────────────────────────────────────────────────────────────
    def test_25_selectable_without_paid_application_with_document_hint(self):
        self.fail_final()
        response, data = self.chance()
        self.assertEqual(response.status_code, 200, data)
        option = self.retake_option(data)
        self.assertFalse(option["disabled"], option)
        self.assertEqual(option["why"], "")
        self.assertEqual(option["hint"], retake_document_chance.hint_message())

    def test_not_failed_subject_stays_disabled_and_is_refused(self):
        _, data = self.chance()  # yekun nəticə yoxdur → əvvəlcə yekun yazılmalıdır
        option = self.retake_option(data)
        self.assertTrue(option["disabled"])
        self.assertEqual(option["why"], retake_document_chance.no_final_message())
        response, data = self.grant(document=pdf("emr.pdf"))
        self.assertEqual(response.status_code, 400, data)
        self.assert_nothing_written()
        self.assertFalse(RetakeApplication.objects.filter(student=self.student).exists())

    # ── sənəd könüllüdür (2026-12-23) ───────────────────────────────────────
    def test_grant_without_document_opens_cell_and_records_decision_basis(self):
        self.fail_final()
        response, data = self.grant()
        self.assertEqual(response.status_code, 200, data)
        self.assertTrue(data["row"]["score_on"], data["row"])
        self.assertFalse(data["grants"][0]["by_document"])
        self.assertEqual(data["grants"][0]["document_url"], "")
        with bypass_rls():
            app = RetakeApplication.objects.get(student=self.student, kind=RetakeKind.RETAKE_25)
            grant = ExamChanceGrant.objects.get(student=self.student)
        self.assertEqual(app.status, RetakeStatus.EXAM_GRANTED)
        self.assertIsNone(app.payment_verified_at)
        self.assertEqual(app.eligibility.get("basis"), "chance_decision")
        self.assertEqual(grant.application_id, app.pk)
        self.assertFalse(grant.document)

    def test_exam_center_section_without_enrollments_still_needs_paid_application(self):
        self.fail_final()
        exam = {"id": self.final_exam.pk, "title": "x", "exam_type": "written", "category": "final"}
        exam["subject_id"] = self.offering.subject_id
        with bypass_rls(), self.assertRaisesMessage(ValidationError, "ödənişi təsdiqlənmiş"):
            retake_chance.validate(
                organization=self.org,
                exam=exam,
                students=[self.student],
                reason="retake_25",
                note="Dekanlığın qərarı",
                document=pdf("emr.pdf"),
                actor=self.center,
            )

    # ── sənədlə şans → nəticə zənciri ───────────────────────────────────────
    def test_document_grant_opens_unpaid_application_cell_score_and_bridge(self):
        self.fail_final()
        response, data = self.grant(document=pdf("emr.pdf"), note="Rektorun sərəncamı")
        self.assertEqual(response.status_code, 200, data)
        self.assertTrue(data["row"]["score_on"], data["row"])
        self.assertTrue(data["grants"][0]["by_document"])
        self.assertTrue(data["grants"][0]["document_url"])
        with bypass_rls():
            app = RetakeApplication.objects.get(student=self.student, kind=RetakeKind.RETAKE_25)
            grant = ExamChanceGrant.objects.get(student=self.student)
            actions = list(app.events.order_by("created_at").values_list("action", flat=True))
        self.assertEqual(app.status, RetakeStatus.EXAM_GRANTED)
        self.assertIsNone(app.payment_verified_at)
        self.assertIsNone(app.paid_amount)
        self.assertEqual(app.attempt_number, 1)
        self.assertEqual(app.eligibility.get("basis"), "chance_document")
        self.assertEqual(grant.application_id, app.pk)
        self.assertTrue(grant.document)
        self.assertEqual(
            actions, [RetakeEventAction.SUBMITTED, RetakeEventAction.ADMITTED, RetakeEventAction.EXAM_GRANTED]
        )
        self.assertTrue(StudentExamAttemptGrant.objects.filter(exam=self.final_exam, student=self.student).exists())
        # Körpü: şansdan SONRA başlanmış onlayn cəhd bu müraciətə yönəlir və nəticə qəbul olunur.
        attempt = SimpleNamespace(exam_id=self.final_exam.pk, started_at=timezone.now() + timedelta(seconds=1))
        with bypass_rls():
            target = retake_results.application_for_attempt(
                student=self.student, subject_id=self.offering.subject_id, organization=self.org, attempt=attempt
            )
        self.assertEqual(target.pk, app.pk)
        self.assertIn(target.status, retake_results.RESULT_ACCEPTING)
        # Bal ekranının öz POST-u — 25 % balı qüvvədə olan bal olur.
        response = self.client_for(self.staff).post(
            reverse("accounts:exam_score_entry"),
            {
                "action": "save_scores",
                "offering_id": str(self.offering.pk),
                "assessment": "final",
                "question_maxes": "10,10,10,10,10",
                "checked_on": timezone.localdate().isoformat(),
                f"retake__{self.enrollment.pk}": "41",
            },
        )
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            app.refresh_from_db()
            self.assertEqual(ResitRecord.objects.get(enrollment=self.enrollment).resit_score, Decimal("41"))
            outcome = finals.compute_final_result(enrollment=self.enrollment)
        self.assertEqual(app.status, RetakeStatus.COMPLETED)
        self.assertEqual(Decimal(outcome["effective_exam"]), Decimal("41"))

    def test_pending_unpaid_application_is_admitted_not_duplicated(self):
        self.fail_final()
        pending = self.application(RetakeStatus.SUBMITTED)
        response, data = self.grant(document=pdf("emr.pdf"))
        self.assertEqual(response.status_code, 200, data)
        with bypass_rls():
            self.assertEqual(RetakeApplication.objects.filter(student=self.student).count(), 1)
            pending.refresh_from_db()
            admitted = RetakeApplicationEvent.objects.get(application=pending, action=RetakeEventAction.ADMITTED)
        self.assertEqual(pending.status, RetakeStatus.EXAM_GRANTED)
        self.assertEqual(pending.attempt_number, 1)
        self.assertEqual(admitted.metadata.get("basis"), "chance_document")

    def test_receipt_under_review_blocks_document_path(self):
        self.fail_final()
        self.application(RetakeStatus.PAYMENT_PENDING_REVIEW)
        _, data = self.chance()
        option = self.retake_option(data)
        self.assertTrue(option["disabled"])
        self.assertEqual(option["why"], retake_document_chance.receipt_message())
        response, data = self.grant(document=pdf("emr.pdf"))
        self.assertEqual(response.status_code, 400, data)
        self.assert_nothing_written()

    def test_reason_and_document_stay_out_of_the_table_but_in_the_audit(self):
        """Sahib 2026-12-24: yazılan səbəb və sənəd yalnız audit jurnalında qalır."""
        from apps.audit.models import AuditLog

        self.fail_final()
        response, data = self.grant(document=pdf("emr-gizli.pdf"), note="Ailə vəziyyətinə görə qərar")
        self.assertEqual(response.status_code, 200, data)
        page = self.client_for(self.staff).get(reverse("accounts:profile"), {"section": "exam-chance"})
        self.assertContains(page, "exch-table")
        self.assertNotContains(page, "Ailə vəziyyətinə görə qərar")
        self.assertNotContains(page, "emr-gizli")
        with bypass_rls():
            kept = AuditLog.objects.filter(resource_type="exam_chance_grant").latest("created_at").new_values
        self.assertEqual((kept["note"], kept["document"]), ("Ailə vəziyyətinə görə qərar", "emr-gizli.pdf"))
        self.assertIn("exam_chance_documents/", kept["document_url"])
