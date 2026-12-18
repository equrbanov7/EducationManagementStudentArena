"""Sahib 2026-12-18: q/b limiti tam saat ÷ 2 göstərilir — 7,5 saat → «3,5», 11,25 → «5,5» (nə «3» / «5», nə «3,75»).

Qərar saatladır (``exam_eligibility.resolve``: buraxılan saat > icazəli saat); qayıb tam saatla yazıldığına görə
``q/b > göstərilən limit`` ⇔ kəsilib — ekran qərarla üst-üstə düşür.
"""

from decimal import Decimal

from django.template import Context, Template
from django.test import SimpleTestCase
from django.utils import translation

from apps.registrar import attendance, exam_eligibility, final_sheet
from apps.registrar.language_level_grading import ABSENCE_LIMIT, journal_limit_qb


class QbLimitDisplayTests(SimpleTestCase):
    def test_allowed_qb_values(self):
        self.assertEqual(attendance.allowed_qb(Decimal("7.5")), Decimal("3.5"))
        self.assertEqual(attendance.allowed_qb(Decimal("11.25")), Decimal("5.5"))
        self.assertEqual(attendance.allowed_qb(Decimal("15")), Decimal("7.5"))
        self.assertEqual(str(attendance.allowed_qb(Decimal("8"))), "4")
        self.assertEqual(str(attendance.allowed_qb(Decimal("22.5"))), "11")

    def test_journal_limit_qb(self):
        self.assertEqual(journal_limit_qb(False, Decimal("7.5"), 2), Decimal("3.5"))
        self.assertEqual(journal_limit_qb(False, None, 2), 0)
        self.assertEqual(journal_limit_qb(True, Decimal("7.5"), 2), ABSENCE_LIMIT)

    def test_display_matches_decision_for_every_hour(self):
        # Qayıb tam saatla yazılır (1 saatlıq dərs = 0,5 q/b): kəsilib ⇔ q/b > göstərilən limit.
        for lesson_hours in (15, 30, 45, 60, 75, 90, 105, 120):
            for absent_hours in range(0, 41):
                result = exam_eligibility.resolve(
                    absence_hours=absent_hours, lesson_hours=lesson_hours, limit_percent=25
                )
                self.assertEqual(
                    result["barred"], result["absence_count"] > result["limit_count"], (lesson_hours, absent_hours)
                )

    def test_screenshot_case_45_hours(self):
        # 45 saat, 11 saat qayıb (5,5 q/b) → «5,5 / 5,5», buraxılır; 12 saat (6 q/b) → kəsilir.
        ok = exam_eligibility.resolve(absence_hours=11, lesson_hours=45, limit_percent=25)
        self.assertEqual(
            (ok["absence_count"], ok["limit_count"], ok["barred"]), (Decimal("5.5"), Decimal("5.5"), False)
        )
        over = exam_eligibility.resolve(absence_hours=12, lesson_hours=45, limit_percent=25)
        self.assertTrue(over["barred"])

    def test_final_sheet_text_uses_comma(self):
        self.assertEqual(final_sheet.qb_text({"qb_count": Decimal("3.5"), "limit_qb": Decimal("3.5")}), "3,5/3,5")
        self.assertEqual(final_sheet.qb_text({"qb_count": 4, "limit_qb": 7}), "4/7")

    def test_template_renders_comma(self):
        with translation.override("az"):
            out = Template("{{ v }}|{{ n }}").render(
                Context({"v": attendance.allowed_qb(Decimal("11.25")), "n": attendance.allowed_qb(8)})
            )
        self.assertEqual(out, "5,5|4")
