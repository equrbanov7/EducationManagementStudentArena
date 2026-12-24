"""«Yekun bal vərəqi» — rəsmi formanın SÜTUNLARI və SƏTİRLƏRİ (sahib 2026-12-08).

Forma «Tələbələrin biliyinin çoxballı sistemlə qiymətləndirilməsi cədvəli»dir:

    № · Tələbənin soyadı, adı, ata adı · Davamiyyət · [Midterm | Kollokvium] · fəaliyyət sütunu (fənnə görə:
    Seminar / Laboratoriya / Praktiki məşğələ / Seminar / Laboratoriya; yaradıcılıq fənnində onun yerinə
    «Fərdi yaradıcılıq işi») · Giriş balı · İmtahan · İmtahan apellyasiyası · Güzəşt (giriş / imtahan) · Yekun bal ·
    Qiymət · Təkrar imtahan (25%) · Təkrar imtahan apellyasiyası · Təkrar imtahandan sonra yekun · Təkrar imtahandan
    sonra qiymət · Qeyd (sahib 2026-12-09: «Qiymət» yekun baldan dərhal sonra)

«Sərbəst iş» sütunu YOXDUR (sahib). Rəqəmlər yenidən HESABLANMIR — mənbələr:

* giriş balının hissələri — ``journal_extras.get_final_breakdown`` (ekrandakı «Yekun qiymət» tabı ilə eyni);
* yekun / hərf / kəsilmə — ``finals.get_offering_results`` (``main_total`` = 25 %-dən əvvəlki yekun);
* imtahan / apellyasiya / güzəşt bölgüsü — ``exam_score_ledger.ledger_for`` (BİR sorğu);
* 25 % və onun apellyasiyası — ``exam_score_ledger.retake_for`` (≤ İKİ sorğu).

Güzəşt effektiv bala «bişirilib» (``ComponentScore`` / ``FinalGrade.exam_score``) — vərəqdə Midterm, Giriş balı və
İmtahan GÜZƏŞTDƏN ƏVVƏLKİ dəyərlərlə yazılır ki, sütunlar toplansın; güzəşt ayrıca «m / f» sütunundadır, «Yekun bal»
isə güzəşt daxil olmaqla. Sətir sayından asılı olmayan sabit sayda sorğu.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from decimal import Decimal

from django.utils.translation import pgettext

from apps.registrar.journal_names import journal_student_name

_CTX = "registrar.final_sheet"
_ZERO = Decimal(0)
DASH = "—"


@dataclass(frozen=True)
class Column:
    key: str
    title: str
    width: float = 10


# ── dəyər köməkçiləri ───────────────────────────────────────────────────────


def number(value):
    """Xanaya yazılan rəqəm: ``None`` → «—», tam → ``int``, kəsr → ``float``."""
    if value is None:
        return DASH
    value = Decimal(value)
    return int(value) if value == value.to_integral_value() else float(value)


def short(value) -> str:
    """Mətn içində rəqəm («0 / 3», «23 — 0»): tam ədəd nöqtəsiz."""
    if value is None:
        return DASH
    value = Decimal(value)
    if value == value.to_integral_value():
        return str(int(value))
    return format(value.normalize(), "f")


def _pair(left, right) -> str:
    return f"{short(left)} — {short(right)}"


# ── sütunlar ────────────────────────────────────────────────────────────────


def is_midterm(breakdown: dict) -> bool:
    return bool(breakdown.get("standard"))


def activity_title(breakdown: dict) -> str:
    """Fəaliyyət sütununun adı fənnə görə — «Aktivlik» / «Sərbəst iş» YOX (sahib 2026-12-05 / 2026-12-08)."""
    from apps.registrar.final_sheet import activity_label

    return activity_label(breakdown)


def columns(breakdown: dict) -> list[Column]:
    """Jurnalın rejiminə görə sütun dəsti (bax modulun sənədi)."""
    cols = [
        Column("no", "№", 5),
        Column("name", pgettext(_CTX, "Tələbənin soyadı, adı, ata adı"), 32),
        Column("attendance", pgettext(_CTX, "Davamiyyət"), 11),
    ]
    if is_midterm(breakdown):
        cols.append(Column("midterm", pgettext(_CTX, "Midterm"), 10))
    else:
        cols.append(Column("kollokvium", pgettext("registrar.journal", "Kollokvium orta balı"), 12))
    width = 14 if breakdown.get("activity_split") else 13
    cols.append(Column("activity", activity_title(breakdown), width))
    cols += [
        Column("entry", pgettext(_CTX, "Giriş balı"), 9),
        Column("exam", pgettext(_CTX, "İmtahan"), 9),
        Column("exam_appeal", pgettext(_CTX, "İmtahan apellyasiyası"), 12),
        Column("concession", f"{pgettext(_CTX, 'Güzəşt')}\n{pgettext(_CTX, 'giriş / imtahan')}", 12),
        # Sahib 2026-12-09: «Qiymət» «Yekun bal»-dan DƏRHAL sonra; 25 %-dən sonrakı yekunun da öz «Qiymət»-i var;
        # bu dörd sütun bir az enli, «Qeyd» isə dar.
        Column("total", pgettext(_CTX, "Yekun bal"), 11),
        Column("grade", pgettext(_CTX, "Qiymət"), 10),
        Column("retake", pgettext(_CTX, "Təkrar imtahan (25%)"), 13),
        Column("retake_appeal", pgettext(_CTX, "Təkrar imtahan apellyasiyası"), 13),
        Column("after_retake", pgettext(_CTX, "Təkrar imtahandan sonra yekun"), 14),
        Column("after_retake_grade", pgettext(_CTX, "Təkrar imtahandan sonra qiymət"), 14),
        Column("note", pgettext(_CTX, "Qeyd"), 24),
    ]
    return cols


# ── sətirlər ────────────────────────────────────────────────────────────────


def _activity_value(row: dict, breakdown: dict):
    """Fəaliyyət xanası: midterm rejimində hissənin özü (5 + 5 bölgüsündə «seminar — lab» payları), keçmiş dövrdə
    seminar / lab ortası (hər ikisi varsa «seminar — lab»)."""
    parts = row.get("parts")
    if parts is not None:
        detail = getattr(parts, "activity_detail", None)
        if breakdown.get("activity_split") and detail is not None and detail.split:
            return _pair(detail.seminar_part, detail.lab_part)
        return number(parts.activity)
    label = breakdown.get("activity_label")
    if label == "both":
        return _pair(row.get("sorta"), row.get("lab_orta"))
    if label == "lab":
        return number(row.get("lab_orta"))
    return number(row.get("sorta"))


def _concession(split) -> Decimal:
    value = getattr(split, "concession", None) or _ZERO
    return value if value > _ZERO else _ZERO


def _grade(result: dict, barred: bool) -> str:
    """Əsas (25 %-dən ƏVVƏLKİ) yekunun hərfi; 25 % verilməyibsa bu, yekun nəticənin hərfinin özüdür."""
    if barred:
        return "F"
    if result.get("resit_done"):
        return result.get("main_letter") or DASH
    if result.get("failed"):
        return "F"
    if result.get("graded") and result.get("letter"):
        return result["letter"]
    return DASH


def _after_retake_grade(result: dict, barred: bool) -> str:
    """25 %-dən SONRAKI yekunun hərfi — yalnız təkrar imtahan baş tutubsa."""
    if not result.get("resit_done"):
        return DASH
    if result.get("failed") or barred:
        return "F"
    return result.get("letter") or DASH


def _note(row: dict) -> str:
    from apps.registrar.final_sheet import note_text

    return note_text(row)


def sheet_rows(*, breakdown: dict, finals: dict) -> list[dict]:
    """``[{"values": {açar: dəyər}, "failed": bool}]`` — breakdown sətirlərinin sırası ilə (soyad, login)."""
    from apps.registrar import exam_score_ledger

    rows = list(breakdown.get("rows") or ())
    results = {str(item["enrollment"].pk): item["result"] for item in (finals or {}).get("rows") or ()}
    ids = [str(row["enrollment"].pk) for row in rows]
    ledger = exam_score_ledger.ledger_for(ids)
    retakes = exam_score_ledger.retake_for(ids)
    midterm = is_midterm(breakdown)
    out = []
    for index, row in enumerate(rows, start=1):
        key = str(row["enrollment"].pk)
        result = results.get(key) or {}
        parts = row.get("parts")
        split_mid = ledger.get((key, "midterm"))
        split_fin = exam_score_ledger.reconcile(ledger.get((key, "final")), result.get("exam_score"))
        con_mid = _concession(split_mid) if midterm else _ZERO
        con_fin = _concession(split_fin)
        retake = retakes.get(key)
        con_25 = _concession(retake)
        barred = bool(row.get("barred") or result.get("barred"))
        values = {
            "no": index,
            "name": journal_student_name(row["student"]),
            "attendance": number(parts.attendance if parts is not None else row.get("dav")),
            "activity": _activity_value(row, breakdown),
            # Giriş balı güzəştdən ƏVVƏL — sütunlar toplansın; güzəşt «Güzəşt» sütunundadır.
            "entry": number(Decimal(row["entry"]) - con_mid if row.get("entry") is not None else None),
            "exam": number(split_fin.exam),
            "exam_appeal": number(split_fin.appeal),
            # 2026-12-24: 25 % balına güzəşt ayrıca — «0 / 0 / 25%: 2» (25 % sütunları güzəştdən əvvəlkidir).
            "concession": f"{short(con_mid)} / {short(con_fin)}" + (f" / 25%: {short(con_25)}" if con_25 else ""),
            "total": number(result.get("main_total")),
            "retake": number(retake.score if retake is not None and retake.taken else None),
            "retake_appeal": number(retake.appeal if retake is not None and retake.taken else None),
            "after_retake": number(result.get("total") if result.get("resit_done") else None),
            "grade": _grade(result, barred),
            "after_retake_grade": _after_retake_grade(result, barred),
            "note": _note(row),
        }
        if midterm:
            values["midterm"] = number(parts.midterm - con_mid if parts is not None else None)
        else:
            values["kollokvium"] = number(row.get("korta"))
        out.append({"values": values, "failed": barred or bool(result.get("failed"))})
    return out


def sheet_code(offering, rows: list[dict]) -> str:
    """«YBV-1A2B3C4D» — jurnal + vərəqdəki rəqəmlərdən DETERMİNİSTİK: eyni data → eyni kod, bal dəyişəndə yeni kod.

    Tarix / çap edən şəxs koda girmir (eyni vərəqi iki nəfər çap edəndə kod eynidir)."""
    payload = "|".join(";".join(f"{name}={value}" for name, value in sorted(row["values"].items())) for row in rows)
    digest = hashlib.sha256(f"ybv|{offering.pk}|{payload}".encode()).hexdigest()
    return f"YBV-{digest[:8].upper()}"


__all__ = ["DASH", "Column", "columns", "is_midterm", "number", "sheet_code", "sheet_rows", "short"]
