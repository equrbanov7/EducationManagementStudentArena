"""«Fəndən azad» tələbənin YEKUN balı — YAZI qatı (sahib 2026-12-08). Oxu və saxlama izahı: :mod:`exempt_final`.

Qaydalar (hamısı server tərəfində):

* **Kim** — «İmtahan balının daxil edilməsi» ilə EYNİ qapı (``final_score.entry`` + struktur əhatəsi; view yoxlayır);
  bal yalnız bu açılışda qüvvədə olan REAL azadlığı olan qeydiyyata yazılır (:func:`exempt_final.eligible_enrollment_ids`)
  — jurnaldakı (``enrolled``) və ya tanınma ilə azad edilmiş tələbəyə bu yoldan bal düşmür.
* **Bal** — tam ədəd 0..100; boş xana toxunulmur (silmə yoxdur), eyni bal təkrar yazılmır (idempotent).
* **Sənəd** — opsional (sahib: apellyasiya sənədi kimi); PDF / şəkil, 10 MB (``ExamScoreEntry.evidence`` validatoru).
* **Dəyişiklik** — ilk yazı ``initial``; sonra daxil edənin öz 15 dəqiqəsi (``window_edit``), ondan sonra İmtahan
  Mərkəzinin rəhbəri / işçisi, RİM rəhbəri, superadmin (``correction``; sənəd yenə opsional). Bitmiş dövrdə yazılmış
  balı yalnız RİM rəhbəri / superadmin dəyişir (``exam_score_period_lock`` qaydası).
* **İz** — hər yazı append-only ``ExamScoreEntry`` (``assessment="exempt"``) + ``core.audit`` + jurnalın
  «Dəyişiklik tarixçəsi» (``registrar.grade.final``), bir tranzaksiyada; sətir başına savepoint (bir sətrin xətası
  digərlərini dayandırmır).
"""

from __future__ import annotations

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from core.audit import log_action

from . import exam_score_assessment as rules_module
from . import exam_score_period_lock as period_lock
from . import exam_score_stale, exempt_final, grade_audit
from .corrections import correction_author_name
from .exam_score_entry import _clean_score, entry_log
from .models import Enrollment, ExamScoreEntry, ExamScoreEntryKind

_CTX = "registrar.exempt_final"

#: POST açarları: ``exempt__<enrollment_id>`` (bal) və ``exempt_doc__<enrollment_id>`` (opsional sənəd).
SCORE_PREFIX = "exempt__"
DOC_PREFIX = "exempt_doc__"
ACTION = "save_exempt"


def not_exempt_message() -> str:
    return pgettext(_CTX, "Bu tələbə bu fəndən azad edilməyib — yekun bal bu bölmədən yazılmır.")


def collect_rows(post, files) -> list:
    """Formadan sətirlər: ``{"enrollment_id", "score", "evidence"}`` (boş bal da gəlir — yazıda atılır)."""
    rows = []
    for key, raw in post.items():
        if not key.startswith(SCORE_PREFIX):
            continue
        enrollment_id = key[len(SCORE_PREFIX) :]
        rows.append(
            {
                "enrollment_id": enrollment_id,
                "score": raw,
                "evidence": files.get(f"{DOC_PREFIX}{enrollment_id}") if files is not None else None,
                "orig": exam_score_stale.orig_from_post(post, key),  # köhnə səhifə qoruyucusu (QA 2026-12-26)
            }
        )
    return rows


def _decide_kind(*, old_score, enrollment_id, rules, policy, can_unlock):
    """Yazılacaq sətrin növü (ilk yazı / 15 dəqiqə / düzəliş); qadağandırsa ``ValidationError``."""
    if old_score is None:
        return ExamScoreEntryKind.INITIAL
    if policy.locked and not can_unlock:
        raise period_lock.change_blocked_error()
    if rules.window_open(enrollment_id):
        return ExamScoreEntryKind.WINDOW_EDIT
    if rules.can_appeal or can_unlock:
        return ExamScoreEntryKind.CORRECTION
    raise rules_module.window_closed_error(rules.window)


