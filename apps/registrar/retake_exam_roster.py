"""«Təkrar imtahan (25%)» imtahan növünün tələbə siyahısı və şansı (sahib 2026-12-22).

İmtahan Mərkəzi sehrbazda «Təkrar imtahan (25%)» növünü və fənni seçir → bu modul həmin fəndən kəsilmiş BÜTÜN
tələbələri qaytarır (:func:`roster`). Sahib: «sənəd yükləmək məcburi olmasın, elə hamısı görünsün» — ödənişli 25%
müraciəti və əsas sənəd tələb olunmur. 2026-12-23 (sahib): imtahana yalnız əvvəlcədən 25% İCAZƏSİ olan tələbə
seçilir (``permission`` — «Yenidən imtahan cəhdi» bölməsində və ya müraciətlə buraxılıb); icazəsi olmayan siyahıda
görünür, saxlanmır. İmtahan saxlananda icazə həmin imtahana bağlanır (:func:`grant`): append-only
``ExamChanceGrant`` + ``exam_granted`` müraciəti — balın «Təkrar imtahan (25%)» xanasına düşməsinin bütün zənciri
(körpü, apellyasiya xanası, bal vərəqi, kabinet) məhz bu ikisinə bağlıdır.

Kim görünür: aktiv qeydiyyatlı tələbənin fənn üzrə ən son kəsr nəticəsi; fənni sonradan keçibsə görünmür. Eyni adlı
dublikat fənn kartları (``subject_duplicates`` + sahibin «eyni fənn» cütləri) birlikdə oxunur.
Kim SEÇİLƏ BİLMİR (səbəbi sətirdə yazılır): qayıbdan kəsilən (yalnız alt qrup), 25% limiti dolan (köhnə sistemdə
verilmiş 25% də sayılır — əks halda onun balının üstünə yazılardı), əsas imtahan balı yazılmayan, qəbzi yoxlanılan.
Qaydalar ``retake_document_chance.row_block``-dadır, nəticə riyaziyyatı isə ``finals.compute_final_result``-da.
"""

from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from . import finals, finals_batch, retake_chance, retake_document_chance, retake_rules
from .exam_eligibility import FAIL_REASON_BARRED, FAIL_REASON_EXAM, exempt_student_ids
from .exam_journal_scope import alias_subject_ids
from .models import (
    RETAKE_ACTIVE_STATUSES,
    Enrollment,
    ExamChanceGrant,
    ExamChanceReason,
    FinalGrade,
    RetakeActorRole,
    RetakeApplication,
    RetakeEventAction,
    RetakeKind,
    RetakeStatus,
    StudentAcademicRecord,
    Subject,
)
from .models.academic import AcademicStatus
from .models.retake import consumes_attempt
from .retake_services import lock, transition
from .subject_duplicates import normalized_subject_key

_CTX = "registrar.retake_exam"

#: Bu statuslarda şans qüvvədədir (``retake_results.RESULT_ACCEPTING`` ilə eyni).
OPEN_CHANCE_STATUSES = (RetakeStatus.EXAM_GRANTED, RetakeStatus.COMPLETED)


def subject_ids(organization, subject_id) -> set:
    """Fənn + onun eyni adlı (normallaşdırılmış) kartları + sahibin «eyni fənn» cütləri."""
    if organization is None or not subject_id:
        return set()
    rows = list(Subject.objects.filter(organization=organization).values_list("pk", "name"))
    own = next((name for pk, name in rows if str(pk) == str(subject_id)), None)
    if own is None:
        return set()
    key = normalized_subject_key(own)
    found = {pk for pk, name in rows if str(pk) == str(subject_id) or (key and normalized_subject_key(name) == key)}
    return found | alias_subject_ids(organization, subject_id)


