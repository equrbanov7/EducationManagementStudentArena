"""Canlı imtahan CSV ixracının bayt formatı (sahib 2026-12-14: «CSV-də format səhvliyi»).

Kök səbəb: fayl vergüllə ayrılırdı. az_AZ / en_AZ / ru_RU regional ayarlarında onluq
ayırıcı «,» olduğundan Excel siyahı ayırıcısı kimi «;» gözləyir — bütün sətir A
sütununa düşürdü; çoxsətirli sual mətni (SQL kodu) xananı da parçalayırdı.

Bu testlər baytları yoxlayır: UTF-8 BOM, «;» ayırıcı, CRLF, düzgün dırnaqlama, başlıq
və sətirlərin sütun sayı, bir sətirlik xanalar, formula neytrallaşdırması, başlıqlar.
"""

from __future__ import annotations

import csv
import io

from django.test import SimpleTestCase, TestCase
from django.urls import reverse

from apps.live_exam.models import LiveAnswer, LivePlayer, LiveSession
from core.export_safety import EXCEL_CSV_DELIMITER, UTF8_BOM, excel_csv_writer, single_line

from .lx_sec_support import login_client, make_exam, make_org, make_session, make_teacher, reset_rate_limits

_BOM = b"\xef\xbb\xbf"
_COLUMNS = 8


class ExcelCsvHelperTest(SimpleTestCase):
    def test_writer_emits_bom_semicolon_crlf_and_neutralises(self):
        buffer = io.StringIO()
        writer = excel_csv_writer(buffer)
        writer.writerow(["Oyunçu", "=1+1", "a;b", 'dırnaq "x"', 7])
        self.assertEqual(buffer.getvalue(), UTF8_BOM + 'Oyunçu;\'=1+1;"a;b";"dırnaq ""x""";7\r\n')
        self.assertEqual(EXCEL_CSV_DELIMITER, ";")

    def test_single_line_collapses_whitespace_only_for_strings(self):
        self.assertEqual(single_line("SELECT 1\r\nFROM  t;\n\tWHERE x"), "SELECT 1 FROM t; WHERE x")
        self.assertEqual(single_line(42), 42)
        self.assertIsNone(single_line(None))


class LiveResultsCsvFormatTest(TestCase):
    def setUp(self):
        reset_rate_limits()
        from django.contrib.auth import get_user_model

        owner = get_user_model().objects.create_user("lxcsv_owner", "lxcsv_owner@example.com", "StrongPass123!")
        self.org = make_org("LX CSV Org", owner)
        self.author = make_teacher("lxcsv_author", self.org)
        self.exam = make_exam(self.author, self.org, "lxcsv-exam", questions=1)
        self.question = self.exam.questions.get()
        self.question.text = "Nəticə nədir?\nSELECT ROUND(250.75 * 0.85, 2);\r\n-- şərh, vergül; nöqtəli vergül"
        self.question.save(update_fields=["text"])
        self.correct = self.question.options.get(is_correct=True)
        self.correct.text = "213,14; və ya\n213.14"
        self.correct.save(update_fields=["text"])
        self.session = make_session(
            self.exam, self.author, state=LiveSession.STATE_FINISHED, selected_question_ids=[self.question.id]
        )
        players = (
            ("Şəbnəm Əliyeva", 1800, "lxcsv-1"),
            ('@SUM(A1) "Ləqəb"', 900, "lxcsv-2"),
        )
        for nickname, score, client_id in players:
            player = LivePlayer.objects.create(
                session=self.session, nickname=nickname, client_id=client_id, score=score
            )
            LiveAnswer.objects.create(
                session=self.session,
                player=player,
                question_id=self.question.id,
                choice_id=self.correct.id,
                choice_ids=[self.correct.id],
                is_correct=True,
                awarded_points=score,
                answer_ms=1234,
            )
        self.url = reverse(
            "liveExam:teacher_live_session_export", kwargs={"slug": self.exam.slug, "pin": self.session.pin}
        )

    def _get(self):
        response = login_client(self.author, self.org).get(self.url)
        self.assertEqual(response.status_code, 200)
        return response

    def test_bytes_bom_semicolon_crlf_and_single_line_cells(self):
        raw = self._get().content
        self.assertTrue(raw.startswith(_BOM + "Oyunçu;".encode()), raw[:40])
        self.assertNotIn(_BOM, raw[3:])
        text = raw[3:].decode("utf-8")
        lines = text.split("\r\n")
        self.assertEqual(lines[-1], "")
        self.assertEqual(len(lines) - 1, 3)  # başlıq + 2 cavab; çoxsətirli mətn sətir yaratmır
        self.assertNotIn("\n", "".join(lines))
        self.assertNotIn("\r", "".join(lines))
        self.assertEqual(lines[1].split(";")[:3], ["Şəbnəm Əliyeva", "1800", "1"])

    def test_header_and_rows_have_same_column_count(self):
        rows = list(csv.reader(io.StringIO(self._get().content.decode("utf-8-sig")), delimiter=";"))
        self.assertEqual([len(row) for row in rows], [_COLUMNS] * 3)
        body = rows[1:]
        self.assertEqual(body[0][3], "Nəticə nədir? SELECT ROUND(250.75 * 0.85, 2); -- şərh, vergül; nöqtəli vergül")
        self.assertEqual(body[0][4], "213,14; və ya 213.14")
        self.assertEqual(body[0][6:], ["1800", "1234"])

    def test_formula_like_nickname_is_neutralised_and_quoted(self):
        raw = self._get().content.decode("utf-8-sig")
        self.assertIn('"\'@SUM(A1) ""Ləqəb"""', raw)
        rows = list(csv.reader(io.StringIO(raw), delimiter=";"))
        cells = [cell for row in rows for cell in row]
        self.assertFalse(any(cell.startswith(("=", "+", "-", "@")) for cell in cells))

    def test_response_headers(self):
        response = self._get()
        self.assertEqual(response["Content-Type"], "text/csv; charset=utf-8")
        self.assertEqual(response["Content-Disposition"], f'attachment; filename="live-{self.session.pin}.csv"')
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")
        self.assertIn("no-store", response["Cache-Control"])
