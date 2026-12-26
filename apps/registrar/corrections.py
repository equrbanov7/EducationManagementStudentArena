"""Jurnal düzəlişi servisi — üzrlü qayıb / bal korreksiyası (rəsmi, sənədli).

Axın: superadmin / "journal.correct" icazəli admin müəllimi seçir → onun
jurnalına düzəliş rejimində baxır → xanaya klik → modal: sahə (davamiyyət|bal),
yeni dəyər, səbəb, qeyd və PDF sənəd (üçü də MƏCBURİ) → təsdiq. Düzəldənin adı
avtomatik profildən götürülür və dəyişdirilə bilməz.

Texniki: 2 saatlıq redaktə pəncərəsi və PG trigger-i (``trg_journal_mark_guard``)
``journal_unlock`` ilə rəsmi yoldan keçilir; ``Enrollment.absence_hours`` yenidən
hesablanır (EXCUSED limitə SAYILMIR); dəyişiklik həm :class:`JournalCorrection`
qeydinə, həm ``grade_audit``-ə, həm də ``core.audit``-ə yazılır; tələbəyə
bildiriş gedir. Bütün oxu/annotasiya köməkçiləri də buradadır.
"""

from __future__ import annotations

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from core import superadmin_waiver
from core.audit import log_action
from core.constants import AuditAction
from core.permissions import request_has_permission
from core.rls import journal_unlock

from . import grade_audit
from .gradebook import LESSON_SCORE_MAX, lesson_allows_score, recompute_absence_hours
from .models import (
    AttendanceStatus,
    CorrectionField,
    CorrectionReason,
    JournalCorrection,
    LessonCorrection,
    LessonKind,
    LessonMark,
)

CORRECT_PERMISSION = "journal.correct"

_ATT_LABELS = {
    AttendanceStatus.PRESENT: "iə",
    AttendanceStatus.ABSENT: "qb",
    AttendanceStatus.EXCUSED: "üq",
}

#: Oxu/göstərmə üçün: saxlanan audit kodları jurnal şəbəkəsindəki yazılışla göstərilir (QA-1 F7).
_ATT_DISPLAY = {"iə": "i/e", "qb": "q/b"}


def _att_display(status):
    label = _ATT_LABELS.get(status, status)
    return _ATT_DISPLAY.get(label, label)


def can_correct_journal(request) -> bool:
    """Düzəliş icazəsi: superadmin/superuser və ya ``journal.correct`` icazəsi.

    Wildcard (``*``) daşıyan admin-səviyyə rollar (rektor/owner/menecer)
    avtomatik əhatə olunur; gələcəkdə istənilən rola ``journal.correct``
    əlavə etməklə genişlənir (istifadəçi tələbi: hələlik yalnız admin səviyyə)."""
    user = getattr(request, "user", None)
    if user is None or not user.is_authenticated:
        return False
    if getattr(user, "is_superuser", False) or getattr(user, "is_superadmin", False):
        return True
    return request_has_permission(request, CORRECT_PERMISSION)


def _clean_int_score(raw) -> int:
    """Bal TAM ədəddir (float qadağandır) — 0..LESSON_SCORE_MAX aralığında."""
    try:
        value = int(str(raw).strip())
    except (TypeError, ValueError):
        raise ValidationError(pgettext("registrar.correction", "Score must be a whole number."))
    if not 0 <= value <= int(LESSON_SCORE_MAX):
        raise ValidationError(
            pgettext("registrar.correction", "Score must be between 0 and %(max)s.") % {"max": int(LESSON_SCORE_MAX)}
        )
    return value


