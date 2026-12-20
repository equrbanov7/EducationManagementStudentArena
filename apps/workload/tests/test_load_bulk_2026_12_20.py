"""Sahib 2026-12-20: «yükləri topluca yükləyə bilmək» — bir Excel-də bir neçə kafedra."""

from __future__ import annotations

import io

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase, override_settings
from django.urls import reverse

from openpyxl import Workbook, load_workbook

from apps.organizations.models import OrgUnit
from apps.registrar.models import CourseOffering
from apps.workload.load_actions import LOAD_SESSION_KEY
from apps.workload.models import TeachingTask, TeachingTaskRow
from apps.workload.services.load_bulk_parsing import match_chair, parse_bulk_upload
from apps.workload.services.load_upload_parsing import CHAIR_HEADER, TEMPLATE_HEADERS, build_template
from core.constants import OrgUnitType

from .factories import activate_member
from .test_load_upload_2026_10_23 import YEAR, LoadUploadFlowTests, User

HEAD = [CHAIR_HEADER, *TEMPLATE_HEADERS]


def _book(sheets: dict) -> bytes:
    book = Workbook()
    book.remove(book.active)
    for title, rows in sheets.items():
        sheet = book.create_sheet(title)
        for row in rows:
            sheet.append(row)
    out = io.BytesIO()
    book.save(out)
    return out.getvalue()


def _row(chair, teacher, subject, hours=30, group="235 EKO"):
    return [chair, teacher, group, subject, 5, 20, "", hours, "", "", "", "", ""]


ROWS = [
    HEAD,
    _row("Ekologiya kafedrası", "Həsənova Səkinə Ramiz", "Veb texnologiyalar"),
    _row("", "", "Alqoritmlər"),  # kafedra və müəllim davam edir
    _row("Riyaziyat", "Quliyev Tural Vaqif oğlu", "Ali riyaziyyat"),
    _row("Olmayan kafedra", "Quliyev Tural Vaqif oğlu", "Kimya"),
]