def _enrollments(organization, ids, student_ids=None, *, enrolled_only=True) -> list:
    """Fənnin qeydiyyatları. Qiymət sxemi olmayan jurnalda nə giriş, nə imtahan balı ola bilər — hesablanmır (əks
    halda siyahını açmaq hər boş jurnala sxem yazardı, ``gradebook.ensure_assessment_scheme``)."""
    queryset = Enrollment.objects.filter(
        organization=organization,
        offering__subject_id__in=ids,
        offering__assessment_scheme__isnull=False,
    )
    if enrolled_only:
        students = StudentAcademicRecord.objects.filter(
            organization=organization, is_active=True, status=AcademicStatus.ENROLLED
        )
        queryset = queryset.filter(student__is_active=True, student_id__in=students.values("student_id"))
    if student_ids is not None:
        queryset = queryset.filter(student_id__in=student_ids)
    return list(
        queryset.exclude(status=Enrollment.Status.DROPPED)
        .select_related(
            "student",
            "offering",
            "offering__subject",
            "offering__period",
            "offering__group",
            "offering__assessment_scheme",
        )
        .order_by("offering__period__start_date", "pk")
    )


def _latest(enrollments, results, graded_offerings) -> dict:
    """``student_id`` → (qeydiyyat, kəsrdirmi); fənni keçmiş tələbə düşmür.

    Balı yazılmamış tələbə yalnız BİTMİŞ dövrdə, qrup yoldaşlarının balı varsa göstərilir (imtahan olub, onunki
    boşdur); gedən semestrin hələ imtahan verməmiş tələbəsi kəsr deyil."""
    today = timezone.localdate()
    passed = {e.student_id for e in enrollments if results[e.pk]["passed"]}
    failed, ungraded = {}, {}
    for enrollment in enrollments:
        if enrollment.student_id in passed:
            continue
        if results[enrollment.pk]["failed"]:
            failed[enrollment.student_id] = enrollment
        elif enrollment.offering_id in graded_offerings and enrollment.offering.period.end_date < today:
            ungraded[enrollment.student_id] = enrollment
    chosen = {student_id: (enrollment, False) for student_id, enrollment in ungraded.items()}
    chosen.update({student_id: (enrollment, True) for student_id, enrollment in failed.items()})
    return chosen


def _reason_label(result, *, failed) -> str:
    if not failed:
        return pgettext(_CTX, "Əsas imtahan balı yoxdur")
    if result["fail_reason"] == FAIL_REASON_BARRED:
        return pgettext(_CTX, "Qayıbdan kəsilib")
    if result["fail_reason"] == FAIL_REASON_EXAM:
        return pgettext(_CTX, "İmtahandan kəsilib")
    return pgettext(_CTX, "Yekun bal çatmır")


def _legacy_retake(result, applications) -> bool:
    """Köhnə sistemdə verilmiş 25% (müraciətsiz ``ResitRecord``) — bir istifadə olunmuş cəhd."""
    return bool(result["resit_done"]) and not any(consumes_attempt(a) for a in applications)


def _retake_score(result):
    return result["resit"].resit_score if result["resit_done"] else None


def _period_label(period) -> str:
    """«2025/2026 Yaz» — köhnə dövrlərin adında tədris ili yoxdur."""
    year = period.academic_year or ""
    return period.name if not year or year in period.name else f"{year} {period.name}"


def _build_row(enrollment, result, *, failed, applications, limit) -> dict:
    active = next((a for a in applications if a.status in RETAKE_ACTIVE_STATUSES), None)
    legacy = _legacy_retake(result, applications)
    used = sum(1 for a in applications if consumes_attempt(a)) + int(legacy)
    if not failed:
        block = pgettext(_CTX, "Əvvəlcə əsas imtahan balı yazılmalıdır.")
    else:
        block = retake_document_chance.row_block(
            {
                "fail_reason": result["fail_reason"],
                "active": active,
                "attempts_used": used,
                "attempts_limit": limit,
            }
        )
    student = enrollment.student
    return {
        "enrollment": enrollment,
        "student_id": student.pk,
        "name": (student.get_full_name() or "").strip() or student.username,
        "username": student.username,
        "group": getattr(enrollment.offering.group, "name", "") or "",
        "period": _period_label(enrollment.offering.period),
        "subject_code": enrollment.offering.subject.code,
        "exam_score": result["exam_score"],
        "retake_score": _retake_score(result),
        "total": result["total"] if failed else None,
        "reason": _reason_label(result, failed=failed),
        "block": block,
        "permission": retake_document_chance.active_permission(applications),
    }


