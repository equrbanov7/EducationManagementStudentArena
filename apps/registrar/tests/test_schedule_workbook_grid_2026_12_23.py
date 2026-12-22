"""Müəllimin / qrupun cədvəl vərəqi: forma, korpus rəngi, üst/alt həftə, standartdan kənar saat, düstur qorunması."""

import datetime
from io import BytesIO
from types import SimpleNamespace

from django.test import SimpleTestCase

from openpyxl import Workbook, load_workbook
from openpyxl.cell.rich_text import CellRichText

from apps.registrar.schedule_buildings import BuildingIndex
from apps.registrar.schedule_workbook_grid import (
    PALETTE,
    UNKNOWN_FILL,
    UNKNOWN_LABEL,
    add_grid_sheet,
    semester_title,
    short_person,
    short_subject,
)

GREEN, BLUE = PALETTE[:2]
ORG = SimpleNamespace(settings={})


class _Rooms:
    """``organization.exam_rooms`` əvəzi: «101» yalnız 1-ci, «201» yalnız 2-ci, «203» hər iki korpusdadır."""

    def filter(self, **_kwargs):
        return self

    def values_list(self, *_fields):
        return [("101", "", "1"), ("201", "", "2"), ("203", "", "1"), ("203", "", "2")]


def period(name="Payız", year="2026/2027", kind="semester"):
    return SimpleNamespace(name=name, year_display=year, period_type=kind)


def person(first="", last="", username="fake"):
    return SimpleNamespace(first_name=first, last_name=last, username=username)


def slot(day, start, group, room="101", *, week="all", building="", end=None, subject="Fizika", teacher=None):
    begin = datetime.time.fromisoformat(start)
    finish = datetime.time.fromisoformat(end) if end else ENDS[start]
    return SimpleNamespace(
        weekday=day,
        start_time=begin,
        end_time=finish,
        week_type=week,
        room=room,
        room_building=building,
        instructor_id=1 if teacher else None,
        instructor=teacher,
        offering=SimpleNamespace(
            group=SimpleNamespace(name=group) if group else None,
            subject=SimpleNamespace(name=subject),
            instructor=None,
        ),
    )


ENDS = {
    start: datetime.time.fromisoformat(end)
    for start, end in (
        ("08:30", "10:00"),
        ("10:10", "11:40"),
        ("11:50", "13:20"),
        ("13:35", "15:05"),
        ("15:15", "16:45"),
        ("16:55", "18:25"),
        ("18:40", "20:00"),
        ("20:10", "21:30"),
    )
}


def grid(slots, *, caption="Sınaq Müəllim", by_group=False, when=None):
    book = Workbook()
    book.remove(book.active)
    index = BuildingIndex(SimpleNamespace(exam_rooms=_Rooms()))
    add_grid_sheet(
        book,
        organization=ORG,
        period=when or period(),
        slots=slots,
        buildings=index,
        caption=caption,
        by_group=by_group,
    )
    buf = BytesIO()
    book.save(buf)
    return load_workbook(buf, rich_text=True).active


def colours(ws, row):
    return [
        cell.fill.fgColor.rgb[-6:] if cell.fill.fill_type else None
        for cell in ws[row][1:]  # birinci sütun günün adıdır
    ]


class GridLayoutTest(SimpleTestCase):
    def test_header_days_and_page_setup(self):
        ws = grid([slot(1, "11:50", "876i")])
        self.assertEqual(ws["A1"].value, "2026-2027 Payız semestri")
        self.assertEqual(ws["D1"].value, "Sınaq Müəllim")
        self.assertIn("A1:C1", {str(item) for item in ws.merged_cells.ranges})
        self.assertIn("D1:I1", {str(item) for item in ws.merged_cells.ranges})
        self.assertTrue(ws["A2"].border.diagonalDown)
        self.assertEqual(str(ws["A2"].value).split(), ["Saat", "Gün"])
        self.assertEqual([ws.cell(2, col).value for col in (2, 9)], ["08:30-10:00", "20:10-21:30"])
        self.assertEqual(
            [ws.cell(row, 1).value for row in range(3, 9)],
            ["Bazar ertəsi", "Çərşənbə axşamı", "Çərşənbə", "Cümə axşamı", "Cümə", None],
        )
        self.assertEqual((ws.page_setup.orientation, ws.page_setup.fitToHeight), ("landscape", 1))
        self.assertTrue(ws.sheet_properties.pageSetUpPr.fitToPage)
        self.assertFalse(ws.sheet_view.showGridLines)

    def test_weekend_appears_only_with_a_lesson(self):
        ws = grid([slot(6, "08:30", "1a")])
        self.assertEqual((ws["A8"].value, ws["B8"].value), ("Şənbə", "1a"))
        self.assertNotIn("Bazar", [ws.cell(row, 1).value for row in range(3, 12)])

    def test_non_standard_time_gets_its_own_column_in_order(self):
        ws = grid([slot(1, "09:00", "12b", end="10:30"), slot(1, "10:10", "13b")])
        self.assertEqual([ws.cell(2, col).value for col in range(2, 5)], ["08:30-10:00", "09:00-10:30", "10:10-11:40"])
        self.assertEqual((ws["C3"].value, ws["D3"].value), ("12b", "13b"))

    def test_year_is_not_repeated_in_the_title(self):
        for name, expected in (
            ("2026/2027 Payız", "2026-2027 Payız semestri"),
            ("Payız 2026", "2026-2027 Payız semestri"),
            ("Yaz semestri", "2026-2027 Yaz semestri"),
            ("2026/2027", "2026-2027 tədris ili"),
        ):
            with self.subTest(name=name):
                self.assertEqual(semester_title(period(name)), expected)
        self.assertEqual(semester_title(period("Yay məktəbi", kind="term")), "2026-2027 Yay məktəbi")


