"""2026-12-14 — «Tam hesabat»ın iki qüsuru (aralıq hesabat c329f8f9):

* «Paylanma» vərəqlərində cədvəl sualının faizi 100%-i keçirdi (məs. «5 bal — 270%»): bir nəfər bir neçə
  meyara bal verir, amma məxrəc adam sayı idi. İndi məxrəc — verilən balların sayı; «Verilən bal sayı» sətri var.
* Qardaş qaydası ilə gizlənən böyük qrup (136 nəfərlik Magistratura) «<3» yazılırdı — sanki cavab azdır.
  İndi «qorunur» yazılır və vərəqin qeydində səbəbi izah olunur.
"""

from __future__ import annotations

from apps.surveys.constants import QuestionKind
from apps.surveys.models import SurveySubmission, SurveySubmissionAnswer
from apps.surveys.services import survey_builder as builder
from apps.surveys.services.survey_report_full import full_report
from core.rls import bypass_rls

from .builder_world import make_survey, questions_of
from .test_satisfaction_survey_2026_12_03 import add_matrix_rows
from .test_survey_interim_report_2026_12_06 import InterimWorld


def seed(survey, count, *, kind="student", program=None, year=None, group=None, scores=(5, 4)):
    question = next(q for q in questions_of(survey) if q.kind == QuestionKind.MATRIX)
    keys = [item["key"] for item in question.options["rows"]]
    with bypass_rls():
        for _ in range(count):
            submission = SurveySubmission.objects.create(
                organization_id=survey.organization_id,
                survey=survey,
                respondent_kind=kind,
                program=program,
                course_year=year,
                group=group,
            )
            SurveySubmissionAnswer.objects.create(
                organization_id=survey.organization_id,
                submission=submission,
                question=question,
                choices=[f"{keys[0]}={scores[0]}", f"{keys[1]}={scores[1]}", f"{keys[2]}=na"],
            )


class MatrixDistributionTest(InterimWorld):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        cls.survey = make_survey(
            cls.w, title="Cədvəl faizi", kinds=((QuestionKind.MATRIX, "Xidmətləri qiymətləndirin"),), k=3, publish=False
        )
        add_matrix_rows(cls.survey)
        with bypass_rls():
            builder.publish(cls.survey)
        seed(cls.survey, 6, program=cls.p1, year=2, group=cls.w["group"], scores=(5, 4))
        seed(cls.survey, 4, program=cls.p2, year=3, group=cls.g3, scores=(2, 2))
        # 1 əməkdaş: «<3» gizlənir; onu qorumaq üçün ən kiçik görünən qrup (III kurs, 4 nəfər) da gizlənir.
        seed(cls.survey, 1, kind="staff", scores=(1, 1))

    def sheet(self, title):
        sheets = {sheet["title"]: sheet for sheet in full_report(self.survey, interim=True)}
        self.assertIn(title, sheets, list(sheets))
        sheet = sheets[title]
        block = sheet["blocks"][0]
        return sheet, block["header"], block["rows"]

    def test_matrix_percent_uses_scores_not_people(self):
        _sheet, header, rows = self.sheet("Paylanma — Kurs")
        by_label = {row[1]: row for row in rows if row[0] == "Xidmətləri qiymətləndirin"}
        # 11 nəfər × 2 bal = 22 bal; «5» — 6 bal → 6/22, köhnə hesab 6/11 idi
        self.assertEqual(by_label["5"][2], 6)
        self.assertAlmostEqual(by_label["5"][3], round(6 / 22, 4))
        self.assertEqual(by_label["Verilən bal sayı"][2], 22)
        self.assertEqual(by_label["Cavab verən (nəfər)"][2], 11)
        # II kurs: 6 nəfər, 12 bal (6 × «5», 6 × «4») → hər biri 50%
        self.assertAlmostEqual(by_label["5"][header.index("II kurs — %")], 0.5)
        self.assertAlmostEqual(by_label["4"][header.index("II kurs — %")], 0.5)
        for row in rows:
            for column, value in enumerate(row):
                if str(header[column]).endswith("%") and isinstance(value, float):
                    self.assertLessEqual(value, 1.0, (row[:2], header[column]))

    def test_sibling_hidden_group_is_labelled_protected(self):
        sheet, header, rows = self.sheet("Paylanma — Kurs")
        five = next(row for row in rows if row[0] == "Xidmətləri qiymətləndirin" and row[1] == "5")
        self.assertEqual(five[header.index("III kurs — say")], "qorunur")
        self.assertEqual(five[header.index("Əməkdaş — say")], "<3")
        self.assertIn("«qorunur»", sheet["note"])

        pivot, header, rows = self.sheet("Orta bal — Kurs")
        by_group = {row[0]: row for row in rows}
        self.assertEqual(by_group["III kurs"][2], "qorunur")
        self.assertEqual(by_group["Əməkdaş"][2], "<3")
        self.assertEqual(by_group["II kurs"][2], 4.5)
        self.assertIn("«qorunur»", pivot["note"])