def _write_one(*, offering, row, by_user, request, rules, policy, can_unlock, eligible):
    """Bir sətir: ``ExamScoreEntry`` (yaradılıbsa) və ya ``None`` (boş / eyni bal)."""
    score = _clean_score(row.get("score"), exempt_final.SCORE_MAX)
    if score is None:
        return None
    enrollment = (
        Enrollment.objects.select_for_update(of=("self",))
        .select_related("student", "offering", "organization")
        .filter(organization_id=offering.organization_id, offering=offering, pk=row["enrollment_id"])
        .first()
    )
    if enrollment is None or enrollment.pk not in eligible or enrollment.status != Enrollment.Status.DROPPED:
        raise ValidationError(not_exempt_message())
    latest = exempt_final.latest_entries([enrollment.pk]).get(enrollment.pk)
    old_score = latest.new_score if latest is not None else None
    if old_score is not None and old_score == score:
        return None
    if exam_score_stale.decide(orig=row.get("orig"), submitted=row.get("score"), current=old_score) == "skip":
        return None  # toxunulmayıb — başqasının sonradan yazdığı bal köhnə səhifə ilə geri qaytarılmır
    kind = _decide_kind(
        old_score=old_score, enrollment_id=enrollment.pk, rules=rules, policy=policy, can_unlock=can_unlock
    )
    entry = ExamScoreEntry(
        organization=enrollment.organization,
        enrollment=enrollment,
        kind=kind,
        assessment=exempt_final.EXEMPT,
        old_score=old_score,
        new_score=score,
        evidence=row.get("evidence") or "",
        entered_by=by_user,
        entered_by_name=correction_author_name(by_user, request),
    )
    entry.full_clean(exclude=["entered_by", "sheet"], validate_constraints=False)
    entry.save()
    log_action(
        **entry_log(
            entry,
            by_user=by_user,
            organization=enrollment.organization,
            policy=policy,
            request=request,
            cleaned_questions=None,
        )
    )
    grade_audit.log_grade_changes(
        offering=offering,
        by_user=by_user,
        kind="final",
        changes=[
            {
                "student": grade_audit.student_label(enrollment),
                "item": exempt_final.status_label(),
                "old": grade_audit.score_repr(old_score),
                "new": grade_audit.score_repr(score),
            }
        ],
        fail_closed=True,
        request=request,
    )
    return entry


def save_exempt_scores(*, offering, rows, by_user, request=None) -> dict:
    """Azad yekunlarını yaz → ``{"written", "skipped", "failed", "errors": [(ad, mesaj)], "failed_by_enrollment"}``.

    Qapı (``final_score.entry`` + əhatə) çağıranda yoxlanır; ləğv olunmuş jurnala yazı yoxdur."""
    rules_module.assert_offering_active(offering)
    policy = period_lock.write_policy(user=by_user, offering=offering, correction_mode=False)
    can_unlock = period_lock.can_unlock_past_period(by_user, offering.organization) if policy.locked else False
    rules = rules_module.ChangeRules.build(
        user=by_user,
        organization=offering.organization,
        enrollment_ids=[row.get("enrollment_id") for row in rows],
        assessment=exempt_final.EXEMPT,
    )
    eligible = exempt_final.eligible_enrollment_ids(offering)
    names = {row["enrollment_id"]: row["name"] for row in exempt_final.offering_rows(offering)}
    result = {"written": 0, "skipped": 0, "failed": 0, "errors": [], "failed_by_enrollment": {}}
    for row in rows:
        key = str(row.get("enrollment_id") or "")
        try:
            with transaction.atomic():
                entry = _write_one(
                    offering=offering,
                    row=row,
                    by_user=by_user,
                    request=request,
                    rules=rules,
                    policy=policy,
                    can_unlock=can_unlock,
                    eligible=eligible,
                )
        except (ValidationError, ValueError) as exc:
            message = " ".join(exc.messages) if isinstance(exc, ValidationError) else str(exc)
            result["failed"] += 1
            result["errors"].append((names.get(key, key), message))
            result["failed_by_enrollment"][key] = message
            continue
        result["written" if entry is not None else "skipped"] += 1
    return result


__all__ = ["ACTION", "DOC_PREFIX", "SCORE_PREFIX", "collect_rows", "not_exempt_message", "save_exempt_scores"]
