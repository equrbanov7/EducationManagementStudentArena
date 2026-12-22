"""Bir müəllimin / bir qrupun cədvəl vərəqi — universitetin öz forması (sahib 2026-12-23).

Sütunlar dərs saatları, sətirlər günlərdir; xananın rəngi müəllimin həmin vaxt olduğu KORPUSdur. Boş xana həmin günün
ən yaxın dərsinin korpusunu götürür (bərabər məsafədə — əvvəlki dərsin), dərssiz gün ağ qalır.
"""

from __future__ import annotations

import re
from itertools import groupby
from math import ceil

from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.cell.rich_text import CellRichText, TextBlock
from openpyxl.cell.text import InlineFont
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from core.constants import AcademicPeriodType
from core.export_safety import neutralise_cell

from .campus import normalize_unit_name
from .models import WeekType
from .schedule import effective_instructor
from .schedule_grid import lesson_periods

SHEET_NAME = "Cədvəl"
DAYS = {
    1: "Bazar ertəsi",
    2: "Çərşənbə axşamı",
    3: "Çərşənbə",
    4: "Cümə axşamı",
    5: "Cümə",
    6: "Şənbə",
    7: "Bazar",
}
WORKDAYS = (1, 2, 3, 4, 5)
WEEK_LINES = {WeekType.ODD: "ÜST HƏFTƏ", WeekType.EVEN: "ALT HƏFTƏ"}
_WEEK_ORDER = {WeekType.ALL: 0, WeekType.ODD: 1, WeekType.EVEN: 2}

#: Korpus rəngləri — ``BuildingIndex.buildings`` sırası ilə, bütün təşkilat üçün eyni.
PALETTE = ("00B050", "00B0F0", "FFC000", "C9A0E8", "F79A7B", "E6E05A")
UNKNOWN_FILL = "D9D9D9"
UNKNOWN_LABEL = "Korpus göstərilməyib"
RED = "C00000"
FONT = "Times New Roman"

_THICK = Side(style="medium", color="000000")
_BOX = Border(left=_THICK, right=_THICK, top=_THICK, bottom=_THICK)
_CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
_DAY_WIDTH, _PERIOD_WIDTH = 17, 16.5
_MIN_ROW, _MAX_ROW = 76, 409  # 409 pt — Excel-in sətir hündürlüyü həddi
_SUBJECT_LIMIT = 34
_YEAR_RE = re.compile(r"\d{4}(?:\s*[/–-]\s*\d{2,4})?")


def clean(value) -> str:
    """Bir sətirlik, Excel-in qəbul etdiyi mətn."""
    return " ".join(ILLEGAL_CHARACTERS_RE.sub("", str(value or "")).split())


def write_text(cell, value):
    """Mətni hərfi yaz: düstur və Excel xəta kodu («#N/A») kimi oxunmasın."""
    if isinstance(value, CellRichText):
        first = value[0]
        first.text = neutralise_cell(first.text)
    else:
        value = neutralise_cell(ILLEGAL_CHARACTERS_RE.sub("", value))
    cell.value = value
    cell.data_type = "s"
    return cell


def semester_title(period) -> str:
    """«2026-2027 Payız semestri» — semestrin adında il varsa təkrarlanmır."""
    year = clean(period.year_display).replace("/", "-")
    name = clean(_YEAR_RE.sub(" ", period.name)).strip(" -–/·,")
    if not name:
        return f"{year} tədris ili"
    if "semest" not in name.lower() and period.period_type == AcademicPeriodType.SEMESTER:
        name += " semestri"
    return f"{year} {name}"


def building_label(building) -> str:
    text = clean(building)
    return f"Korpus {text}" if text.isdigit() else text


def short_subject(name) -> str:
    """Uzun fənn adı söz sərhədində qısaldılır."""
    text = clean(name)
    if len(text) <= _SUBJECT_LIMIT:
        return text
    head = text[:_SUBJECT_LIMIT].rsplit(" ", 1)[0].rstrip(" ,.-(")
    return f"{head}…"


def short_person(user) -> str:
    """«Quliyeva A.»"""
    if user is None:
        return ""
    first, last = clean(user.first_name), clean(user.last_name)
    if first and last:
        return f"{last} {first[0]}."
    return last or first or clean(user.username)


class _Colours:
    """Korpus → rəng; faylda işlənən korpusları izah sətri üçün yadda saxlayır."""

    def __init__(self, index):
        self._order = {normalize_unit_name(name): number for number, name in enumerate(index.buildings)}
        self.used: dict[str, str] = {}

    def of(self, building) -> str:
        number = self._order.get(normalize_unit_name(building)) if building else None
        colour = UNKNOWN_FILL if number is None else PALETTE[number % len(PALETTE)]
        self.used.setdefault(building_label(building) or UNKNOWN_LABEL, colour)
        return colour


