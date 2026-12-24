"""25% təkrar imtahanın NƏTİCƏSİ — ``ResitRecord`` + müraciətin ``result_*`` sahələri (sahib 2026-10-18).

İki yazı yolu var, başqası YOXDUR (rəy 2026-10-18, HIGH-1):

* **Dekanlıq / İmtahan mərkəzi «Nəticə»** (:func:`record_result`) — kağız / yazılı / praktiki 25% imtahanı;
  ``admitted`` və ya ``exam_granted`` müraciətinə, ``retake.manage`` və ya ``final_score.entry`` ilə;
* **İmtahan körpüsü** (:func:`record_attempt_result`) — «İmtahan şansı ver» (səbəb «25% müraciəti») qeydindən
  SONRA başlanmış onlayn cəhdin balı (``exam_bridge.record_exam_result(attempt=…)``). Yalnız ``exam_granted``
  müraciəti tamamlanır; tamamlanmış müraciətdə həmin cəhdin YENİDƏN yoxlanması / apellyasiyası nəticəni
  yeniləyir (``RESULT_RECORDED`` hadisəsi əlavə olunur — HIGH-2). Bal köhnə ilə EYNİ olsa da yazılır (MEDIUM-3).

Əsas imtahanın düzəlişi (jurnal, toplu bal daxiletməsi, əsas cəhdin apellyasiyası) müraciətə və
``ResitRecord``-a HEÇ VAXT toxunmur. 25% balı ``FinalGrade.exam_score``-a YAZILMIR — orada əsas imtahanın
balı qalır («əvvəlki nəticə»), qüvvədə olan nəticə ``compute_final_result``-un mövcud qaydası ilə
``ResitRecord.resit_score``-dan gəlir.

Bal sxemin tavanından (``exam_score_max``, adətən 50) böyükdürsə RƏDD edilir (səssiz kəsmə yoxdur — LOW-7).

**Təkrar imtahanın APELLYASİYASI** (:func:`record_appeal`, sahib 2026-12-08) — tamamlanmış 25 % müraciətinin balını
apellyasiya qərarı ilə dəyişir. Yazır: əsas imtahanın apellyasiyasını yazan rollar
(``exam_score_period_lock.change_permissions(...)[1]`` — İmtahan Mərkəzinin rəhbəri / işçisi, RİM rəhbəri,
superadmin). Sənəd yalnız «Apellyasiya qərarında sənəd məcburidir» tənzimləməsi yanılıdırsa məcburidir (əsas
imtahanın apellyasiyası ilə EYNİ açar) və ``RetakeApplicationEvent.document``-də saxlanır. Hadisə
``RESULT_RECORDED``-dir, ``metadata = {"appeal": True, "score", "previous_score", …}`` — bal vərəqi və nəticələr
cədvəli onu ``exam_score_ledger.retake_for`` ilə «Təkrar imtahan apellyasiyası» kimi tanıyır.

Hər yazıdan sonra «Yekun imtahan nəticələri» keşi atılır (``final_results.invalidate``).

Audit fail-closed (rəy 2026-10-21, R08): ``ResitRecord`` balının audit sətri yazılmasa
``audit_write.AuditWriteFailed`` atılır və hər iki yolun tranzaksiyası geri qayıdır (müraciət də dəyişmir).
"""

from __future__ import annotations

import logging
from decimal import Decimal, InvalidOperation

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import pgettext

from core import superadmin_waiver
from core.audit import log_action
from core.constants import AuditAction

from . import final_results, finals, grade_audit, gradebook, retake_files, retake_rules
from .models import (
    Enrollment,
    ExamChanceGrant,
    ExamChanceReason,
    ResitReason,
    ResitRecord,
    ResitStatus,
    RetakeActorRole,
    RetakeApplicationEvent,
    RetakeEventAction,
    RetakeKind,
    RetakeResultSource,
    RetakeStatus,
)
from .retake_services import actor_label, clean_upload, lock, record_event, transition

_CTX = "registrar.retake"

#: Əl yazısının növü (``initial`` / ``window_edit`` / ``correction``) hadisənin ``metadata``-sında — bal ekranı.
MANUAL_ENTRY_KEY = "entry"

