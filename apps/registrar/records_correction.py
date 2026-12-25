"""«Akademik qeydlər» → tələbə səhifəsi → «Düzəlt» (sahib 2026-12-25).

Köçürülmüş (və ya sonradan yazılmış) imtahan balında səhv varsa RİM rəhbəri onu tələbənin öz səhifəsindən düzəldir.
Yeni bal yazma axını YOXDUR: bal mövcud auditli yolla (``exam_score_entry.save_roster_scores`` — imtahan xanası,
``exam_score_retake_write.save_cells`` — 25 % xanası) yazılır. Bu modulun əlavə qaydaları:

* açar (``exam.records_correction_enabled``) sönülüdürsə əməl heç kimə açıq deyil;
* səbəb HƏR KƏSƏ məcburidir — superadmin istisnası (``superadmin_waiver``) burada işləmir;
* bal yazılandan sonra qeydiyyatın BÜTÜN köhnə-sistem faktları «dəqiqləşdirildi» qərarı alır, ona görə «İmtahan
  Mərkəzi ilə dəqiqləşdirilsin» yazısı itir (``legacy_grade_read``); bal eyni qalıbsa yalnız yazı götürülür;
* hamısı BİR tranzaksiyadadır — biri alınmasa heç nə yazılmır.
"""

from __future__ import annotations

from dataclasses import dataclass

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction
from core.runtime_settings_records_correction import records_correction_enabled

from . import (
    exam_score_entry,
    exam_score_retake,
    exam_score_retake_write,
    final_results,
    finals,
    grade_audit,
    gradebook,
)
from . import legacy_grade_review_actions as reviews
from . import records_correction_entry_score, records_correction_notify
from .exam_score_concession_input import DOCUMENT_ACCEPT, clean_document  # noqa: F401 — dialoqun fayl seçicisi
from .exam_score_period_lock import can_unlock_past_period, write_policy
from .exam_score_questions import assert_total_within_hundred
from .exam_score_stale import same, stale_message
from .models import (
    CorrectionReason,
    Enrollment,
    ExamAssessment,
    ExamScoreEntry,
    ExamScoreEntryKind,
    FinalGrade,
    LegacyGradeFact,
    LegacyGradeReviewDecision,
    RecordsCorrectionEntry,
    ResitRecord,
)

_CTX = "registrar.records_correction"

CELL_EXAM = "exam"
CELL_RETAKE = "retake"
CELL_ENTRY = "entry"
MIN_REASON_LENGTH = 5
MAX_REASON_LENGTH = 500


@dataclass(frozen=True)
class Outcome:
    """``changed`` — bal dəyişib; ``cleared`` — neçə köhnə fakt dəqiqləşdirilmiş sayıldı."""

    old: str
    new: str
    changed: bool
    cleared: int


def cell_label(cell) -> str:
    if cell == CELL_RETAKE:
        return pgettext(_CTX, "25% təkrar imtahan balı")
    if cell == CELL_ENTRY:
        return pgettext(_CTX, "Giriş balı")
    return pgettext(_CTX, "İmtahan balı")


def can_correct(user, organization) -> bool:
    """Açar yanılı VƏ aktor RİM rəhbəri / superadmindir (bitmiş dövrün balını dəyişən eyni dairə)."""
    return records_correction_enabled() and can_unlock_past_period(user, organization)


def clean_reason(reason) -> str:
    text = " ".join(str(reason or "").split())
    if len(text) < MIN_REASON_LENGTH:
        raise ValidationError(
            pgettext(_CTX, "Səbəbi yazın — ən azı %(n)s simvol. Səbəbsiz bal dəyişmir.") % {"n": MIN_REASON_LENGTH}
        )
    return text[:MAX_REASON_LENGTH]


def _text(value) -> str:
    return "—" if value is None else format(value.normalize(), "f")


def _current(enrollment, cell):
    if cell == CELL_ENTRY:
        return records_correction_entry_score.current(enrollment)
    if cell == CELL_RETAKE:
        from .exam_score_ledger import retake_for

        split = retake_for([enrollment.pk]).get(str(enrollment.pk))
        return split.score if split is not None and split.taken else None
    return FinalGrade.objects.filter(enrollment=enrollment).values_list("exam_score", flat=True).first()


