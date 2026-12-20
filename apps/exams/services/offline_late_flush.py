"""Oflayn təhvil (``offline_flush``) — vaxt bitəndən sonra gələn cavabların qəbulu / rəddi (Sahib 2026-12-05).

Sahib: «imtahanda internet kəsilir, sarı «oflayn» bannerı çıxır, tələbə yazmağa davam edir; «Bitir»-ə basanda
və ya vaxt oflayn ikən bitəndə yazdıqları serverə çatmır — itir. Heç nə itməsin, tam həll olsun».

Brauzer vaxt 00:00 olanda, «Bitir» şəbəkə xətası verəndə və ya ``already_finished`` cavabı alıb hələ
göndərilməmiş cavab saxlayanda ADİ finish formasını ``offline_flush=1`` ilə (``offline_locked_at``,
``offline_reason`` — yalnız audit üçün) cavab gələnə qədər təkrar göndərir. Server (kilid altında):

* cəhd hələ açıqdırsa — adi yol, ``deadline + EXAM_SUBMIT_GRACE_SECONDS`` keçsə də, oflayn pəncərə
  (``deadline + EXAM_OFFLINE_SYNC_WINDOW_SECONDS``, defolt 5 dəq) daxilindədirsə yazılar saxlanır və
  cəhd «expired» bağlanır (grace-dən sonrakı qəbul ``AUDIT_LATE_OPEN`` audit sətri yazır);
* cəhd VAXTA GÖRƏ («expired») artıq bağlanıbsa (sweep / lazy bağlanma) və pəncərə daxilindədirsə, heç bir
  cavab hələ yoxlanmayıbsa, nəzarətçi dayandırmayıb/ləğv etməyibsə və yazan tab cəhdin son yazanıdırsa —
  cavablar tətbiq olunur, bal yenidən hesablanır, cavabdan asılı bitmə əlavələri (açar düzəlişləri,
  jurnal sinxronu) yenidən işləyir — ``offline_synced: true``;
* əks halda cavablar DƏYİŞMİR — göndərilən cavablar heyət üçün sübut kimi ``AuditLog``-a yazılır və
  tələbəyə səbəb deyilir (``offline_refused`` kodu).

Bu modul view-dan asılı deyil: uyğunluq qərarı, sübut yazısı, yenidən yekunlaşdırma və cavab mətnləri.
Kilid altındakı orkestrləşmə ``views/student/_offline_late_flush.py``-dadır.
"""

from __future__ import annotations

import json
import logging

from django.apps import apps as django_apps
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from apps.exams.domain.attempt_deadline import (
    lazy_expiry_cutoff,
    offline_sync_open,
    offline_sync_window,
    write_window_closed,
    write_window_end,
)
from core.audit import log_action
from core.constants import AuditAction

logger = logging.getLogger(__name__)

#: İmtina kodları (brauzer müqaviləsi — Agent B / take_exam JS).
REFUSED_WINDOW_PASSED = "window_passed"
REFUSED_SUBMITTED = "submitted"
REFUSED_REMOVED = "removed"
REFUSED_GRADED = "graded"
REFUSED_WRITER_MISMATCH = "writer_mismatch"
REFUSED_NOT_ELIGIBLE = "not_eligible"
REFUSAL_CODES = (
    REFUSED_WINDOW_PASSED,
    REFUSED_SUBMITTED,
    REFUSED_REMOVED,
    REFUSED_GRADED,
    REFUSED_WRITER_MISMATCH,
    REFUSED_NOT_ELIGIBLE,
)

#: Audit izi (``AuditLog.reason`` prefiksi) — heyət axtarışı üçün sabit adlar.
AUDIT_SYNCED = "exam_attempt_offline_late_sync"
AUDIT_REFUSED = "exam_attempt_offline_late_refused"
#: Hələ açıq cəhdə deadline + grace-dən SONRA qəbul olunan oflayn təhvil (təhlükəsizlik auditi 2026-12-12, EXAMS-02).
AUDIT_LATE_OPEN = "exam_attempt_offline_late_open"

#: Sübut ölçüsü: bir cavab mətni və bütün JSON üçün tavan (AuditLog sətri şişməsin).
EVIDENCE_TEXT_MAX = 20_000
EVIDENCE_TOTAL_MAX = 200_000
_META_FIELDS = ("offline_reason", "offline_locked_at", "autosave_writer", "autosave_seq", "autosave_revision")