logger = logging.getLogger(__name__)

_RESULT_FIELDS = (
    "resit_record",
    "result_score",
    "result_total",
    "result_letter",
    "result_passed",
    "result_source",
    "result_recorded_at",
    "result_recorded_by",
)


def score_cap(application) -> int:
    scheme = gradebook.ensure_assessment_scheme(offering=application.enrollment.offering)
    return finals.exam_score_max(scheme)


def clean_score(raw, *, cap) -> Decimal:
    try:
        value = Decimal(str(raw).strip().replace(",", "."))
    except (InvalidOperation, ValueError, AttributeError):
        raise ValidationError(pgettext(_CTX, "Bal rəqəm olmalıdır.")) from None
    if not value.is_finite() or value < 0:
        raise ValidationError(pgettext(_CTX, "Bal mənfi ola bilməz."))
    if value > Decimal(cap):
        raise ValidationError(
            pgettext(_CTX, "Bal bu fənnin imtahan tavanından ({cap}) çox ola bilməz.").format(cap=cap)
        )
    return value


def _write_resit(application, score, *, by_user, request=None, appeal=False):
    enrollment = application.enrollment
    Enrollment.objects.select_for_update().filter(pk=enrollment.pk).exists()
    resit = ResitRecord.objects.filter(enrollment=enrollment).first()
    old = resit.resit_score if resit else None
    if resit is None:
        reason = {"qb": ResitReason.ABSENCE, "exam25": ResitReason.EXAM}.get(
            (application.eligibility or {}).get("fail_reason"), ResitReason.TOTAL
        )
        resit = ResitRecord.objects.create(
            organization_id=enrollment.organization_id, enrollment=enrollment, reason=reason, decided_by=by_user
        )
    resit.resit_score = score
    resit.status = ResitStatus.COMPLETED
    resit.decided_by = by_user
    resit.save(update_fields=["resit_score", "status", "decided_by", "updated_at"])
    if old != score:
        grade_audit.log_grade_changes(
            offering=enrollment.offering,
            by_user=by_user,
            kind="resit",
            changes=[
                {
                    "student": grade_audit.student_label(enrollment),
                    "item": f"25% təkrar imtahan ({application.attempt_number}-ci cəhd)"
                    + (" — apellyasiya" if appeal else ""),
                    "old": grade_audit.score_repr(old),
                    "new": grade_audit.score_repr(score),
                }
            ],
            request=request,
            fail_closed=True,  # R08 (2026-10-21): 25% balı audit sətri olmadan commit olunmur
        )
    return resit


def _result_event(application, *, actor, role, note, metadata, document=None):
    """``completed`` müraciətində yeni ``RESULT_RECORDED`` hadisəsi; sənəd varsa hadisənin özündə saxlanır.

    Hadisə dəyişməz sübutdur (``ImmutableCorrectionEvidence``) — sənəd YARADILARKƏN yazılır, sonradan yox."""
    if document is None:
        return record_event(
            application,
            action=RetakeEventAction.RESULT_RECORDED,
            actor=actor,
            role=role,
            from_status=application.status,
            to_status=application.status,
            note=note,
            metadata=metadata,
        )
    event = RetakeApplicationEvent(
        organization_id=application.organization_id,
        application=application,
        action=RetakeEventAction.RESULT_RECORDED,
        from_status=application.status,
        to_status=application.status,
        actor=actor,
        actor_name=actor_label(actor),
        actor_role=role,
        note=(note or "")[:4000],
    )
    event.document.save(getattr(document, "name", "") or "document", document, save=False)
    retake_files.track(event.document)
    event.metadata = {**(metadata or {}), "document": event.document.name}
    event.save()
    return event


