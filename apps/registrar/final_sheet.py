"""«Yekun bal vərəqi» — jurnalın «Yekun qiymət» tabının YIĞCAM xlsx ixracı (sahib 2026-12-07).

Tam jurnal ixracından («Export» — dərs-bə-dərs vərəq) fərqli olaraq burada yalnız imtahan mərkəzinə / dekanlığa lazım
olanlar var: № · Soyad Ad Ata adı · Buraxılan (üzrsüz q/b / limit, «3/6») · Davamiyyət · Midterm · seminar/lab/praktiki
ortası · (sərbəst iş) · İmtahana qədər bal · Qeyd. Auditoriya saatı YOXDUR. Rəqəmlər ``journal_extras.get_final_breakdown``
-dən gəlir — ekrandakı tabla eyni mənbə, burada heç nə yenidən hesablanmır.

Giriş jurnal səhifəsi ilə eynidir (``journal_access.can_open_journal``): müəllim, RİM, dekanlıq (dekan, dekan müavini,
dekanlıq laborantı, tyutor, proqram koordinatoru — ``journal.roster`` əhatəsində) və ``journal.view`` müşahidəçisi;
üstəlik İMTAHAN MƏRKƏZİ (rəhbər/işçi, aktiv təşkilat = jurnalın təşkilatı) — jurnalı açmadan, «Yekun imtahan
nəticələri» cədvəlindən yükləyir (sahib 2026-12-07, ``can_download``).
"""

from __future__ import annotations

from io import BytesIO

from django.utils import timezone
from django.utils.translation import pgettext

from apps.registrar.journal_names import journal_student_name
from core.export_safety import neutralise_cell, sheet_append

#: 1 q/b = 2 saatlıq dərs (``gradebook.DEFAULT_LESSON_HOURS``) — dövrə düşməmək üçün sabit burada təkrarlanır.
_QB_HOURS = 2

_NAVY = "0F2A5C"
_PRIMARY = "2563EB"
_WARN_FILL = "FEF3C7"
_BARRED_FILL = "FEE2E2"
_BARRED_FONT = "B91C1C"
_ZEBRA_FILL = "F1F5F9"


def can_download(request, offering) -> bool:
    """Jurnalı aça bilən hər kəs + imtahan mərkəzi üzvü (öz aktiv təşkilatında; superadmin bayrağı sayılmır).

    ``exams.access_policy.is_exam_center_member`` ilə eyni yoxlama — registrar ``apps.exams``-ı import etmir
    (module_deps)."""
    from apps.registrar import journal_access

    if journal_access.can_open_journal(request, offering):
        return True
    user = request.user
    active = getattr(user, "active_organization", None)
    return bool(
        getattr(user, "is_authenticated", False)
        and getattr(user, "is_exam_center", False)
        and active is not None
        and active.pk == offering.organization_id
    )


def annotate_limits(result: dict, offering) -> dict:
    """``limit_qb`` (başlıq) və hər sətrə ``limit_qb`` (tələbənin ÖZ həddi) — q/b SAYI ilə (sahib 2026-12-07).

    Səviyyə dil fənnində limit sabit SAYDIR (10 q/b), qalanlarında icazəli saat ÷ 2 — qridin «limit N q/b»-si ilə eyni
    qayda (``language_level_grading.journal_limit_qb``). Sorğu yoxdur."""
    from apps.registrar import language_level_grading as levels

    count_policy = levels.uses_qb_count_limit(offering)
    result["limit_qb"] = levels.journal_limit_qb(count_policy, result.get("allowed_absence"), _QB_HOURS)
    for row in result.get("rows", ()):
        row["limit_qb"] = levels.journal_limit_qb(count_policy, row.get("allowed_absence"), _QB_HOURS)
    return result


def activity_label(breakdown: dict) -> str:
    """Aktivlik sütununun adı — şablondakı ``act_label`` ilə eyni seçim (sahib 2026-12-05: «Aktivlik» yox)."""
    if breakdown.get("creative"):
        return pgettext("registrar.creative_work", "Fərdi yaradıcılıq işi")
    if breakdown.get("practical") or breakdown.get("level"):
        return pgettext("registrar.activity_label", "Praktiki məşğələ")
    label = breakdown.get("activity_label")
    if label == "both":
        return pgettext("registrar.activity_label", "Seminar / Laboratoriya")
    if label == "lab":
        return pgettext("registrar.activity_label", "Laboratoriya")
    return pgettext("registrar.activity_label", "Seminar")