def is_offline_flush(request, action) -> bool:
    """POST oflayn təhvildirmi — yalnız ``submit_action=finish`` + ``offline_flush=1``."""
    return action == "finish" and (request.POST.get("offline_flush") or "").strip() == "1"


#: Brauzer taymeri server deadline-ından bu qədər tez bitibsə (gecikmə / saat fərqi) cəhd adi qaydada bağlanır.
TIMER_FINISH_EARLY_TOLERANCE_SECONDS = 3


def timer_finish_before_deadline(request, action, attempt, *, now) -> bool:
    """Brauzer taymerinin «vaxt bitdi» təhvili server deadline-ından ƏVVƏL gəlibmi (sahib 2026-12-05).

    Nəzarətçi əlavə vaxt veribsə / pauza vaxtı qaytarılıbsa, amma brauzer bundan hələ xəbər tutmayıbsa
    (oflayn idi), onun 00:00 təhvili cəhdi vaxtından əvvəl «submitted» bağlayardı. Belə halda cavablar
    yazılır, cəhd açıq qalır, cavab ``finished:false`` + əlavə vaxt cəmi — brauzer səhifəni yeniləyir.
    Yalnız ``offline_reason=time_up``; tələbənin öz «Bitir»-i həmişə bağlayır.
    """
    if action != "finish" or (request.POST.get("offline_reason") or "").strip() != "time_up":
        return False
    deadline = getattr(attempt, "deadline_at", None)
    if deadline is None:
        return False
    return (deadline - now).total_seconds() > TIMER_FINISH_EARLY_TOLERANCE_SECONDS


def _is_annulled(attempt) -> bool:
    from apps.exams.services.final_center.result_annul import is_annulled

    return is_annulled(attempt)


def _has_teacher_grading(attempt) -> bool:
    if attempt.teacher_score is not None or attempt.graded_by_id or (attempt.teacher_feedback or "").strip():
        return True
    if attempt.exam.exam_type == "mixed":
        # Təhvildə yazılan avtomatik ballar müəllim yoxlaması deyil — gecikmiş oflayn cavabı rədd etməsin.
        return attempt.grade_events.exists()
    return attempt.answers.filter(teacher_score__isnull=False).exists()


def _has_appeal(attempt) -> bool:
    if not django_apps.is_installed("apps.appeals"):
        return False
    return django_apps.get_model("appeals", "Appeal").objects.filter(attempt_id=attempt.pk).exists()


def _entry_session_invalid(request, attempt) -> bool:
    """Açıq cəhdin zal giriş sessiyası qapısı bitmiş cəhdə də (başqa kompüterdən yan keçmə olmasın)."""
    from apps.exams.services.final_center import final_attempt_entry_session_valid

    return not final_attempt_entry_session_valid(request, attempt)


#: Nəticə səhifəsi açılıbsa (cavab açarı / verdikt görünə bilər) gecikmiş təhvil artıq qəbul olunmur (rəy 2026-12-05).
RESULT_SEEN_KEY = "exams:offline_flush:result_seen:{pk}"
#: Bir cəhdə yazılan imtina sübutu sətirlərinin tavanı (təkrar POST ilə AuditLog şişməsin).
MAX_REFUSAL_EVIDENCE_ROWS = 3


def _audit_rows(attempt, reason_prefix):
    AuditLog = django_apps.get_model("audit", "AuditLog")
    return AuditLog.objects.filter(object_id=str(attempt.pk), reason__startswith=reason_prefix)


def _already_synced(attempt) -> bool:
    """Bu cəhdə gecikmiş oflayn cavab artıq BİR dəfə tətbiq olunub — ikinci tətbiq yoxdur."""
    return _audit_rows(attempt, AUDIT_SYNCED).exists()


def mark_result_seen(attempt) -> None:
    """Vaxta görə bağlanmış cəhdin nəticə səhifəsi oflayn pəncərə daxilində açıldı — sonrakı təhvil rədd olunur."""
    if getattr(attempt, "status", "") != "expired" or not offline_sync_open(attempt, at_time=timezone.now()):
        return
    timeout = max(60, int(offline_sync_window().total_seconds()) + 60)
    try:
        cache.set(RESULT_SEEN_KEY.format(pk=attempt.pk), 1, timeout=timeout)
    except Exception:  # noqa: BLE001 — keş xətası nəticə səhifəsini sındırmamalıdır
        logger.warning("offline_late_flush: result-seen marker not stored for attempt=%s", attempt.pk)


