"""Sahib 2026-12-03: kodlu sual idxalda «bitişik olur» — sətir sonu və girinti BÜTÜN yollarda qalmalıdır.

Yollar: mətn yapışdırma (etiketli, END_QUESTION etiketli/etiketsiz, sonda cavab açarı), şəkil markerli sual,
Word (.docx: ayrı paraqraflar + Shift+Enter + tab/boşluq girintisi), PDF mətn qatı və PDF layout seqmenti,
yazılı blok (rəqəmlə başlayan kod sətirləri), ``code_text`` göstərməsi.
"""

import io

from django.test import SimpleTestCase

from apps.exams.services.parsing import normalize_pdf_extracted_text, parse_bulk_mcq
from apps.exams.services.parsing.docx_reader import read_docx
from apps.exams.services.parsing.media_markers import split_media_markers
from apps.exams.services.pdf_layout.manifest import PageRect, Rect
from apps.exams.services.pdf_layout.ownership import TextPart, _joined_text
from apps.exams.views.teacher.question_bank._helpers import _parse_written_questions
from core.code_text import is_code_line, render_code_text

STEM = "What does this code print?\nvalues = [7, 12, 18, 25]\nfor v in values:\n    print(v * 2)"
OPTION_B = "for i in range(1, 10):\n    print(i)"

LABELED = """5. What does this code print?
values = [7, 12, 18, 25]
for v in values:
    print(v * 2)
A) 14 24 36 50
B) for i in range(1, 10):
    print(i)
C) 3
D) 4
E) 5
"""


class TextPasteCodeTest(SimpleTestCase):
    def assert_code_kept(self, question):
        self.assertEqual(question["text"], STEM)
        self.assertEqual(question["options"]["B"], OPTION_B)
        self.assertEqual(question["options"]["A"], "14 24 36 50")

    def test_labeled(self):
        self.assert_code_kept(parse_bulk_mcq(LABELED)[0])

    def test_end_question_labeled_keeps_indent(self):
        questions = parse_bulk_mcq(LABELED + "END_QUESTION\n" + LABELED.replace("5.", "6.") + "END_QUESTION\n")
        self.assertEqual(len(questions), 2)
        for question in questions:
            self.assert_code_kept(question)

    def test_end_question_unlabeled_code_stays_in_stem(self):
        raw = "\n".join(
            [
                "7. What does this code print?",
                "values = [7, 12, 18, 25]",
                "for v in values:",
                "    print(v * 2)",
                "14 24 36 50",
                "7 12 18 25",
                "Xəta verir",
                "Heç nə",
                "62",
                "END_QUESTION",
            ]
        )
        question = parse_bulk_mcq(raw)[0]
        self.assertEqual(question["q_no"], "7")
        self.assertEqual(question["text"], STEM)
        self.assertEqual(question["options"]["A"], "14 24 36 50")
        self.assertEqual(question["options"]["E"], "62")

    def test_answer_key_at_end(self):
        raw = LABELED + "\n6. Second?\nA) x\nB) y\nC) z\nD) w\n\nCavablar: 5-B 6-C\n"
        questions = parse_bulk_mcq(raw)
        self.assertEqual(len(questions), 2)
        self.assert_code_kept(questions[0])
        self.assertEqual(questions[0]["correct"], ["B"])
        self.assertEqual(questions[1]["correct"], ["C"])

    def test_option_code_continuation_lines(self):
        raw = "1. Hansı kod 0..2 çap edir?\nA) for i in range(3):\n    print(i)\nB) x = 1\ny = 2\nC) 3\nD) 4\n"
        options = parse_bulk_mcq(raw)[0]["options"]
        self.assertEqual(options["A"], "for i in range(3):\n    print(i)")
        self.assertEqual(options["B"], "x = 1\ny = 2")

    def test_plain_prose_option_continuation_still_joins_with_space(self):
        raw = "1. Sual?\nA) birinci variantın\ndavamı burada\nB) iki\nC) üç\nD) dörd\n"
        self.assertEqual(parse_bulk_mcq(raw)[0]["options"]["A"], "birinci variantın davamı burada")


class MediaMarkerCodeTest(SimpleTestCase):
    def test_marker_question_keeps_lines(self):
        raw = LABELED.replace("print?", "print? [[img:1]]").replace("C) 3", "C) [[img:2]]")
        question = parse_bulk_mcq(raw)[0]
        self.assertEqual(question["media_refs"], {"stem": [1], "C": [2]})
        self.assertEqual(question["text"], STEM)
        self.assertEqual(question["options"]["B"], OPTION_B)
        self.assertEqual(question["options"]["C"], "—")

    def test_marker_only_line_dropped_and_inline_marker_spaced(self):
        text, refs = split_media_markers("Sual[[img:3]]mətn\n[[img:4]]\n    print(x)")
        self.assertEqual(refs, [3, 4])
        self.assertEqual(text, "Sual mətn\n    print(x)")


