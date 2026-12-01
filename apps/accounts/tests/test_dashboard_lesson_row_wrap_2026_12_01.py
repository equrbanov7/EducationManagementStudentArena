"""«Bu gün / növbəti dərslərim» kartı (2026-12-01): fənnin adı hərf-hərf alt-alta düşmür.

3 sütunlu şəbəkədə kart ~300 px olanda ``auto minmax(0, 1fr) auto`` grid-də vaxt + «Jurnalı aç» bütün eni tuturdu,
ad treki ~1ch-ə sıxılırdı. Sətir flex + wrap olmalı, ad sütununun ən az eni olmalı, bükülmə SÖZ-SÖZ getməlidir.
"""

from __future__ import annotations

import re
from pathlib import Path

from django.test import SimpleTestCase

CSS = Path(__file__).resolve().parents[1] / "static" / "accounts" / "css" / "profile" / "dashboard_cards.css"
COMMENT_RE = re.compile(r"/\*.*?\*/", re.S)


def _rule(source: str, selector: str) -> str:
    match = re.search(r"(?:^|\})\s*" + re.escape(selector) + r"\s*\{([^}]*)\}", source)
    assert match, selector
    return match.group(1)


class DashboardLessonRowWrapTest(SimpleTestCase):
    def setUp(self):
        self.source = COMMENT_RE.sub("", CSS.read_text(encoding="utf-8"))

    def test_row_wraps_instead_of_collapsing_the_name_track(self):
        row = _rule(self.source, ".dash-lesson")
        self.assertIn("display: flex", row)
        self.assertIn("flex-wrap: wrap", row)
        self.assertNotIn("minmax(0", row)

    def test_name_column_keeps_a_sane_minimum_width(self):
        body = _rule(self.source, ".dash-lesson__body")
        self.assertRegex(body, r"flex:\s*1 1 \d+(\.\d+)?rem")
        self.assertRegex(body, r"min-width:\s*min\(\d+(\.\d+)?rem,\s*100%\)")

    def test_names_wrap_by_words(self):
        for selector in (".dash-lesson__title", ".dash-lesson__meta"):
            rule = _rule(self.source, selector)
            self.assertIn("overflow-wrap: anywhere", rule)
            self.assertNotIn("break-all", rule)
        self.assertNotRegex(self.source, r"\.dash-lesson[^{]*\{[^}]*break-all")
