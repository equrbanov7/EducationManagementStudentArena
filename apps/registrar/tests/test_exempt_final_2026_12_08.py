"""Sahib 2026-12-08 — fəndən azad olunanlar: «Yekun nəticələr»dən çıxır, İmtahan Mərkəzi 100 üzərindən yekun yazır.

* «Yekun nəticələr» — fəndən azad (``dropped``) və dondurulmuş nəticəsiz tələbə görünmür; azad tələbənin yazılmış
  yekunu isə «Fəndən azad» növlü nəticə sətridir (giriş / imtahan yoxdur);
* «İmtahan balının daxil edilməsi» — YALNIZ finalda ən aşağıda «Fəndən azad olunanlar» bölməsi (səbəb ilə);
  midterm ekranı və final siyahısının özü dəyişmir;
* yazı — 0..100 tam ədəd, >100 rədd, sənəd opsional; append-only ``ExamScoreEntry(assessment="exempt")``;
* oxu — jurnalın «Yekun qiymət» tabı, «Yekun bal vərəqi», transkript eyni balı göstərir.
"""

from __future__ import annotations

import io
from datetime import timedelta

from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from apps.registrar import exam_score_entry as service
from apps.registrar import exam_score_midterm, exempt_final, exempt_final_write, final_results
from apps.registrar import final_results_query as query
from apps.registrar import final_sheet, journal_removal, subject_exempt, transcript
from apps.registrar.models import Enrollment, ExamScoreEntry, ExamScoreEntryKind, StudentAcademicRecord
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture
from core.rls import bypass_rls

from .test_exam_score_appeal_cell_2026_11_17 import INT