@transaction.atomic
def correction_author_name(by_user, request=None) -> str:
    """Düzəlişdə göstəriləcək «düzəldən» adı.

    View-as (impersonation) altında ``request.user`` HƏDƏFLƏ əvəzlənir, yəni
    ``by_user`` təqlid edilən şəxsdir. Sənəd modulunun bütün zəmanəti
    «düzəldənin adı avtomatik profildən götürülür və dəyişdirilə bilməz»
    prinsipinə söykənir — impersonasiya altında bu, əksinə işləyir və rəsmi
    düzəliş başqasının adına düşür (2026-07-31 auditi).

    Ona görə view-as aktiv olanda ƏSL aktor da ada yazılır. Model sahəsi
    dəyişmir (miqrasiya yoxdur), jurnal UI-da isə sarı xananın «kim» sahəsi
    həqiqəti göstərir.
    """
    base = (by_user.get_full_name() or by_user.username) if by_user else ""
    if request is None or not getattr(request, "is_view_as", False):
        return base
    actor = getattr(request, "real_user", None)
    if actor is None or getattr(actor, "pk", None) == getattr(by_user, "pk", None):
        return base
    actor_name = actor.get_full_name() or actor.username
    return f"{base} ({actor_name})"[:200]


def _require_basis(*, reason, note, document, by_user):
    """Səbəb + qeyd + PDF sənəd MƏCBURİDİR — superadmin istisna (sahib 2026-10-27).

    Superadmin boş buraxdıqda: səbəb → «Digər», qeyd → «Superadmin düzəlişi — sənədsiz (ad, tarix)», sənəd →
    eyni qeydli PDF (model sahəsi məcburidir; tarixçədə «sənəd» linki bu qeydi açır).
    """
    if superadmin_waiver.waives(by_user):
        reason = reason if reason in CorrectionReason.values else CorrectionReason.OTHER
        note = superadmin_waiver.fill_text(note, by_user) if document else superadmin_waiver.stamp(note, by_user)
        document = superadmin_waiver.document_or_waiver(document, by_user)
    if reason not in CorrectionReason.values:
        raise ValidationError(pgettext("registrar.correction", "Choose a correction reason."))
    note = (note or "").strip()
    if not note:
        raise ValidationError(pgettext("registrar.correction", "A note explaining the correction is required."))
    if not document:
        raise ValidationError(pgettext("registrar.correction", "A justification document (PDF) is required."))
    return reason, note, document