def roster(*, organization, subject_id, student_ids=None, enrolled_only=True) -> list:
    """Fəndən kəsilmiş tələbələr — seçilə bilənlər (``block`` boş) yuxarıda, sonra qrup və ad üzrə.

    ``student_ids`` — yalnız bu tələbələr (saxlama anının yoxlaması); qayda eynidir. ``enrolled_only=False`` — məzun /
    xaric olunmuş tələbə də hesablanır (məzun qrupun siyahısı, toplu)."""
    ids = subject_ids(organization, subject_id)
    if not ids:
        return []
    enrollments = _enrollments(organization, ids, student_ids, enrolled_only=enrolled_only)
    if not enrollments:
        return []
    batch = finals_batch.build(enrollments, organization=organization)
    exempt = exempt_student_ids(organization, {e.student_id for e in enrollments})
    results = {
        e.pk: finals.compute_final_result(
            enrollment=e, organization=organization, exempt=e.student_id in exempt, batch=batch
        )
        for e in enrollments
    }
    graded = set(
        FinalGrade.objects.filter(
            enrollment__offering_id__in={e.offering_id for e in enrollments}, exam_score__isnull=False
        ).values_list("enrollment__offering_id", flat=True)
    )
    chosen = _latest(enrollments, results, graded)
    applications = defaultdict(list)
    for application in RetakeApplication.objects.filter(
        organization=organization, subject_id__in=ids, student_id__in=list(chosen)
    ).order_by("created_at"):
        applications[application.student_id].append(application)
    limit = retake_rules.max_attempts()
    rows = [
        _build_row(
            enrollment,
            results[enrollment.pk],
            failed=failed,
            applications=applications.get(student_id, []),
            limit=limit,
        )
        for student_id, (enrollment, failed) in chosen.items()
    ]
    rows.sort(key=lambda row: (bool(row["block"]), row["group"], row["name"]))
    return rows


def score_text(value) -> str:
    """«32», «16.5» — sondakı sıfırlarsız; bal yoxdursa ""."""
    return "" if value is None else format(Decimal(value).normalize(), "f")


# ── şans ─────────────────────────────────────────────────────────────────────


def no_permission_message() -> str:
    return pgettext(_CTX, "25% icazəsi yoxdur — əvvəlcə «Yenidən imtahan cəhdi» bölməsində icazə verin.")


def permitted_student_ids(*, organization, subject_id, student_ids) -> set:
    """Fənn (və eyni adlı kartları) üzrə qüvvədə olan 25% icazəsi olan tələbələr."""
    return set(
        RetakeApplication.objects.filter(
            organization=organization,
            subject_id__in=subject_ids(organization, subject_id),
            student_id__in=list(student_ids),
            kind=RetakeKind.RETAKE_25,
            status__in=retake_document_chance.ADMITTED_STATUSES,
        ).values_list("student_id", flat=True)
    )


def _locked_permission(row, organization):
    """Sətrin icazəsi, kilid altında təzə oxunmuş; bu arada bağlanıbsa ``ValidationError``."""
    from django.core.exceptions import ValidationError

    application = lock(row["permission"].pk, organization) if row["permission"] is not None else None
    if application is None or application.status not in retake_document_chance.ADMITTED_STATUSES:
        raise ValidationError(no_permission_message())
    return application


def grant(*, organization, exam, rows, actor, request=None) -> list:
    """Seçilmiş sətirlərin icazəsini imtahana bağla → ``[(sətir, səbəb), …]`` əlavə olunmayanlar.

    Hər tələbə öz savepoint-indədir: siyahı açılandan bəri qaydası dəyişmiş (məsələn, balı düzəlmiş) tələbə
    qalanların şansını ləğv etmir. ``exam`` — ``retake_chance.record`` lüğəti (id, başlıq, növ, kateqoriya, fənn)."""
    from django.core.exceptions import ValidationError

    refused = []
    for row in rows:
        student = row["enrollment"].student
        cleaned = {
            "reason": ExamChanceReason.RETAKE_25,
            "reference_number": "",
            "reference_date": None,
            "note": "",
            "document": None,
            "payment_receipt": None,
            "documented": {},
        }
        try:
            with transaction.atomic():
                cleaned["applications"] = {student.pk: _locked_permission(row, organization)}
                retake_chance.record(
                    organization=organization,
                    exam=exam,
                    students=[student],
                    cleaned=cleaned,
                    extra=1,
                    actor=actor,
                    request=request,
                )
        except ValidationError as exc:
            refused.append((row, " ".join(exc.messages)))
    return refused