def _pdf(name="azad.pdf"):
    return SimpleUploadedFile(name, b"%PDF-1.4\n%%EOF\n", content_type="application/pdf")


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ExemptFinalTest(MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("exf")
            cls.kept, cls.exempt = cls.enrollments
            subject_exempt.exempt_student(
                offering=cls.offering,
                enrollment_id=cls.exempt.pk,
                actor=cls.rim,
                removal=journal_removal.clean("other", "Olimpiada qalibi"),
            )
            # Dondurulmuş (akademik məzuniyyət) nəticəsiz tələbə — «Yekun nəticələr»də görünməməlidir.
            record = StudentAcademicRecord.objects.get(student=cls.kept.student)
            frozen_user = cls._member("exf_frozen", "student")
            StudentAcademicRecord.objects.create(
                organization=cls.org,
                student=frozen_user,
                program=record.program,
                curriculum=record.curriculum,
                group=cls.group,
                admission_year=2026,
            )
            cls.frozen = Enrollment.objects.create(organization=cls.org, student=frozen_user, offering=cls.offering)
            Enrollment.objects.filter(pk=cls.frozen.pk).update(status=Enrollment.Status.SUSPENDED)

    def setUp(self):
        cache.clear()

    # ── köməkçilər ───────────────────────────────────────────────────────────
    def _client(self, user):
        client = Client(REMOTE_ADDR=INT)
        client.force_login(user)
        session = client.session
        session["active_organization"] = self.org.slug
        session.save()
        return client

    def _page(self, assessment):
        response = self._client(self.center).get(
            reverse("accounts:profile"),
            {"section": "exam-score-entry", "ese_offering": str(self.offering.pk), "ese_assessment": assessment},
        )
        self.assertEqual(response.status_code, 200)
        return response.content.decode()

    def _post(self, score, *, user=None, document=None):
        data = {"action": "save_exempt", "offering_id": str(self.offering.pk), f"exempt__{self.exempt.pk}": score}
        if document is not None:
            data[f"exempt_doc__{self.exempt.pk}"] = document
        return self._client(user or self.center).post(reverse("accounts:exam_score_entry"), data)

    def _save(self, score, *, user=None):
        with bypass_rls():
            return exempt_final_write.save_exempt_scores(
                offering=self.offering,
                rows=[{"enrollment_id": str(self.exempt.pk), "score": score, "evidence": None}],
                by_user=user or self.center,
            )

    def _entries(self):
        with bypass_rls():
            return list(ExamScoreEntry.objects.filter(enrollment=self.exempt).order_by("created_at"))

    def _dataset_rows(self):
        with bypass_rls():
            data = final_results.build_dataset(self.org, self.period)
        return {row["username"]: row for row in query.serialize(data, data["rows"])}

    # ── (1) «Yekun nəticələr» ────────────────────────────────────────────────
    def test_exempt_and_suspended_students_without_score_are_absent_from_final_results(self):
        rows = self._dataset_rows()
        self.assertIn(self.kept.student.username, rows)
        self.assertNotIn(self.exempt.student.username, rows)
        self.assertNotIn(self.frozen.student.username, rows)

    def test_recorded_exempt_score_is_the_final_result_row(self):
        self.assertEqual(self._save("85")["written"], 1)
        row = self._dataset_rows()[self.exempt.student.username]
        self.assertEqual(row["total"], 85)
        self.assertIsNone(row["entry"])
        self.assertIsNone(row["exam"])
        self.assertEqual(row["kind"], final_results.EXEMPT_KIND)
        self.assertEqual(row["status"], "passed")
        self.assertEqual(row["status_label"], exempt_final.status_label())
        flt = query.Filters.from_params({"sort": "entry"})
        with bypass_rls():
            data = final_results.build_dataset(self.org, self.period)
        query.sort_rows(data, query.filter_rows(data, flt), flt)  # «Giriş» sıralaması boş giriş ilə sınmır

    # ── (2) ekran: yalnız final, səbəb ilə ───────────────────────────────────
    def test_final_page_shows_exempt_section_with_reason(self):
        page = self._page("final")
        self.assertIn("data-ese-exempt-divider", page)
        self.assertIn(f'name="exempt__{self.exempt.pk}"', page)
        self.assertIn("Olimpiada qalibi", page)
        self.assertIn("Digər", page)
        # Jurnaldakı (enrolled) tələbə bu bölmədə deyil.
        self.assertNotIn(f'name="exempt__{self.kept.pk}"', page)

    # ── (5) midterm ekranı və final siyahısı dəyişmir ───────────────────────
    def test_midterm_page_has_no_exempt_section(self):
        page = self._page("midterm")
        self.assertNotIn("data-ese-exempt-divider", page)
        self.assertNotIn("exempt__", page)

    def test_rosters_still_list_only_journal_students(self):
        with bypass_rls():
            final_ids = [row["enrollment"].pk for row in service.roster_for_offering(offering=self.offering)["rows"]]
            midterm_ids = [
                row["enrollment"].pk for row in exam_score_midterm.roster_for_offering(offering=self.offering)["rows"]
            ]
        self.assertEqual(final_ids, [self.kept.pk])
        self.assertEqual(midterm_ids, [self.kept.pk])

    # ── (3) yazı ─────────────────────────────────────────────────────────────
    def test_post_saves_score_out_of_100_with_optional_document(self):
        response = self._post("100", document=_pdf())
        self.assertEqual(response.status_code, 302)
        entries = self._entries()
        self.assertEqual(len(entries), 1)
        entry = entries[0]
        self.assertEqual(entry.assessment, exempt_final.EXEMPT)
        self.assertEqual(entry.kind, ExamScoreEntryKind.INITIAL)
        self.assertEqual(int(entry.new_score), 100)
        self.assertTrue(entry.evidence)
        self.assertEqual(entry.entered_by, self.center)
        self.assertIn("ese_assessment=final", response["Location"])

    def test_zero_without_document_is_accepted(self):
        self.assertEqual(self._post("0").status_code, 302)
        self.assertEqual([int(e.new_score) for e in self._entries()], [0])

    def test_score_above_100_is_rejected(self):
        result = self._save("101")
        self.assertEqual(result["failed"], 1)
        self.assertEqual(self._entries(), [])
        self.assertEqual(self._post("150").status_code, 302)
        self.assertEqual(self._entries(), [])

    def test_blank_and_same_score_do_not_write(self):
        self.assertEqual(self._save("")["skipped"], 1)
        self._save("70")
        self.assertEqual(self._save("70")["skipped"], 1)
        self.assertEqual(len(self._entries()), 1)

    def test_journal_student_cannot_get_exempt_score(self):
        with bypass_rls():
            result = exempt_final_write.save_exempt_scores(
                offering=self.offering,
                rows=[{"enrollment_id": str(self.kept.pk), "score": "90", "evidence": None}],
                by_user=self.center,
            )
            self.assertFalse(ExamScoreEntry.objects.filter(enrollment=self.kept).exists())
        self.assertEqual(result["failed"], 1)
        self.assertEqual(result["failed_by_enrollment"][str(self.kept.pk)], exempt_final_write.not_exempt_message())

    def test_change_after_window_is_audited_correction(self):
        self._save("60")
        with bypass_rls():
            ExamScoreEntry.objects.filter(enrollment=self.exempt).update(created_at=timezone.now() - timedelta(days=1))
        self.assertEqual(self._save("75", user=self.staff)["written"], 1)
        kinds = [(e.kind, e.old_score, int(e.new_score)) for e in self._entries()]
        self.assertEqual(kinds[-1][0], ExamScoreEntryKind.CORRECTION)
        self.assertEqual(int(kinds[-1][1]), 60)
        # Müəllimin (apellyasiya hüququ yox) pəncərədən sonra dəyişikliyi rədd olunur.
        self.assertEqual(self._save("80", user=self.teacher)["failed"], 1)

    def test_restored_student_loses_the_exempt_score(self):
        self._save("88")
        with bypass_rls():
            decision = subject_exempt.exempt_rows(self.offering)[0]["decision_id"]
            subject_exempt.restore_student(offering=self.offering, decision_id=decision, actor=self.rim)
            self.assertEqual(exempt_final.period_scores(self.org, self.period), {})
        self.assertNotEqual(self._dataset_rows()[self.exempt.student.username]["kind"], final_results.EXEMPT_KIND)

    # ── (4) yekun bal oxunan yerlər ─────────────────────────────────────────
    def test_score_flows_to_journal_final_sheet_and_transcript(self):
        self._save("85")
        with bypass_rls():
            rows = exempt_final.journal_rows(self.offering)
            self.assertEqual([(row["enrollment"].pk, row["score_display"]) for row in rows], [(self.exempt.pk, "85")])
            data = transcript.build_student_transcript(student=self.exempt.student, organization=self.org)
            payload = final_sheet.build_workbook(
                offering=self.offering, breakdown={"rows": [], "exempt_rows": rows, "entry_max": 50}
            )
        found = [row for sem in data["semesters"] for row in sem["rows"] if row.get("exempt_final")]
        self.assertEqual(len(found), 1)
        self.assertEqual(int(found[0]["result"]["total"]), 85)
        self.assertTrue(found[0]["result"]["passed"])
        self.assertIsNone(found[0]["result"]["entry_score"])
        from openpyxl import load_workbook

        sheet = load_workbook(io.BytesIO(payload)).active
        notes = [str(cell.value) for row in sheet.iter_rows() for cell in row if cell.value]
        self.assertTrue(any("85" in note and exempt_final.status_label() in note for note in notes))

    def test_journal_yekun_tab_shows_exempt_score(self):
        self._save("85")
        page = self._client(self.rim).get(reverse("registrar:journal_detail", args=[self.offering.pk]), {"jt": "yekun"})
        self.assertEqual(page.status_code, 200)
        self.assertContains(page, "jd2-exfin")
        self.assertContains(page, "Olimpiada qalibi")

    def test_student_sees_own_score_after_release_delay(self):
        self._save("85")
        with bypass_rls():
            hidden = transcript.build_student_transcript(
                student=self.exempt.student, organization=self.org, student_view=True
            )
            ExamScoreEntry.objects.filter(enrollment=self.exempt).update(created_at=timezone.now() - timedelta(days=3))
            shown = transcript.build_student_transcript(
                student=self.exempt.student, organization=self.org, student_view=True
            )

        def exempt_rows(data):
            return [row for sem in data.get("semesters", []) for row in sem["rows"] if row.get("exempt_final")]

        self.assertEqual(exempt_rows(hidden), [])
        self.assertEqual(len(exempt_rows(shown)), 1)