class ChairNameTests(SimpleTestCase):
    def test_names_are_matched_without_word_chair_and_with_a_typo(self):
        chairs = {"Ekologiya kafedrası": 1, "Riyaziyyat kafedrası": 2, "Kimya və biologiya kafedrası": 3}
        self.assertEqual(match_chair("EKOLOGİYA", chairs), 1)
        self.assertEqual(match_chair("Riyaziyat kafedrasi", chairs), 2)
        self.assertIsNone(match_chair("Fizika", chairs))
        self.assertIsNone(match_chair("", chairs))

    def test_bulk_template_is_readable_and_lists_chairs(self):
        content = build_template(chair_names=["Ekologiya kafedrası", "Riyaziyyat kafedrası"])
        book = load_workbook(io.BytesIO(content))
        self.assertEqual([cell.value for cell in book["Dərs yükü"][1]], HEAD)
        self.assertEqual(book["Kafedralar"]["A2"].value, "Riyaziyyat kafedrası")
        self.assertEqual(parse_bulk_upload(SimpleUploadedFile("a.xlsx", content)), ([], []))

    def test_each_sheet_can_be_a_chair(self):
        rows = [list(TEMPLATE_HEADERS), _row("", "Həsənova Səkinə", "Alqoritmlər")[1:]]
        content = _book({"Ekologiya": rows, "Təlimat": [["izah"]]})
        entries, skipped = parse_bulk_upload(SimpleUploadedFile("a.xlsx", content))
        self.assertEqual([(title, entry.chair_text) for title, entry in entries], [("Ekologiya", "Ekologiya")])
        self.assertEqual(skipped, [])


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class LoadBulkFlowTests(LoadUploadFlowTests):
    """Eyni quruluş + ikinci kafedra (irsi testlər tək kafedralı axının dəyişmədiyini də təsdiqləyir)."""

    def setUp(self):
        super().setUp()
        self.math = OrgUnit.objects.create(
            organization=self.org, name="Riyaziyyat kafedrası", unit_type=OrgUnitType.CHAIR, parent=self.chair.parent
        )

    def _bulk(self, rows=ROWS, *, user=None, chair="bulk"):
        self.client.force_login(user or self.office)
        upload = SimpleUploadedFile("hamisi.xlsx", _book({"Dərs yükü": rows}))
        return self.client.post(
            reverse("workload:action"),
            {"action": "load_upload", "chair": chair, "academic_year": YEAR, "file": upload},
        )

    def _act(self, action, **data):
        return self.client.post(reverse("workload:action"), {"action": action, **data})

    def _steps(self):
        for count in range(1, 10):
            response = self._act("load_bulk_step")
            self.assertEqual(response.status_code, 200, response.content)
            if response.json()["done"]:
                return count
        raise AssertionError("növbə bitmədi")

    def _html(self):
        url = reverse("accounts:profile_section_fragment", kwargs={"section": "workload-center"})
        return self.client.get(url, {"wc_view": "load"}).json()["html"]

    def test_bulk_preview_writes_nothing_then_each_chair_is_applied(self):
        response = self._bulk()
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual((response.json()["chairs"], response.json()["entries"]), (2, 3))
        self.assertIn("data-wl-bulk-run", self._html())
        self.assertEqual(self._steps(), 2)
        self.assertFalse(TeachingTask.objects.filter(organization=self.org).exists())
        stored = self.client.session[LOAD_SESSION_KEY]
        self.assertEqual([item["state"] for item in stored["chairs"]], ["ready", "ready"])
        self.assertEqual(stored["orphans"][0]["chair"], "Olmayan kafedra")
        html = self._html()
        self.assertIn("Olmayan kafedra", html)
        self.assertIn("load_apply", html)

        self.assertEqual(self._act("load_apply").status_code, 200)
        self.assertFalse(TeachingTask.objects.filter(organization=self.org).exists())  # yazmanı addımlar edir
        self._steps()
        counts = {
            task.chair_id: TeachingTaskRow.objects.filter(task=task).count()
            for task in TeachingTask.objects.filter(organization=self.org, academic_year=YEAR)
        }
        self.assertEqual(counts, {self.chair.pk: 2, self.math.pk: 1})
        offering = CourseOffering.objects.get(subject__name="Ali riyaziyyat", group=self.group)
        self.assertEqual(offering.instructor.last_name, "Quliyev")
        self.assertIn("Yüklər sistemə yazıldı", self._html())

        # Eyni faylın təkrarı heç nə əlavə etmir.
        users = User.objects.count()
        self._bulk()
        self._steps()
        self._act("load_apply")
        self._steps()
        self.assertEqual(TeachingTaskRow.objects.filter(task__organization=self.org).count(), 3)
        self.assertEqual(User.objects.count(), users)

    def test_excluded_chair_is_not_written(self):
        self._bulk()
        self._steps()
        self.assertEqual(self._act("load_bulk_toggle", chair=str(self.math.pk)).json()["state"], "excluded")
        self._act("load_apply")
        self._steps()
        self.assertFalse(TeachingTask.objects.filter(chair=self.math).exists())
        self.assertTrue(TeachingTask.objects.filter(chair=self.chair).exists())

    def test_apply_is_refused_before_the_preview_is_finished(self):
        self._bulk()
        self._act("load_bulk_step")
        self.assertEqual(self._act("load_apply").json()["error"], "bad_state")

    def test_bulk_file_on_one_chair_is_refused_with_advice(self):
        response = self._bulk(chair=str(self.chair.pk))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["error"], "several_chairs")

    def test_chair_scope_is_rechecked(self):
        """Yalnız öz kafedrasına açarı olan şəxs başqa kafedranın sətirlərini yükləyə bilmir."""
        from core.constants import RoleScopeType

        head = User.objects.create_user("kaf.mudiri", "km@x.test", "pw")
        activate_member(
            self.org, head, "chair_loader", permissions=["workload.view", "workload.load_import"],
            scope_unit=self.chair, scope_type=RoleScopeType.UNIT,
        )  # fmt: skip
        response = self._bulk(user=head)
        self.assertEqual(response.json().get("chairs"), 1, response.content)
        stored = self.client.session[LOAD_SESSION_KEY]
        self.assertEqual([item["name"] for item in stored["chairs"]], ["Ekologiya kafedrası"])
        self.assertIn("Riyaziyat", {item["chair"] for item in stored["orphans"]})

    def test_no_permission_no_upload(self):
        self.assertEqual(self._bulk(user=self.sekine).status_code, 403)

    def test_bulk_template_download_is_gated(self):
        self.client.force_login(self.office)
        response = self.client.get(reverse("workload:load_template"), {"bulk": 1})
        self.assertEqual(load_workbook(io.BytesIO(response.content))["Kafedralar"]["A1"].value, "Ekologiya kafedrası")
        self.client.force_login(self.sekine)
        self.assertEqual(self.client.get(reverse("workload:load_template"), {"bulk": 1}).status_code, 403)
