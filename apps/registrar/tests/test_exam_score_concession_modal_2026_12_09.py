"""Sahib 2026-12-09 (prod, skrinşot): «Güzəşt» xanası «—» göstərir və klik heç nə etmir — dialoq açılmır.

Kök səbəb: #668-in ``_roster.html``-i güzəşt düyməsini YALNIZ ``row.has_score and not row.locked`` sətrində render
edirdi; qalan sətirlərdə (bal hələ yadda saxlanmayıb — «dəyişdirilib» / «boş», bitmiş dövrün kilidli sətri) xana
kliklənməyən ``<span>—</span>`` idi. İndi verə bilən aktor üçün xana HƏMİŞƏ düymədir; bal yoxdursa dialoq aydın
mesaj göstərir (``data-blocked="no_score"``). Dialoq: güzəşt balı + önbaxış, «Güzəşt edən şəxs» (ad + soyad, sərbəst
mətn; siyahıdan təklif), məcburi «Güzəşt səbəbi», məcburi sənəd (PDF / Word). Yükləyən + vaxt avtomatik.
"""

from __future__ import annotations

import re
from decimal import Decimal
from types import SimpleNamespace

from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from apps.registrar import exam_score_concession_input as con_input
from apps.registrar.models import ExamScoreEntry
from apps.registrar.tests.test_exam_score_assessment_2026_10_25 import _MEDIA, MidtermPeriodFixture, _pdf
from apps.registrar.tests.test_exam_score_concession_2026_12_08 import (
    MIDTERM,
    ExamConcessionScreenTest,
    _Helpers,
)
from core.rls import bypass_rls

_DOCX = b"PK\x03\x04" + b"\x00" * 60
_OLE = bytes.fromhex("D0CF11E0A1B11AE1") + b"\x00" * 60


def _docx(name="qerar.docx"):
    return SimpleUploadedFile(
        name, _DOCX, content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )


def _doc(name="qerar.doc"):
    return SimpleUploadedFile(name, _OLE, content_type="application/msword")


def _cell(html, enrollment):
    """Sətrin «Güzəşt» xanası (``<td … data-ese-concession-cell>`` … ``</td>``)."""
    row = re.search(r'<tr class="ese-row[^>]*data-enrollment="%s"' % enrollment.pk, html)
    return html[row.end() :].split("data-ese-concession-cell>", 1)[1].split("</td>", 1)[0]


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ConcessionCellAlwaysOpensTest(_Helpers, MidtermPeriodFixture, TestCase):
    """Ekran — xana hər vəziyyətdə dialoq açır (bal yoxdursa mesajla)."""

    _client = ExamConcessionScreenTest._client
    _page = ExamConcessionScreenTest._page
    _post = ExamConcessionScreenTest._post

    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("ecm")

    def test_unsaved_row_cell_is_a_button_not_a_dead_dash(self):
        """REGRESSİYA (prod 2026-12-09): bal yazılmamış sətirdə xana «—» span idi — klik heç nə etmirdi."""
        for assessment in ("final", "midterm"):
            html = self._page(self.rim, assessment=assessment)
            cell = _cell(html, self.enrollments[0])
            self.assertIn('data-ese-concession-open="grant"', cell, assessment)
            self.assertIn('data-blocked="no_score"', cell, assessment)
            self.assertNotIn("ese-concession-none", cell, assessment)
            self.assertIn('id="eseConcessionDialog"', html)

    def test_saved_row_cell_opens_grant_without_block(self):
        with bypass_rls():
            self._save([self._exam(31)])
        cell = _cell(self._page(self.staff), self.enrollments[0])
        self.assertIn('data-ese-concession-open="grant"', cell)
        self.assertIn('data-blocked=""', cell)
        self.assertIn('data-current="31"', cell)

    def test_dialog_has_owner_fields(self):
        html = self._page(self.center)
        dialog = html.split('id="eseConcessionDialog"', 1)[1].split('id="eseConcessionRevokeDialog"', 1)[0]
        self.assertIn('name="granter_name"', dialog)
        self.assertIn('name="decided_by"', dialog)  # «Kim daxil edib / kimin qərarı ilə» — layihənin select komponenti
        self.assertIn("data-bootstrap-select", dialog)
        self.assertIn('name="note"', dialog)
        self.assertIn("Güzəşt səbəbi", dialog)
        self.assertIn('accept=".pdf,.doc,.docx,.jpg', dialog)
        self.assertIn("data-msg-no-score", dialog)

    def test_teacher_sees_no_button(self):
        with bypass_rls():
            self._save([self._exam(30)])
        from unittest import mock

        with mock.patch("apps.registrar.exam_score_period_lock.change_permissions", return_value=(False, False)):
            html = self._page(self.center)
        self.assertNotIn("data-ese-concession-open", html)

    def test_post_with_typed_name_reason_and_word_document(self):
        with bypass_rls():
            self._save([self._exam(30)])
        response = self._post(
            self.center,
            amount="2",
            granter_name="  Vüsalə   Məmmədova ",
            note="Rektorun 12.12 tarixli əmri",
            evidence=_docx(),
        )
        self.assertEqual(response.status_code, 302)
        with bypass_rls():
            entry = ExamScoreEntry.objects.get(kind="concession")
            self.assertEqual(self._final(), Decimal("32"))
        self.assertEqual(entry.decided_by_name, "Vüsalə Məmmədova")
        self.assertIsNone(entry.decided_by_id)  # siyahıda olmayan şəxs — yalnız ad
        self.assertEqual(entry.note, "Rektorun 12.12 tarixli əmri")
        self.assertEqual(entry.entered_by_id, self.center.pk)  # yükləyən avtomatik
        self.assertTrue(entry.evidence.name.endswith(".docx"))
        history = self._page(self.center).split(f'data-ese-history-tpl="{self.enrollments[0].pk}"')[1]
        history = history.split("</template>")[0]
        self.assertIn("Vüsalə Məmmədova", history)
        self.assertIn("Rektorun 12.12 tarixli əmri", history)
        self.assertIn("ese-history__doc", history)

    @override_settings(EXAM_SCORE_CHANGE_DOCUMENT_REQUIRED=True)  # 2026-12-15: sənəd defolt könüllüdür
    def test_post_rejections_write_nothing(self):
        with bypass_rls():
            self._save([self._exam(30)])
        base = {"amount": "2", "granter_name": "Vüsalə Məmmədova", "note": "əmr"}
        self._post(self.center, **{**base, "note": ""}, evidence=_pdf("q.pdf"))  # səbəb yoxdur
        self._post(self.center, **{**base, "granter_name": ""}, evidence=_pdf("q.pdf"))  # ad yoxdur
        self._post(self.center, **{**base, "granter_name": "Vüsalə"}, evidence=_pdf("q.pdf"))  # soyad yoxdur
        self._post(self.center, **base)  # sənəd yoxdur
        self._post(self.center, **base, evidence=SimpleUploadedFile("s.txt", b"plain text"))  # tip
        self._post(self.center, **{**base, "amount": "25"}, evidence=_pdf("q.pdf"))  # tavan (50 − 30 = 20)
        self._post(self.teacher, **base, evidence=_pdf("q.pdf"))  # icazə yoxdur
        with bypass_rls():
            self.assertEqual(self._final(), Decimal("30"))
            self.assertFalse(ExamScoreEntry.objects.filter(kind="concession").exists())


