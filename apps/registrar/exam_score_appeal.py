"""İmtahan balı + APELLYASİYA balı — iki xana, apellyasiya üstündür (sahib 2026-11-17).

Sahib: «imtahan balının daxil edilməsi — balın yanında appel xanası da olsun, yəni 2 xana. Appelyasiya xanasından
gələn bal əsas götürülür.»

YENİ HƏQİQƏT MƏNBƏYİ YOXDUR. Hər iki xana mövcud append-only ``ExamScoreEntry`` jurnalından oxunur və effektiv bal
əvvəlki kimi tək yerdədir (final → ``FinalGrade.exam_score``, midterm → jurnalın «Midterm» ``ComponentScore``-u) —
yekun bal, transkript, kabinet və jurnal heç nəyi ayrıca hesablamır:

* **Apellyasiya balı** — sətrin (qeydiyyat × imtahan) ƏN SON yazısı ``kind=appeal``-dırsa onun ``new_score``-u.
  Rəqəmsal apellyasiyanın jurnal sətri (``exam_score_entry.record_appeal_score_change``) də eyni növdədir.
* **İmtahan balı** — apellyasiyadan əvvəlki bal: sonuncu ``kind != appeal`` sətrinin ``new_score``-u; belə sətir
  yoxdursa (onlayn imtahan + rəqəmsal apellyasiya) apellyasiya zəncirinin ilk sətrinin ``old_score``-u.
  Apellyasiya yoxdursa imtahan balı = effektiv bal.
* **Üstünlük** — apellyasiya balı yazılandan sonra imtahan xanası KİLİDLİDİR (forma onu göndərmir; server də
  dəyişikliyi rədd edir — :func:`guard_exam_rows`). Belə olduqda effektiv bal həmişə apellyasiya balıdır:
  «son sətir apellyasiyadırsa effektiv = apellyasiya» invariantı pozulmur.
* **Yazı** — apellyasiya xanası ``kind=appeal`` sətri kimi MÖVCUD yazıcılardan keçir (``exam_score_bulk`` /
  ``exam_score_midterm``): icazə (RİM rəhbəri, İmtahan Mərkəzinin rəhbəri və işçisi, superadmin), apellyasiya
  SƏNƏDİ və bitmiş dövr qaydası ``exam_score_assessment.decide_after_window`` / ``change_decision`` ilə eynidir.
  Sahib 2026-11-18: imtahan balı hələ yazılmayıbsa da apellyasiya xanası yazılır (``appeal_cell`` sətri yenə
  ``kind=appeal``-dır, ``old_score`` boşdur — imtahan xanası boş görünür, yekun bal apellyasiya balıdır).
"""

from __future__ import annotations

import uuid
from decimal import Decimal, InvalidOperation

from django.db import transaction
from django.utils.translation import pgettext

from . import exam_score_stale
from .exam_score_ledger import reconcile, split_history
from .models import CourseOffering, Enrollment, ExamAssessment, ExamScoreEntry, ExamScoreEntryKind

_CTX = "registrar.exam_score_entry"

APPEAL = ExamScoreEntryKind.APPEAL
CONCESSION = ExamScoreEntryKind.CONCESSION
#: POST açarı: ``appeal__<enrollment_id>`` — imtahan balının ``score__<enrollment_id>`` qardaşı.
FIELD_PREFIX = "appeal__"
#: Finalın apellyasiya modalı (sahib 2026-12-15) — düzəlişi edən müəllim (məcburi: siyahıdan id və ya əl ilə ad) + səbəb (istəyə bağlı).
TEACHER_PREFIX = "appeal_teacher__"
TEACHER_NAME_PREFIX = "appeal_teacher_name__"
NOTE_PREFIX = "appeal_note__"
TEACHER_NAME_MAX = 200


# ── Göstəriş: iki xananın dəyərləri ─────────────────────────────────────────


def split_entries(entries) -> tuple:
    """``(imtahan, apellyasiya)`` — ``entries`` ən yenidən köhnəyə (``entry_row`` lüğətləri: ``kind``/``old``/``new``).

    Apellyasiya yoxdursa ``(None, None)`` — çağıran effektiv balı imtahan balı kimi göstərir. 2026-12-08: GÜZƏŞT
    sətirləri (``kind=concession``) nə imtahan, nə apellyasiya sayılır — bölgü ``exam_score_ledger.split_history``-dən.
    """
    split = split_history(entries or [])
    if split.appeal is None:
        return None, None
    return _int_text(split.exam), _int_text(split.appeal)


