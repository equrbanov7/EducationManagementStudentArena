"""Tələbənin bütün nəticələri bir yerdə — «Akademik qeydlər» → «Bax» səhifəsi və Excel (sahib 2026-12-25).

Mənbə ``transcript.build_student_overall_record``-dur (kabinet və transkriptlə eyni hesab); burada yalnız TƏQDİMAT
əlavə olunur: imtahan balının tərkibi (imtahan / apellyasiya / güzəşt), 25 % təkrar imtahan, balın hansı qrupda
yığıldığı və «Düzəlt» üçün xananın cari dəyəri. Bal burada YENİDƏN hesablanmır.
"""

from __future__ import annotations

from django.utils.translation import pgettext

from apps.registrar.public import exam_score_ledger, student_results_read, transcript

CTX = "accounts.student_results"


def num(value) -> str:
    """«8.00» → «8», «7.50» → «7.5»; ``None`` → boş."""
    if value is None:
        return ""
    return f"{float(value):.2f}".rstrip("0").rstrip(".") or "0"


def status_of(*, passed, failed, fail_reason="", not_started=False) -> tuple[str, str]:
    """``(mətn, rəng)`` — səhifə və Excel eyni sözlərlə."""
    if passed:
        return pgettext(CTX, "Keçib"), "success"
    if failed:
        if fail_reason == "qb":
            return pgettext(CTX, "Kəsilib — q/b"), "danger"
        return pgettext(CTX, "Kəsilib — imtahan"), "danger"
    if not_started:
        return pgettext(CTX, "Başlamayıb"), ""
    return pgettext(CTX, "Nəticə yoxdur"), "warning"


def group_note(*, home_group_id, group_id, group_name, source_name, is_retake) -> str:
    """Bal tələbənin öz qrupundan KƏNAR yığılıbsa — harada; öz qrupundadırsa boş."""
    if source_name:
        return pgettext(CTX, "Alt qrup: %(group)s") % {"group": group_name or "—"}
    if is_retake:
        return pgettext(CTX, "Fənni təkrar oxuyub: %(group)s") % {"group": group_name or "—"}
    if group_id and home_group_id and group_id != home_group_id:
        return pgettext(CTX, "Qrup: %(group)s") % {"group": group_name}
    return ""


def exam_parts(split, retake, *, raw_exam=None) -> dict:
    """İmtahan və 25 % xanalarının tərkibi (mətnlə); ``*_open`` — xana birbaşa düzəldilə bilir."""
    exam = split.exam if split is not None else raw_exam
    appeal = split.appeal if split is not None else None
    concession = split.concession if split is not None and split.concession else None
    taken = bool(retake and retake.taken)
    return {
        "exam": num(exam),
        "appeal": num(appeal),
        "concession": num(concession),
        "retake": num(retake.score) if taken else "",
        "retake_appeal": num(retake.appeal) if taken else "",
        "retake_concession": num(retake.concession) if taken and retake.concession else "",
        "retake_taken": taken,
        "exam_open": appeal is None and concession is None,
        "retake_open": taken and retake.appeal is None and not retake.concession,
    }