def _result_seen(attempt) -> bool:
    try:
        return bool(cache.get(RESULT_SEEN_KEY.format(pk=attempt.pk)))
    except Exception:  # noqa: BLE001
        return False


def _exam_closed_for_writes(attempt) -> bool:
    """Açıq cəhdin giriş qapısı (arxiv / silinmiş / deaktiv imtahan) bitmiş cəhdin gecikmiş təhvilinə də aiddir."""
    exam = attempt.exam
    if exam.is_archived or getattr(exam, "is_deleted", False):
        return True
    return not exam.is_active and not getattr(attempt, "is_trial", False)


def refusal_code(request, attempt, *, now=None):
    """Bitmiş cəhdə oflayn cavab tətbiq oluna bilərmi → ``None`` (bəli) və ya imtina kodu.

    Yazan tabın yoxlanması (``writer_mismatch``) view qatındadır — OCC/writer keşi oradadır.
    """
    now = now or timezone.now()
    if attempt.status == "submitted":
        # Tələbə özü təhvil verib və ya nəzarət/heyət bitirib — sonradan gələn yazı nəticəni dəyişmir.
        return REFUSED_REMOVED if attempt.supervision_status == "removed" else REFUSED_SUBMITTED
    if attempt.status != "expired":
        return REFUSED_NOT_ELIGIBLE
    # «locked» — nəzarət kilidində ikən vaxtı bitmiş cəhd: kilid altında yazı qəbul olunmurdu, indi də yox.
    if attempt.supervision_status in ("removed", "locked") or _is_annulled(attempt):
        return REFUSED_REMOVED
    if not offline_sync_open(attempt, at_time=now):
        return REFUSED_WINDOW_PASSED
    # Rəy 2026-12-05: tətbiq yalnız bir dəfə; nəticə səhifəsi görüləndən sonra yox (açarı görüb yenidən yazmaq olmasın).
    if _already_synced(attempt) or _result_seen(attempt):
        return REFUSED_SUBMITTED
    if _exam_closed_for_writes(attempt):
        return REFUSED_NOT_ELIGIBLE
    if _has_teacher_grading(attempt):
        return REFUSED_GRADED
    if _has_appeal(attempt) or _entry_session_invalid(request, attempt):
        return REFUSED_NOT_ELIGIBLE
    return None


def refusal_message(code) -> str:
    """Tələbəyə göstərilən (tərcümə olunan) imtina mətni."""
    if code == REFUSED_WINDOW_PASSED:
        return pgettext(
            "exams.offline_flush",
            "İmtahan vaxtı bitəndən çox sonra göndərildiyi üçün bu cavablar nəticəyə əlavə edilmədi. "
            "Cavablarınız imtahan mərkəzi üçün saxlanıldı — nəzarətçiyə müraciət edin.",
        )
    if code == REFUSED_SUBMITTED:
        return pgettext(
            "exams.offline_flush",
            "İmtahan artıq təhvil verilib — sonradan göndərilən cavablar nəticəyə əlavə edilmədi.",
        )
    if code == REFUSED_REMOVED:
        return pgettext(
            "exams.offline_flush",
            "Bu imtahan nəzarətçi tərəfindən dayandırılıb və ya nəticəsi ləğv edilib — cavablar qəbul edilmədi.",
        )
    if code == REFUSED_GRADED:
        return pgettext(
            "exams.offline_flush",
            "Cavablarınız artıq yoxlanılıb — sonradan göndərilən cavablar qəbul edilmədi. "
            "Nəzarətçiyə müraciət edin.",
        )
    if code == REFUSED_WRITER_MISMATCH:
        return pgettext(
            "exams.offline_flush",
            "Bu cavablar imtahanın son yazıldığı səhifədən gəlmədiyi üçün qəbul edilmədi. "
            "Cavablarınız imtahan mərkəzi üçün saxlanıldı — nəzarətçiyə müraciət edin.",
        )
    return pgettext(
        "exams.offline_flush",
        "Sonradan göndərilən cavablar qəbul edilmədi. Cavablarınız imtahan mərkəzi üçün saxlanıldı — "
        "nəzarətçiyə müraciət edin.",
    )