def _int_text(value):
    return None if value is None else str(int(value))


def _display(value) -> str:
    return "" if value in (None, "", "—") else str(value)


def attach_row(row) -> None:
    """Siyahı sətrinə ``appeal_display`` / ``appeal_set`` və GÜZƏŞT açarlarını qoyur (2026-12-08).

    Apellyasiya və ya güzəşt varsa ``exam_base_display`` = imtahan balı (ikisindən də əvvəlki); sual bölgüsü də
    imtahan sətrindən götürülür (apellyasiya / güzəşt sətrində sual balları yoxdur). Güzəşt: ``concession_set``,
    ``concession_value`` (tam ədəd), ``concession_display`` («+2»), ``concession_effective`` (güzəştli bal) və
    ``concession_entry`` (qüvvədə olan güzəşt sətri — qərar verənin adı, sənəd). ``_attach_question_cells``-dən
    ƏVVƏL çağırılır.
    """
    entries = row.get("entries") or []
    split = split_history(entries)
    if entries and row.get("has_score"):  # balı sonradan onlayn cəhd yazıbsa köhnə bölgü göstərilmir (2026-12-24)
        split = reconcile(split, row.get("exam_score"))
    row["appeal_set"] = split.appeal is not None
    row["appeal_display"] = _display(_int_text(split.appeal)) if row["appeal_set"] else ""
    concession = int(split.concession)
    row["concession_set"] = bool(concession)
    row["concession_value"] = concession
    row["concession_display"] = f"{concession:+d}" if concession else ""
    row["concession_effective"] = (
        _int_text(split.base + split.concession) if concession and split.base is not None else ""
    )
    row["concession_entry"] = next(
        (entry for entry in entries if concession and str(entry.get("id")) == split.concession_entry_id), None
    )
    if not (row["appeal_set"] or row["concession_set"]):
        return
    row["exam_base_display"] = _display(_int_text(split.exam))
    for entry in entries:
        if entry.get("kind") not in (APPEAL, CONCESSION):
            row["question_scores"] = list(entry.get("question_scores") or [])
            break
    else:
        row["question_scores"] = []


# ── Yazı: sətirlərin ayrılması və qoruyucu ──────────────────────────────────


def _uuid(value):
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


def latest_appeals(enrollment_ids, assessment) -> dict:
    """``{enrollment_id: new_score}`` — ən son yazısı apellyasiya olan sətirlər (BİR sorğu, Postgres DISTINCT ON).

    2026-12-08: güzəşt sətirləri sayılmır — güzəştdən əvvəlki apellyasiya balı qüvvədədir (``exam_score_ledger``)."""
    ids = [value for value in (_uuid(raw) for raw in enrollment_ids) if value is not None]
    if not ids:
        return {}
    rows = (
        ExamScoreEntry.objects.filter(enrollment_id__in=ids, assessment=assessment)
        .exclude(kind=CONCESSION)
        .order_by("enrollment_id", "-created_at")
        .distinct("enrollment_id")
        .values_list("enrollment_id", "kind", "new_score")
    )
    return {str(enrollment_id): new_score for enrollment_id, kind, new_score in rows if kind == APPEAL}


def _decimal(raw):
    text = str(raw).strip() if raw is not None else ""
    if not text:
        return None
    try:
        number = Decimal(text)
    except (InvalidOperation, ValueError):
        return None
    return number if number.is_finite() else None  # «sNaN» müqayisədə istisna atır (QA 2026-12-20)


def _blank_questions(values) -> bool:
    return not values or all(not str(value or "").strip() for value in values)


def appeal_locked_message() -> str:
    return pgettext(
        _CTX,
        "Bu tələbənin apellyasiya balı var — əsas bal apellyasiya balıdır. Dəyişikliyi «Apellyasiya balı» xanasında edin.",
    )