def _row(row, *, places, corrections, entry_offerings, splits, retakes, home_group_id, can_correct) -> dict:
    result, enrollment_id = row["result"], row["enrollment_id"]
    place = places.get(enrollment_id) or {}
    split = splits.get((str(enrollment_id), "final"))
    if split is not None:
        split = exam_score_ledger.reconcile(split, result.get("exam_score"))
    parts = exam_parts(split, retakes.get(str(enrollment_id)), raw_exam=result.get("exam_score"))
    definite = bool(result.get("passed") or result.get("failed"))
    started = not row["not_started"]
    label, tone = status_of(
        passed=result.get("passed"),
        failed=result.get("failed"),
        fail_reason=row["fail_reason"],
        not_started=row["not_started"],
    )
    legacy = row.get("legacy")
    entry_open = bool(
        started
        and place
        and place.get("offering_id") in entry_offerings
        and (result.get("eligibility") or {}).get("frozen")
        and result.get("entry_parts") is None
    )
    has_score = bool(parts["exam"] or parts["retake"] or legacy)
    return {
        **parts,
        "enrollment_id": str(enrollment_id or ""),
        "offering_id": str(place.get("offering_id") or ""),
        "subject": row["subject"].name,
        "code": row["subject"].code,
        "credit": row["credit"],
        "teacher": row["teacher_name"],
        "entry": num(result.get("entry_score")) if started else "",
        "total": num(result.get("total")) if definite else "",
        "letter": (result.get("letter") or "") if row["in_gpa"] else "",
        "status": label,
        "tone": tone,
        "failed": bool(result.get("failed")),
        "group": place.get("group_name", ""),
        "group_note": (
            group_note(home_group_id=home_group_id, **{k: v for k, v in place.items() if k != "offering_id"})
            if place
            else ""
        ),
        "recognition": row.get("recognition"),
        "legacy": legacy,
        "corrections": corrections.get(enrollment_id, []),
        "entry_max": num(100 - (result.get("exam_score_max") or 0)),
        "max_score": num(result.get("exam_score_max")),
        "entry_open": entry_open,
        "exam_open": parts["exam_open"] and has_score,
        "can_correct": bool(
            can_correct
            and place
            and started
            and (entry_open or (has_score and (parts["exam_open"] or parts["retake_open"])))
        ),
        "correct_blocked": bool(
            can_correct and place and has_score and not (entry_open or parts["exam_open"] or parts["retake_open"])
        ),
    }


def _years(semesters) -> list:
    """Semestrlər (yenidən köhnəyə) → tədris ili bloklari; ilk il açıq gəlir."""
    years: list = []
    for semester in semesters:
        year = semester["year"]
        if not years or years[-1]["year"] != year:
            years.append({"year": year, "semesters": [], "subjects": 0, "failed": 0})
        bucket = years[-1]
        bucket["semesters"].append(semester)
        bucket["subjects"] += len(semester["rows"])
        bucket["failed"] += semester["failed"]
    return years


def build_student_results(*, student, organization, can_correct=False) -> dict:
    record = student_results_read.primary_record(organization, student)
    home_group = record.group if record is not None else None
    data = transcript.build_student_overall_record(student=student, organization=organization)
    ids = [row["enrollment_id"] for sem in data["semesters"] for row in sem["rows"] if row["enrollment_id"]]
    places = student_results_read.enrollment_places(organization, ids)
    context = {
        "places": places,
        "entry_offerings": student_results_read.entry_open_offerings(
            organization, {place["offering_id"] for place in places.values()}
        ),
        "corrections": student_results_read.corrections(organization, ids),
        "splits": exam_score_ledger.ledger_for(ids, assessments=("final",)),
        "retakes": exam_score_ledger.retake_for(ids),
        "home_group_id": getattr(home_group, "pk", None),
        "can_correct": can_correct,
    }
    semesters = []
    for sem in data["semesters"]:
        rows = [_row(row, **context) for row in sem["rows"]]
        semesters.append(
            {
                "year": sem["period"].year_display,
                "season": sem["season"],
                "credits": sem["credits_earned"],
                "gpa": num(sem["gpa"]) if sem.get("gpa") is not None else "",
                "failed": sum(1 for row in rows if row["failed"]),
                "rows": rows,
            }
        )
    every = [row for sem in semesters for row in sem["rows"]]
    return {
        "student": student,
        "name": (student.get_full_name() or "").strip() or student.username,
        "group": getattr(home_group, "name", ""),
        "program": record.program.display_label if record is not None and record.program_id else "",
        "years": _years(semesters),
        "semesters": semesters,
        "kpi": {
            "uomg": num(data.get("overall_uomg")) if data.get("overall_uomg_available") else "",
            "credits": data.get("total_credits_earned", 0),
            "subjects": len(every),
            "passed": sum(1 for row in every if row["tone"] == "success"),
            "failed": sum(1 for row in every if row["failed"]),
            "retakes": sum(1 for row in every if row["retake_taken"]),
        },
        "can_correct": can_correct,
    }


__all__ = ["CTX", "build_student_results", "exam_parts", "group_note", "num", "status_of"]