def _columns(organization, slots):
    """Standart saatlar + heç birinə düşməyən dərslərin öz vaxtı, düzgün sırada."""
    return sorted(
        {(row["start"], row["end"]) for row in lesson_periods(organization)}
        | {(slot.start_time, slot.end_time) for slot in slots}
    )


def _teacher_lines(slots) -> list[str]:
    names = sorted({clean(slot.offering.group.name) if slot.offering.group else "" for slot in slots} - {""})
    return names or sorted({short_subject(slot.offering.subject.name) for slot in slots})


def _group_lines(slots) -> list[str]:
    """Fənn + onu bu saatda aparanlar (paralel laboratoriyada bir neçə müəllim)."""
    subjects: dict = {}
    for slot in slots:
        people = subjects.setdefault(short_subject(slot.offering.subject.name), [])
        person = short_person(effective_instructor(slot))
        if person and person not in people:
            people.append(person)
    return [line for subject, people in subjects.items() for line in (subject, ", ".join(people)) if line]


def _cell_blocks(slots, building_of, lines_of):
    """Bir xananın mətni: hər həftə növü (və fərqli korpus) ayrıca blokdur → ``[(sətir, qırmızıdır), …]``."""

    def key(slot):
        return _WEEK_ORDER.get(slot.week_type, 0), building_of(slot)

    ordered = sorted(slots, key=key)
    mixed = len({building_of(slot) for slot in ordered}) > 1
    lines = []
    for (_order, building), found in groupby(ordered, key=key):
        items = list(found)
        lines += [(text, False) for text in lines_of(items)]
        if mixed:  # xana bir rəngdir — fərqli korpus sözlə yazılır
            lines.append((f"({building_label(building) or UNKNOWN_LABEL})", False))
        week = WEEK_LINES.get(items[0].week_type)
        if week:
            lines.append((week, True))
    return lines


def _rich(lines, size):
    if not any(red for _text, red in lines):
        return "\n".join(text for text, _red in lines)
    blocks = []
    for number, (text, red) in enumerate(lines):
        tail = "\n" if number < len(lines) - 1 else ""
        blocks.append(TextBlock(InlineFont(rFont=FONT, b=True, sz=size, color=RED if red else "000000"), text + tail))
    return CellRichText(blocks)


def _wrapped_lines(texts, width, size) -> int:
    """Sətirlərin sütuna sığması üçün lazım olan sətir sayı (qalın Times üçün ehtiyatlı hesab)."""
    fits = max(1, int(width * 9.2 / size))
    total = 0
    for text in texts:
        used, rows = 0, 1
        for word in text.split(" "):
            if used and used + 1 + len(word) > fits:
                rows, used = rows + 1, 0
            used += len(word) + (1 if used else 0)
            if used > fits:  # sütundan uzun söz özü bölünür
                rows, used = rows + ceil(used / fits) - 1, used % fits or fits
        total += rows
    return total


def _height(texts, width, size) -> float:
    return _wrapped_lines(texts, width, size) * size * 1.32 + 10


def _fit(texts, size):
    """Çox böyük axın sətrin hündürlük həddinə sığana qədər şrift kiçilir."""
    while size > 5 and _height(texts, _PERIOD_WIDTH, size) > _MAX_ROW:
        size -= 1
    return size


def _nearest(taken, position):
    """Boş xananın rəngi: ən yaxın (bərabərdirsə əvvəlki) korpusu bilinən dərs."""
    return min(taken, key=lambda at: (abs(at - position), at)) if taken else None


def _font(size):
    # Rəng açıq yazılır: «avtomatik» rəng tünd fonda bəzi proqramlarda ağa çevrilir.
    return Font(name=FONT, bold=True, size=size, color="000000")


def _fill(colour):
    return PatternFill("solid", fgColor=colour)


def _merge(ws, row, first, last):
    if last > first:
        ws.merge_cells(start_row=row, start_column=first, end_row=row, end_column=last)


def _header(ws, title, caption, columns):
    last = len(columns) + 1
    split = min(3, last - 1)
    for column in range(1, last + 1):
        ws.cell(row=1, column=column).border = _BOX
    for first, end, text in ((1, split, title), (split + 1, last, caption)):
        cell = write_text(ws.cell(row=1, column=first), text)
        cell.font, cell.alignment = _font(14), _CENTER
        _merge(ws, 1, first, end)
    ws.row_dimensions[1].height = max(
        30,
        _height([title], _DAY_WIDTH + _PERIOD_WIDTH * (split - 1), 14),
        _height([caption], _PERIOD_WIDTH * (last - split), 14),
    )
    corner = write_text(ws.cell(row=2, column=1), " " * 15 + "Saat\n\n\n  Gün")
    corner.font = _font(13)
    corner.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
    corner.border = Border(left=_THICK, right=_THICK, top=_THICK, bottom=_THICK, diagonal=_THICK, diagonalDown=True)
    ws.column_dimensions["A"].width = _DAY_WIDTH
    for number, (start, end) in enumerate(columns, 2):
        cell = write_text(ws.cell(row=2, column=number), f"{start:%H:%M}-{end:%H:%M}")
        cell.font, cell.alignment, cell.border = _font(13), _CENTER, _BOX
        ws.column_dimensions[get_column_letter(number)].width = _PERIOD_WIDTH
    ws.row_dimensions[2].height = 74