def _apply(application, score, *, actor, role, source, note="", metadata=None, request=None, document=None):
    """Nəticəni yaz: ``exam_granted`` / ``admitted`` → ``completed``; ``completed`` → yalnız yenilə + hadisə."""
    appeal = bool((metadata or {}).get("appeal"))
    resit = _write_resit(application, score, by_user=actor, request=request, appeal=appeal)
    result = finals.compute_final_result(enrollment=application.enrollment)
    previous = application.result_score
    application.resit_record = resit
    application.result_score = score
    application.result_total = result["total"]
    application.result_letter = result["letter"] or ""
    application.result_passed = bool(result["passed"])
    application.result_source = source
    application.result_recorded_at = timezone.now()
    application.result_recorded_by = actor
    payload = {
        "score": str(score),
        "previous_score": str(previous) if previous is not None else None,
        "total": str(result["total"]),
        "passed": bool(result["passed"]),
        "base_exam_score": str(application.base_exam_score) if application.base_exam_score is not None else None,
        "source": source,
        **(metadata or {}),
    }
    final_results.invalidate(
        application.organization_id,
        application.enrollment.offering.period_id,
        offering_ids=[application.enrollment.offering_id],
    )
    if application.status == RetakeStatus.COMPLETED:
        application.save(update_fields=["updated_at", *_RESULT_FIELDS])
        _result_event(
            application,
            actor=actor,
            role=role,
            note=(note or "").strip()[:2000],
            metadata=payload,
            document=document,
        )
        return application
    transition(
        application,
        RetakeStatus.COMPLETED,
        action=RetakeEventAction.RESULT_RECORDED,
        actor=actor,
        role=role,
        note=(note or "").strip()[:2000],
        metadata=payload,
        fields=_RESULT_FIELDS,
        request=request,
    )
    return application


@transaction.atomic
def record_result(*, actor, organization, application_id, score, note="", request=None):
    """Desk «Nəticə» — kağız / yazılı / praktiki 25% imtahanı (``admitted`` / ``exam_granted``)."""
    application = lock(application_id, organization)
    if application.kind != RetakeKind.RETAKE_25 or application.status not in retake_rules.RESULT_RECORDABLE:
        raise ValidationError(pgettext(_CTX, "Nəticə yalnız imtahana buraxılmış 25% müraciətinə yazılır."))
    value = clean_score(score, cap=score_cap(application))
    return _apply(
        application,
        value,
        actor=actor,
        role=RetakeActorRole.DEANERY,
        source=RetakeResultSource.MANUAL,
        note=note,
        request=request,
    )


def application_for_attempt(*, student, subject_id, organization, attempt):
    """Bu onlayn cəhd 25% cəhdidirmi? — «25% müraciəti» şans qeydindən SONRA başlanmış həmin imtahanın cəhdi.

    Uyğun müraciət (STATUSUNDAN ASILI OLMAYARAQ — review 2026-10-19, HIGH-1: bağlanmış müraciətin cəhdi də 25%
    cəhdidir və əsas imtahan balına düşməməlidir) və ya ``None``. Status qərarını çağıran verir
    (``exam_bridge``: ``exam_granted`` / ``completed`` → nəticə yazılır, bağlanmış → heç nə yazılmır).
    ``exam_attempt_history.retake_attempt_ids`` ilə EYNİ qayda (şans qeydi ≤ cəhdin başlanğıcı)."""
    if attempt is None or student is None or organization is None or not subject_id:
        return None
    started = getattr(attempt, "started_at", None) or getattr(attempt, "finished_at", None)
    if started is None:
        return None
    grants = ExamChanceGrant.objects.filter(
        organization=organization,
        student=student,
        exam_id=attempt.exam_id,
        reason=ExamChanceReason.RETAKE_25,
        application__isnull=False,
        application__kind=RetakeKind.RETAKE_25,
        created_at__lte=started,
    )
    # Fənnə görə süzülmür: şans qeydi imtahanın ÖZÜNƏ bağlıdır. Kəsr eyni adlı dublikat kartda ola bilər, imtahanın
    # fənni isə sonradan dəyişə bilər (2026-12-24) — 25% cəhdi yenə 25% cəhdidir və əsas imtahan balına düşmür.
    grant = grants.select_related("application").order_by("-created_at").first()
    return grant.application if grant is not None else None