def _chances(exam_ids):
    return ExamChanceGrant.objects.filter(
        exam_id__in=list(exam_ids), reason=ExamChanceReason.RETAKE_25, application__isnull=False
    )


def granted_student_ids(exam_id) -> set:
    """İmtahan üzrə şansı qüvvədə olan tələbələr."""
    return set(
        _chances([exam_id]).filter(application__status__in=OPEN_CHANCE_STATUSES).values_list("student_id", flat=True)
    )


def open_chance_exam_ids(*, student, exam_ids) -> set:
    """``exam_ids``-dən bu tələbənin 25% şansının qüvvədə olduğu imtahanlar."""
    exam_ids = list(exam_ids)
    if student is None or not exam_ids:
        return set()
    return set(
        _chances(exam_ids)
        .filter(student=student, application__status__in=OPEN_CHANCE_STATUSES)
        .values_list("exam_id", flat=True)
    )


def attempt_has_chance(*, student, subject_id, organization, attempt) -> bool:
    """Cəhd 25% şansına bağlıdırmı — balın hara yazılacağını həll edən körpü qaydasının özü."""
    from .retake_results import application_for_attempt

    return (
        application_for_attempt(student=student, subject_id=subject_id, organization=organization, attempt=attempt)
        is not None
    )


def pending_exam_ids(*, organization, student_ids) -> dict:
    """``student_id`` → nəticəsi hələ yazılmamış şansının imtahan id-ləri (başqa 25% imtahanına seçilibmi)."""
    found = defaultdict(set)
    rows = ExamChanceGrant.objects.filter(
        organization=organization,
        student_id__in=list(student_ids),
        reason=ExamChanceReason.RETAKE_25,
        application__status=RetakeStatus.EXAM_GRANTED,
    ).values_list("student_id", "exam_id")
    for student_id, exam_id in rows:
        found[student_id].add(exam_id)
    return found


@transaction.atomic
def release(*, organization, exam_id, student_ids, actor, request=None) -> None:
    """İmtahandan çıxarılan tələbənin şansını bağla (cəhdi olmadığını çağıran yoxlayıb).

    Yalnız bu imtahanın AÇDIĞI müraciət geri götürülür; ödənişli və ya başqa imtahana da bağlı müraciət olduğu kimi
    qalır — tələbə onunla başqa 25% imtahanına seçilə bilər."""
    grants = _chances([exam_id]).filter(organization=organization, student_id__in=list(student_ids))
    for application_id in set(grants.values_list("application_id", flat=True)):
        application = lock(application_id, organization)
        opened_here = (application.eligibility or {}).get(
            retake_document_chance.BASIS_KEY
        ) == retake_document_chance.BASIS_EXAM
        elsewhere = ExamChanceGrant.objects.filter(application=application).exclude(exam_id=exam_id).exists()
        if application.status != RetakeStatus.EXAM_GRANTED or not opened_here or elsewhere:
            continue
        transition(
            application,
            RetakeStatus.WITHDRAWN,
            action=RetakeEventAction.WITHDRAWN,
            actor=actor,
            role=RetakeActorRole.EXAM_CENTER,
            note=pgettext(_CTX, "Tələbə 25% təkrar imtahanın siyahısından çıxarıldı."),
            metadata={"exam_id": exam_id},
            request=request,
        )


__all__ = [
    "attempt_has_chance",
    "grant",
    "granted_student_ids",
    "no_permission_message",
    "open_chance_exam_ids",
    "pending_exam_ids",
    "permitted_student_ids",
    "release",
    "roster",
    "score_text",
    "subject_ids",
]
