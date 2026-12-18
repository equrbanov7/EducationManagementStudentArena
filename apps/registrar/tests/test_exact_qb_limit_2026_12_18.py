"""Sahib 2026-12-18 (MR-001941): q/b limiti DƏQİQ göstərilir — 7,5 saat → «3,75 q/b», aşağı yuvarlanmış «3» yox.

Qərar saatladır (``exam_eligibility.resolve``: buraxılan saat > icazəli saat); dəyişən yalnız göstərişdir.
"""

from decimal import Decimal

from django.template import Context, Template
from django.test import SimpleTestCase
from django.utils import translation

from apps.registrar import attendance, final_sheet
from apps.registrar.language_level_grading import ABSENCE_LIMIT, journal_limit_qb


class ExactQbLimitTests(SimpleTestCase):
    def test_exact_qb_values(self):
        self.assertEqual(attendance.exact_qb(Decimal("7.5")), Decimal("3.75"))
        self.assertEqual(attendance.exact_qb(Decimal("15")), Decimal("7.5"))
        self.assertEqual(attendance.exact_qb(Decimal("8")), 4)
        self.assertEqual(str(attendance.exact_qb(Decimal("8"))), "4")
        self.assertEqual(attendance.exact_qb(Decimal("11.25")), Decimal("5.625"))

    def test_journal_limit_qb(self):
        self.assertEqual(journal_limit_qb(False, Decimal("7.5"), 2), Decimal("3.75"))
        self.assertEqual(journal_limit_qb(False, None, 2), 0)
        self.assertEqual(journal_limit_qb(True, Decimal("7.5"), 2), ABSENCE_LIMIT)

    def test_qb_display_limit_is_exact(self):
        shown = attendance.qb_display(Decimal("7"), Decimal("7.5"))
        self.assertEqual(shown["absence_count"], Decimal("3.5"))
        self.assertEqual(shown["limit_count"], Decimal("3.75"))
        self.assertLess(shown["absence_count"], shown["limit_count"])  # 7 ≤ 7,5 saat → buraxılır
        over = attendance.qb_display(Decimal("8"), Decimal("7.5"))
        self.assertGreater(over["absence_count"], over["limit_count"])  # 0,5 saat artıq → kəsilir

    def test_final_sheet_text_uses_comma(self):
        self.assertEqual(final_sheet.qb_text({"qb_count": Decimal("3.5"), "limit_qb": Decimal("3.75")}), "3,5/3,75")
        self.assertEqual(final_sheet.qb_text({"qb_count": 4, "limit_qb": 7}), "4/7")

    def test_template_renders_comma(self):
        with translation.override("az"):
            out = Template("{{ v }}|{{ w }}|{{ n }}").render(
                Context(
                    {
                        "v": attendance.exact_qb(Decimal("7.5")),
                        "w": attendance.exact_qb(Decimal("11.25")),
                        "n": attendance.exact_qb(8),
                    }
                )
            )
        self.assertEqual(out, "3,75|5,625|4")