@override_settings(UNIVERSITY_MODE=True, MEDIA_ROOT=_MEDIA)
class ConcessionInputServiceTest(_Helpers, MidtermPeriodFixture, TestCase):
    @classmethod
    def setUpTestData(cls):
        with bypass_rls():
            cls.build_fixture("eci")

    @override_settings(EXAM_SCORE_CHANGE_DOCUMENT_REQUIRED=True)  # 2026-12-15: sənəd defolt könüllüdür
    def test_document_types(self):
        for upload in (_pdf("a.pdf"), _docx(), _doc()):
            con_input.clean_document(upload)
        for bad in (None, SimpleUploadedFile("a.txt", b"x"), SimpleUploadedFile("a.xlsx", b"PK\x03\x04" + b"0" * 40)):
            with self.assertRaises(ValidationError):
                con_input.clean_document(bad)
        fake = SimpleUploadedFile("fake.docx", b"%PDF-1.4\n%%EOF\n")  # uzantı ≠ məzmun
        with self.assertRaises(ValidationError):
            con_input.clean_document(fake)

    def test_document_size_limit(self):
        big = _pdf("big.pdf")
        big.size = (con_input.document_max_mb() + 1) * 1024 * 1024
        with self.assertRaises(ValidationError):
            con_input.clean_document(big)

    def test_granter_name_rules_and_candidate_link(self):
        options = [{"id": "7", "pk": 7, "name": "Rəhbər Rəhbərov", "role": "RİM rəhbəri"}]
        self.assertEqual(con_input.clean_granter("rəhbər  rəhbərov", "", options), {"pk": 7, "name": "rəhbər rəhbərov"})
        self.assertEqual(con_input.clean_granter("Ali Veli", "7", options), {"pk": None, "name": "Ali Veli"})
        self.assertEqual(con_input.clean_granter("", "7", options), {"pk": 7, "name": "Rəhbər Rəhbərov"})
        for bad_name, bad_id in (("", ""), ("Ali", ""), ("Ali Veli", "99"), ("A " * 150, "")):
            with self.assertRaises(ValidationError):
                con_input.clean_granter(bad_name, bad_id, options)

    def test_reason_is_mandatory_for_grant(self):
        with bypass_rls():
            self._save([self._exam(30)])
            with self.assertRaises(ValidationError) as ctx:
                self._grant(2, note="  ")
            self.assertIn("səbəb", " ".join(ctx.exception.messages))
            self.assertFalse(ExamScoreEntry.objects.filter(kind="concession").exists())

    def test_midterm_grant_with_typed_name_and_view_as_uploader(self):
        request = SimpleNamespace(is_view_as=True, real_user=self.rim, META={}, user=self.center)
        with bypass_rls():
            self._save([self._exam(18)], assessment=MIDTERM)
            entry = self._grant(
                3,
                assessment=MIDTERM,
                granter_name="Elvin Qurbanov",
                evidence=_docx(),
                request=request,
            )
            self.assertEqual(self._midterm(), Decimal("21"))
        self.assertEqual(entry.entered_by_id, self.rim.pk)  # view-as: ƏSL aktor
        self.assertIn(self.rim.get_full_name() or self.rim.username, entry.entered_by_name)
        self.assertEqual(entry.decided_by_name, "Elvin Qurbanov")

    def test_no_saved_score_message(self):
        with bypass_rls():
            with self.assertRaises(ValidationError) as ctx:
                self._grant(2, granter_name="Ali Veli")
        self.assertIn("əvvəlcə", " ".join(ctx.exception.messages).lower())
