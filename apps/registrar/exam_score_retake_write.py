"""«İmtahan balının daxil edilməsi» — 25 % TƏKRAR İMTAHAN xanalarının YAZISI (sahib 2026-12-09).

Formanın ``retake__<enrollment_id>`` (təkrar imtahanın balı) və ``retake_appeal__<enrollment_id>`` (onun
apellyasiyası) sahələri imtahan xanaları yazılandan SONRA, eyni tranzaksiyada (eyni köçürmə vərəqi) yazılır.
Sətir-sətir savepoint: bir sətrin rəddi digərlərini dayandırmır; nəticə ``save_roster_scores``-un formasındadır və
onunla birləşir (``exam_score_appeal.merge_results``).

YAZI YOLU YENİ DEYİL: bal ``retake_results.record_entry_result`` (``ResitRecord`` + müraciətin ``result_*``
sahələri — hərf / keçid ``compute_final_result``-dan), apellyasiya ``retake_results.record_appeal`` ilə gedir;
audit, ``RESULT_RECORDED`` hadisəsi və «Yekun imtahan nəticələri» keşinin atılması onların içindədir.

Server qapıları (klientə etibar yoxdur — ``exam_score_retake.attach_rows`` ilə EYNİ qayda):

* yalnız FİNAL (midterm vərəqində 25 % yoxdur — sahib 2026-12-09);
* əsas final balı yazılıb (``FinalGrade.exam_score``) VƏ qeydiyyatın qüvvədə olan 25 % müraciəti var
  (``exam_granted`` / ``completed``), ondan sonra gözləyən müraciət yoxdur;
* ilk yazı sərbəstdir (bitmiş dövrdə «çox köhnə» qaydası — təqdimat); test imtahanında bal onlayn gəlir — əl ilə
  yalnız RİM təqdimatı ilə;
* yazılmış balın dəyişdirilməsi əsas imtahanla EYNİ: daxil edənin pəncərəsi (``window_edit``), sonra RİM təqdimatı
  (``correction`` — səbəb + qeyd + sənəd) və ya apellyasiya (``appeal`` rejimi → apellyasiya xanasına yönəlir);
  bitmiş dövrdə yalnız RİM düzəliş rejimində; apellyasiya balı varsa bal xanası kilidlidir;
* apellyasiya — apellyasiya yazan rollar (``retake_results.can_appeal``), yalnız nəticəsi yazılmış müraciətə.
"""

from __future__ import annotations

import uuid
from decimal import Decimal

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from . import exam_score_retake as reads
from . import exam_score_stale, retake_results
from .exam_score_assessment import ChangeRules, cap_for, decide_after_window
from .exam_score_justification import require_justification
from .exam_score_justification import waived as justification_waived
from .exam_score_period_lock import change_blocked_error, change_permissions, require_submission
from .models import Enrollment, ExamAssessment, ExamScoreEntryKind, FinalGrade, RetakeApplication, RetakeKind

_CTX = "registrar.exam_score_retake"

#: 2026-12-13 (sahib): apellyasiya modalının sətir-sətir sahələri — düzəlişi edən müəllim + səbəb (yazılı, EXAMSCORE-02).
APPEAL_TEACHER_PREFIX = "retake_appeal_teacher__"
APPEAL_NOTE_PREFIX = "retake_appeal_note__"
#: Sahib 2026-12-13 (ardı): müəllim siyahıda tapılmasa modalda ad, soyad əl ilə yazılır (``id`` yoxdur).
APPEAL_TEACHER_NAME_PREFIX = "retake_appeal_teacher_name__"


def _uuid(value):
    try:
        return uuid.UUID(str(value))
    except (TypeError, ValueError, AttributeError):
        return None