class GridColourTest(SimpleTestCase):
    def test_empty_cells_follow_the_nearest_lesson_of_the_day(self):
        ws = grid([slot(2, "11:50", "334a", "101"), slot(2, "15:15", "233K", "201")])
        self.assertEqual(colours(ws, 4), [GREEN] * 4 + [BLUE] * 4)
        self.assertEqual(colours(ws, 3), [None] * 8)

    def test_colour_does_not_depend_on_which_buildings_are_used(self):
        ws = grid([slot(1, "08:30", "1a", "201")])
        self.assertEqual(colours(ws, 3), [BLUE] * 8)
        legend = str(ws.cell(9, 1).value)
        self.assertIn("Korpus 2", legend)
        self.assertNotIn("Korpus 1", legend)

    def test_ambiguous_room_is_grey_unless_the_building_is_stored(self):
        ws = grid([slot(1, "08:30", "1a", "203"), slot(2, "08:30", "1a", "203", building="2")])
        self.assertEqual(colours(ws, 3), [UNKNOWN_FILL] + [None] * 7)
        self.assertEqual(colours(ws, 4), [BLUE] * 8)
        self.assertIn(UNKNOWN_LABEL, str(ws.cell(9, 1).value))


class GridTextTest(SimpleTestCase):
    def test_joint_lecture_lists_every_group_once(self):
        ws = grid([slot(3, "13:35", name) for name in ("233K", "233IT", "233K")])
        self.assertEqual(ws["E5"].value, "233IT\n233K")

    def test_only_the_week_line_is_red(self):
        ws = grid([slot(4, "10:10", "844i", week="even"), slot(4, "10:10", "845i", week="odd")])
        value = ws["C6"].value
        self.assertIsInstance(value, CellRichText)
        self.assertEqual(str(value), "845i\nÜST HƏFTƏ\n844i\nALT HƏFTƏ")
        red = [run.text.strip() for run in value if run.font.color.rgb[-6:] == "C00000"]
        self.assertEqual(red, ["ÜST HƏFTƏ", "ALT HƏFTƏ"])

    def test_two_buildings_in_one_cell_are_named(self):
        ws = grid([slot(1, "08:30", "1a", "101", week="odd"), slot(1, "08:30", "2b", "201", week="even")])
        self.assertEqual(str(ws["B3"].value), "1a\n(Korpus 1)\nÜST HƏFTƏ\n2b\n(Korpus 2)\nALT HƏFTƏ")

    def test_row_grows_with_the_text(self):
        ws = grid([slot(1, "08:30", f"Q{number}") for number in range(9)] + [slot(2, "08:30", "Q1")])
        self.assertGreater(ws.row_dimensions[3].height, 9 * 14)
        self.assertGreater(ws.row_dimensions[3].height, ws.row_dimensions[4].height)
        huge = grid([slot(1, "08:30", f"Qrup {number}") for number in range(30)])
        self.assertLessEqual(huge.row_dimensions[3].height, 409)
        self.assertLess(huge["B3"].font.sz, 14)

    def test_group_file_shows_subject_and_teacher(self):
        first, second = person("Aynur", "Sınaqova"), person("Vəli", "Testov")
        ws = grid(
            [slot(1, "08:30", "1a", teacher=first, week="odd"), slot(1, "08:30", "1a", teacher=second, week="odd")],
            caption="1a",
            by_group=True,
        )
        self.assertEqual(ws["D1"].value, "1a")
        self.assertEqual(str(ws["B3"].value), "Fizika\nSınaqova A., Testov V.\nÜST HƏFTƏ")
        self.assertEqual(short_person(person(username="ad.soyad")), "ad.soyad")
        self.assertEqual(short_subject("Mülki müdafiə və ilk tibbi yardımın əsasları"), "Mülki müdafiə və ilk tibbi…")

    def test_formula_and_error_codes_stay_plain_text(self):
        ws = grid(
            [
                slot(1, "08:30", '=HYPERLINK("x")'),
                slot(1, "10:10", "+1", week="odd"),
                slot(2, "08:30", "#N/A"),
                slot(2, "10:10", "A\x0bB"),
            ],
            caption="=1+1",
        )
        self.assertTrue(all(cell.data_type in ("s", "n") for row in ws for cell in row))
        self.assertTrue(all(cell.data_type == "s" for row in ws for cell in row if cell.value is not None))
        self.assertEqual(ws["B3"].value, '\'=HYPERLINK("x")')
        self.assertEqual(str(ws["C3"].value), "'+1\nÜST HƏFTƏ")
        self.assertEqual((ws["B4"].value, ws["C4"].value, ws["D1"].value), ("#N/A", "AB", "'=1+1"))