def guard_exam_rows(rows, appeals) -> tuple:
    """İmtahan xanası sətirləri → ``(yazılacaq sətirlər, rədd olunan {enrollment_id: mesaj})``.

    Apellyasiya balı olan sətirdə imtahan balı dəyişmir: eyni bal (köhnə forma / idxal) səssizcə atılır,
    fərqli bal rədd olunur. Boş sətir toxunulmadan keçir (yazıcı onu onsuz da ötürür).
    """
    kept, rejected = [], {}
    for row in rows:
        key = str(row.get("enrollment_id") or "")
        if key not in appeals:
            kept.append(row)
            continue
        questions = row.get("question_scores")
        score = _decimal(row.get("score"))
        if _blank_questions(questions) and score is None:
            kept.append(row)
            continue
        if _blank_questions(questions) and score == appeals[key]:
            continue
        rejected[key] = appeal_locked_message()
    return kept, rejected


def appeal_rows(post, *, reason="", note="") -> list:
    """``appeal__<id>`` sahələri → yazıcı sətirləri (``kind=appeal``, ``appeal_cell``); boş xana atılır.

    Cari apellyasiya balı ilə EYNİ dəyər :func:`save_rows`-da atılır (forma hər sətrin cari dəyərini göndərir).
    """
    rows = []
    for key, raw in post.items():
        if not key.startswith(FIELD_PREFIX) or str(raw or "").strip() == "":
            continue
        enrollment_id = key[len(FIELD_PREFIX) :]
        rows.append(
            {
                "enrollment_id": enrollment_id,
                "score": raw,
                "question_scores": None,
                "kind": APPEAL,
                "appeal_cell": True,
                "orig": exam_score_stale.orig_from_post(post, key),
                "reason": reason,
                "note": str(post.get(f"{NOTE_PREFIX}{enrollment_id}") or "").strip() or note,
                "evidence": None,
                "teacher_id": str(post.get(f"{TEACHER_PREFIX}{enrollment_id}") or "").strip(),
                "teacher_name": str(post.get(f"{TEACHER_NAME_PREFIX}{enrollment_id}") or ""),
            }
        )
    return rows


def resolve_teachers(cells, *, offering, assessment) -> tuple:
    """Apellyasiyanı edən müəllim → ``decided_by_id`` / ``decided_by_name``; ``(yazılacaq, rədd olunan)``.

    Sahib 2026-12-15: ad YALNIZ MƏLUMAT xarakterlidir — tarixçədə qalır, müəllim daxil heç kimə bildiriş getmir.
    Siyahıdakı id serverdə açılışın müəllim çoxluğuna görə həll olunur (klientə etibar yoxdur); siyahıda olmayan
    müəllimin adı əl ilə yazılır (id yoxdur). Finalda ad MƏCBURİDİR, səbəb istəyə bağlıdır; midtermdə modal yoxdur —
    göndərilsə də nəzərə alınmır.
    """
    if assessment != ExamAssessment.FINAL or not cells:
        return cells, {}
    from .exam_score_retake import (
        appeal_teacher_message,
        appeal_teacher_names,
        appeal_teacher_required_message,
        clean_teacher_name,
    )

    names = appeal_teacher_names(offering) if any(row.get("teacher_id") for row in cells) else {}
    kept, rejected = [], {}
    for row in cells:
        teacher_id = row.get("teacher_id") or ""
        if teacher_id and teacher_id not in names:
            rejected[str(row["enrollment_id"])] = appeal_teacher_message()
            continue
        name = names.get(teacher_id) or clean_teacher_name(row.get("teacher_name"))
        if not name:
            rejected[str(row["enrollment_id"])] = appeal_teacher_required_message()
            continue
        kept.append({**row, "decided_by_id": teacher_id or None, "decided_by_name": name[:TEACHER_NAME_MAX]})
    return kept, rejected


def _empty_result() -> dict:
    return {"written": 0, "skipped": 0, "failed": 0, "total": 0, "errors": [], "failed_by_enrollment": {}}


