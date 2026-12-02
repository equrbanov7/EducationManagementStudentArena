"""Sahib 2026-12-02: müəllim jurnal siyahısından jurnalı açanda YENİ TABDA açılsın (siyahı tabı qalır)."""

from __future__ import annotations

import pathlib
import re

from django.test import SimpleTestCase

APP = pathlib.Path(__file__).resolve().parents[1]
LIST = APP / "templates" / "registrar" / "partials" / "_journal_list_content.html"
GRID_JS = APP / "static" / "registrar" / "js" / "journal_grid.js"


class JournalOpensInNewTabTest(SimpleTestCase):
    def test_open_buttons_target_blank(self):
        buttons = re.findall(r'<a class="jl-open-btn"[^>]*>', LIST.read_text(encoding="utf-8"))
        self.assertTrue(buttons)
        for button in buttons:
            self.assertIn('target="_blank"', button)
            self.assertIn('rel="noopener"', button)

    def test_row_click_opens_new_tab_with_fallback(self):
        source = GRID_JS.read_text(encoding="utf-8")
        self.assertIn('window.open(journalUrl, "_blank")', source)
        self.assertIn("opened.opener = null", source)
        self.assertIn("window.location.href = journalUrl", source)