def has_later_manual_appeal(application, attempt) -> bool:
    """Cəhd bitəndən SONRA əl ilə yazılmış təkrar imtahan apellyasiyası varmı (``metadata.appeal is True``).

    ``exam_score_precedence.has_later_authoritative_entry``-nin 25 % güzgüsü (review 2026-12-08): İmtahan Mərkəzinin
    apellyasiya qərarı onlayn cəhdin sonrakı avtomatik yenidən sinxronundan (açar düzəlişi, ``sync_final_scores``,
    rəqəmsal apellyasiya — ``appeal_id``) ÜSTÜNDÜR — həmin yazı balı səssizcə əzməməlidir. ``finished_at`` yoxdursa
    istənilən əl apellyasiyası üstündür.

    2026-12-09: «İmtahan balının daxil edilməsi» ekranının «Təkrar imtahan (25%)» xanasından ƏL İLƏ yazılmış bal
    (pəncərə düzəlişi / RİM təqdimatı — ``metadata.entry``, :func:`record_entry_result`) da eyni qaydaya tabedir:
    əsas imtahanın ``has_later_authoritative_entry`` güzgüsü."""
    events = application.events.filter(action=RetakeEventAction.RESULT_RECORDED).filter(
        Q(metadata__appeal=True) | Q(metadata__has_key=MANUAL_ENTRY_KEY)
    )
    finished_at = getattr(attempt, "finished_at", None)
    if finished_at is not None:
        events = events.filter(created_at__gte=finished_at)
    return events.exists()


#: Bu statuslarda 25% cəhdinin balı müraciətə yazılır; qalanlarda (bağlanmış) heç nə yazılmır.
RESULT_ACCEPTING = frozenset({RetakeStatus.EXAM_GRANTED, RetakeStatus.COMPLETED})


@transaction.atomic
def record_attempt_result(*, application, score, attempt, by_user=None, appeal_id=None):
    """İmtahan körpüsü: 25% cəhdinin balı (ilk yazı və ya sonrakı yoxlama / apellyasiya)."""
    application = lock(application.pk, application.organization)
    if application.status not in RESULT_ACCEPTING:
        return application
    if application.status == RetakeStatus.COMPLETED and has_later_manual_appeal(application, attempt):
        logger.info(
            "retake: attempt %s result skipped — manual retake appeal overrides it (application %s)",
            getattr(attempt, "pk", None),
            application.pk,
        )
        return application  # «overridden»: əl apellyasiyası qüvvədə qalır, heç nə dəyişmir
    value = clean_score(score, cap=score_cap(application))
    if application.status == RetakeStatus.COMPLETED:
        concession, before = _concession_state(application)
        if concession and value == before:
            return application  # eyni bal təkrar gəlir — üstünə verilmiş güzəşt itməsin (2026-12-24)
    metadata = {"attempt_id": getattr(attempt, "pk", None), "exam_id": getattr(attempt, "exam_id", None)}
    if appeal_id:
        metadata["appeal_id"] = appeal_id
    _apply(
        application,
        value,
        actor=by_user,
        role=RetakeActorRole.EXAM_CENTER,
        source=RetakeResultSource.EXAM_ENTRY,
        metadata=metadata,
    )
    return application


# ── «İmtahan balının daxil edilməsi» ekranının 25 % xanası (sahib 2026-12-09) ─


@transaction.atomic
def record_entry_result(*, actor, application, score, entry, note="", metadata=None, request=None):
    """Bal ekranının «Təkrar imtahan (25%)» xanası: ilk yazı (``exam_granted`` → ``completed``) və ya düzəliş.

    Qapılar (yekun nəticə, verilmiş şans, pəncərə / RİM təqdimatı) çağıranda — ``exam_score_retake_write``-dadır;
    burada yalnız status + tavan yoxlanır və MÖVCUD yazı yolu (:func:`_apply`) işləyir: ``ResitRecord`` + müraciətin
    ``result_*`` sahələri ``compute_final_result``-dan, ``RESULT_RECORDED`` hadisəsi ``metadata.entry`` ilə."""
    application = lock(application.pk, application.organization)
    if application.kind != RetakeKind.RETAKE_25 or application.status not in RESULT_ACCEPTING:
        raise ValidationError(pgettext(_CTX, "Nəticə yalnız imtahan şansı verilmiş 25% müraciətinə yazılır."))
    assert_no_concession(application)
    value = clean_score(score, cap=score_cap(application))
    previous = application.result_score
    was_completed = application.status == RetakeStatus.COMPLETED
    _apply(
        application,
        value,
        actor=actor,
        role=RetakeActorRole.EXAM_CENTER,
        source=RetakeResultSource.MANUAL,
        note=note,
        metadata={**(metadata or {}), MANUAL_ENTRY_KEY: str(entry)},
        request=request,
    )
    if was_completed:  # ilk yazının auditi ``transition``-dadır; düzəlişinki burada
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=application.organization,
            obj=application,
            reason=f"retake_result_entry: {entry}",
            request=request,
            resource_type="retake_application",
            resource_id=str(application.pk),
            old_values={"result_score": str(previous)},
            new_values={"result_score": str(value), MANUAL_ENTRY_KEY: str(entry)},
        )
    return application


