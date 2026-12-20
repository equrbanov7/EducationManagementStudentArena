"""Toplu dərs yükü faylı — QA 2026-12-20: kafedranın tanınması, icazə, sətirlərin həqiqi sayı, faylın ölçüsü."""

from __future__ import annotations

import io
import zipfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings

from openpyxl import Workbook
from openpyxl.styles import Font

from apps.organizations.models import OrgUnit
from apps.workload.load_actions import LOAD_SESSION_KEY
from apps.workload.models import TeachingTask
from apps.workload.services import load_bulk_parsing as parsing
from apps.workload.services.load_upload_parsing import LoadFileError
from core.constants import OrgUnitType, RoleScopeType

from .factories import activate_member
from .test_load_bulk_2026_12_20 import HEAD, LoadBulkFlowTests, User, _book, _row

TEACHER = "Həsənova Səkinə Ramiz"


class ChairRecognitionTests(SimpleTestCase):
    def test_names_with_different_numbers_are_different_chairs(self):
        for wanted, other in (
            ("Riyaziyyat-2", "Riyaziyyat-1"),
            ("Riyaziyyat 12 kafedrası", "Riyaziyyat 1 kafedrası"),
            ("Xarici dillər II", "Xarici dillər I"),
        ):
            with self.subTest(wanted=wanted):
                self.assertIsNone(parsing.match_chair(wanted, {other: 1}))
        self.assertEqual(parsing.match_chair("Riyaziyat-1", {"Riyaziyyat-1": 1, "Riyaziyyat-2": 2}), 1)

    def test_two_chairs_with_one_name_are_ambiguous(self):
        chairs = [("Riyaziyyat kafedrası", 1), ("Riyaziyyat kafedrası", 2)]
        self.assertEqual(parsing.resolve_chair("Riyaziyyat", chairs), (None, "chair_ambiguous"))
        self.assertEqual(parsing.resolve_chair("Fizika", chairs), (None, "chair_unknown"))
        self.assertEqual(parsing.resolve_chair("", chairs), (None, "chair_missing"))


