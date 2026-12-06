"""Sahib 2026-12-07 — sorğunun «Tam hesabat»ı (RİM rəhbəri): dəqiq saylar + faiz, bütün açıq cavablar, rəngli.

* ``?mode=full`` yalnız canlı nəticəni görənə (RİM / superadmin); yaradan — yox.
* Hər variant: say (nəfər) + faiz; cədvəl sualının hər meyarı 1–5 say və faiz; NPS tərkibi.
* Açıq cavabların HAMISI (300 həddi yox), kimliksiz.
* Paylanma vərəqlərində hər qrup üçün «say» və «%» sütunu; ``< k`` qrup «<k».
* RİM-in «Ümumi» / «Ətraflı» ixracı da dəqiqdir (say sütunu var).
"""

from __future__ import annotations

import io

from django.urls import reverse

from apps.surveys.constants import QuestionKind
from apps.surveys.models import SurveySubmission, SurveySubmissionAnswer
from apps.surveys.services import survey_builder as builder
from core.rls import bypass_rls

from .builder_world import ALL_KINDS, make_survey, questions_of
from .test_satisfaction_survey_2026_12_03 import add_matrix_rows
from .test_survey_interim_report_2026_12_06 import InterimWorld

KINDS = (*ALL_KINDS, (QuestionKind.MATRIX, "Kitabxananı qiymətləndirin"))


def seed(survey, count, *, program, year, group, likert, nps, text_prefix):
    with bypass_rls():
        for index in range(count):
            submission = SurveySubmission.objects.create(
                organization_id=survey.organization_id,
                survey=survey,
                respondent_kind="student",
                program=program,
                course_year=year,
                group=group,
            )
            rows = []
            for question in questions_of(survey):
                row = SurveySubmissionAnswer(
                    organization_id=survey.organization_id, submission=submission, question=question
                )
                options = question.options or {}
                if question.kind == QuestionKind.LIKERT5:
                    row.number = likert
                elif question.kind == QuestionKind.NPS:
                    row.number = nps
                elif question.kind == QuestionKind.YESNO:
                    row.number = 1
                elif question.kind in (QuestionKind.SINGLE, QuestionKind.MULTI):
                    row.choices = [options["choices"][0]["key"]]
                elif question.kind == QuestionKind.MATRIX:
                    keys = [item["key"] for item in options.get("rows", [])]
                    row.choices = [f"{keys[0]}={likert}", f"{keys[1]}=na"]
                else:
                    row.text = f"{text_prefix} {index}"
                rows.append(row)
            SurveySubmissionAnswer.objects.bulk_create(rows)