# ── Təkrar imtahanın apellyasiyası (sahib 2026-12-08) ───────────────────────


def can_appeal(user, organization) -> bool:
    """Təkrar imtahanın apellyasiya balını kim yazır — əsas imtahanın apellyasiyası ilə EYNİ rollar."""
    from .exam_score_period_lock import change_permissions

    return bool(change_permissions(user, organization)[1])


def appeal_recordable(application) -> bool:
    return (
        application.kind == RetakeKind.RETAKE_25
        and application.status == RetakeStatus.COMPLETED
        and application.result_score is not None
    )


def _concession_state(application) -> tuple:
    """``(qüvvədə olan güzəşt, güzəştdən əvvəlki bal)`` — kilidli müraciət üçün."""
    from .exam_score_ledger import retake_concession

    rows = application.events.filter(action=RetakeEventAction.RESULT_RECORDED).order_by("created_at")
    events = [data if isinstance(data, dict) else {} for data in rows.values_list("metadata", flat=True)]
    total, before, _rest = retake_concession(Decimal(application.result_score or 0), events)
    return total, before


def assert_no_concession(application) -> None:
    """25 % balında güzəşt qüvvədədirsə bal / apellyasiya dəyişmir (əsas imtahanla eyni qayda)."""
    if application.status == RetakeStatus.COMPLETED and _concession_state(application)[0]:
        from .exam_score_concession import locked_message

        raise ValidationError(locked_message())


@transaction.atomic
def record_concession(
    *, actor, organization, application_id, amount, decider, note, document=None, request=None, limit=None
):  # fmt: skip
    """25 % balına güzəşt (2026-12-24, sahib): ``amount`` bal əlavə olunur; ``None`` — qüvvədə olan güzəşt ləğv edilir.

    İcazə, qərar verən, səbəb və sənəd çağıranda (``exam_score_concession_retake``) yoxlanıb; ``limit(application)`` —
    kilid altında verilə biləcək ən böyük güzəşt. Nəticə: ``(köhnə bal, yeni bal)``."""
    with retake_files.discard_on_error():
        application = lock(application_id, organization)
        if not appeal_recordable(application):
            raise ValidationError(pgettext(_CTX, "Güzəşt yalnız nəticəsi yazılmış 25% təkrar imtahanına verilir."))
        active = _concession_state(application)[0]
        old = Decimal(application.result_score)
        if amount is None:
            if not active:
                raise ValidationError(
                    pgettext("registrar.exam_score_entry", "Bu tələbənin qüvvədə olan güzəşti yoxdur.")
                )
            delta = -active
        else:
            if active:
                raise ValidationError(
                    pgettext(
                        "registrar.exam_score_entry",
                        "Bu tələbəyə artıq güzəşt verilib — dəyişmək üçün əvvəl onu ləğv edin.",
                    )
                )
            if amount > (most := limit(application)):
                from .exam_score_concession import cap_message

                raise ValidationError(cap_message(most))
            delta = Decimal(amount)
        new = old + delta
        _apply(
            application,
            new,
            actor=actor,
            role=RetakeActorRole.EXAM_CENTER,
            source=application.result_source or RetakeResultSource.MANUAL,
            note=note,
            metadata={
                "concession": str(int(delta)),
                "decided_by_id": str(decider["pk"] or ""),
                "decided_by_name": decider["name"],
            },
            request=request,
            document=document,
        )
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=application.organization,
            obj=application,
            reason=f"retake_result_concession {int(delta):+d} · decided by {decider['name']}",
            request=request,
            resource_type="retake_application",
            resource_id=str(application.pk),
            old_values={"result_score": str(old)},
            new_values={
                "result_score": str(new),
                "concession": f"{int(delta):+d}",
                "decided_by": decider["name"],
                "note": note[:500],
                "has_document": document is not None,
            },
        )
    return old, new