def cells_from_post(post) -> dict:
    """``{enrollment_id: {"score"|"appeal": raw, "appeal_teacher", "appeal_note"}}`` — boş bal xanası atılır.

    Apellyasiya modalının müəllim / səbəb sahələri yalnız apellyasiya BALI olan sətirdə mənalıdır: bal yoxdursa
    (sırf teacher/note qalan) sətir atılır (son süzgəc)."""
    cells: dict = {}
    for key, raw in (post or {}).items():
        text = str(raw or "").strip()
        # Ad prefiksi müəllim prefiksi ilə başlayır («retake_appeal_teacher_name__» ⊃ «retake_appeal_teacher_») —
        # ona görə ƏVVƏL yoxlanır.
        if key.startswith(APPEAL_TEACHER_NAME_PREFIX):
            cells.setdefault(key[len(APPEAL_TEACHER_NAME_PREFIX) :], {})["appeal_teacher_name"] = text
        elif key.startswith(APPEAL_TEACHER_PREFIX):
            cells.setdefault(key[len(APPEAL_TEACHER_PREFIX) :], {})["appeal_teacher"] = text
        elif key.startswith(APPEAL_NOTE_PREFIX):
            cells.setdefault(key[len(APPEAL_NOTE_PREFIX) :], {})["appeal_note"] = text
        elif not text:
            continue
        elif key.startswith(reads.APPEAL_PREFIX):
            cell = cells.setdefault(key[len(reads.APPEAL_PREFIX) :], {})
            cell["appeal"], cell["appeal_orig"] = text, exam_score_stale.orig_from_post(post, key)
        elif key.startswith(reads.SCORE_PREFIX):
            cell = cells.setdefault(key[len(reads.SCORE_PREFIX) :], {})
            cell["score"], cell["score_orig"] = text, exam_score_stale.orig_from_post(post, key)
    return {
        key: value
        for key, value in cells.items()
        if _uuid(key) is not None and (value.get("score") is not None or value.get("appeal") is not None)
    }


def midterm_refused_message() -> str:
    return pgettext(_CTX, "25% təkrar imtahan yalnız yekun (final) imtahana aiddir — midterm üçün yazılmır.")


def _clean(raw, cap) -> Decimal:
    text = str(raw).strip()
    try:
        value = Decimal(text)
    except Exception:  # noqa: BLE001 — bütün parse xətaları eyni mesaja
        raise ValidationError(pgettext(_CTX, "Bal rəqəm olmalıdır.")) from None
    if not value.is_finite() or value != value.to_integral_value():
        raise ValidationError(pgettext(_CTX, "Bal tam ədəd olmalıdır."))
    if value < 0 or value > Decimal(int(cap)):
        raise ValidationError(pgettext(_CTX, "Bal 0 ilə %(max)s arasında olmalıdır.") % {"max": int(cap)})
    return value.to_integral_value()


def _same(left, right) -> bool:
    return left is not None and right is not None and Decimal(left) == Decimal(right)


def _result() -> dict:
    return {
        "written": 0,
        "skipped": 0,
        "failed": 0,
        "total": 0,
        "errors": [],
        "failed_by_enrollment": {},
        "written_ids": [],
    }


def save_cells(
    *,
    offering,
    post,
    by_user,
    request=None,
    sheet=None,
    policy=None,
    assessment="final",
    kind="",
    reason="",
    note="",
    evidence=None,
) -> dict | None:
    """Formanın 25 % xanalarını yaz; xana yoxdursa ``None``. ``evidence`` — dialoqun / vərəqin yüklənmiş sənədi."""
    from .exam_score_period_lock import CURRENT_PERIOD

    cells = cells_from_post(post)
    if not cells:
        return None
    result = _result()
    if assessment != ExamAssessment.FINAL:
        for key in cells:
            _fail(result, key, midterm_refused_message())
        return result
    policy = policy or CURRENT_PERIOD
    organization = offering.organization
    enrollments = {
        str(e.pk): e
        for e in Enrollment.objects.filter(offering=offering, organization_id=offering.organization_id)
        .filter(pk__in=[_uuid(key) for key in cells])
        .select_related("student")
    }
    finals = set(
        str(pk)
        for pk in FinalGrade.objects.filter(enrollment_id__in=list(enrollments), exam_score__isnull=False).values_list(
            "enrollment_id", flat=True
        )
    )
    states = reads.states_for(list(enrollments))
    can_rim, can_appeal = change_permissions(by_user, organization)
    rules = ChangeRules(
        user_id=getattr(by_user, "pk", None),
        can_rim_correct=can_rim,
        can_appeal=can_appeal,
        initial={key: state.initial for key, state in states.items() if state.initial},
    )
    context = {
        "by_user": by_user,
        "organization": organization,
        "request": request,
        "sheet": sheet,
        "policy": policy,
        "rules": rules,
        "kind": kind,
        "reason": reason,
        "note": note,
        "evidence": evidence,
        "cap": cap_for(offering, ExamAssessment.FINAL),
        # Apellyasiya düzəlişini edən müəllim (modal) — serverdə ad həlli + icazəli çoxluq yoxlaması (sahib 2026-12-13).
        "appeal_teachers": reads.appeal_teacher_names(offering),
    }
    for key, cell in cells.items():
        enrollment = enrollments.get(key)
        result["total"] += 1
        if enrollment is None:
            _fail(result, key, pgettext(_CTX, "Tələbə bu jurnalda tapılmadı."))
            continue
        try:
            with transaction.atomic():
                written = _save_one(enrollment, states.get(key), cell, has_final=key in finals, **context)
        except (ValidationError, PermissionDenied) as exc:
            messages = getattr(exc, "messages", None) or [str(exc)]
            _fail(result, key, " ".join(str(m) for m in messages), name=_name(enrollment), count=False)
            continue
        if written:
            result["written"] += written
            result["written_ids"].append(key)
        else:
            result["skipped"] += 1
    return result