def _facts_with_codes(enrollment) -> list:
    """Faktlar + dəqiqləşdirmə kateqoriyaları — bal yazılmazdan ƏVVƏL (sonra şərt pozulur)."""
    organization = enrollment.organization
    facts = LegacyGradeFact.objects.filter(organization=organization, enrollment=enrollment)
    return [
        (
            fact,
            reviews.encode_category_codes(
                reviews.matched_category_codes(organization=organization, fact_id=fact.pk),
            ),
        )
        for fact in facts
    ]


def _write_exam(enrollment, *, score, orig, reason, actor, request, document=None) -> dict:
    return exam_score_entry.save_roster_scores(
        offering=enrollment.offering,
        rows=[
            {
                "enrollment_id": str(enrollment.pk),
                "score": score,
                "orig": orig,
                "reason": CorrectionReason.TECHNICAL,
                "note": reason,
                "evidence": document,
                "question_scores": None,
                "kind": ExamScoreEntryKind.CORRECTION,
            }
        ],
        by_user=actor,
        request=request,
        correction_mode=True,
    )


def _write_imported_retake(enrollment, *, score, reason, actor, request) -> dict:
    """Köhnə sistemdən köçürülmüş 25 % balı — arxasında müraciət yoxdur, ona görə bal ekranının yolu onu tanımır.

    Bal ``ResitRecord``-da yerində düzəlir; audit sətri yazılmasa heç nə yazılmır (R08)."""
    cap = finals.exam_score_max(gradebook.ensure_assessment_scheme(offering=enrollment.offering))
    resit = ResitRecord.objects.select_for_update().get(enrollment=enrollment)
    if same(score, resit.resit_score):
        return {"written": 0, "errors": []}
    value = exam_score_retake_write._clean(score, cap)
    old, resit.resit_score, resit.decided_by = resit.resit_score, value, actor
    resit.save(update_fields=["resit_score", "decided_by", "updated_at"])
    grade_audit.log_grade_changes(
        offering=enrollment.offering,
        by_user=actor,
        kind="resit",
        changes=[
            {
                "student": grade_audit.student_label(enrollment),
                "item": f"25% təkrar imtahan (düzəliş: {reason})",
                "old": grade_audit.score_repr(old),
                "new": grade_audit.score_repr(value),
            }
        ],
        request=request,
        fail_closed=True,
    )
    final_results.invalidate(
        enrollment.organization_id, enrollment.offering.period_id, offering_ids=[enrollment.offering_id]
    )
    return {"written": 1, "errors": []}


def _write_retake(enrollment, *, score, orig, reason, actor, request, document=None) -> dict:
    state = exam_score_retake.states_for([enrollment.pk]).get(str(enrollment.pk))
    if state is None or state.application is None:
        return _write_imported_retake(enrollment, score=score, reason=reason, actor=actor, request=request)
    offering, field = enrollment.offering, f"retake__{enrollment.pk}"
    return exam_score_retake_write.save_cells(
        offering=offering,
        post={field: score, f"orig__{field}": orig},
        by_user=actor,
        request=request,
        policy=write_policy(user=actor, offering=offering, correction_mode=True),
        assessment=ExamAssessment.FINAL,
        kind=ExamScoreEntryKind.CORRECTION,
        reason=CorrectionReason.TECHNICAL,
        note=reason,
        evidence=document,
    )


def _write_entry(enrollment, *, score, orig, reason, actor, request, document=None) -> dict:
    result = records_correction_entry_score.write(enrollment, score=score, reason=reason, actor=actor, request=request)
    if result["written"]:
        final_results.invalidate(
            enrollment.organization_id, enrollment.offering.period_id, offering_ids=[enrollment.offering_id]
        )
    return result


def _assert_within_hundred(enrollment) -> None:
    """Giriş + çıxış (imtahan və ya 25 %) 100-ü keçə bilməz (sahib 2026-12-25)."""
    entry = _current(enrollment, CELL_ENTRY)
    for cell in (CELL_EXAM, CELL_RETAKE):
        assert_total_within_hundred(entry, _current(enrollment, cell))


_WRITERS = {CELL_EXAM: _write_exam, CELL_RETAKE: _write_retake, CELL_ENTRY: _write_entry}


def _keep_trace(enrollment, cell, *, old, new, changed, reason, document, actor) -> None:
    """Düzəlişin izi + istəyə bağlı sənəd. İmtahan xanasında fayl bal sətrindədir — ikinci nüsxə yaradılmır."""
    row = RecordsCorrectionEntry(
        organization_id=enrollment.organization_id,
        enrollment=enrollment,
        cell=cell,
        old_score=old,
        new_score=new,
        reason=reason,
        corrected_by=actor,
    )
    if document is not None:
        entry = None
        if changed and cell == CELL_EXAM:
            entry = ExamScoreEntry.objects.filter(enrollment=enrollment).exclude(evidence="").latest("created_at")
        row.document = entry.evidence.name if entry is not None else document
    row.save()