def qb_text(row: dict) -> str:
    """«3/6» — üzrsüz q/b sayı / tələbənin limiti."""
    count = row.get("qb_count") or 0
    count = int(count) if float(count).is_integer() else float(count)
    return f"{count}/{row.get('limit_qb', 0)}"


def note_text(row: dict) -> str:
    if row.get("barred"):
        return pgettext("registrar.journal", "Qayıb limiti keçib — imtahana buraxılmır")
    if row.get("warning"):
        return f"{pgettext('registrar.journal', 'Qayıb limitinə yaxın')} ({qb_text(row)} q/b)"
    return ""


def _num(value):
    if value is None:
        return "—"
    return float(value)


def _detail(row: dict, name: str):
    return getattr(getattr(row["parts"], "activity_detail", None), name, None)


def _columns(breakdown: dict) -> list:
    """(başlıq, sətir → dəyər) cütləri — tabın sütunları, Auditoriya saatı olmadan."""
    p = "registrar.journal"
    midterm = bool(getattr(breakdown.get("interim"), "is_midterm", False))
    cols = [
        (f"{pgettext(p, 'BURAXILAN')}\n{pgettext(p, 'üzrsüz q/b sayı')} / {pgettext(p, 'limit')}", qb_text),
        (
            f"{pgettext(p, 'DAVAMİYYƏT')}\n/10",
            (lambda r: _num(r["parts"].attendance)) if midterm else (lambda r: _num(r.get("dav"))),
        ),
    ]
    if midterm:
        mx = breakdown.get("midterm_max")
        mid = pgettext(p, "MIDTERM")
        cols.append((f"{mid}\n/{mx:g}" if mx is not None else mid, lambda r: _num(r["parts"].midterm)))
        act = activity_label(breakdown)
        if breakdown.get("activity_split"):
            cols.append((pgettext(p, "Seminar ortası"), lambda r: _num(_detail(r, "seminar_mean"))))
            cols.append((pgettext(p, "Lab ortası"), lambda r: _num(_detail(r, "lab_mean"))))
            cols.append((f"{act}\n(5 + 5) /10", lambda r: _num(r["parts"].activity)))
        else:
            cols.append((f"{act}\n/10", lambda r: _num(r["parts"].activity)))
        if breakdown.get("selfwork_active"):
            cols.append((f"{pgettext(p, 'SƏRBƏST İŞ')}\n/10", lambda r: _num(r["parts"].selfwork)))
    else:
        for index, comp in enumerate(breakdown.get("kolls") or ()):
            cols.append((str(comp.name), lambda r, i=index: _num(r["kvals"][i])))
        cols.append((pgettext(p, "Kollokvium orta balı"), lambda r: _num(r.get("korta"))))
        cols.append((pgettext(p, "Seminarın orta balı"), lambda r: _num(r.get("sorta"))))
        cols.append((f"{pgettext(p, 'SƏRBƏST İŞ')}\n/10", lambda r: _num(r.get("selfwork"))))
        cols.append((pgettext(p, "LAB. İŞİ"), lambda r: _num(r.get("lab_orta"))))
        cols.append(
            (
                f"{pgettext(p, 'KURS İŞİ')}\n/100",
                lambda r: _num(getattr(r.get("coursework"), "score", None) if r.get("coursework") else None),
            )
        )
    cols.append((f"{pgettext(p, 'İMTAHANA QƏDƏR BAL')}\n/{breakdown.get('entry_max')}", lambda r: _num(r["entry"])))
    cols.append((pgettext(p, "QEYD"), note_text))
    return cols


def exempt_note(row: dict) -> str:
    """«Fəndən azad — yekun bal: 85 (B) · səbəb» — yekun yazılmayıbsa yalnız səbəb (sahib 2026-12-08)."""
    from apps.registrar.exempt_final import status_label

    head = status_label()
    if row.get("score") is not None:
        head = (
            f"{head}: {row['score_display']} ({row['letter']})"
            if row.get("letter")
            else f"{head}: {row['score_display']}"
        )
    return " · ".join(part for part in (head, row.get("reason") or "") if part)


