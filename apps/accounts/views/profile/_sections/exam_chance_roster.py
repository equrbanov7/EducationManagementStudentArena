"""«Yenidən imtahan cəhdi» — seçilmiş jurnalın tələbə siyahısı: nəticələr, 25% imkanı, verilmiş şanslar (2026-12-23).

Bal riyaziyyatı burada yoxdur — sətirlər bal ekranının siyahısıdır (``exam_score_entry.roster_for_offering``).
25%-in mümkünlüyü toplu hesablanır (``retake_exam_roster``) və yalnız İZAHDIR: qaydanı yazı anında server yenidən
yoxlayır (``retake_chance.validate``).
"""

from __future__ import annotations

from collections import defaultdict

from django.utils import timezone
from django.utils.translation import pgettext

_CTX = "accounts.exam_chance"

STATUS_ALL = ""
STATUS_FAILED = "failed"
STATUS_RETAKE = "retake"
STATUS_GRANTED = "granted"


def status_options(*, is_final) -> list:
    options = [(STATUS_ALL, pgettext(_CTX, "Hamısı"))]
    if is_final:
        options += [
            (STATUS_FAILED, pgettext(_CTX, "Kəsilənlər")),
            (STATUS_RETAKE, pgettext(_CTX, "25% verilə bilənlər")),
        ]
    options.append((STATUS_GRANTED, pgettext(_CTX, "Şans verilənlər")))
    return [{"value": value, "label": label} for value, label in options]


def filter_rows(rows, *, status, student_ids=None) -> list:
    """Vəziyyət + tapılmış tələbələr üzrə yaddaşda süzgəc (``student_ids=None`` — axtarış yoxdur)."""
    keep = {
        STATUS_FAILED: lambda row: row["failed"],
        STATUS_RETAKE: lambda row: not row["retake_block"],
        STATUS_GRANTED: lambda row: bool(row["chances"]),
    }.get(status, lambda row: True)
    return [row for row in rows if keep(row) and (student_ids is None or row["student"].pk in student_ids)]


def _chances(organization, offering, student_ids, assessment) -> dict:
    """``student_id`` → bu fənn və növ üzrə verilmiş rəsmi şanslar (yenidən köhnəyə)."""
    from apps.registrar.models import ExamChanceGrant

    found = defaultdict(list)
    for grant in (
        ExamChanceGrant.objects.filter(
            organization=organization,
            student_id__in=student_ids,
            subject_id=offering.subject_id,
            exam_category=assessment,
        )
        .select_related("application")
        .order_by("-created_at")
    ):
        found[grant.student_id].append(grant)
    return found


def _is_open_retake(grant) -> bool:
    """Bu imtahan üzrə qüvvədə olan 25% (bağlanmış müraciət və kağız imtahan / «yalnız icazə» sayılmır)."""
    from apps.registrar.public import retake_exam_roster

    application = grant.application if grant.reason == "retake_25" and grant.exam_id else None
    return application is not None and application.status in retake_exam_roster.OPEN_CHANCE_STATUSES


def _retake_blocks(organization, offering, rows) -> dict:
    """``student_id`` → 25% verilə bilməməsinin səbəbi ("" — verilə bilər). Toplu; tək sorğu yalnız istisna sətirdə."""
    from apps.registrar.public import exam_score_retake, retake_chance, retake_exam_roster

    ids = [row["student"].pk for row in rows]
    paid = retake_chance.grantable_applications(organization=organization, student_ids=ids)
    known = {
        item["student_id"]: item
        for item in retake_exam_roster.roster(
            organization=organization, subject_id=offering.subject_id, student_ids=ids, enrolled_only=False
        )
    }
    blocks = {}
    for row in rows:
        student_id = row["student"].pk
        item = known.get(student_id)
        if any(app.subject_id == offering.subject_id for app in paid.get(student_id, [])):
            blocks[student_id] = ""
        elif not row["failed"]:
            blocks[student_id] = (
                pgettext(_CTX, "Fəndən kəsilməyib") if row["passed"] else str(exam_score_retake.no_final_message())
            )
        elif item is not None and item["enrollment"].pk == row["enrollment"].pk:
            blocks[student_id] = str(item["block"] or "")
        else:
            blocks[student_id] = str(retake_chance.document_block(row["enrollment"]) or "")
    return blocks


def _reasons(is_final) -> list:
    """Səbəb kataloqu — 25% əvvəldə (yalnız final), «Digər» sonda (mətn məcburi)."""
    from apps.registrar.public import retake_chance

    reason = retake_chance.ExamChanceReason
    items = [
        {
            "value": str(value),
            "label": str(label),
            "needs_reference": retake_chance.REQUIREMENTS[value][0],
            "needs_note": retake_chance.REQUIREMENTS[value][1],
            "is_retake": value == reason.RETAKE_25,
            "free_text": value == reason.OTHER,
        }
        for value, label in retake_chance.reason_choices()
        if is_final or value != reason.RETAKE_25
    ]
    return sorted(items, key=lambda item: (item["free_text"], not item["is_retake"]))


