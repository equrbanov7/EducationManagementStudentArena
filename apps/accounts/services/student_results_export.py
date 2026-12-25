"""«Akademik qeydlər» — Excel (sahib 2026-12-25: «nəticələri qrupa görə, fənnə görə filtrləyib yükləyə bilim»).

İki fayl, eyni sütunlar: bir tələbənin nəticələri və süzgəcə düşən tələbələrin nəticələri (tələbə × fənn = sətir).
FİN və istifadəçi adı fayla YAZILMIR.
"""

from __future__ import annotations

from io import BytesIO

from django.utils.translation import pgettext

from apps.accounts import academic_records
from apps.registrar.public import exam_score_ledger, grading_scale, student_results_read, transcript

from .student_results import CTX, exam_parts, group_note, num, status_of

#: Bir faylın sətir həddi — bundan çoxdursa fayl qurulmur, süzgəci daraltmaq istənir.
MAX_ROWS = 20000


class TooManyRows(Exception):
    """Süzgəc çox genişdir."""


def columns() -> list:
    return [
        ("student", pgettext(CTX, "Tələbə"), 32),
        ("home_group", pgettext(CTX, "Qrup"), 14),
        ("year", pgettext(CTX, "Tədris ili"), 12),
        ("season", pgettext(CTX, "Semestr"), 10),
        ("code", pgettext(CTX, "Fənn kodu"), 12),
        ("subject", pgettext(CTX, "Fənn"), 36),
        ("credit", pgettext(CTX, "Kredit"), 8),
        ("entry", pgettext(CTX, "Giriş balı"), 11),
        ("exam", pgettext(CTX, "İmtahan"), 10),
        ("appeal", pgettext(CTX, "Apellyasiya"), 12),
        ("concession", pgettext(CTX, "Güzəşt"), 9),
        ("retake", pgettext(CTX, "25% təkrar imtahan"), 14),
        ("total", pgettext(CTX, "Yekun"), 9),
        ("letter", pgettext(CTX, "Hərf"), 7),
        ("status", pgettext(CTX, "Nəticə"), 20),
        ("group_note", pgettext(CTX, "Balın yığıldığı qrup"), 28),
    ]


_NUMERIC = frozenset({"credit", "entry", "exam", "appeal", "concession", "retake", "total"})


def student_rows(page) -> list:
    """Tələbə səhifəsinin məlumatı → fayl sətirləri."""
    return [
        {
            **row,
            "student": page["name"],
            "home_group": page["group"],
            "year": sem["year"],
            "season": sem["season"],
            "retake": row["retake_appeal"] or row["retake"],
        }
        for sem in page["semesters"]
        for row in sem["rows"]
    ]


def list_rows(*, organization, scope, filters) -> list:
    """Süzgəcə düşən bütün tələbələrin fənn nəticələri (sorğu sayı sətir sayından asılı deyil)."""
    records = academic_records._scoped_records(organization, scope, filters)
    people: dict = {}
    for record in records.order_by(*academic_records._NAME_ORDER):
        people.setdefault(record.student_id, (len(people), record))
    period_ids = academic_records._period_ids_for(organization, filters.get("year"), filters.get("season"))
    query = academic_records._enrollment_qs(organization, records.order_by().values("student_id"), period_ids)
    if filters.get("subject"):
        query = query.filter(offering__subject_id=filters["subject"])
    if query.count() > MAX_ROWS:
        raise TooManyRows()
    pairs = academic_records._evaluate_all(organization, query)
    ids = [enrollment.pk for enrollment, _result in pairs]
    facts = {
        row[0]: row[1:]
        for row in query.order_by().values_list("pk", "offering__subject__code", "final_grade__exam_score")
    }
    periods = {period.pk: period for period in academic_records._org_periods(organization)}
    places = student_results_read.enrollment_places(organization, ids)
    splits = exam_score_ledger.ledger_for(ids, assessments=("final",))
    retakes = exam_score_ledger.retake_for(ids)
    rows = []
    for enrollment, result in pairs:
        order, record = people[enrollment.student_id]
        period = periods[enrollment.offering.period_id]
        place, (code, raw_exam) = places[enrollment.pk], facts[enrollment.pk]
        split = splits.get((str(enrollment.pk), "final"))
        if split is not None:
            split = exam_score_ledger.reconcile(split, raw_exam)
        parts = exam_parts(split, retakes.get(str(enrollment.pk)), raw_exam=raw_exam)
        definite = result["passed"] or result["failed"]
        letter = grading_scale.result_letter(result["total"], failed=result["failed"], organization=organization)[0]
        started = not transcript._not_started(period)
        rows.append(
            {
                **parts,
                "retake": parts["retake_appeal"] or parts["retake"],
                "sort": (order, -(period.start_date.toordinal() if period.start_date else 0)),
                "student": (record.student.get_full_name() or "").strip() or record.student.username,
                "home_group": record.group.name if record.group_id else "",
                "year": period.year_display,
                "season": transcript._season_of(period),
                "code": code,
                "subject": enrollment.offering.subject.name,
                "credit": result["credit"],
                "entry": num(result["entry_score"]) if started else "",
                "total": num(result["total"]) if definite else "",
                "letter": letter if definite else "",
                "status": status_of(
                    passed=result["passed"],
                    failed=result["failed"],
                    fail_reason=academic_records._fail_reason(result) if result["failed"] else "",
                    not_started=not started,
                )[0],
                "group_note": group_note(
                    home_group_id=record.group_id, **{k: v for k, v in place.items() if k != "offering_id"}
                ),
            }
        )
    rows.sort(key=lambda row: (row["sort"], row["subject"]))
    return rows


def build_xlsx(rows) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    from core.export_safety import sheet_cell

    workbook = Workbook()
    sheet = workbook.active
    sheet.title = pgettext(CTX, "Nəticələr")[:31]
    spec = columns()
    font, fill = Font(bold=True, color="FFFFFF"), PatternFill("solid", fgColor="2563EB")
    for column, (_key, header, width) in enumerate(spec, start=1):
        cell = sheet_cell(sheet, row=1, column=column, value=header)
        cell.font, cell.fill = font, fill
        cell.alignment = Alignment(vertical="center", wrap_text=True)
        sheet.column_dimensions[get_column_letter(column)].width = width
    for index, row in enumerate(rows, start=2):
        for column, (key, _header, _width) in enumerate(spec, start=1):
            value = row.get(key)
            if key in _NUMERIC and value not in ("", None):
                value = float(value)
                value = int(value) if value.is_integer() else value
            sheet_cell(sheet, row=index, column=column, value="" if value is None else value)
    sheet.freeze_panes = "B2"
    if rows:
        sheet.auto_filter.ref = f"A1:{get_column_letter(len(spec))}{len(rows) + 1}"
    buffer = BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


__all__ = ["MAX_ROWS", "TooManyRows", "build_xlsx", "columns", "list_rows", "student_rows"]