@transaction.atomic
def apply_correction(
    *,
    mark: LessonMark,
    field: str,
    new_status: str | None = None,
    new_score=None,
    reason: str,
    note: str,
    document,
    by_user,
    request=None,
    was_empty: bool = False,
    audit_reason: str = "",
) -> JournalCorrection:
    """Bir jurnal xanasına rəsmi düzəliş tətbiq et (hamısı bir transaksiyada).

    ``was_empty`` — xana boş idi (mark təzə yaradıldı) → köhnə dəyər "—" (yoxdur)."""
    if field not in CorrectionField.values:
        raise ValidationError(pgettext("registrar.correction", "Choose what to correct: attendance or score."))
    reason, note, document = _require_basis(reason=reason, note=note, document=document, by_user=by_user)

    from .correction_target_locks import lock_grade_for_apply

    mark, lesson, enrollment = lock_grade_for_apply(mark, expected_empty=was_empty)
    from .semester_start import before_start, mark_message

    if start := before_start(lesson.offering, lesson.date):  # sahib 2026-11-14: semestrdən əvvəlki dərsə qeyd yoxdur
        raise ValidationError(mark_message(start))
    # lesson_mark QƏSDƏN indi təyin edilmir: boş xanada mark hələ saxlanmayıb.
    # Onu validasiyadan SONRA, bu atomik blokda yaradırıq ki, düzəliş rədd olunsa
    # (məs. PDF yox/yanlış) savepoint geri alsın — audit olunmamış iz qalmasın.
    correction = JournalCorrection(
        organization=mark.organization,
        field=field,
        reason=reason,
        note=note,
        document=document,
        created_mark=was_empty,
        lesson_mark_ref=mark.pk,
        lesson_ref=mark.lesson_id,
        enrollment_ref=mark.enrollment_id,
        corrected_by=by_user,
        corrected_by_name=correction_author_name(by_user, request),
    )

    previous_cell = "—" if was_empty else grade_audit.mark_repr(mark.status, mark.score)
    if field == CorrectionField.ATTENDANCE:
        if new_status not in AttendanceStatus.values:
            raise ValidationError(pgettext("registrar.correction", "Choose the new attendance value."))
        correction.old_status = "" if was_empty else mark.status
        correction.new_status = new_status
        mark.status = new_status
        if new_status in (AttendanceStatus.ABSENT, AttendanceStatus.EXCUSED) and mark.score is not None:
            # QA 2026-12-26: q/b və üq xanasında bal olmur (``save_marks`` ilə eyni) — əvvəl gizli bal giriş balına
            # düşürdü. Köhnə bal düzəliş qeydində qalır, geri alma onu qaytarır (``correction_reversals``).
            if mark.score != int(mark.score):
                raise ValidationError(
                    pgettext(
                        "registrar.correction",
                        "Bu xanada kəsr bal var (%(score)s). Əvvəlcə balı tam ədədə düzəldin, sonra davamiyyəti dəyişin.",
                    )
                    % {"score": grade_audit.score_repr(mark.score)}
                )
            correction.old_score = int(mark.score)
            mark.score = None
    else:  # SCORE
        if not lesson_allows_score(lesson):
            raise ValidationError(
                pgettext("registrar.correction", "Lecture cells hold no score — only attendance can be corrected.")
            )
        # Audit 2026-09-28 J-05: qayıb / üzrlü qayıb xanasında bal olmur (save_marks ilə eyni
        # qayda) — sənədli düzəliş də qayıb tələbəyə bal yaza bilməz; əvvəl davamiyyət düzəldilir.
        if not was_empty and mark.status in (AttendanceStatus.ABSENT, AttendanceStatus.EXCUSED):
            raise ValidationError(
                pgettext(
                    "registrar.correction",
                    "Absent (or excused) cells hold no score — correct the attendance first.",
                )
            )
        score = _clean_int_score(new_score)
        correction.old_score = None if was_empty else (int(mark.score) if mark.score is not None else None)
        correction.new_score = score
        mark.score = score

    # PDF/ölçü validatorları burada işləyir (lesson_mark hələ boş ola bilər → istisna).
    correction.full_clean(exclude=["lesson_mark"])

    # 2 saatlıq pəncərə + PG trigger rəsmi düzəliş yolunda keçilir. Boş xanada
    # LessonMark məhz burada — validasiyadan sonra — INSERT olunur.
    with journal_unlock():
        if mark._state.adding:
            mark.save()
        else:
            mark.save(update_fields=["status", "score", "updated_at"])
    correction.lesson_mark = mark
    correction.save()
    current_cell = grade_audit.mark_repr(mark.status, mark.score)
    if previous_cell != current_cell:
        from core.journal_events import journal_cells_changed

        journal_cells_changed.send(
            sender=LessonMark,
            offering=lesson.offering,
            actor=by_user,
            changes=[(lesson, enrollment, previous_cell, current_cell)],
            request=request,
        )

    # Müəllimin yazıla bilməyən eyni qeydi varsa, «Yazılmamış qeydlər»də açıq qalmır (QA 2026-12-26).
    from . import journal_cell_locks, journal_unwritten

    journal_unwritten.resolve_written(
        lesson.offering, "mark", {(lesson.pk, enrollment.pk): journal_cell_locks.mark_value(mark)}, by_user=by_user
    )

    recompute_absence_hours(enrollment=enrollment)

    old_repr = (
        _status_with_score(_ATT_LABELS.get(correction.old_status, correction.old_status), correction.old_score)
        if field == CorrectionField.ATTENDANCE
        else str(correction.old_score if correction.old_score is not None else "—")
    )
    new_repr = (
        _ATT_LABELS.get(correction.new_status, correction.new_status)
        if field == CorrectionField.ATTENDANCE
        else str(correction.new_score)
    )
    grade_audit.log_grade_changes(
        offering=lesson.offering,
        by_user=by_user,
        kind="correction",
        fail_closed=True,
        **({"reason": audit_reason} if audit_reason else {}),
        changes=[
            {
                "student": grade_audit.student_label(enrollment),
                "item": f"{lesson.date} · {lesson.get_kind_display()}",
                "old": old_repr,
                "new": f"{new_repr} ({correction.get_reason_display()})",
            }
        ],
    )
    log_action(
        action=AuditAction.UPDATE,
        user=by_user,
        organization=mark.organization,
        obj=correction,
        reason=f"journal correction: {reason}",
        request=request,
        changes=[{"field": field, "old": old_repr, "new": new_repr}],
    )

    from apps.registrar import journal_notifications as jn

    transaction.on_commit(
        lambda: jn.send_journal_events(
            offering=lesson.offering,
            events=[{"enrollment": enrollment, "kind": jn.EVENT_CORRECTED}],
        )
    )
    return correction


