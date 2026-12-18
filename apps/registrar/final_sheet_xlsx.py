"""«Yekun bal vərəqi» — rəsmi formanın xlsx görünüşü (sahib 2026-12-08, nümunə ``jurnal.xlsx``).

Sadə rəsmi görünüş: rəng YOXDUR — yalnız kəsilən (F / buraxılmayan) sətirlər açıq-qırmızı fonda tünd-qırmızı
yazı ilə; albom (landscape), eninə bir səhifəyə sığır.

Xətlər (sahib 2026-12-09 «xətlərdə narahatlıq var, yığışdır»): xətt YALNIZ cədvəlin içindədir — daxili xətlər nazik
boz, cədvəlin çərçivəsi və başlıq sətrinin altı orta QARA; başlıq / altlıq sətirlərində xətt yoxdur, Excel tor xətləri
gizlidir, «dondurulmuş» sütun / sətir YOXDUR (onun ayırıcı xətti başlıq sətirlərini kəsirdi).

    1  TƏŞKİLATIN ADI (böyük hərflə, az qaydası i → İ)
    3  Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi cədvəli
    5  Müəllim: …   6  Fənn: …   7  Qrup: … · Tədris ili: 2026/2027 · Semestr: …   8  İmza: ______
    9  sütun başlıqları (qalın)
       tələbə sətirləri · fəndən azad tələbələr (sonda; «Qiymət» xanasında yekunun hərfi)
       altlıq: Seçilmiş dərs saatı · Laboratoriya işi var/yoxdur · Bal vərəqinin kodu · Çap edən şəxs + tarix
       qiymət şkalası: A (91–100) əla · … · F (0–50) qeyri-kafi (sahib 2026-12-09)

Boş xana (sahib 2026-12-19 «bizdəki xətləri sil», nümunə 10.12 çapı): hələ dəyəri olmayan xana BOŞ qalır — «—»
yalnız kəsilən (qırmızı) sətirdə yazılır ki, «buraxılmır / bal yoxdur» görünsün. Vərəq kodu dəyişmir (kod
``final_sheet_rows`` dəyərlərindən hesablanır). Çap tarixi saat:dəqiqə ilə yazılır.

Tədris ili və semestr HƏMİŞƏ yazılır (sahib 2026-12-09: çap olunmuş vərəqdə il yox idi); dəyər yoxdursa «—».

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
_GRID = "A6A6A6"
_HEAD_ROWS = 8
DASH = "—"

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
    year: str = ""


@dataclass(frozen=True)
class Footer:
    hours: object
    has_lab: bool
    code: str
    printer: str
    date: str
    legend: str = ""


def _texts(header: Header) -> list:
    def line(label, value):
        return f"  {label}: {value}"

    term = "{year} · {period}".format(
        year=line(pgettext(_CTX, "Tədris ili"), header.year or DASH).strip(),
        period=line(pgettext(_CTX, "Semestr"), header.period or DASH).strip(),
    )
    group = line(pgettext(_CTX, "Qrup"), header.group) if header.group else ""
    group = f"{group}   ·   {term}" if group else f"  {term}"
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


def _shown(value, keep_dash: bool):
    """«—» yer-tutucusu: kəsilən sətirdə qalır, qalan sətirlərdə xana boşdur."""
    return None if value == DASH and not keep_dash else value


def render(*, title: str, header: Header, columns: list, rows: list, exempt_rows: list, footer: Footer) -> bytes:
    """``columns`` — ``final_sheet_rows.Column``; ``rows`` — ``final_sheet_rows.sheet_rows``; ``exempt_rows`` —
    ``[(ad, qeyd, hərf)]`` (bal sütunları boş, «Qiymət» — azad yekunun hərfi). Nəticə: xlsx bytes."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    inner, outer = Side(style="thin", color=_GRID), Side(style="medium", color=_BLACK)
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
        cell.font, cell.alignment = Font(name="Calibri", size=11, bold=True), center
        ws.column_dimensions[get_column_letter(col)].width = column.width
    ws.row_dimensions[head_row].height = 44

    excel_row = head_row
    for row in rows:
        excel_row += 1
        for col, column in enumerate(columns, start=1):
            value = _shown(row["values"].get(column.key), row["failed"])
            cell = sheet_cell(ws, row=excel_row, column=col, value=value)
            cell.alignment = left if column.key in ("name", "note") else center
            cell.font = failed_font if row["failed"] else Font(name="Calibri", size=11)
            if row["failed"]:
                cell.fill = failed_fill

    for name, note, letter in exempt_rows:
        excel_row += 1
        values = {"no": excel_row - head_row, "name": name, "note": note, "grade": letter or None}
        for col, column in enumerate(columns, start=1):
            cell = sheet_cell(ws, row=excel_row, column=col, value=values.get(column.key))
            cell.alignment = left if column.key in ("name", "note") else center
            cell.font = Font(name="Calibri", size=11, italic=True)

    for row_no in range(head_row, excel_row + 1):
        for col in range(1, count + 1):
            ws.cell(row=row_no, column=col).border = Border(
                left=outer if col == 1 else inner,
                right=outer if col == count else inner,
                top=outer if row_no == head_row else inner,
                bottom=outer if row_no in (head_row, excel_row) else inner,
            )

    foot_row = excel_row + 1
    for (start, end), text in zip(_footer_spans(count), _footer_parts(footer), strict=True):
        if end > start:
            ws.merge_cells(start_row=foot_row, start_column=start, end_row=foot_row, end_column=end)
        cell = sheet_cell(ws, row=foot_row, column=start, value=text)
        cell.font = Font(name="Calibri", size=11)
        cell.alignment = Alignment(vertical="center", wrap_text=True)
    ws.row_dimensions[foot_row].height = 30
    if footer.legend:
        legend_row = foot_row + 1
        if count > 1:
            ws.merge_cells(start_row=legend_row, start_column=1, end_row=legend_row, end_column=count)
        cell = sheet_cell(ws, row=legend_row, column=1, value=footer.legend)
        cell.font = Font(name="Calibri", size=10)
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        ws.row_dimensions[legend_row].height = 20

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