def _fail(result, key, message, *, name=None, count=True) -> None:
    result["errors"].append((name or key, message))
    result["failed_by_enrollment"][key] = message
    result["failed"] += 1
    if count:
        result["total"] += 1


def _name(enrollment) -> str:
    student = enrollment.student
    return student.get_full_name() or student.username


def _gate(state, has_final) -> None:
    message = reads.no_final_message() if not has_final else ""
    if not message and (state is None or state.application is None):
        message = reads.no_chance_message()
    if not message and state.pending:
        message = reads.pending_message()
    if message:
        raise ValidationError(message)


def _fresh(cell, state) -> tuple:
    """Köhnə səhifə qoruyucusu (``exam_score_stale``): toxunulmamış / artıq yazılmış xana atılır, başqasının
    dəyişdiyi xana rədd olunur. Nəticə — ``(bal, apellyasiya)`` xam dəyərləri (atılan ``None``)."""
    score_raw, appeal_raw = cell.get("score"), cell.get("appeal")
    current = {"score": state.score if state else None, "appeal": state.appeal if state else None}
    for field in ("score", "appeal"):
        raw = cell.get(field)
        if raw is None:
            continue
        verdict = exam_score_stale.decide(orig=cell.get(f"{field}_orig"), submitted=raw, current=current[field])
        if verdict == "skip":
            score_raw, appeal_raw = (None, appeal_raw) if field == "score" else (score_raw, None)
    return score_raw, appeal_raw


def _locked_state(enrollment):
    """Qeydiyyatın 25 % müraciətləri ``FOR UPDATE`` kilidlənir, vəziyyət kiliddən SONRA təzədən oxunur (2026-12-25).

    ``save_cells`` vəziyyəti sətir yazısından ƏVVƏL, kilidsiz oxuyur. Onlayn təkrar imtahanın körpüsü
    (``retake_results.record_attempt_result``) və ya başqa tab o oxu ilə yazı arasında balı dəyişə bilər — forma
    isə təzə balın üstündən yazıb «yazıldı» deyirdi. Bütün yazıcılar EYNİ sətri kilidləyir
    (``retake_services.lock``), ona görə buradan sonrakı oxu yazıya qədər dəyişmir — əsas imtahan xanasındakı
    ``exam_score_stale.recheck_locked``-in 25 % güzgüsü."""
    list(
        RetakeApplication.objects.select_for_update(of=("self",))
        .filter(enrollment_id=enrollment.pk, kind=RetakeKind.RETAKE_25)
        .order_by("pk")
        .values_list("pk", flat=True)
    )
    return reads.states_for([enrollment.pk])[str(enrollment.pk)]


def _save_one(enrollment, state, cell, *, has_final, **ctx) -> int:
    score_raw, appeal_raw = _fresh(cell, state)
    if score_raw is None and appeal_raw is None:
        return 0
    # Köhnə səhifə yoxlaması KİLİD ALTINDA, təzə vəziyyətlə təkrarlanır: aradakı yazı üstələnmir — sətir rədd olunur
    # («səhifəni yeniləyin»); göndərilən bal artıq bazadadırsa sakit keçir.
    state = _locked_state(enrollment)
    score_raw, appeal_raw = _fresh(cell, state)
    if score_raw is None and appeal_raw is None:
        return 0
    _gate(state, has_final)
    written = 0
    if score_raw is not None and ctx["kind"] == ExamScoreEntryKind.APPEAL and appeal_raw is None:
        if not _same(_clean(score_raw, ctx["cap"]), state.score):
            appeal_raw = score_raw  # «Apellyasiya» rejimində bal xanası = təkrar imtahanın apellyasiyası
        score_raw = None
    if score_raw is not None:
        written += _write_score(enrollment, state, _clean(score_raw, ctx["cap"]), **ctx)
        if written:
            state = reads.states_for([enrollment.pk])[str(enrollment.pk)]
    if appeal_raw is not None:
        written += _write_appeal(
            state,
            _clean(appeal_raw, ctx["cap"]),
            appeal_teacher=cell.get("appeal_teacher"),
            appeal_teacher_name=cell.get("appeal_teacher_name"),
            appeal_note=cell.get("appeal_note"),
            **ctx,
        )
    return written