def _append_exempt_rows(ws, rows, *, start: int, cols: list) -> None:
    """Azad tələbələr vərəqin SONUNDA: bal sütunları «—», «Qeyd» sütununda yekun bal + səbəb."""
    from openpyxl.styles import Font

    for offset, row in enumerate(rows, start=1):
        values = [start + offset, journal_student_name(row["student"])] + ["—"] * (len(cols) - 1) + [exempt_note(row)]
        sheet_append(ws, values)
        for col in range(1, len(values) + 1):
            ws.cell(row=ws.max_row, column=col).font = Font(italic=True, color="1E3A8A")


def build_workbook(*, offering, breakdown: dict) -> bytes:
    """«Yekun bal vərəqi» → xlsx bytes (bir vərəq, çapa hazır)."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    thin = Side(style="thin", color="CBD5E1")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    navy = PatternFill("solid", fgColor=_NAVY)
    head_fill = PatternFill("solid", fgColor=_PRIMARY)
    white_bold = Font(name="Calibri", color="FFFFFF", bold=True, size=11)
    center = Alignment(horizontal="center", vertical="center", wrap_text=True)
    left = Alignment(horizontal="left", vertical="center", wrap_text=True)

    cols = _columns(breakdown)
    head = ["№", pgettext("registrar.journal", "Soyad, ad, ata adı")] + [title for title, _getter in cols]
    last = get_column_letter(len(head))

    workbook = Workbook()
    ws = workbook.active
    ws.title = pgettext("registrar.final_sheet", "Yekun bal vərəqi")[:31]
    ws.sheet_view.showGridLines = False

    title = f"{pgettext('registrar.final_sheet', 'Yekun bal vərəqi')} — {offering.subject.code} {offering.subject.name}"
    group = getattr(getattr(offering, "group", None), "name", "") or ""
    period = getattr(getattr(offering, "period", None), "name", "") or ""
    sub = "  ·  ".join(part for part in (group, period, timezone.localdate().strftime("%d.%m.%Y")) if part)
    for row_no, text, size in ((1, title, 14), (2, sub, 10)):
        ws.merge_cells(f"A{row_no}:{last}{row_no}")
        cell = ws.cell(row=row_no, column=1, value=neutralise_cell(text))
        cell.fill = navy
        cell.font = Font(name="Calibri", color="FFFFFF", bold=row_no == 1, size=size)
        cell.alignment = center
    ws.row_dimensions[1].height = 26
    sheet_append(ws, [])

    sheet_append(ws, head)
    head_row = ws.max_row
    for col in range(1, len(head) + 1):
        cell = ws.cell(row=head_row, column=col)
        cell.fill, cell.font, cell.alignment, cell.border = head_fill, white_bold, center, border
    ws.row_dimensions[head_row].height = 44

    zebra = PatternFill("solid", fgColor=_ZEBRA_FILL)
    warn = PatternFill("solid", fgColor=_WARN_FILL)
    barred = PatternFill("solid", fgColor=_BARRED_FILL)
    for index, row in enumerate(breakdown.get("rows") or (), start=1):
        values = [index, journal_student_name(row["student"])] + [getter(row) for _title, getter in cols]
        sheet_append(ws, values)
        excel_row = ws.max_row
        fill = barred if row.get("barred") else warn if row.get("warning") else zebra if index % 2 == 0 else None
        for col in range(1, len(values) + 1):
            cell = ws.cell(row=excel_row, column=col)
            cell.border = border
            cell.alignment = left if col in (2, len(values)) else center
            if fill is not None:
                cell.fill = fill
            if row.get("barred") and col in (3, len(values) - 1, len(values)):
                cell.font = Font(color=_BARRED_FONT, bold=True)

    _append_exempt_rows(ws, breakdown.get("exempt_rows") or (), start=len(breakdown.get("rows") or ()), cols=cols)

    ws.column_dimensions["A"].width = 5
    ws.column_dimensions["B"].width = 36
    for col in range(3, len(head)):
        ws.column_dimensions[get_column_letter(col)].width = 14
    ws.column_dimensions[last].width = 40
    ws.freeze_panes = ws.cell(row=head_row + 1, column=3)
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth = 1
    ws.sheet_properties.pageSetUpPr.fitToPage = True

    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


__all__ = [
    "activity_label",
    "annotate_limits",
    "build_workbook",
    "can_download",
    "exempt_note",
    "note_text",
    "qb_text",
]
