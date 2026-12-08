"""«Yekun bal vərəqi» — rəsmi formanın xlsx görünüşü (sahib 2026-12-08, nümunə ``jurnal.xlsx``).

Sadə rəsmi görünüş: rəng YOXDUR — yalnız kəsilən (F / buraxılmayan) sətirlər açıq-qırmızı fonda tünd-qırmızı
yazı ilə; bütün cədvəl nazik QARA haşiyəli; albom (landscape), eninə bir səhifəyə sığır.

    1  TƏŞKİLATIN ADI (böyük hərflə, az qaydası i → İ)
    3  Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi cədvəli
    5  Müəllim: …   6  Fənn: …   7  Qrup: … · Semestr: …   8  İmza: ______
    9  sütun başlıqları (qalın)
       tələbə sətirləri · fəndən azad tələbələr (sonda)
       altlıq: Seçilmiş dərs saatı · Laboratoriya işi var/yoxdur · Bal vərəqinin kodu · Çap edən şəxs + tarix

Bütün xana yazıları ``core.export_safety`` ilə (formula-bənzər ad neytrallaşdırılır).
"""

from __future__ import annotations

from dataclasses import dataclass
from io import BytesIO

from django.utils.translation import pgettext

from core.export_safety import sheet_cell

_CTX = "registrar.final_sheet"
_FAILED_FILL = "FEE2E2"
_FAILED_FONT = "B91C1C"
_BLACK = "000000"
_HEAD_ROWS = 8

#: Azərbaycan hərflərinin BÖYÜK yazılışı — ``str.upper()`` «i»-ni nöqtəsiz «I» edir («UNIVERSITETI»).
_AZ_UPPER = str.maketrans({"i": "İ", "ı": "I"})


def az_upper(value) -> str:
    return str(value or "").translate(_AZ_UPPER).upper()


@dataclass(frozen=True)
class Header:
    organization: str
    teacher: str
    subject: str
    group: str
    period: str


@dataclass(frozen=True)
class Footer:
    hours: object
    has_lab: bool
    code: str
    printer: str
    date: str


def _texts(header: Header) -> list:
    def line(label, value):
        return f"  {label}: {value}"

    group = line(pgettext(_CTX, "Qrup"), header.group) if header.group else ""
    if header.period:
        period = line(pgettext(_CTX, "Semestr"), header.period).strip()
        group = f"{group}   ·   {period}" if group else f"  {period}"
    return [
        (1, az_upper(header.organization), True),
        (3, pgettext(_CTX, "Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi cədvəli"), True),
        (5, line(pgettext(_CTX, "Müəllim"), header.teacher), False),
        (6, line(pgettext(_CTX, "Fənn"), header.subject), False),
        (7, group, False),
        (8, line(pgettext(_CTX, "İmza"), "__________________"), False),
    ]


def _footer_parts(footer: Footer) -> list:
    lab = pgettext(_CTX, "Laboratoriya işi var") if footer.has_lab else pgettext(_CTX, "Laboratoriya işi yoxdur")
    printer = " · ".join(part for part in (footer.printer, footer.date) if part)
    return [
        pgettext(_CTX, "Seçilmiş dərs saatı: %(hours)s") % {"hours": footer.hours if footer.hours is not None else "—"},
        lab,
        pgettext(_CTX, "Bal vərəqinin kodu: %(code)s") % {"code": footer.code},
        pgettext(_CTX, "Çap edən şəxs: %(name)s") % {"name": printer},
    ]


def _footer_spans(count: int) -> list:
    """Altlığın dörd hissəsi sütunlara bölünür (nümunədəki A:B · C:E · F:I · J:son)."""
    bounds = (
        [1, 3, 6, 10, count + 1] if count >= 10 else [1, 1 + count // 4, 1 + count // 2, 1 + 3 * count // 4, count + 1]
    )
    return [(bounds[i], max(bounds[i], bounds[i + 1] - 1)) for i in range(4)]


def render(*, title: str, header: Header, columns: list, rows: list, exempt_rows: list, footer: Footer) -> bytes:
    """``columns`` — ``final_sheet_rows.Column``; ``rows`` — ``final_sheet_rows.sheet_rows``; ``exempt_rows`` —
    ``[(ad, qeyd)]`` (bal sütunları «—»). Nəticə: xlsx bytes."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    thin = Side(style="thin", color=_BLACK)
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    left = Alignment(horizontal="left", vertical="center", wrap_text=True)
    failed_fill = PatternFill("solid", fgColor=_FAILED_FILL)
    failed_font = Font(name="Calibri", size=11, color=_FAILED_FONT)
    count = len(columns)
    last = get_column_letter(count)

    workbook = Workbook()
    ws = workbook.active
    ws.title = title[:31]
    ws.sheet_view.showGridLines = False

    for row_no, text, bold in _texts(header):
        ws.merge_cells(f"A{row_no}:{last}{row_no}")
        cell = sheet_cell(ws, row=row_no, column=1, value=text or None)
        cell.font = Font(name="Calibri", size=12 if bold else 11, bold=bold)
        cell.alignment = Alignment(horizontal="center", vertical="center") if bold else Alignment(vertical="center")

    head_row = _HEAD_ROWS + 1
    for col, column in enumerate(columns, start=1):
        cell = sheet_cell(ws, row=head_row, column=col, value=column.title)
        cell.font, cell.alignment, cell.border = Font(name="Calibri", size=11, bold=True), center, border
        ws.column_dimensions[get_column_letter(col)].width = column.width
    ws.row_dimensions[head_row].height = 44

    excel_row = head_row
    for row in rows:
        excel_row += 1
        for col, column in enumerate(columns, start=1):
            cell = sheet_cell(ws, row=excel_row, column=col, value=row["values"].get(column.key))
            cell.border = border
            cell.alignment = left if column.key in ("name", "note") else center
            cell.font = failed_font if row["failed"] else Font(name="Calibri", size=11)
            if row["failed"]:
                cell.fill = failed_fill

    for name, note in exempt_rows:
        excel_row += 1
        values = [excel_row - head_row, name] + ["—"] * (count - 3) + [note]
        for col, value in enumerate(values, start=1):
            cell = sheet_cell(ws, row=excel_row, column=col, value=value)
            cell.border = border
            cell.alignment = left if col in (2, count) else center
            cell.font = Font(name="Calibri", size=11, italic=True)

    foot_row = excel_row + 1
    for (start, end), text in zip(_footer_spans(count), _footer_parts(footer), strict=True):
        if end > start:
            ws.merge_cells(start_row=foot_row, start_column=start, end_row=foot_row, end_column=end)
        cell = sheet_cell(ws, row=foot_row, column=start, value=text)
        cell.font = Font(name="Calibri", size=11)
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.row_dimensions[foot_row].height = 30

    ws.freeze_panes = ws.cell(row=head_row + 1, column=3)
    ws.print_title_rows = f"{head_row}:{head_row}"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0
    ws.sheet_properties.pageSetUpPr.fitToPage = True

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


__all__ = ["Footer", "Header", "az_upper", "render"]