def _lesson_time_str(lesson) -> str:
    from .lesson_correction_times import snapshot

    return snapshot(lesson)


@transaction.atomic
def apply_lesson_correction(
    *,
    lesson,
    new_date=None,
    new_kind=None,
    new_hours=None,
    new_start_time=None,
    new_end_time=None,
    new_topic=None,
    new_instructor=None,
    reason: str,
    note: str,
    document,
    by_user,
    request=None,
) -> LessonCorrection:
    """Dərs sətrinə (tarix / tip / saat / mövzu / müəllim) rəsmi, sənədli düzəliş.

    Bal düzəlişi ilə eyni müqavilə: səbəb + qeyd + PDF MƏCBURİ; 2 saatlıq
    pəncərə + keçmiş-tarix qadağası keçilir; dəyişiklik audit olunur. Ən azı bir
    sahə dəyişməlidir (əks halda ``ValidationError``)."""
    from .gradebook import LessonRuleError, update_lesson

    reason, note, document = _require_basis(reason=reason, note=note, document=document, by_user=by_user)

    from .correction_target_locks import lock_lesson

    lesson = lock_lesson(lesson)

    def _iname(user):
        return (user.get_full_name() or user.username) if user else "—"

    old = {
        "date": lesson.date,
        "kind": lesson.kind,
        "hours": lesson.hours,
        "time": _lesson_time_str(lesson),
        "topic": lesson.topic or "",
        "instr": lesson.instructor_id,
    }
    old_instructor = lesson.instructor
    kind = new_kind if (new_kind in dict(LessonKind.choices)) else None
    try:
        ok = update_lesson(
            lesson=lesson,
            date=new_date or None,
            kind=kind,
            topic=new_topic,
            hours=new_hours,
            start_time=new_start_time,
            end_time=new_end_time,
            instructor=new_instructor,
            allow_past=True,
            allow_locked=True,
            audit=False,  # bu yol öz audit izini (LessonCorrection + log) yazır
            day_rule=True,  # sahib 2026-12-19: rəsmi düzəliş də dərsi bazar / bayram gününə köçürmür
        )
    except LessonRuleError as exc:  # J-02: saat aralığı / dublikat slot — forma xətası, 500 deyil
        raise ValidationError(str(exc)) from exc
    if not ok:
        raise ValidationError(
            pgettext("registrar.correction", "The journal is published — the lesson can't be changed.")
        )
    lesson.refresh_from_db()

    new = {
        "date": lesson.date,
        "kind": lesson.kind,
        "hours": lesson.hours,
        "time": _lesson_time_str(lesson),
        "topic": lesson.topic or "",
        "instr": lesson.instructor_id,
    }
    if all(old[k] == new[k] for k in old):
        raise ValidationError(pgettext("registrar.correction", "Nothing changed — adjust a field before saving."))

    correction = LessonCorrection(
        organization=lesson.organization,
        lesson=lesson,
        old_date=old["date"],
        new_date=new["date"],
        old_kind=old["kind"],
        new_kind=new["kind"],
        old_hours=old["hours"],
        new_hours=new["hours"],
        old_time=old["time"],
        new_time=new["time"],
        old_topic=old["topic"],
        new_topic=new["topic"],
        old_instructor=old_instructor,
        new_instructor=lesson.instructor,
        reason=reason,
        note=note,
        document=document,
        corrected_by=by_user,
        corrected_by_name=correction_author_name(by_user, request),
    )
    correction.full_clean()  # PDF validatorları
    correction.save()

    # DİQQƏT: LessonKind label-ları lazy translation proxy-dir → JSONField-ə
    # birbaşa yazılsa DB xətası verib TRANZAKSİYANI zəhərləyir. Hər dəyər str().
    changes = []
    _k = {k: str(v) for k, v in dict(LessonKind.choices).items()}
    if old["date"] != new["date"]:
        changes.append(
            {"item": str(pgettext("registrar.correction", "Date")), "old": str(old["date"]), "new": str(new["date"])}
        )
    if old["kind"] != new["kind"]:
        changes.append(
            {
                "item": str(pgettext("registrar.correction", "Type")),
                "old": _k.get(old["kind"], old["kind"]),
                "new": _k.get(new["kind"], new["kind"]),
            }
        )
    if old["hours"] != new["hours"]:
        changes.append(
            {"item": str(pgettext("registrar.correction", "Hours")), "old": str(old["hours"]), "new": str(new["hours"])}
        )
    if old["time"] != new["time"]:
        changes.append(
            {
                "item": str(pgettext("registrar.correction", "Time")),
                "old": old["time"] or "—",
                "new": new["time"] or "—",
            }
        )
    if old["topic"] != new["topic"]:
        changes.append(
            {
                "item": str(pgettext("registrar.correction", "Topic")),
                "old": old["topic"] or "—",
                "new": new["topic"] or "—",
            }
        )
    if old["instr"] != new["instr"]:
        changes.append(
            {
                "item": str(pgettext("registrar.correction", "Instructor")),
                "old": _iname(old_instructor),
                "new": _iname(lesson.instructor),
            }
        )
    for c in changes:
        c["student"] = f"{lesson.date} · {_k.get(lesson.kind, lesson.kind)}"
    grade_audit.log_grade_changes(
        offering=lesson.offering,
        by_user=by_user,
        kind="lesson-correction",
        changes=changes,
        fail_closed=True,
    )
    log_action(
        action=AuditAction.UPDATE,
        user=by_user,
        organization=lesson.organization,
        obj=correction,
        reason=f"lesson correction: {reason}",
        request=request,
        changes=[{"field": c["item"], "old": c["old"], "new": c["new"]} for c in changes],
    )
    return correction


