"""Rəngli, səliqəli XLSX yazıcısı — sorğunun «Tam hesabat»ı (sahib 2026-12-07).

Vərəq təsviri (``services/survey_report_full``)::

    {"title": "Xülasə", "heading": "…", "note": "…", "widths": [46, 14, …], "freeze": "B5",
     "header_height": 90, "blocks": [
        {"caption": "…", "tone": "bad|good|None", "header": [...], "rows": [[...]],
         "formats": {1: "0.00", 2: "0.0%"},          # 0-dan sayılan sütun → Excel formatı
         "scale": {1: (3.3, 3.85, 4.3), 3: None},   # sütun → qırmızı-sarı-yaşıl şkala (min, orta, max | None = avtomatik)
         "bold_first": True, "filter": True},
     ]}

Xana dəyəri ``{"v": dəyər, "fmt": "0.0%"}`` ola bilər — yalnız həmin xananın formatı.

Hər xana formula-neytrallaşdırılır (``core.export_safety.sheet_cell``). Başlıq tünd göy fon + ağ qalın şrift,
bütün xanalarda nazik çərçivə, cüt sətirlər açıq fonlu, mətn sətirə bükülür.
"""

from __future__ import annotations

import io

from core.export_safety import sheet_cell

NAVY = "1F3A5F"
ZEBRA = "F3F7FB"
NOTE = "5F6B7A"
TONES = {"bad": "C0392B", "good": "2E7D32", None: NAVY}
SCALE_COLORS = ("F8696B", "FFEB84", "63BE7B")


def _styles():
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

    thin = Side(style="thin", color="C9D3DF")
    return {
        "head_fill": PatternFill("solid", fgColor=NAVY),
        "head_font": Font(bold=True, color="FFFFFF"),
        "zebra": PatternFill("solid", fgColor=ZEBRA),
        "box": Border(left=thin, right=thin, top=thin, bottom=thin),
        "wrap": Alignment(wrap_text=True, vertical="top"),
        "center": Alignment(wrap_text=True, vertical="center", horizontal="center"),
        "bold": Font(bold=True),
        "heading": Font(bold=True, size=14, color=NAVY),
        "note": Font(italic=True, size=9, color=NOTE),
        "font": Font,
    }


def _scale(sheet, column, first, last, bounds):
    from openpyxl.formatting.rule import ColorScaleRule
    from openpyxl.utils import get_column_letter

    letter = get_column_letter(column)
    if bounds is None:  # sütunun öz paylanması
        rule = ColorScaleRule(
            start_type="min",
            start_color=SCALE_COLORS[0],
            mid_type="percentile",
            mid_value=50,
            mid_color=SCALE_COLORS[1],
            end_type="max",
            end_color=SCALE_COLORS[2],
        )
        sheet.conditional_formatting.add(f"{letter}{first}:{letter}{last}", rule)
        return
    low, mid, high = bounds
    sheet.conditional_formatting.add(
        f"{letter}{first}:{letter}{last}",
        ColorScaleRule(
            start_type="num",
            start_value=low,
            start_color=SCALE_COLORS[0],
            mid_type="num",
            mid_value=mid,
            mid_color=SCALE_COLORS[1],
            end_type="num",
            end_value=high,
            end_color=SCALE_COLORS[2],
        ),
    )


def _block(sheet, row, block, st, header_height=None) -> int:
    if block.get("caption"):
        cell = sheet_cell(sheet, row=row, column=1, value=block["caption"])
        cell.font = st["font"](bold=True, size=12, color=TONES.get(block.get("tone"), NAVY))
        row += 1
    head_row = row
    for column, value in enumerate(block["header"], start=1):
        cell = sheet_cell(sheet, row=row, column=column, value=value)
        cell.fill, cell.font, cell.border, cell.alignment = st["head_fill"], st["head_font"], st["box"], st["center"]
    if header_height:
        sheet.row_dimensions[row].height = header_height
    formats = block.get("formats") or {}
    first = row + 1
    for index, values in enumerate(block["rows"]):
        row += 1
        for column, raw in enumerate(values, start=1):
            value, fmt = (raw.get("v"), raw.get("fmt")) if isinstance(raw, dict) else (raw, formats.get(column - 1))
            cell = sheet_cell(sheet, row=row, column=column, value="" if value is None else value)
            cell.border, cell.alignment = st["box"], st["wrap"]
            if index % 2:
                cell.fill = st["zebra"]
            if fmt and isinstance(value, (int, float)):
                cell.number_format = fmt
            if column == 1 and block.get("bold_first", True):
                cell.font = st["bold"]
    if block["rows"]:
        for column, bounds in (block.get("scale") or {}).items():
            _scale(sheet, column + 1, first, row, bounds)
        if block.get("filter"):
            from openpyxl.utils import get_column_letter

            sheet.auto_filter.ref = f"A{head_row}:{get_column_letter(len(block['header']))}{row}"
    return row + 2


def _widths(sheet, spec):
    from openpyxl.utils import get_column_letter

    widths = list(spec.get("widths") or [])
    longest: dict = {}
    for block in spec["blocks"]:
        for values in [block["header"], *block["rows"]]:
            for column, value in enumerate(values):
                value = value.get("v") if isinstance(value, dict) else value
                longest[column] = max(longest.get(column, 0), len(str(value if value is not None else "")))
    cap = spec.get("max_width") or 60
    for column, size in longest.items():
        width = widths[column] if column < len(widths) else min(max(size + 2, 8), 70 if column == 0 else cap)
        sheet.column_dimensions[get_column_letter(column + 1)].width = width


def styled_xlsx(sheets) -> bytes:
    from openpyxl import Workbook

    st = _styles()
    workbook = Workbook()
    for index, spec in enumerate(sheets):
        sheet = workbook.active if index == 0 else workbook.create_sheet()
        sheet.title = str(spec["title"])[:31]
        sheet_cell(sheet, row=1, column=1, value=spec.get("heading") or spec["title"]).font = st["heading"]
        if spec.get("note"):
            sheet_cell(sheet, row=2, column=1, value=spec["note"]).font = st["note"]
        row = 4
        for block in spec["blocks"]:
            row = _block(sheet, row, block, st, spec.get("header_height"))
        _widths(sheet, spec)
        if spec.get("freeze"):
            sheet.freeze_panes = spec["freeze"]
        sheet.sheet_view.zoomScale = 90
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()
