"""«25% müraciəti» şansı ÖDƏNİŞLİ MÜRACİƏT OLMADAN — heyətin qərarı ilə (sahib 2026-12-10).

Sahib: «burda 25% seçmək olsun, aşağıdakı sənədi yükləmək məcburi olsun amma». Bal ekranının «İmtahan şansı»
dialoqunda (``accounts.views.exam_score_chance``) tələbənin ödənişi təsdiqlənmiş və buraxılmış 25% müraciəti
YOXDURSA da «25% müraciəti» seçilir. 2026-12-23 (sahib: «könüllü olsun»): əsas SƏNƏD (əmr / sərəncam / ərizə)
artıq məcburi deyil — yüklənibsə əsas ``BASIS``, yüklənməyibsə ``BASIS_DECISION`` yazılır.

Nə yaranır (saxta ödəniş YOXDUR): 25 % nəticəsinin bütün zənciri — «Təkrar imtahan (25%)» xanası
(``exam_score_retake.states_for``), körpü (``retake_results.application_for_attempt`` → ``RESULT_ACCEPTING``),
bal vərəqi / ledger (``ResitRecord`` + ``RESULT_RECORDED`` hadisələri), rəsmi bağlanış (``retake_closure``) —
``RetakeApplication``-a bağlıdır. Ona görə şans qeydi ilə birlikdə tələbənin adına ÖDƏNİŞSİZ 25% müraciəti
açılır (və ya onun gözləyən müraciəti istifadə olunur), mövcud status qrafı ilə: ``submitted`` → ``admitted``
→ ``exam_granted`` (``retake_rules.TRANSITIONS``-da ``submitted → admitted`` keçidi var). Ödəniş sahələri
(``payment_verified_at``, ``paid_amount``, ``expected_fee``) BOŞ qalır — mühasibatlıq / qaytarılma bu müraciəti
ödənişli saymır. Əsas ``eligibility[BASIS_KEY] = BASIS`` və hər hadisənin metadata-sındadır; sənəd özü
``ExamChanceGrant.document``-dədir (``EXAM_GRANTED`` hadisəsi ``grant_id`` ilə ona bağlanır).

Qorunan qaydalar: yalnız final (``retake_chance.validate``); fənn tələbənin kəsr siyahısında olmalıdır
(``retake_eligibility.row_for_enrollment``); qayıb həddi keçilibsə 25 % yoxdur; cəhd limiti
(``retake.max_attempts``) YENİDƏN yoxlanır; qəbzi yoxlanılan / rədd edilmiş müraciət varsa əvvəlcə o həll olunur.
Müraciət pəncərəsi bu yolda yoxlanmır — bu heyətin rəsmi sənədlə verdiyi qərardır, tələbə müraciəti deyil.
"""

from __future__ import annotations

from django.core.exceptions import ValidationError
from django.utils import timezone
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from . import retake_eligibility
from .exam_eligibility import FAIL_REASON_BARRED
from .models import FinalGrade, RetakeActorRole, RetakeApplication, RetakeEventAction, RetakeKind, RetakeStatus
from .models.retake import CONSUMED_STATUSES
from .retake_services import _student_group_id, lock, record_event, transition

_CTX = "registrar.retake"

BASIS_KEY = "basis"
BASIS = "chance_document"
#: 2026-12-23 (sahib): eyni dialoq, sənəd yüklənməyib — səlahiyyətli əməkdaşın qərarı.
BASIS_DECISION = "chance_decision"
#: 2026-12-22 (sahib): imtahan sehrbazının «Təkrar imtahan (25%)» növü — tələbə siyahıdan seçilir, sənəd istənmir.
BASIS_EXAM = "retake_exam"

_AUDIT_REASONS = {
    BASIS: "retake_submitted_by_document",
    BASIS_DECISION: "retake_submitted_by_decision",
    BASIS_EXAM: "retake_submitted_by_exam",
}