@transaction.atomic
def apply_lesson_deletion(*, lesson, reason, note, document, by_user, request=None) -> LessonCorrection:
    """Kilidlənmiş dərsi SİL — bal düzəlişi ilə eyni müqavilə: səbəb + qeyd + PDF
    MƏCBURİ. Silmədən əvvəl sənədli qeyd yaradılır (SET_NULL FK → dərs silinsə də
    qeyd + PDF qalır), sonra dərs (və bütün işarələri) silinir; audit yazılır."""
    from .gradebook import delete_lesson

    reason, note, document = _require_basis(reason=reason, note=note, document=document, by_user=by_user)

    from .correction_target_locks import lock_lesson

    lesson = lock_lesson(lesson)

    _k = {k: str(v) for k, v in dict(LessonKind.choices).items()}
    label = f"{lesson.date} · {_k.get(lesson.kind, lesson.kind)}"
    correction = LessonCorrection(
        organization=lesson.organization,
        lesson=lesson,
        lesson_label=label,
        is_deletion=True,
        old_date=lesson.date,
        new_date=None,
        old_kind=lesson.kind,
        old_hours=lesson.hours,
        old_time=_lesson_time_str(lesson),
        old_topic=lesson.topic or "",
        old_instructor=lesson.instructor,
        reason=reason,
        note=note,
        document=document,
        corrected_by=by_user,
        corrected_by_name=correction_author_name(by_user, request),
    )
    correction.full_clean()
    correction.save()
    offering = lesson.offering
    changes = [
        {"student": label, "item": str(pgettext("registrar.correction", "Lesson deleted")), "old": label, "new": "—"}
    ]
    grade_audit.log_grade_changes(
        offering=offering,
        by_user=by_user,
        kind="lesson-deletion",
        changes=changes,
        fail_closed=True,
        request=request,
    )
    log_action(
        action=AuditAction.DELETE,
        user=by_user,
        organization=offering.organization,
        obj=correction,
        reason=f"lesson deletion: {reason}",
        request=request,
        changes=[{"field": c["item"], "old": c["old"], "new": c["new"]} for c in changes],
    )
    # Dərsi sil — SET_NULL sayəsində yuxarıdakı correction (PDF ilə) qalır.
    delete_lesson(lesson=lesson, by_user=by_user, allow_locked=True, request=request)
    return correction


