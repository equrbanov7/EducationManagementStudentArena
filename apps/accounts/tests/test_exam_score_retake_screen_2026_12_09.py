"""«İmtahan balının daxil edilməsi» — 25 % sütunları + tələbənin adına klik «İmtahan şansı» dialoqu (sahib 2026-12-09).

Real rollarla (superuser yox): İmtahan Mərkəzinin işçisi (bal yazır, şans vermir — ``exam_center.decide`` yoxdur),
İmtahan Mərkəzinin rəhbəri (şans verir, apellyasiya), müəllim (bal ekranı ``final_score.entry`` tələb edir — 403). Yoxlanır: sütunlar yalnız final səhifəsində və normalda bağlı; dialoq final + midterm-də; 25 % şansı
yalnız final; midterm-də texniki səbəblə yenidən imtahan şansı (cəhd açılır, bal toxunulmur, tələbə görür); «Digər»
mətn tələb edir; sənəd könüllüdür (sahib 2026-12-23; Word də qəbul olunur); şansdan sonra 25 % xanası açılır və bal
ekranın POST-u ilə yazılıb qüvvədə olan bal olur.
"""

from __future__ import annotations

import io
import json
import zipfile
from datetime import timedelta
from decimal import Decimal

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.accounts.models import ProfileRole
from apps.exams.models import Exam, StudentExamAttemptGrant
from apps.exams.tests.test_exam_center_policy import _assign_user_to_org
from apps.registrar import finals, retake_queries
from apps.registrar.models import (
    ComponentScore,
    ExamChanceGrant,
    FinalGrade,
    ResitRecord,
    RetakeApplication,
    RetakeKind,
    RetakeStatus,
)
from apps.registrar.tests.retake_fixture import pdf
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

INT = "10.0.2.50"