class BulkFileSizeTests(SimpleTestCase):
    ROW = _row("Ekologiya", TEACHER, "Alqoritmlər")

    def test_blank_formatted_rows_do_not_count(self):
        book = Workbook()
        sheet = book.active
        sheet.append(HEAD)
        sheet.append(self.ROW)
        for index in range(3, parsing.MAX_BULK_ROWS + 50):
            sheet.cell(index, 1).font = Font(bold=True)
        out = io.BytesIO()
        book.save(out)
        entries, _skipped = parsing.parse_bulk_upload(SimpleUploadedFile("a.xlsx", out.getvalue()))
        self.assertEqual([entry.line for _title, entry in entries], [2])

    def test_reading_stops_at_the_row_limit(self):
        read = []

        class Sheet:
            def iter_rows(self, **_kwargs):
                for index in range(parsing.MAX_BULK_ROWS * 5):
                    read.append(index)
                    yield ("x",)

        with self.assertRaises(LoadFileError) as caught:
            parsing._sheet_rows(Sheet())
        self.assertEqual(caught.exception.code, "too_many_rows")
        self.assertLessEqual(len(read), parsing.MAX_BULK_ROWS + 1)

    def test_compressed_bomb_is_refused_before_opening(self):
        source = zipfile.ZipFile(io.BytesIO(_book({"Dərs yükü": [HEAD, self.ROW]})))
        out = io.BytesIO()
        with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as target:
            for name in source.namelist():
                target.writestr(name, source.read(name))
            target.writestr("xl/media/pad.bin", b"0" * (parsing.MAX_EXPANDED_BYTES + 1))
        with self.assertRaises(LoadFileError) as caught:
            parsing.parse_bulk_upload(SimpleUploadedFile("a.xlsx", out.getvalue()))
        self.assertEqual(caught.exception.code, "too_many_rows")


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class LoadBulkChairTests(LoadBulkFlowTests):
    def _chair_loader(self):
        head = User.objects.create_user("kaf.yukleyen", "ky@x.test", "pw")
        activate_member(
            self.org, head, "chair_loader", permissions=["workload.view", "workload.load_import"],
            scope_unit=self.chair, scope_type=RoleScopeType.UNIT,
        )  # fmt: skip
        return head

    def _orphans(self):
        stored = self.client.session[LOAD_SESSION_KEY]
        return {item["chair"]: item["reason"] for item in stored["orphans"]}

    def test_recognised_chair_without_permission_is_named_as_such(self):
        rows = [HEAD, _row("Ekologiya", TEACHER, "Alqoritmlər"), _row("Riyaziyat", TEACHER, "Cəbr")]
        self.assertEqual(self._bulk(rows, user=self._chair_loader()).json()["chairs"], 1)
        self.assertEqual(self._orphans(), {"Riyaziyat": "chair_denied"})

    def test_near_name_of_a_foreign_chair_is_never_written_to_the_permitted_one(self):
        """Yalnız «Ekologiya-1»ə icazəsi olanın «Ekologiya-2» sətirləri ora yazılmır."""
        OrgUnit.objects.filter(pk=self.chair.pk).update(name="Ekologiya-1")
        OrgUnit.objects.filter(pk=self.math.pk).update(name="Ekologiya-2")
        rows = [HEAD, _row("Ekologiya-1", TEACHER, "Alqoritmlər"), _row("Ekologiya-2", TEACHER, "Cəbr")]
        response = self._bulk(rows, user=self._chair_loader())
        self.assertEqual((response.json()["chairs"], response.json()["entries"]), (1, 1))
        self.assertEqual(self._orphans(), {"Ekologiya-2": "chair_denied"})

    def test_file_with_only_foreign_chairs_is_forbidden(self):
        rows = [HEAD, _row("Riyaziyyat", TEACHER, "Cəbr")]
        self.assertEqual(self._bulk(rows, user=self._chair_loader()).status_code, 403)

    def test_two_chairs_with_the_same_name_are_reported_not_picked(self):
        """«Riyaziyyat» və «Riyaziyyat kafedrası» — DB icazə verir, faylda isə ayırd edilmir."""
        OrgUnit.objects.create(
            organization=self.org, name="Riyaziyyat", slug="riy-2", unit_type=OrgUnitType.CHAIR,
            parent=self.chair.parent,
        )  # fmt: skip
        rows = [HEAD, _row("Ekologiya", TEACHER, "Alqoritmlər"), _row("Riyaziyyat", TEACHER, "Cəbr")]
        self.assertEqual(self._bulk(rows).json()["chairs"], 1)
        self.assertEqual(self._orphans(), {"Riyaziyyat": "chair_ambiguous"})

    def test_single_chair_upload_refuses_a_near_name(self):
        OrgUnit.objects.filter(pk=self.chair.pk).update(name="Ekologiya-1")
        response = self._bulk([HEAD, _row("Ekologiya-2", TEACHER, "Cəbr")], chair=str(self.chair.pk))
        self.assertEqual((response.status_code, response.json()["error"]), (400, "several_chairs"))
        self.assertFalse(TeachingTask.objects.filter(organization=self.org).exists())

    def test_true_number_of_unknown_rows_is_shown(self):
        unknown = [_row("Olmayan kafedra", TEACHER, f"Fənn {index}") for index in range(300)]
        self._bulk([HEAD, _row("Ekologiya", TEACHER, "Alqoritmlər"), *unknown])
        self._steps()
        stored = self.client.session[LOAD_SESSION_KEY]
        self.assertEqual((len(stored["orphans"]), stored["orphans_total"]), (100, 300))
        html = self._html()
        self.assertIn('ems-badge--danger">300<', html)
        self.assertIn("Daha 200 sətir göstərilmir", html)

    def test_true_number_of_skipped_rows_is_shown(self):
        skipped = [_row("", "", f"Fənn {index}", hours="") for index in range(45)]
        self._bulk([HEAD, _row("Ekologiya", TEACHER, "Alqoritmlər"), *skipped])
        self._steps()
        self.assertIn("(45)", self._html())

    def test_real_file_is_refused_for_teacher_and_student_at_every_step(self):
        """Etibarlı .xlsx: önizləmə 403; sessiyada başqasının önizləməsi olsa belə tətbiq heç nə yazmır."""
        rows = [HEAD, _row("Ekologiya", TEACHER, "Alqoritmlər")]
        self._bulk(rows)
        self._steps()
        ready = self.client.session[LOAD_SESSION_KEY]
        for user in (self.sekine, self.student):
            with self.subTest(user=user.username):
                self.assertEqual(self._bulk(rows, user=user).status_code, 403)
                self.assertEqual(self._bulk(rows, user=user, chair=str(self.chair.pk)).status_code, 403)
                self.assertEqual(self._act("load_upload", chair="bulk").status_code, 403)  # faylsız da 403
                self.assertEqual(self._act("load_apply").status_code, 403)
                self.assertEqual(self._act("load_bulk_step").status_code, 403)
                session = self.client.session
                session[LOAD_SESSION_KEY] = ready
                session.save()
                self.assertEqual(self._act("load_apply").status_code, 403)
                self.assertEqual(self._act("load_bulk_step").status_code, 403)
        self.assertFalse(TeachingTask.objects.filter(organization=self.org).exists())