@transaction.atomic
def correct(
    *, organization, enrollment_id, cell, score, orig, reason, actor, request=None, staff_link="", document=None
) -> Outcome:
    if not records_correction_enabled():
        raise PermissionDenied(pgettext(_CTX, "Balın düzəldilməsi «Sistem tənzimləmələri»ndə söndürülüb."))
    if not can_unlock_past_period(actor, organization):
        raise PermissionDenied(pgettext(_CTX, "Balı yalnız RİM rəhbəri düzəldə bilər."))
    if cell not in _WRITERS:
        raise ValidationError(pgettext(_CTX, "Naməlum bal xanası."))
    reason = clean_reason(reason)
    document = clean_document(document) if document else None
    enrollment = (
        Enrollment.objects.filter(organization=organization, pk=enrollment_id)
        .select_related("organization", "student", "offering__subject", "offering__period", "offering__organization")
        .first()
    )
    if enrollment is None:
        raise ValidationError(pgettext(_CTX, "Qeyd tapılmadı."))
    exam_score_entry.assert_offering_in_actor_scope(actor, organization, enrollment.offering)

    score, orig = str(score or "").strip(), str(orig or "").strip()
    if not score:
        raise ValidationError(pgettext(_CTX, "Yeni balı yazın."))
    old = _current(enrollment, cell)
    if cell == CELL_RETAKE and old is None:
        raise ValidationError(pgettext(_CTX, "Bu fəndən 25% təkrar imtahan balı yoxdur."))
    if not same(old, orig):
        raise ValidationError(stale_message())
    # «Dəqiqləşdirilsin» yazısı İMTAHAN balına aiddir — giriş balının düzəlişi onu götürmür.
    facts = _facts_with_codes(enrollment) if cell != CELL_ENTRY else []

    result = _WRITERS[cell](
        enrollment, score=score, orig=orig, reason=reason, actor=actor, request=request, document=document
    )
    if result["errors"]:
        raise ValidationError(result["errors"][0][1])
    changed = bool(result["written"])
    if changed:
        _assert_within_hundred(enrollment)
    new = _current(enrollment, cell)
    if not changed and not facts:
        raise ValidationError(pgettext(_CTX, "Yeni bal indiki balla eynidir — heç nə dəyişmədi."))

    old_text, new_text = _text(old), _text(new)
    _keep_trace(
        enrollment, cell, old=old_text, new=new_text, changed=changed, reason=reason, document=document, actor=actor
    )
    _clear_warning(
        enrollment, facts, changed=changed, note=f"{old_text} → {new_text} · {reason}", actor=actor, request=request
    )
    if changed:
        records_correction_notify.notify(
            enrollment=enrollment,
            cell_label=cell_label(cell),
            old=old_text,
            new=new_text,
            reason=reason,
            actor=actor,
            staff_link=staff_link,
        )
    return Outcome(old=old_text, new=new_text, changed=changed, cleared=len(facts))


def _clear_warning(enrollment, facts, *, changed, note, actor, request) -> None:
    """Hər köhnə fakta «dəqiqləşdirildi» qərarı — «İmtahan Mərkəzi ilə dəqiqləşdirilsin» yazısı bununla itir."""
    if not facts:
        return
    reason_code = reviews.REASON_CORRECTED if changed else reviews.REASON_CLARIFIED
    for fact, codes in facts:
        reviews._write_review(
            organization=enrollment.organization,
            fact=fact,
            decision=LegacyGradeReviewDecision.VERIFIED,
            reason_code=reason_code,
            note=note[: reviews.MAX_NOTE_LENGTH],
            actor=actor,
            category_codes=codes,
        )
    log_action(
        action=AuditAction.UPDATE,
        user=actor,
        organization=enrollment.organization,
        obj=enrollment,
        reason=f"academic record clarified: {note}"[:500],
        request=request,
        resource_type="registrar.academic_record",
        resource_id=str(enrollment.pk),
        changes=[{"field": "legacy_warning", "old": "on", "new": "off"}],
    )


__all__ = [
    "CELL_EXAM",
    "CELL_RETAKE",
    "MAX_REASON_LENGTH",
    "MIN_REASON_LENGTH",
    "Outcome",
    "can_correct",
    "cell_label",
    "clean_reason",
    "correct",
]