#: Artıq imtahana buraxılmış müraciət — yeni cəhd yox, eyni müraciətə yeni şans qeydi.
ADMITTED_STATUSES = frozenset({RetakeStatus.ADMITTED, RetakeStatus.EXAM_GRANTED})
#: Sənədlə buraxıla bilən gözləyən müraciət (``submitted`` / ``payment_verified`` → ``admitted`` qrafda var).
ADMITTABLE_STATUSES = frozenset({RetakeStatus.SUBMITTED, RetakeStatus.PAYMENT_VERIFIED})


def hint_message() -> str:
    return pgettext(
        _CTX,
        "Ödənişi təsdiqlənmiş 25% müraciəti yoxdur — tələbə üçün ödənişsiz 25% müraciəti açılır. "
        "Əsas sənəd varsa, əlavə edin (məcburi deyil).",
    )


def not_failed_message() -> str:
    return pgettext(_CTX, "Bu fənn tələbənin kəsr siyahısında deyil — 25% şansı yalnız kəsr fənnə verilir.")


def barred_message() -> str:
    return pgettext(_CTX, "Tələbə qayıb həddini keçib — 25% təkrar imtahan şansı verilmir (yalnız alt qrup).")


def receipt_message() -> str:
    return pgettext(
        _CTX,
        "Tələbənin bu fənn üzrə qəbzi yoxlanılan və ya rədd edilmiş 25% müraciəti var — əvvəlcə «25% müraciətləri» "
        "bölməsində onu həll edin.",
    )


def subgroup_message() -> str:
    return pgettext(_CTX, "Tələbənin bu fənn üzrə aktiv alt qrup müraciəti var — 25% şansı verilmir.")


def limit_message(used, limit) -> str:
    return pgettext(_CTX, "Bu fənn üzrə 25% cəhd limiti dolub ({used}/{limit}).").format(used=used, limit=limit)


def _has_final(enrollment) -> bool:
    return FinalGrade.objects.filter(enrollment=enrollment, exam_score__isnull=False).exists()


def no_final_message() -> str:
    from .exam_score_retake import no_final_message as message

    return message()


def active_permission(applications):
    """Qüvvədə olan 25% icazəsi: imtahana buraxılmış (``admitted`` / ``exam_granted``) müraciət, yoxdursa ``None``.

    Sahib 2026-12-23: «əvvəlcə «Yenidən imtahan cəhdi»ndən icazə verilməlidir» — imtahan sehrbazı bunu tələb edir."""
    return next((a for a in applications if a.kind == RetakeKind.RETAKE_25 and a.status in ADMITTED_STATUSES), None)


def _assess(enrollment) -> tuple:
    """``(row, active, block)`` — ``block`` boşdursa sənədlə şans verilə bilər."""
    row = retake_eligibility.row_for_enrollment(
        student=enrollment.student,
        organization=enrollment.organization,
        enrollment_id=enrollment.pk,
        subject_id=enrollment.offering.subject_id,  # yalnız bu fənn — uzun tarixçədə vaxt limiti (2026-12-10)
    )
    if row is None:
        # Yekun nəticə hələ yazılmayıbsa — xananın öz izahı (bal ekranında eyni mətn), «kəsr deyil» yox.
        return None, None, no_final_message() if not _has_final(enrollment) else not_failed_message()
    return row, None if row["fail_reason"] == FAIL_REASON_BARRED else row["active"], row_block(row)


def row_block(row) -> str:
    """Kəsr sətrinin (``fail_reason`` / ``active`` / ``attempts_*``) 25 % şansına mane olan səbəbi, yoxdursa "".

    Sorğusuzdur — «Təkrar imtahan (25%)» imtahanının toplu siyahısı (``retake_exam_roster``) da eyni qaydanı işlədir."""
    if row["fail_reason"] == FAIL_REASON_BARRED:
        return barred_message()
    active = row["active"]
    if active is not None and active.kind != RetakeKind.RETAKE_25:
        # Alt qrup müraciəti də «bir fənn — bir aktiv müraciət» qaydasına düşür.
        return subgroup_message()
    if active is not None and active.status in ADMITTED_STATUSES:
        return ""
    if active is not None and active.status not in ADMITTABLE_STATUSES:
        return receipt_message()
    if row["attempts_used"] >= row["attempts_limit"]:
        return limit_message(row["attempts_used"], row["attempts_limit"])
    return ""