from .correction_reversals import (  # noqa: E402,F401 — public compatibility facade
    revert_last_grade_correction,
    revert_last_lesson_correction,
)

# ── Oxu köməkçiləri (grid/tələbə annotasiyası) ───────────────────────────────


def _status_with_score(label, score) -> str:
    """Davamiyyət düzəlişi balı da silibsə, köhnə dəyər «i/e · 10» kimi görünür."""
    return label if score is None else f"{label} · {score}"


def _entry(c: JournalCorrection, *, include_document: bool) -> dict:
    data = {
        "id": str(c.id),
        "date": c.created_at.strftime("%d.%m.%Y %H:%M"),
        "field": c.field,
        "excused_related": c.field == CorrectionField.ATTENDANCE
        and AttendanceStatus.EXCUSED in (c.old_status, c.new_status),
        "field_display": c.get_field_display(),
        "old": (
            _status_with_score(_att_display(c.old_status), c.old_score)
            if c.field == CorrectionField.ATTENDANCE
            else (c.old_score if c.old_score is not None else "—")
        ),
        "new": (_att_display(c.new_status) if c.field == CorrectionField.ATTENDANCE else c.new_score),
        "reason": c.get_reason_display(),
        "note": c.note,
        "by": c.corrected_by_name,
    }
    if include_document and c.document:
        data["document_url"] = c.document.url
    return data


def corrections_map_for_offering(offering, *, include_document: bool = False) -> dict[str, list[dict]]:
    """Grid annotasiyası: {mark_id: [düzəliş qeydləri]} (sarı xana + tarixçə)."""
    result: dict[str, list[dict]] = {}
    qs = JournalCorrection.objects.filter(
        lesson_mark__lesson__offering=offering,
        reversal__isnull=True,
    ).order_by("created_at")
    for c in qs:
        result.setdefault(str(c.lesson_mark_id), []).append(_entry(c, include_document=include_document))
    return result


def corrections_map_for_enrollment(enrollment) -> dict[str, list[dict]]:
    """Tələbə görünüşü üçün: öz xanalarının düzəliş tarixçəsi (sənədsiz)."""
    result: dict[str, list[dict]] = {}
    qs = JournalCorrection.objects.filter(
        lesson_mark__enrollment=enrollment,
        reversal__isnull=True,
    ).order_by("created_at")
    for c in qs:
        result.setdefault(str(c.lesson_mark_id), []).append(_entry(c, include_document=False))
    return result
