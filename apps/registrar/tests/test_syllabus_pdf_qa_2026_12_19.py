"""Sillabus PDF — QA 2026-12-19 (agent H): az dilinə uyğun böyük hərf, avtomatik təsdiqdə «kafedra» yazılmır."""

from __future__ import annotations

from unittest import mock

from django.test import SimpleTestCase

from apps.registrar import syllabus_pdf


class _Sheet:
    def __init__(self):
        self.lines = []
        self.y = 0

    def ensure(self, *_a, **_k):
        pass

    def rule(self, *_a, **_k):
        pass

    def text(self, _x, line, **_k):
        self.lines.append(line)


class SyllabusPdfTextTests(SimpleTestCase):
    def test_block_titles_keep_dotted_capital_i(self):
        self.assertEqual(syllabus_pdf._az_upper("Fənnin təsviri"), "FƏNNİN TƏSVİRİ")
        self.assertEqual(syllabus_pdf._az_upper("Təlim nəticələri"), "TƏLİM NƏTİCƏLƏRİ")
        self.assertEqual(syllabus_pdf._az_upper("qısa"), "QISA")

    def _note(self, **document):
        sheet = _Sheet()
        base = {"status": "approved", "code": "X", "version": "v1", "approval_note": ""}
        base.update(document)
        with mock.patch.object(syllabus_pdf, "_wrap", side_effect=lambda value, **_k: [value]):
            syllabus_pdf._draw_validity_note(sheet, base)
        return " ".join(sheet.lines)

    def test_auto_approval_is_not_called_chair_approval(self):
        auto = self._note(approval_note="Təsdiq: avtomatik (sistem tənzimləməsi)", auto_approved=True)
        self.assertIn("avtomatik təsdiqlənib", auto)
        self.assertNotIn("kafedra", auto)
        self.assertIn("kafedra tərəfindən təsdiqlənib", self._note())
        # Başqa qrupun sillabusundan təkrar istifadə — qeyd var, amma avtomatik deyil.
        self.assertIn("kafedra tərəfindən təsdiqlənib", self._note(approval_note="Təsdiq: X sillabusundan"))