def docx(name="emr.docx"):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", '<?xml version="1.0"?><Types/>')
        archive.writestr("word/document.xml", '<?xml version="1.0"?><w:document/>')
    return SimpleUploadedFile(
        name, buffer.getvalue(), content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class RetakeScreenTests(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("rts")
            _assign_user_to_org(cls.center, cls.org, ProfileRole.MEMBER, "exam_center_head")
            _assign_user_to_org(cls.rim, cls.org, ProfileRole.MEMBER, "ikt_rehber")
            cls.enrollment = cls.enrollments[0]
            cls.student = cls.enrollment.student
            now = timezone.now()
            common = {
                "author": cls.center,
                "organization": cls.org,
                "subject": cls.offering.subject,
                "exam_type": "written",
                "is_active": True,
                "is_public": False,
                "max_attempts_per_user": 1,
                "total_duration_minutes": 60,
                "start_datetime": now - timedelta(hours=1),
                "end_datetime": now + timedelta(hours=3),
            }
            cls.final_exam = Exam.objects.create(title="CS201 yekun", exam_type_extended="final", **common)
            cls.midterm_exam = Exam.objects.create(title="CS201 midterm", exam_type_extended="midterm", **common)
            for exam in (cls.final_exam, cls.midterm_exam):
                exam.allowed_users.add(cls.student)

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

    def page(self, user, assessment):
        return (
            self.client_for(user)
            .get(
                reverse("accounts:profile"),
                {"section": "exam-score-entry", "ese_offering": str(self.offering.pk), "ese_assessment": assessment},
            )
            .content.decode()
        )

    def final_score(self, score=10):
        with bypass_rls():
            finals.set_exam_score(enrollment=self.enrollment, score=score, by_user=self.teacher)

    def admitted_application(self):
        with bypass_rls():
            return RetakeApplication.objects.create(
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
                payment_verified_at=timezone.now(),
            )

    def chance(self, user, assessment="final", method="get", **data):
        params = {"offering": str(self.offering.pk), "enrollment": str(self.enrollment.pk), "assessment": assessment}
        client = self.client_for(user)
        url = reverse("accounts:exam_score_chance")
        if method == "get":
            response = client.get(url, params)
        else:
            response = client.post(url, {**params, **data})
        return response, json.loads(response.content or b"{}")

    def grant(self, assessment, reason, **data):
        exam = self.final_exam if assessment == "final" else self.midterm_exam
        payload = {"exam_id": str(exam.pk), "reason": reason, **data}
        if reason == "retake_25":
            payload.setdefault("note", "Dekanlığın qərarı")
        return self.chance(self.center, assessment, method="post", **payload)

    # ── səhifə ──────────────────────────────────────────────────────────────
    def test_final_page_has_closed_retake_columns_and_name_dialog(self):
        html = self.page(self.staff, "final")
        self.assertIn("data-ese-rt-head", html)
        self.assertIn(f'name="retake__{self.enrollment.pk}"', html)
        self.assertIn(f'name="retake_appeal__{self.enrollment.pk}"', html)
        self.assertIn(f'data-ese-chance-open="{self.enrollment.pk}"', html)
        cell = html.split(f'name="retake__{self.enrollment.pk}"')[1].split("</select>")[0]
        self.assertIn('data-on="0"', cell)
        self.assertIn("disabled", cell)
        self.assertIn("exam_score_entry_retake.js", html)
        self.assertNotIn("data-ese-chance-form", html)  # İM işçisi şans vermir

    def test_midterm_page_has_dialog_but_no_retake_columns(self):
        html = self.page(self.center, "midterm")
        self.assertNotIn("data-ese-rt-head", html)
        self.assertNotIn(f'name="retake__{self.enrollment.pk}"', html)
        self.assertIn(f'data-ese-chance-open="{self.enrollment.pk}"', html)
        self.assertIn("data-ese-chance-form", html)

    # ── dialoq: icazələr ────────────────────────────────────────────────────
    def test_staff_reads_but_cannot_grant_and_teacher_is_denied(self):
        response, data = self.chance(self.staff)
        self.assertEqual(response.status_code, 200)
        self.assertFalse(data["can_grant"])
        response, _ = self.chance(
            self.staff, method="post", exam_id=str(self.final_exam.pk), reason="technical", document=pdf()
        )
        self.assertEqual(response.status_code, 403)
        _, head = self.chance(self.center)
        self.assertTrue(head["can_grant"])
        response, _ = self.chance(self.teacher)
        self.assertEqual(response.status_code, 403)  # bal ekranı müəllimə açıq deyil (``final_score.entry``)
        self.assertFalse(ExamChanceGrant.objects.exists())

    def test_reason_catalog_25_only_on_final_and_other_last(self):
        _, final = self.chance(self.center)
        _, midterm = self.chance(self.center, "midterm")
        final_values = [r["value"] for r in final["reasons"]]
        self.assertEqual(final_values[0], "retake_25")
        self.assertEqual(final_values[-1], "other")
        self.assertNotIn("retake_25", [r["value"] for r in midterm["reasons"]])
        self.assertTrue(next(r for r in final["reasons"] if r["value"] == "retake_25")["disabled"])  # müraciət yox
        self.assertEqual([e["id"] for e in midterm["exams"]], [self.midterm_exam.pk])
        self.assertEqual([e["id"] for e in final["exams"]], [self.final_exam.pk])

    # ── 25 % (final) ───────────────────────────────────────────────────────
    def test_retake_25_grant_opens_cell_and_score_becomes_effective(self):
        self.final_score(10)
        app = self.admitted_application()
        response, data = self.grant("final", "retake_25", document=pdf("emr.pdf"))
        self.assertEqual(response.status_code, 200, data)
        self.assertTrue(data["row"]["score_on"])
        self.assertEqual(data["grants"][0]["by"], self.center.get_full_name() or self.center.username)
        self.assertTrue(data["grants"][0]["document_url"])
        app.refresh_from_db()
        self.assertEqual(app.status, RetakeStatus.EXAM_GRANTED)
        self.assertTrue(StudentExamAttemptGrant.objects.filter(exam=self.final_exam, student=self.student).exists())
        with bypass_rls():
            self.assertEqual(FinalGrade.objects.get(enrollment=self.enrollment).exam_score, Decimal("10"))  # toxunulmur
        # Bal ekranının öz POST-u (İM işçisi) — 25 % balı qüvvədə olan bal olur.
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
        self.assertEqual(app.result_letter, outcome["letter"])
        html = self.page(self.staff, "final")
        self.assertIn('data-initial="41"', html.split(f'name="retake__{self.enrollment.pk}"')[1][:600])

    def test_finished_period_shows_the_written_retake_cells_closed(self):
        """2026-12-24: bitmiş dövrdə yazılmış 25 % balı / apellyasiyası açıq görünüb yazanda rədd olunurdu."""
        from apps.registrar import exam_score_retake

        self.final_score(10)
        self.admitted_application()
        self.grant("final", "retake_25", document=pdf("emr.pdf"))
        rows = [{"enrollment": self.enrollment, "has_score": True}]
        with bypass_rls():
            exam_score_retake.attach_rows(rows, user=self.center, can_appeal=True, locked=True)
            self.assertEqual((rows[0]["rt"]["score_on"], rows[0]["rt"]["needs_mode"]), (True, ""))  # ilk yazı açıqdır
        self.client_for(self.staff).post(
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
        with bypass_rls():
            exam_score_retake.attach_rows(rows, user=self.center, can_appeal=True)
            self.assertTrue(rows[0]["rt"]["appeal_on"])
            exam_score_retake.attach_rows(rows, user=self.center, can_appeal=True, locked=True)
        # 2026-12-24 (sahib: «açıq olsun»): balın özü bağlıdır, apellyasiya isə bitmiş dövrdə də açıqdır.
        self.assertEqual((rows[0]["rt"]["appeal_on"], rows[0]["rt"]["needs_mode"]), (True, "correction"))

    def test_concession_button_of_the_retake_score_end_to_end(self):
        """Sahib 2026-12-24: 25 % balının yanındakı düymə → dialoq → güzəşt → ləğv; əsas imtahan dəyişmir."""
        self.final_score(10)
        self.admitted_application()
        self.grant("final", "retake_25", document=pdf("emr.pdf"))
        url, key = reverse("accounts:exam_score_entry"), self.enrollment.pk
        self.client_for(self.staff).post(
            url,
            {
                "action": "save_scores",
                "offering_id": str(self.offering.pk),
                "assessment": "final",
                "question_maxes": "10,10,10,10,10",
                "checked_on": timezone.localdate().isoformat(),
                f"retake__{key}": "20",
            },
        )
        html = self.page(self.center, "final")
        self.assertIn("data-ese-con-target", html)
        button = html.split('data-target-score="retake"')[1][:700]
        self.assertIn('data-current="20"', button)
        base = {"offering_id": str(self.offering.pk), "assessment": "final", "enrollment_id": str(key)}
        client = self.client_for(self.center)
        client.post(
            url,
            base
            | {
                "action": "grant_concession",
                "con_target": "retake",
                "amount": "2",
                "granter_name": "Aysu Məmmədova",
                "note": "Rektorun qərarı",
            },
        )
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=key).resit_score, Decimal("22"))
        html = self.page(self.center, "final")
        self.assertIn('data-concession="+2" data-decider="Aysu Məmmədova"', html)
        self.assertIn("= 22", html)
        client.post(url, base | {"action": "revoke_concession", "con_target": "retake", "note": "Səhv yazılıb"})
        with bypass_rls():
            self.assertEqual(ResitRecord.objects.get(enrollment=key).resit_score, Decimal("20"))
            self.assertEqual(finals.compute_final_result(enrollment=self.enrollment)["exam_score"], Decimal("10"))

    def test_replayed_grant_post_creates_one_grant_and_one_attempt(self):
        """Pentest 2026-12-09: eyni POST üç dəfə (ikiqat klik / şəbəkə təkrarı / replay) → bir qeyd, +1 cəhd."""
        for _ in range(3):
            response, data = self.grant("midterm", "technical", note="Zalda elektrik kəsildi", document=pdf())
            self.assertEqual(response.status_code, 200, data)
        self.assertIn("az öncə", data["message"])
        self.assertEqual(ExamChanceGrant.objects.filter(student=self.student).count(), 1)
        self.assertEqual(
            StudentExamAttemptGrant.objects.get(exam=self.midterm_exam, student=self.student).extra_attempts, 1
        )
        # Başqa səbəb — ayrıca qərardır, yazılır.
        response, data = self.grant("midterm", "appeal", note="Apellyasiya komissiyasının qərarı", document=pdf())
        self.assertEqual(response.status_code, 200, data)
        self.assertEqual(ExamChanceGrant.objects.filter(student=self.student).count(), 2)

    def test_retake_25_refused_on_midterm(self):
        self.final_score(10)
        self.admitted_application()
        response, data = self.grant("midterm", "retake_25", document=pdf())
        self.assertEqual(response.status_code, 400)
        self.assertIn("midterm", data["error"])
        response, _ = self.chance(
            self.center,
            "midterm",
            method="post",
            exam_id=str(self.final_exam.pk),
            reason="retake_25",
            note="Dekanlığın qərarı",
            document=pdf(),
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(ExamChanceGrant.objects.exists())

    def test_retake_save_refused_without_chance(self):
        self.final_score(10)
        self.client_for(self.staff).post(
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
        with bypass_rls():
            self.assertFalse(ResitRecord.objects.filter(enrollment=self.enrollment, resit_score__isnull=False).exists())

    # ── midterm yenidən imtahan şansı ───────────────────────────────────────
    def test_midterm_technical_chance_end_to_end(self):
        response, data = self.grant("midterm", "technical", note="Kompüter imtahan zamanı söndü")  # sənədsiz
        self.assertEqual(response.status_code, 200, data)
        self.assertEqual(data["grants"][0]["document_url"], "")
        self.assertIsNone(data["row"])  # midterm-də 25 % xanası yoxdur
        with bypass_rls():
            grant = ExamChanceGrant.objects.get(student=self.student)
            self.assertEqual((grant.exam_category, grant.reason), ("midterm", "technical"))
            self.assertTrue(
                StudentExamAttemptGrant.objects.filter(exam=self.midterm_exam, student=self.student).exists()
            )
            self.assertFalse(ComponentScore.objects.filter(enrollment=self.enrollment).exists())  # bal toxunulmur
            history = retake_queries.attempt_history(
                [], retake_queries.student_grants(student=self.student, organization=self.org)
            )
        self.assertEqual(len(history), 1)
        self.assertTrue(history[0]["chance_only"])
        self.assertEqual(history[0]["grants"][0].exam_title, "CS201 midterm")

    def test_text_and_order_stay_mandatory_and_attached_document_is_checked(self):
        response, _ = self.grant("midterm", "other", document=pdf())
        self.assertEqual(response.status_code, 400)
        for reason in ("technical", "appeal", "other"):
            with self.subTest(reason=reason):
                response, _ = self.grant("final", reason, note="qısa")
                self.assertEqual(response.status_code, 400)
        response, _ = self.grant("final", "university", note="Rektorun güzəşti")  # əmr № / tarix yox
        self.assertEqual(response.status_code, 400)
        bad = SimpleUploadedFile("emr.exe", b"MZ", content_type="application/octet-stream")
        response, _ = self.grant("midterm", "other", note="Tələbə ezamiyyətdə olub", document=bad)
        self.assertEqual(response.status_code, 400)
        self.assertFalse(ExamChanceGrant.objects.exists())
        response, data = self.grant("midterm", "other", note="Tələbə ezamiyyətdə olub", document=docx())
        self.assertEqual(response.status_code, 200, data)
        with bypass_rls():
            grant = ExamChanceGrant.objects.get()
        self.assertEqual(grant.document_name, "emr.docx")
        self.assertTrue(grant.document.name.endswith(".docx"))
        self.assertEqual(grant.note, "Tələbə ezamiyyətdə olub")

    def test_every_reason_is_granted_without_a_document(self):
        cases = {
            "technical": {"note": "Zalda elektrik kəsildi"},
            "appeal": {"note": "Apellyasiya komissiyasının qərarı"},
            "other": {"note": "Tələbə ezamiyyətdə olub"},
            "university": {"note": "Rektorun güzəşti", "reference_number": "45/Ə", "reference_date": "2026-10-15"},
        }
        for reason, fields in cases.items():
            with self.subTest(reason=reason):
                response, data = self.grant("midterm", reason, **fields)
                self.assertEqual(response.status_code, 200, data)
        with bypass_rls():
            self.assertEqual(ExamChanceGrant.objects.filter(document="").count(), len(cases))