def _legend(ws, row, last, colours):
    if not colours.used:
        return
    known = sorted((label, colour) for label, colour in colours.used.items() if label != UNKNOWN_LABEL)
    if UNKNOWN_LABEL in colours.used:
        known.append((UNKNOWN_LABEL, UNKNOWN_FILL))
    blocks = []
    for number, (label, colour) in enumerate(known):
        gap = " " * 8 if number < len(known) - 1 else ""
        blocks.append(TextBlock(InlineFont(rFont=FONT, b=True, sz=20, color=colour), "■"))
        blocks.append(TextBlock(InlineFont(rFont=FONT, b=True, sz=13, color="000000"), f" {label}{gap}"))
    cell = write_text(ws.cell(row=row, column=1), CellRichText(blocks))
    cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
    _merge(ws, row, 1, last)
    width = _DAY_WIDTH + _PERIOD_WIDTH * (last - 1)
    ws.row_dimensions[row - 1].height = 8
    ws.row_dimensions[row].height = max(28, _height(["".join(label + " " * 12 for label, _colour in known)], width, 20))


def _page(ws, last_row, last_column):
    ws.sheet_view.showGridLines = False
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = ws.page_setup.fitToHeight = 1
    ws.print_options.horizontalCentered = ws.print_options.verticalCentered = True
    ws.page_margins.left = ws.page_margins.right = ws.page_margins.top = ws.page_margins.bottom = 0.4
    ws.page_margins.header = ws.page_margins.footer = 0.2
    ws.print_area = f"A1:{get_column_letter(last_column)}{last_row}"


def add_grid_sheet(book, *, organization, period, slots, buildings, caption, by_group=False):
    """«Gün × saat» vərəqini əlavə edir. ``by_group`` — bir qrupun faylı (xanada fənn + müəllim)."""
    ws = book.create_sheet(SHEET_NAME)
    columns = _columns(organization, slots)
    colours = _Colours(buildings)
    lines_of, size = (_group_lines, 11) if by_group else (_teacher_lines, 14)
    place = {pair: number for number, pair in enumerate(columns)}
    cells: dict = {}
    for slot in slots:
        cells.setdefault((slot.weekday, place[slot.start_time, slot.end_time]), []).append(slot)
    _header(ws, semester_title(period), clean(caption), columns)
    row = 2
    for day in (*WORKDAYS, *sorted({slot.weekday for slot in slots} - set(WORKDAYS))):
        row += 1
        name = write_text(ws.cell(row=row, column=1), DAYS[day])
        name.font, name.alignment, name.border = _font(13), _CENTER, _BOX
        found, taken, height = {}, {}, _MIN_ROW
        for position in range(len(columns)):
            items = cells.get((day, position))
            if not items:
                continue
            lines = _cell_blocks(items, buildings.of_slot, lines_of)
            # Xananın rəngi: korpusu bilinən ilk dərs (hər həftə olan əvvəl gəlir).
            ordered = sorted(items, key=lambda slot: _WEEK_ORDER.get(slot.week_type, 0))
            building = next(filter(None, map(buildings.of_slot, ordered)), "")
            colour = colours.of(building)
            if building:
                taken[position] = colour
            texts = [text for text, _red in lines]
            cell_size = _fit(texts, size)
            found[position] = lines, colour, cell_size
            height = max(height, _height(texts, _PERIOD_WIDTH, cell_size))
        for position in range(len(columns)):
            cell = ws.cell(row=row, column=position + 2)
            cell.border = _BOX
            if position in found:
                lines, colour, cell_size = found[position]
                write_text(cell, _rich(lines, cell_size))
                cell.font, cell.alignment = _font(cell_size), _CENTER
            else:
                colour = taken.get(_nearest(taken, position))
            if colour:
                cell.fill = _fill(colour)
        ws.row_dimensions[row].height = min(height, _MAX_ROW)
    last = len(columns) + 1
    if colours.used:
        row += 2
        _legend(ws, row, last, colours)
    _page(ws, row, last)
    return ws


__all__ = ["SHEET_NAME", "add_grid_sheet", "building_label", "clean", "semester_title", "write_text"]