@transaction.atomic(savepoint=False)
def save_rows(writer, *, offering, rows, by_user, request, sheet, policy, rules) -> dict:
    """``save_roster_scores``-un yazısı: əvvəl imtahan xanaları, sonra apellyasiya xanaları (eyni yazıcı).

    ``writer`` — ``exam_score_bulk`` (final) və ya ``exam_score_midterm``. Apellyasiyası olan sətrin imtahan
    balı dəyişmir (:func:`guard_exam_rows`); cari apellyasiya balı ilə eyni xana yazılmır.
    """
    from . import exam_score_concession  # güzəşt qüvvədədirsə xanalar dəyişmir (2026-12-08)

    assessment = getattr(sheet, "assessment", None) or "final"
    # QA 2026-12-20: köhnə səhifə yoxlaması kilidsiz idi — eyni anda iki apellyasiya yazılanda sonrakı əvvəlkini xəbərsiz
    # silirdi. Açılış kilidi oxudan ƏVVƏLdir; sıra güzəşt və midterm yazısı ilə eynidir (açılış → … → qeydiyyat).
    CourseOffering.objects.select_for_update(no_key=True).filter(pk=offering.pk).order_by().values_list("pk").first()
    cells = [row for row in rows if row.get("appeal_cell")]
    exam = [row for row in rows if not row.get("appeal_cell")]
    appeals = latest_appeals([row.get("enrollment_id") for row in rows], assessment)
    # 2026-12-09 (server auditi): köhnə səhifə toxunulmamış / başqasının dəyişdiyi balı geri yazmasın.
    exam, stale_exam = _stale_filter(exam, offering=offering, assessment=assessment, sheet=sheet)
    cells, stale_cells = exam_score_stale.filter_rows(cells, current=appeals)
    rows, concession_rejected = exam_score_concession.guard_rows(exam + cells, assessment)
    cells = [row for row in rows if row.get("appeal_cell")]
    exam, rejected = guard_exam_rows([row for row in rows if not row.get("appeal_cell")], appeals)
    rejected = {**rejected, **concession_rejected, **stale_cells, **stale_exam}
    cells = [
        row
        for row in cells
        if not (str(row["enrollment_id"]) in appeals and _decimal(row["score"]) == appeals[str(row["enrollment_id"])])
    ]
    cells, unknown_teacher = resolve_teachers(cells, offering=offering, assessment=assessment)
    rejected.update(unknown_teacher)
    common = {"offering": offering, "by_user": by_user, "request": request, "sheet": sheet, "policy": policy}
    first = writer.save_rows(rows=exam, rules=rules, **common) if exam else _empty_result()
    second = writer.save_rows(rows=cells, rules=rules, **common) if cells else None
    return merge_results(first, second, rejected=rejected, offering=offering)


def _stale_filter(rows, *, offering, assessment, sheet) -> tuple:
    from .exam_score_assessment import cap_for

    guarded = [row for row in rows if row.get("orig") is not None]
    if not guarded:
        return rows, {}
    current = exam_score_stale.current_exam_scores(offering, assessment, [row.get("enrollment_id") for row in guarded])
    split_ids = [row.get("enrollment_id") for row in guarded if exam_score_stale.guards_split(row)]
    return exam_score_stale.filter_rows(
        rows,
        current=current,
        sheet=sheet,
        cap=cap_for(offering, assessment),
        splits=exam_score_stale.current_splits(assessment, split_ids) if split_ids else {},
    )


def merge_results(first, second, *, rejected=None, offering=None) -> dict:
    """İki yazının (imtahan + apellyasiya) nəticəsini bir ``save_roster_scores`` nəticəsinə birləşdirir."""
    result = {
        "written": first["written"] + (second["written"] if second else 0),
        "skipped": first["skipped"] + (second["skipped"] if second else 0),
        "failed": first["failed"] + (second["failed"] if second else 0),
        "total": first["total"] + (second["total"] if second else 0),
        "errors": list(first["errors"]) + (list(second["errors"]) if second else []),
        "failed_by_enrollment": {**first["failed_by_enrollment"], **(second["failed_by_enrollment"] if second else {})},
        "written_ids": list(first.get("written_ids", [])) + (list(second.get("written_ids", [])) if second else []),
    }
    if rejected:
        names = _student_names(offering, rejected)
        for key, message in rejected.items():
            result["errors"].append((names.get(key, key), message))
            result["failed_by_enrollment"][key] = message
            result["failed"] += 1
            result["total"] += 1
    return result


def _student_names(offering, rejected) -> dict:
    ids = [value for value in (_uuid(key) for key in rejected) if value is not None]
    if not ids or offering is None:
        return {}
    names = {}
    for enrollment in Enrollment.objects.filter(offering=offering, pk__in=ids).select_related("student"):
        student = enrollment.student
        names[str(enrollment.pk)] = student.get_full_name() or student.username
    return names


__all__ = [
    "APPEAL",
    "CONCESSION",
    "FIELD_PREFIX",
    "appeal_locked_message",
    "appeal_rows",
    "attach_row",
    "guard_exam_rows",
    "latest_appeals",
    "merge_results",
    "resolve_teachers",
    "save_rows",
    "split_entries",
]