def _docx_bytes() -> bytes:
    import docx

    document = docx.Document()
    document.add_paragraph("5. What does this code print?")
    document.add_paragraph("values = [7, 12, 18, 25]")
    document.add_paragraph("for v in values:")
    document.add_paragraph("    print(v * 2)")
    soft = document.add_paragraph()
    run = soft.add_run("total = 0")
    run.add_break()  # Shift+Enter (w:br)
    run.add_text("if total:")
    run.add_break()
    run.add_tab()
    run.add_text("print(total)")
    document.add_paragraph("A) 14 24 36 50")
    document.add_paragraph("B) for i in range(1, 10):")
    document.add_paragraph("        print(i)")
    document.add_paragraph("C)   üç   söz")
    document.add_paragraph("D) 4")
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


class DocxCodeTest(SimpleTestCase):
    def test_paragraphs_soft_breaks_and_indent_survive(self):
        extract = read_docx(_docx_bytes())
        self.assertIn("\n    print(v * 2)\n", extract.text)
        self.assertIn("total = 0\nif total:\n    print(total)\n", extract.text)
        question = parse_bulk_mcq(extract.text)[0]
        self.assertEqual(question["text"], STEM + "\ntotal = 0\nif total:\n    print(total)")
        self.assertEqual(question["options"]["B"], "for i in range(1, 10):\n        print(i)")
        # Adi mətnin boşluqları əvvəlki kimi birləşir.
        self.assertEqual(question["options"]["C"], "üç söz")


class PdfCodeTest(SimpleTestCase):
    def test_text_layer_does_not_split_code_numbers(self):
        raw = LABELED.replace("    print(v * 2)", "    print(v  *  2)")
        normalized = normalize_pdf_extracted_text(raw)
        self.assertIn("\n    print(v * 2)\n", normalized)
        self.assertIn("B) for i in range(1, 10):\n    print(i)", normalized)
        self.assert_question(parse_bulk_mcq(normalized))

    def test_glued_prose_options_still_split(self):
        normalized = normalize_pdf_extracted_text("1. Sual nədir? A) bir B) iki C) üç D) dörd")
        self.assertEqual(normalized, "1. Sual nədir?\nA) bir\nB) iki\nC) üç\nD) dörd")

    def assert_question(self, questions):
        self.assertEqual(len(questions), 1)
        self.assertEqual(questions[0]["text"], STEM)
        self.assertEqual(questions[0]["options"]["B"], OPTION_B)

    def test_layout_segment_keeps_code_lines_with_geometric_indent(self):
        def part(text, x0):
            return TextPart(text, PageRect(0, Rect(x0, 0.0, x0 + 6.0 * len(text), 10.0)))

        parts = [
            part("What does this code print?", 90.0),
            part("values = [7, 12, 18, 25]", 72.0),
            part("for v in values:", 72.0),
            part("print(v * 2)", 96.0),
        ]
        self.assertEqual(_joined_text(parts), STEM)
        prose = [part("Uzun sual mətni sətir", 90.0), part("sonunda bölünüb", 72.0)]
        self.assertEqual(_joined_text(prose), "Uzun sual mətni sətir sonunda bölünüb")


class WrittenBlockCodeTest(SimpleTestCase):
    def test_numbered_code_lines_do_not_split_questions(self):
        content = "\n".join(
            [
                "1. Aşağıdakı sorğunun nəticəsini izah edin:",
                "1. SELECT name FROM users;",
                "2. DELETE FROM users WHERE id = 3;",
                "2. Kodun nəticəsi nədir?",
                "for i in range(3):",
                "    print(i)",
                "    3. this indented line stays",
                "r = 3.14 * 2",
                "```",
                "4. inside fence",
                "```",
                "3. Üçüncü sual",
            ]
        )
        questions = _parse_written_questions(content)
        self.assertEqual(len(questions), 3)
        self.assertEqual(
            questions[0],
            "Aşağıdakı sorğunun nəticəsini izah edin:\n1. SELECT name FROM users;\n2. DELETE FROM users WHERE id = 3;",
        )
        self.assertEqual(
            questions[1],
            "Kodun nəticəsi nədir?\nfor i in range(3):\n    print(i)\n    3. this indented line stays\n"
            "r = 3.14 * 2\n```\n4. inside fence\n```",
        )
        self.assertEqual(questions[2], "Üçüncü sual")

    def test_plain_numbering_unchanged(self):
        self.assertEqual(_parse_written_questions("1. Bir\n2. İki\n5) Beş"), ["Bir", "İki", "Beş"])
        self.assertEqual(_parse_written_questions("Nömrəsiz sual"), ["Nömrəsiz sual"])


class CodeTextRenderTest(SimpleTestCase):
    def test_parsed_code_renders_as_block_with_lines(self):
        html = render_code_text(parse_bulk_mcq(LABELED)[0]["text"])
        self.assertIn('<code class="ems-code" translate="no">', html)
        self.assertIn("values = [7, 12, 18, 25]\nfor v in values:\n    print(v * 2)</code>", html)

    def test_is_code_line(self):
        self.assertTrue(is_code_line("    print(v * 2)"))
        self.assertFalse(is_code_line("Bu adi cümlədir"))
        self.assertFalse(is_code_line("   "))