def synced_message() -> str:
    return pgettext("exams.offline_flush", "Əlaqə bərpa olundu — cavablarınız qəbul edildi.")


def _question_id(key, prefix):
    raw = key[len(prefix) :]
    return raw if raw.isdigit() else None


def posted_answers_evidence(request) -> dict:
    """POST-dakı cavabların ölçüsü məhdud surəti: ``{"answers": {qid: [...] | "mətn"}, "files": …, …}``."""
    answers, files, paint = {}, {}, []
    for key in request.POST:
        qid = _question_id(key, "q_") if key.startswith("q_") and not key.startswith("q_present_") else None
        if qid is not None:
            values = [str(value)[:EVIDENCE_TEXT_MAX] for value in request.POST.getlist(key)]
            answers[qid] = values[0] if len(values) == 1 else values
        elif key.startswith("paint_data_") and (request.POST.get(key) or "").strip():
            paint.append(_question_id(key, "paint_data_"))  # rəsmin özü (base64) sübuta yazılmır — yalnız varlığı
    for key in request.FILES:
        qid = _question_id(key.removesuffix("[]"), "file_") if key.startswith("file_") else None
        if qid is not None:
            files[qid] = [str(getattr(f, "name", ""))[:200] for f in request.FILES.getlist(key)]
    evidence = {
        "answers": answers,
        "files": files,
        "paint_question_ids": [qid for qid in paint if qid],
        "meta": {field: (request.POST.get(field) or "")[:64] for field in _META_FIELDS},
    }
    size = len(json.dumps(evidence, ensure_ascii=False))
    if size > EVIDENCE_TOTAL_MAX:
        # Tavan: əvvəl ən uzun mətnlər qısaldılır; nəticə yenə də böyükdürsə yalnız sual id-ləri qalır.
        for qid, value in sorted(answers.items(), key=lambda item: -len(json.dumps(item[1], ensure_ascii=False))):
            if isinstance(value, str) and len(value) > 2_000:
                answers[qid] = value[:2_000] + "…"
            size = len(json.dumps(evidence, ensure_ascii=False))
            if size <= EVIDENCE_TOTAL_MAX:
                break
        if size > EVIDENCE_TOTAL_MAX:
            evidence["answers"] = {qid: "…" for qid in answers}
        evidence["truncated"] = True
    return evidence


def _safe_audit(**kwargs):
    """Audit xətası (savepoint daxilində) imtahan tranzaksiyasını zəhərləməsin."""
    try:
        with transaction.atomic():
            log_action(**kwargs)
    except Exception:  # noqa: BLE001 — audit imtahanı dayandırmır
        logger.exception("offline_late_flush: audit yazılmadı attempt=%s", getattr(kwargs.get("obj"), "pk", None))


def _window_context(attempt, now):
    end = write_window_end(attempt)
    return {
        "status": attempt.status,
        "supervision_status": attempt.supervision_status,
        "window_end": end.isoformat() if end else None,
        "late_seconds": int((now - end).total_seconds()) if end else None,
    }


def record_refusal(request, attempt, code) -> None:
    """Rədd edilən oflayn təhvil — göndərilən cavablar heyət üçün sübut kimi ``AuditLog``-a (cəhd başına tavanla)."""
    now = timezone.now()
    try:
        if _audit_rows(attempt, AUDIT_REFUSED).count() >= MAX_REFUSAL_EVIDENCE_ROWS:
            logger.warning("offline_late_flush: refused attempt=%s code=%s (evidence cap)", attempt.pk, code)
            return
    except Exception:  # noqa: BLE001 — sübut sayı alınmasa da yazmağa çalışırıq
        pass
    _safe_audit(
        action=AuditAction.DENY,
        user=getattr(request, "user", None) if getattr(request.user, "is_authenticated", False) else None,
        organization=getattr(attempt.exam, "organization", None),
        obj=attempt,
        new_values={"code": code, **_window_context(attempt, now), "evidence": posted_answers_evidence(request)},
        reason=f"{AUDIT_REFUSED}[{code}]",
        request=request,
        resource_type="exams.ExamAttempt",
        resource_id=str(attempt.pk),
        resource_repr=str(getattr(attempt.exam, "title", ""))[:200],
    )
    logger.warning("offline_late_flush: refused attempt=%s code=%s", attempt.pk, code)