def _config(section, offering, assessment) -> dict:
    """«Şansı ver» pəncərəsinin məlumatı (``json_script``) — imtahanlar, səbəblər, ön-seçim."""
    from apps.accounts.views.exam_chance import PERMISSION_ONLY
    from apps.accounts.views.exam_score_chance import component_exams, exam_row, paper_option
    from apps.registrar.public import retake_chance

    paper = paper_option(offering, assessment)
    return {
        "exams": [exam_row(exam) for exam in component_exams(offering, assessment)],
        "paper_exam": {"id": paper["id"], "title": paper["title"], "date": ""} if paper else None,
        "later_exam": (
            {
                "id": PERMISSION_ONLY,
                "title": pgettext(_CTX, "İmtahan sonra yaradılacaq — indi yalnız icazə"),
                "date": "",
            }
            if assessment == "final"
            else None
        ),
        "reasons": _reasons(assessment == "final"),
        "note_min": retake_chance.NOTE_MIN,
        "exam_id": section["selected_exam_id"],
        # İmtahan sehrbazının «İcazə ver» keçidi səbəbi də gətirir (``chance_reason=retake_25``).
        "reason": "retake_25" if section.get("selected_reason") == "retake_25" and assessment == "final" else "",
    }


def _result(row, is_final) -> tuple:
    """``(mətn, rəng)`` — final siyahısında «Nəticə» nişanı."""
    if not is_final:
        return "", ""
    if row["barred"]:
        return pgettext(_CTX, "Kəsilib (q/b)"), "danger"
    if row["failed"]:
        return pgettext(_CTX, "Kəsilib"), "danger"
    if row["passed"]:
        return pgettext(_CTX, "Keçib"), "success"
    return pgettext(_CTX, "Nəticə yoxdur"), "muted"


def fill_roster(section, *, organization, offering, assessment, user) -> None:
    """``section["rows"]``, KPI kartları və pəncərənin məlumatı."""
    from apps.registrar.public import exam_score_entry as service
    from apps.registrar.public import exam_score_retake, retake_exam_roster
    from core.person_names import clean_name_part

    is_final = assessment == "final"
    rows = (service if is_final else service.exam_score_midterm).roster_for_offering(offering=offering)["rows"]
    chances = _chances(organization, offering, [row["student"].pk for row in rows], assessment)
    if is_final:
        exam_score_retake.attach_rows(rows, user=user, can_appeal=False)
        blocks = _retake_blocks(organization, offering, rows)
        permitted = retake_exam_roster.permitted_student_ids(
            organization=organization, subject_id=offering.subject_id, student_ids=list(blocks)
        )
    preset = set(section["selected_student_ids"])
    for row in rows:
        student = row["student"]
        given = chances.get(student.pk, [])
        service.exam_score_appeal.attach_row(row)
        row["exam_shown"] = (
            row["exam_base_display"] if row["appeal_set"] or row["concession_set"] else row["exam_score"]
        )
        row["patronymic"] = clean_name_part(getattr(getattr(student, "profile", None), "patronymic", ""))
        row["result_label"], row["result_tone"] = _result(row, is_final)
        row["retake_block"] = blocks[student.pk] if is_final else pgettext(_CTX, "25% yalnız finala aiddir")
        row["retake_permitted"] = is_final and student.pk in permitted
        row["chances"] = given
        row["chance_date"] = timezone.localtime(given[0].created_at).strftime("%d.%m.%Y") if given else ""
        row["retake_exams"] = ",".join(sorted({str(grant.exam_id) for grant in given if _is_open_retake(grant)}))
        row["selected"] = student.pk in preset
    section["rows"] = rows
    section["roster_total"] = len(rows)
    section["dialog_config"] = _config(section, offering, assessment)
    section["dialog_attrs"] = {"data-exch-grant": "1", "enctype": "multipart/form-data"}
    section["kpi_tiles"] = _tiles(section, rows, is_final)


def _tiles(section, rows, is_final) -> list:
    tiles = [{"label": pgettext(_CTX, "Tələbə"), "value": len(rows), "note": pgettext(_CTX, "seçilmiş qrup və fənn")}]
    if is_final:
        failed = sum(1 for row in rows if row["failed"])
        able = sum(1 for row in rows if not row["retake_block"])
        tiles += [
            {
                "label": pgettext(_CTX, "Kəsilib"),
                "value": failed,
                "note": pgettext(_CTX, "bu fəndən"),
                "tone": "accent-danger" if failed else "",
            },
            {
                "label": pgettext(_CTX, "25% verilə bilər"),
                "value": able,
                "note": pgettext(_CTX, "qaydaya uyğun"),
                "tone": "accent-warning" if able else "",
            },
        ]
    tiles.append(
        {
            "label": pgettext(_CTX, "Verilən cəhd hüququ"),
            "value": section["grant_count"],
            "note": pgettext(_CTX, "cəmi, %(n)s fərqli tələbə") % {"n": section["grant_students"]},
        }
    )
    return tiles


__all__ = ["STATUS_ALL", "fill_roster", "filter_rows", "status_options"]