def _write_score(
    enrollment, state, value, *, by_user, request, sheet, policy, rules, kind, reason, note, evidence, **_
):
    if state.appeal is not None:
        if _same(value, state.score):
            return 0
        raise ValidationError(reads.appeal_lock_message())
    if _same(value, state.score):
        return 0
    correction = policy.correction_mode or kind == ExamScoreEntryKind.CORRECTION
    metadata = {"sheet_id": str(sheet.pk) if sheet is not None else ""}
    if state.score is None:  # ilk yazı (şans verilib, nəticə yoxdur)
        if state.auto and not correction:
            raise ValidationError(reads.auto_message())
        if correction:
            if not rules.can_rim_correct and not policy.correction_mode:
                raise ValidationError(_rim_only())
            require_justification(reason=reason, note=note, evidence=evidence, sheet=sheet, by_user=by_user)
            entry = ExamScoreEntryKind.CORRECTION
        else:
            if policy.every_write_needs_submission and not justification_waived(
                by_user, evidence=evidence, sheet=sheet
            ):
                require_submission(
                    reason=reason, note=note, evidence=evidence or (sheet.evidence if sheet is not None else None)
                )
            entry = ExamScoreEntryKind.INITIAL
    else:
        if policy.changes_blocked:
            raise change_blocked_error()
        if state.auto and not correction:
            raise ValidationError(reads.auto_message())
        if policy.correction_mode:
            require_justification(reason=reason, note=note, evidence=evidence, sheet=sheet, by_user=by_user)
            entry = ExamScoreEntryKind.CORRECTION
        else:
            entry = decide_after_window(
                rules=rules,
                enrollment_id=str(enrollment.pk),
                kind=kind if kind == ExamScoreEntryKind.CORRECTION else "",
                reason=reason,
                note=note,
                evidence=evidence,
                sheet=sheet,
                require_justification=require_justification,
                by_user=by_user,
            )
    retake_results.record_entry_result(
        actor=by_user,
        application=state.application,
        score=value,
        entry=entry,
        note=_note(note, reason),
        metadata=metadata,
        request=request,
    )
    return 1


def _rim_only() -> str:
    from .exam_score_assessment import rim_only_error

    return rim_only_error().messages[0]


def _note(note, reason) -> str:
    text = str(note or "").strip()
    return f"{reason}: {text}".strip(": ") if reason and text else text or str(reason or "")


def _write_appeal(
    state, value, *, by_user, organization, request, policy, rules, note, evidence,
    appeal_teachers=None, appeal_teacher=None, appeal_teacher_name=None, appeal_note=None, **_,
):  # fmt: skip
    if not state.completed:
        raise ValidationError(reads.no_result_message())
    if _same(value, state.appeal):
        return 0
    if not rules.can_appeal:  # bitmiş dövrdə də açıqdır (sahib 2026-12-24)
        raise PermissionDenied(reads.appeal_role_message())
    # 2026-12-13: apellyasiya modalı sətir-sətir səbəb (yazılı) + düzəlişi edən müəllim verir; yoxdursa ortaq
    # dialoq qeydindən istifadə olunur. Müəllim icazəli çoxluğa (açılış müəllimi + paylaşımlar) görə yoxlanılır.
    reason_note = str(appeal_note or "").strip() or note
    teacher_id, teacher_name = "", ""
    tid = str(appeal_teacher or "").strip()
    if tid:
        names = appeal_teachers or {}
        if tid not in names:
            raise ValidationError(reads.appeal_teacher_message())
        teacher_id, teacher_name = tid, names[tid]
    else:
        # Siyahıda olmayan müəllim — ad əl ilə yazılıb (id yoxdur; attribusiya yalnız ad ilə, audit-də görünür).
        teacher_name = reads.clean_teacher_name(appeal_teacher_name)
        if not teacher_name:
            raise ValidationError(reads.appeal_teacher_required_message())
    document = evidence
    if document is not None and hasattr(document, "seek"):
        document.seek(0)
    retake_results.record_appeal(
        actor=by_user,
        organization=organization,
        application_id=state.application.pk,
        score=value,
        note=_note(reason_note, ""),  # 2026-12-15 (sahib): müəllim adı məcburidir, səbəb istəyə bağlı
        document=document,
        request=request,
        appeal_teacher_id=teacher_id,
        appeal_teacher_name=teacher_name,
    )
    return 1


__all__ = ["cells_from_post", "midterm_refused_message", "save_cells"]