def record_late_open_flush(request, attempt) -> None:
    """Açıq cəhd oflayn bayrağı ilə grace-dən sonra yazı qəbul edir — iz qalsın (EXAMS-02, 2026-12-12).

    Grace daxilindəki adi təhvil sayılmır (orada bayraq olmadan da yazı keçərdi)."""
    now = timezone.now()
    if not write_window_closed(attempt, at_time=lazy_expiry_cutoff(now)):
        return
    _safe_audit(
        action=AuditAction.UPDATE,
        user=getattr(request, "user", None) if getattr(request.user, "is_authenticated", False) else None,
        organization=getattr(attempt.exam, "organization", None),
        obj=attempt,
        new_values={
            **_window_context(attempt, now),
            "meta": {field: (request.POST.get(field) or "")[:64] for field in _META_FIELDS},
        },
        reason=AUDIT_LATE_OPEN,
        request=request,
        resource_type="exams.ExamAttempt",
        resource_id=str(attempt.pk),
        resource_repr=str(getattr(attempt.exam, "title", ""))[:200],
    )
    logger.info("offline_late_flush: late open flush attempt=%s", attempt.pk)


def refinalize_after_late_sync(request, attempt, *, before: dict) -> None:
    """Vaxta görə bağlanmış cəhdə oflayn cavablar yazılandan sonra cavabdan asılı bitmə əlavələri.

    ``mark_finished`` ilk bitmədə bunları edir; status dəyişmədiyi üçün burada əl ilə təkrarlanır:

    * ``score_adjustments.finish_corrections`` — aktiv açar düzəlişləri; təkrar çağırış təhlükəsizdir
      (kredit cəhd başına bir dəfə yaranır, bax ``appeals.services.key_correction_completion``);
    * ``schedule_journal_sync`` — ``on_commit``-də; ``FinalGrade``/Midterm xanası ``get_or_create`` + yeni
      balla yenilənir (audit yalnız bal dəyişəndə), yazılı imtahanda hələ yoxlanmadığı üçün gözləmədə qalır.

    Müəllim bildirişi / ``record_attempt_submitted`` metrikası təkrarlanmır (cəhd artıq bitmiş sayılıb).
    """
    from apps.exams import score_adjustments
    from apps.exams.services.journal_sync import schedule_journal_sync
    from apps.exams.services.mixed_grading import finalize_mixed_attempt

    finalize_mixed_attempt(attempt)
    score_adjustments.finish_corrections(attempt)
    schedule_journal_sync(attempt)
    now = timezone.now()
    _safe_audit(
        action=AuditAction.UPDATE,
        user=getattr(request, "user", None) if getattr(request.user, "is_authenticated", False) else None,
        organization=getattr(attempt.exam, "organization", None),
        obj=attempt,
        old_values=before,
        new_values={
            "correct_count": attempt.correct_count,
            "wrong_count": attempt.wrong_count,
            "autosave_revision": attempt.autosave_revision,
            **_window_context(attempt, now),
            "meta": {field: (request.POST.get(field) or "")[:64] for field in _META_FIELDS},
        },
        reason=AUDIT_SYNCED,
        request=request,
        resource_type="exams.ExamAttempt",
        resource_id=str(attempt.pk),
        resource_repr=str(getattr(attempt.exam, "title", ""))[:200],
    )
    logger.info("offline_late_flush: synced attempt=%s", attempt.pk)


__all__ = [
    "AUDIT_LATE_OPEN",
    "AUDIT_REFUSED",
    "AUDIT_SYNCED",
    "REFUSAL_CODES",
    "REFUSED_GRADED",
    "REFUSED_NOT_ELIGIBLE",
    "REFUSED_REMOVED",
    "REFUSED_SUBMITTED",
    "REFUSED_WINDOW_PASSED",
    "REFUSED_WRITER_MISMATCH",
    "is_offline_flush",
    "mark_result_seen",
    "posted_answers_evidence",
    "record_refusal",
    "record_late_open_flush",
    "refinalize_after_late_sync",
    "refusal_code",
    "refusal_message",
    "synced_message",
    "timer_finish_before_deadline",
]