def block_reason(enrollment) -> str:
    """Sənədlə 25 % şansı bu qeydiyyata verilə bilməzsə səbəb, verilə bilərsə ""."""
    return _assess(enrollment)[2]


def check(enrollment) -> None:
    block = block_reason(enrollment)
    if block:
        raise ValidationError(block)


def is_document_based(application) -> bool:
    """Ödənişsiz, sənədlə imtahana buraxılmış 25 % müraciəti (ödənişli müraciətdə ``payment_verified_at`` doludur)."""
    if application is None or application.kind != RetakeKind.RETAKE_25 or application.payment_verified_at:
        return False
    return (application.eligibility or {}).get(BASIS_KEY) in {
        BASIS,
        BASIS_DECISION,
        BASIS_EXAM,
    } or application.status in CONSUMED_STATUSES


def _create(enrollment, row, *, actor, note, request, basis=BASIS) -> RetakeApplication:
    result = row["result"]
    eligibility = {**retake_eligibility.snapshot(row), BASIS_KEY: basis}
    application = RetakeApplication.objects.create(
        organization=enrollment.organization,
        student=enrollment.student,
        enrollment=enrollment,
        subject=enrollment.offering.subject,
        period=enrollment.offering.period,
        student_group_id=_student_group_id(enrollment.student, enrollment.organization),
        kind=RetakeKind.RETAKE_25,
        status=RetakeStatus.SUBMITTED,
        attempt_number=0,
        eligibility=eligibility,
        base_exam_score=result.get("effective_exam"),
        base_total=result.get("total"),
    )
    record_event(
        application,
        action=RetakeEventAction.SUBMITTED,
        actor=actor,
        role=RetakeActorRole.EXAM_CENTER,
        to_status=RetakeStatus.SUBMITTED,
        note=note,
        metadata={"kind": RetakeKind.RETAKE_25.value, BASIS_KEY: basis, "eligibility": eligibility},
    )
    log_action(
        AuditAction.CREATE,
        user=actor,
        organization=enrollment.organization,
        obj=application,
        reason=_AUDIT_REASONS[basis],
        request=request,
        resource_type="retake_application",
        resource_id=str(application.pk),
        new_values={"kind": RetakeKind.RETAKE_25.value, "subject_id": str(application.subject_id), BASIS_KEY: basis},
    )
    return application


def open_application(*, enrollment, actor, note="", request=None, basis=BASIS) -> RetakeApplication:
    """Çağıran (``retake_chance.record``) tranzaksiyanın içindədir; ``admitted`` / ``exam_granted`` müraciət qaytarır.

    Qayda yazı anında YENİDƏN yoxlanır (tələbə sətri çağıranda ``FOR UPDATE`` kilidlidir)."""
    row, active, block = _assess(enrollment)
    if block:
        raise ValidationError(block)
    if active is not None and active.status in ADMITTED_STATUSES:
        return lock(active.pk, enrollment.organization)
    text = (note or "").strip()[:2000]
    if active is None:
        application = _create(enrollment, row, actor=actor, note=text, request=request, basis=basis)
    else:
        application = lock(active.pk, enrollment.organization)
    application.attempt_number = row["attempts_used"] + 1
    application.decided_by = actor
    application.decided_at = timezone.now()
    application.decision_note = text
    transition(
        application,
        RetakeStatus.ADMITTED,
        action=RetakeEventAction.ADMITTED,
        actor=actor,
        role=RetakeActorRole.EXAM_CENTER,
        note=text,
        metadata={
            "attempt_number": application.attempt_number,
            "attempts_limit": row["attempts_limit"],
            BASIS_KEY: basis,
        },
        fields=("attempt_number", "decided_by", "decided_at", "decision_note"),
        request=request,
    )
    return application


__all__ = [
    "BASIS",
    "BASIS_DECISION",
    "BASIS_EXAM",
    "BASIS_KEY",
    "active_permission",
    "block_reason",
    "check",
    "hint_message",
    "is_document_based",
    "open_application",
    "row_block",
]