@transaction.atomic
def record_appeal(
    *, actor, organization, application_id, score, note="", document=None, request=None,
    appeal_teacher_id=None, appeal_teacher_name="",
):  # fmt: skip
    """Tamamlanmış 25 % müraciətinin apellyasiya balı → ``ResitRecord`` + ``RESULT_RECORDED`` (``appeal: True``).

    ``appeal_teacher_id`` / ``appeal_teacher_name`` (sahib 2026-12-13): apellyasiya düzəlişini EDƏN müəllim —
    attribusiya hadisənin ``metadata``-sında saxlanır (``actor`` yazanı — İmtahan Mərkəzi işçisi — olaraq qalır).
    Kağız apellyasiyasında attribusiya ``offering.instructor``-dır; 25 %-də müəllim modaldan seçilir."""
    from .exam_score_assessment import (
        appeal_document_error,
        appeal_document_required,
        appeal_head_only_error,
        require_appeal_reason,
    )

    if not can_appeal(actor, organization):
        raise PermissionDenied(appeal_head_only_error().messages[0])
    if not str(appeal_teacher_name or "").strip():  # 2026-12-15 (sahib): ad varsa səbəb istəyə bağlıdır
        require_appeal_reason(note, actor)  # adsız yol (nəticələr bölməsi) — yazılı səbəb məcburi qalır
    note = str(note or "").strip() or superadmin_waiver.stamp("", actor)
    with retake_files.discard_on_error():
        application = lock(application_id, organization)
        if not appeal_recordable(application):
            raise ValidationError(
                pgettext(_CTX, "Apellyasiya balı yalnız nəticəsi yazılmış (tamamlanmış) 25% müraciətinə yazılır.")
            )
        assert_no_concession(application)
        value = clean_score(score, cap=score_cap(application))
        if document is not None:
            clean_upload(document)
        elif appeal_document_required() and not superadmin_waiver.waives(actor):
            raise appeal_document_error()  # superadmin sənədsiz keçir (əsas apellyasiya ilə eyni qayda)
        previous = application.result_score
        appeal_metadata = {"appeal": True}
        teacher_name = str(appeal_teacher_name or "").strip()[:200]
        if appeal_teacher_id:
            appeal_metadata["appeal_teacher_id"] = str(appeal_teacher_id)
        if appeal_teacher_id or teacher_name:
            # 2026-12-13: siyahıda olmayan müəllim əl ilə yazılanda yalnız ad saxlanır (id yoxdur).
            appeal_metadata["appeal_teacher_name"] = teacher_name
        _apply(
            application,
            value,
            actor=actor,
            role=RetakeActorRole.EXAM_CENTER,
            source=application.result_source or RetakeResultSource.MANUAL,
            note=note,
            metadata=appeal_metadata,
            request=request,
            document=document,
        )
        log_action(
            AuditAction.UPDATE,
            user=actor,
            organization=application.organization,
            obj=application,
            reason="retake_result_appeal",
            request=request,
            resource_type="retake_application",
            resource_id=str(application.pk),
            old_values={"result_score": str(previous)},
            new_values={
                "result_score": str(value),
                "appeal": True,
                "note": note[:500],
                "has_document": document is not None,
                "appeal_teacher_id": str(appeal_teacher_id) if appeal_teacher_id else "",
                "appeal_teacher_name": teacher_name,
            },
        )
    # 2026-12-15 (sahib): müəllimin adı yalnız qeyddir — heç kimə bildiriş getmir (13.12 kafedra bildirişi ləğv olundu).
    return application


__all__ = [
    "MANUAL_ENTRY_KEY",
    "RESULT_ACCEPTING",
    "appeal_recordable",
    "assert_no_concession",
    "application_for_attempt",
    "can_appeal",
    "clean_score",
    "has_later_manual_appeal",
    "record_appeal",
    "record_attempt_result",
    "record_concession",
    "record_entry_result",
    "record_result",
    "score_cap",
]