class FullReportTest(InterimWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.survey = make_survey(cls.w, title="Tam hesabat sorğusu", kinds=KINDS, k=3, publish=False)
        add_matrix_rows(cls.survey)
        with bypass_rls():
            builder.publish(cls.survey)
        seed(cls.survey, 6, program=cls.p1, year=2, group=cls.w["group"], likert=5, nps=10, text_prefix="Kitab az")
        seed(cls.survey, 3, program=cls.p2, year=3, group=cls.g3, likert=2, nps=3, text_prefix="Wi-Fi zəif")

    def xlsx(self, user, mode="full"):
        return self.page(user, reverse("surveys:builder_export_xlsx", args=[self.survey.pk]) + f"?mode={mode}")

    def book(self, response):
        from openpyxl import load_workbook

        self.assertEqual(response.status_code, 200, response.content[:300])
        return load_workbook(io.BytesIO(response.content))

    def rows(self, sheet):
        return [list(row) for row in sheet.iter_rows(values_only=True)]

    def test_only_rim_gets_full_report(self):
        self.assertNotEqual(self.xlsx(self.qc).status_code, 200)
        self.assertEqual(self.xlsx(self.chair).status_code, 403)
        page = self.page(self.rim, self.builder_results(self.survey))
        self.assertContains(page, 'data-svb-xlsx="full"')

    def test_exact_counts_texts_and_distribution(self):
        book = self.book(self.xlsx(self.rim))
        for name in ("Xülasə", "Suallar", "Meyarlar", "Bölmələr", "Açıq cavablar", "İştirak"):
            self.assertIn(name, book.sheetnames)
        self.assertIn("Orta bal — İxtisas və kurs", book.sheetnames)
        self.assertIn("Paylanma — Tədris bölməsi", book.sheetnames)
        summary = book["Xülasə"]
        self.assertIn("ARALIQ HESABAT", summary["A2"].value)
        questions = self.rows(book["Suallar"])
        likert = [row for row in questions if row[0] == "Xidmətdən razıyam"]
        by_option = {row[1]: row for row in likert}
        self.assertEqual(by_option["Tamamilə razıyam"][2], 6)  # dəqiq say, səbət yox
        self.assertAlmostEqual(by_option["Tamamilə razıyam"][3], 0.6667)
        self.assertEqual(by_option["Razı deyiləm"][2], 3)
        nps = {row[1]: row for row in questions if row[0] == "Bizi dostunuza tövsiyə edərdinizmi?"}
        self.assertEqual(nps["Tövsiyə edən (9–10)"][2], 6)
        self.assertEqual(nps["Tənqidçi (0–6)"][2], 3)
        self.assertEqual(nps["NPS"][5], 33.3)
        texts = [row[1] for row in self.rows(book["Açıq cavablar"]) if row and isinstance(row[0], int)]
        self.assertEqual(len([t for t in texts if str(t).startswith(("Kitab az", "Wi-Fi zəif"))]), 18)  # 2 sual × 9
        criteria = [row for row in self.rows(book["Meyarlar"]) if row[1] == "Fond"]
        self.assertEqual(criteria[0][2], 4.0)  # (6×5 + 3×2) / 9
        self.assertEqual(criteria[0][3:8], [0, 3, 0, 0, 6])
        course = self.rows(book["Paylanma — Kurs"])
        header = course[3]
        self.assertIn("II kurs — say", header)
        self.assertIn("II kurs — %", header)
        row = next(r for r in course if r[0] == "Xidmətdən razıyam" and r[1] == "Tamamilə razıyam")
        self.assertEqual(row[header.index("II kurs — say")], 6)
        self.assertEqual(row[header.index("II kurs — %")], 1.0)
        self.assertEqual(row[header.index("III kurs — say")], 0)
        participation = self.rows(book["İştirak"])
        self.assertTrue(any(r[0] == "Cəmi" and isinstance(r[1], int) for r in participation if r))
        with bypass_rls():
            self.survey.refresh_from_db()
        self.assertEqual(self.survey.status, "published")

    def test_rim_summary_and_detail_are_exact(self):
        book = self.book(self.xlsx(self.rim, "summary"))
        header = [cell.value for cell in book["Nəticələr"][1]]
        self.assertIn("Say", header)
        rows = [list(r) for r in book["Nəticələr"].iter_rows(min_row=2, values_only=True)]
        likert = next(r for r in rows if r[0] == "Xidmətdən razıyam" and r[1] == "Tamamilə razıyam")
        self.assertEqual(likert[header.index("Say")], 6)
        texts = [r for r in book["Açıq cavablar"].iter_rows(min_row=2, values_only=True)]
        self.assertEqual(len(texts), 18)
        detail = self.book(self.xlsx(self.rim, "detail"))
        head = [cell.value for cell in detail["Paylanma — Kurs"][1]]
        self.assertIn("II kurs — say", head)

    def test_closed_survey_full_report_for_rim_only(self):
        with bypass_rls():
            builder.close(self.survey)
        self.assertEqual(self.xlsx(self.qc).status_code, 403)
        book = self.book(self.xlsx(self.rim))
        self.assertIn("Yekun nəticə", book["Xülasə"]["A2"].value)
        page = self.page(self.qc, self.builder_results(self.survey))
        self.assertNotContains(page, 'data-svb-xlsx="full"')
        self.assertContains(self.page(self.rim, self.builder_results(self.survey)), 'data-svb-xlsx="full"')
