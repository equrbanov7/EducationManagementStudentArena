"""«İmtahan şansı ver» əməlinin RƏSMİ qeydi — səbəb növü, əsas (əmr №/tarix), qeyd (sahib 2026-10-18).

Sahib: «Granting a re-attempt must target concrete student(s) and require a reason type». Səbəb siyahısı
sabitdir (``ExamChanceReason``):

* **25% müraciəti** — yalnız həmin fənn üzrə ödənişi TƏSDİQLƏNMİŞ və BURAXILMIŞ 25% müraciəti olan tələbəyə;
  müraciət qeydə bağlanır və ``admitted`` → ``exam_granted`` olur. 2026-12-10 (sahib): bal ekranının dialoqu
  qeydiyyatı (``enrollments``) ötürəndə belə müraciət olmadan da verilir — ödənişsiz müraciət açılır
  (``retake_document_chance``);
  2026-12-24 (sahib): səbəbin yazılması məcburidir — heyətin verdiyi hər 25% şansında;
* **Universitet güzəşti** — əmr / sərəncam № + tarix + qeyd məcburidir;
* **Texniki problem**, **Apellyasiya qərarı**, **Digər** — qeyd məcburidir.

Əsas SƏNƏD (əmr / sərəncam / ərizə — PDF / Word / şəkil, 10 MB) KÖNÜLLÜDÜR (sahib 2026-12-23; 2026-10-24-dən məcburi idi).
Fayl bir dəfə yazılır; eyni təqdimatda seçilmiş bütün tələbələrin qeydləri həmin yolu paylaşır.
Qeyd / əmr qaydaları qalır.

Yazılı, test və praktiki (kod) imtahanlar üçün eynidir — imtahan növü qeydə snapshot kimi düşür. Exams
modulu registrar-ı çağırır (əksinə yox): imtahan ``exam`` lüğəti kimi gəlir (id, başlıq, növ, kateqoriya,
fənn). Qeyd append-only ``ExamChanceGrant`` sətridir və tələbənin 25% izində görünür.
"""

from __future__ import annotations

import datetime

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils.translation import pgettext

from core import superadmin_waiver
from core.audit import log_action
from core.constants import AuditAction
from core.upload_security import validate_uploaded_file

from . import retake_decisions, retake_document_chance, retake_files
from .models import ExamChanceGrant, ExamChanceReason, Subject
from .models.retake import CHANCE_DOCUMENT_EXTENSIONS, RETAKE_FILE_EXTENSIONS, RETAKE_FILE_MAX_MB
from .retake_services import actor_label

_CTX = "registrar.retake"

NOTE_MIN = 10

#: Səbəb → (əmr №/tarix məcburidir?, qeyd məcburidir?)
REQUIREMENTS = {
    ExamChanceReason.RETAKE_25: (False, True),  # sahib 2026-12-24: «səbəb yazma məcburi, sənəd könüllü»
    ExamChanceReason.UNIVERSITY: (True, True),
    ExamChanceReason.TECHNICAL: (False, True),
    ExamChanceReason.APPEAL: (False, True),
    ExamChanceReason.OTHER: (False, True),
}


#: Kağız üzərində keçirilmiş təkrar imtahan (sahib 2026-12-23): keçmiş semestrin imtahanı sistemdə yoxdur, cəhd açılmır.
PAPER_EXAM_ID = 0


def paper_exam(offering):
    """Kağız təkrar imtahanın qeyd lüğəti — yalnız BİTMİŞ semestrdə, yoxdursa ``None``.

    Məzun qrupda kəsilən tələbənin 25% balını yazmaq üçündür; cari semestrdə imtahan sistemdən seçilir."""
    from .exam_score_period_lock import offering_is_locked

    if not offering_is_locked(offering):
        return None
    return {
        "id": PAPER_EXAM_ID,
        "title": pgettext(_CTX, "Kağız üzərində təkrar imtahan"),
        "exam_type": "written",
        "category": "final",
        "subject_id": offering.subject_id,
    }


def permission_exam(offering) -> dict:
    """«Yalnız icazə» (sahib 2026-12-23): 25% imtahanı hələ yaradılmayıb — müraciət ``admitted`` qalır, cəhd açılmır.

    İmtahan Mərkəzi «Təkrar imtahan (25%)» imtahanını yaradanda yalnız icazəsi olan tələbəni seçə bilir
    (``retake_exam_roster``); icazə həmin anda imtahana bağlanır."""
    return {
        "id": PAPER_EXAM_ID,
        "title": pgettext(_CTX, "25% təkrar imtahana icazə"),
        "exam_type": "",
        "category": "final",
        "subject_id": offering.subject_id,
        "permission_only": True,
    }


def check_no_permission(*, organization, exam, students) -> None:
    """Eyni icazə ikinci dəfə verilmir (qüvvədə olan icazə onsuz da imtahana seçilməyə bəs edir)."""
    from .retake_exam_roster import permitted_student_ids

    permitted = permitted_student_ids(
        organization=organization, subject_id=exam["subject_id"], student_ids=[s.pk for s in students]
    )
    names = [(s.get_full_name() or "").strip() or s.username for s in students if s.pk in permitted]
    if names:
        raise ValidationError(
            pgettext(_CTX, "Bu fənn üzrə 25% icazəsi artıq var: {names}.").format(names=", ".join(names[:5]))
        )


def grantable_applications(*, organization, student_ids) -> dict:
    """``student_id`` → «25% müraciəti» səbəbi ilə şans verilə bilən müraciətlər (tək sorğu)."""
    return retake_decisions.grantable_applications(organization=organization, student_ids=student_ids)


def document_block(enrollment) -> str:
    """Sənədlə 25 % şansı bu qeydiyyata verilə bilməzsə səbəb (bal ekranının dialoqu üçün)."""
    return retake_document_chance.block_reason(enrollment)


def document_hint() -> str:
    return retake_document_chance.hint_message()


def is_document_based(application) -> bool:
    return retake_document_chance.is_document_based(application)


def reason_choices() -> list:
    return [(value, label) for value, label in ExamChanceReason.choices]


def _clean_date(raw):
    if isinstance(raw, datetime.date):
        return raw
    text = str(raw or "").strip()
    if not text:
        return None
    try:
        return datetime.date.fromisoformat(text)
    except ValueError:
        raise ValidationError(pgettext(_CTX, "Əmr tarixi düzgün deyil.")) from None


def _clean_document(document):
    """Əsas sənəd könüllüdür; verilibsə PDF / Word / şəkil, 10 MB, imza-MIME yoxlaması (``core.upload_security``)."""
    if not document or not getattr(document, "name", ""):
        return None
    validate_uploaded_file(document, allowed_extensions=CHANCE_DOCUMENT_EXTENSIONS, max_size_mb=RETAKE_FILE_MAX_MB)
    if hasattr(document, "seek"):
        document.seek(0)
    return document


def _clean_receipt(receipt):
    """Ödəniş çeki İSTƏYƏ BAĞLIDIR (sahib 2026-12-13); verilibsə PDF / şəkil, 10 MB, imza-MIME yoxlaması."""
    if not receipt or not getattr(receipt, "name", ""):
        return None
    validate_uploaded_file(receipt, allowed_extensions=RETAKE_FILE_EXTENSIONS, max_size_mb=RETAKE_FILE_MAX_MB)
    if hasattr(receipt, "seek"):
        receipt.seek(0)
    return receipt


def validate(
    *,
    organization,
    exam,
    students,
    reason,
    reference_number="",
    reference_date=None,
    note="",
    document=None,
    payment_receipt=None,
    actor=None,
    enrollments=None,
) -> dict:
    """Səbəbin tələblərini yoxla; ``{"reason", "reference_number", "reference_date", "note", "document",
    "applications"}``.

    ``actor`` superadmindirsə (sahib 2026-10-27) sənəd / əmr / qeyd İSTƏYƏ BAĞLIDIR: boş qeyd avtomatik
    «Superadmin düzəlişi — sənədsiz» mətni, boş əmr — «SA-…» nömrəsi + bu gün ilə dolur (25% müraciəti qaydası qalır).

    ``enrollments`` (``student_id`` → ``Enrollment``, bal ekranı) verilibsə ödənişli müraciəti olmayan tələbəyə
    25 % şansı heyətin qərarı ilə verilir (``cleaned["documented"]``).
    """
    if reason not in ExamChanceReason.values:
        raise ValidationError(pgettext(_CTX, "Cəhdin əsasını seçin."))
    students = [s for s in students if getattr(s, "pk", None)]
    if not students:
        raise ValidationError(pgettext(_CTX, "Ən azı bir tələbə seçilməlidir."))
    needs_reference, needs_note = REQUIREMENTS[reason]
    number = str(reference_number or "").strip()[:80]
    date = _clean_date(reference_date)
    text = str(note or "").strip()[:2000]
    waived = superadmin_waiver.waives(actor) and not (document and getattr(document, "name", ""))
    if waived:
        text = superadmin_waiver.stamp(text, actor)[:2000]
        if needs_reference:
            number, date = number or superadmin_waiver.order_number(), date or superadmin_waiver.order_date()
    if needs_reference and (not number or date is None):
        raise ValidationError(pgettext(_CTX, "Universitet güzəşti üçün əmr / sərəncam nömrəsi və tarixi məcburidir."))
    if needs_note and len(text) < NOTE_MIN:
        raise ValidationError(pgettext(_CTX, "Bu səbəb üçün qeyd məcburidir (ən azı {n} simvol).").format(n=NOTE_MIN))
    document = _clean_document(document)
    applications: dict = {}
    documented: dict = {}
    if reason == ExamChanceReason.RETAKE_25:
        if exam.get("category") != "final":
            raise ValidationError(pgettext(_CTX, "25% müraciəti yalnız yekun (final) imtahan üçün cəhd hüququ verir."))
        grantable = retake_decisions.grantable_applications(
            organization=organization, student_ids=[s.pk for s in students]
        )
        missing = []
        for student in students:
            match = next(
                (a for a in grantable.get(student.pk, []) if a.subject_id == exam.get("subject_id")),
                None,
            )
            if match is not None:
                applications[student.pk] = match
            elif student.pk in (enrollments or {}):
                documented[student.pk] = enrollments[student.pk]
            else:
                missing.append((student.get_full_name() or "").strip() or student.username)
        if missing:
            raise ValidationError(
                pgettext(
                    _CTX,
                    "Bu fənn üzrə ödənişi təsdiqlənmiş və buraxılmış 25% müraciəti yoxdur: {names}.",
                ).format(names=", ".join(missing[:5]))
            )
        for enrollment in documented.values():
            retake_document_chance.check(enrollment)
    return {
        "reason": reason,
        "reference_number": number,
        "reference_date": date,
        "note": text,
        "document": document,
        "payment_receipt": _clean_receipt(payment_receipt),
        "applications": applications,
        "documented": documented,
        "basis": retake_document_chance.BASIS if document else retake_document_chance.BASIS_DECISION,
    }


@transaction.atomic
def record(*, organization, exam, students, cleaned, extra, actor, request=None) -> list:
    """Hər tələbə üçün bir append-only qeyd; 25% səbəbində müraciət ``exam_granted`` olur."""
    subject_id = exam.get("subject_id")
    if subject_id and not Subject.objects.filter(pk=subject_id, organization=organization).exists():
        subject_id = None
    document = cleaned.get("document")
    document_name = str(getattr(document, "name", "") or "")[:255]
    receipt = cleaned.get("payment_receipt")
    receipt_name = str(getattr(receipt, "name", "") or "")[:255]
    rows = []
    with retake_files.discard_on_error():
        for student in students:
            rows.append(
                _record_one(
                    organization=organization,
                    exam=exam,
                    student=student,
                    subject_id=subject_id,
                    cleaned=cleaned,
                    extra=extra,
                    actor=actor,
                    request=request,
                    # Fayl ilk sətirdə storage-ə yazılır; qalanları eyni yolu paylaşır (təkrar nüsxə yox).
                    document=rows[0].document.name if rows else document,
                    document_name=document_name,
                    # Ödəniş çeki istəyə bağlıdır — yoxdursa boş qalır; varsa da eyni yolu paylaşır.
                    payment_receipt=(rows[0].payment_receipt.name or None) if rows else receipt,
                    payment_receipt_name=receipt_name,
                )
            )
    return rows


def _record_one(
    *, organization, exam, student, subject_id, cleaned, extra, actor, request, document, document_name,
    payment_receipt=None, payment_receipt_name="",
):  # fmt: skip
    application = cleaned["applications"].get(student.pk)
    enrollment = (cleaned.get("documented") or {}).get(student.pk)
    if application is None and enrollment is not None:
        application = retake_document_chance.open_application(
            enrollment=enrollment,
            actor=actor,
            note=cleaned["note"],
            request=request,
            basis=cleaned.get("basis") or retake_document_chance.BASIS,
        )
    grant = ExamChanceGrant.objects.create(
        organization=organization,
        student=student,
        subject_id=subject_id,
        exam_id=int(exam["id"]),
        exam_title=str(exam.get("title") or "")[:300],
        exam_type=str(exam.get("exam_type") or "")[:20],
        exam_category=str(exam.get("category") or "")[:20],
        reason=cleaned["reason"],
        reference_number=cleaned["reference_number"],
        reference_date=cleaned["reference_date"],
        note=cleaned["note"],
        document=document or "",
        document_name=document_name,
        payment_receipt=payment_receipt or "",
        payment_receipt_name=payment_receipt_name,
        application=application,
        extra_attempts=max(1, int(extra or 1)),
        granted_by=actor,
        granted_by_name=actor_label(actor),
    )
    if not isinstance(document, str):
        retake_files.track(grant.document)
    if payment_receipt is not None and not isinstance(payment_receipt, str):
        retake_files.track(grant.payment_receipt)
    # Yazılmış səbəb və sənədin adı audit jurnalında qalır (sahib 2026-12-24) — tələbəyə göstərilmir.
    log_action(
        AuditAction.CREATE,
        user=actor,
        organization=organization,
        obj=grant,
        reason="exam_chance_granted",
        request=request,
        resource_type="exam_chance_grant",
        resource_id=str(grant.pk),
        new_values={
            "student_id": student.pk,
            "chance_reason": grant.reason,
            "note": grant.note,
            "document": document_name,
            "document_url": grant.document.url if grant.document else "",  # cədvəldə yox, yalnız auditdə (2026-12-24)
            "exam_id": grant.exam_id,
            "exam_title": grant.exam_title,
        },
    )
    if application is not None and not exam.get("permission_only"):
        retake_decisions.mark_exam_granted(application=application, actor=actor, grant=grant, request=request)
    return grant


#: Eyni şansın təkrarı (ikiqat klik / şəbəkə təkrarı / replay) bu pəncərədə yeni qeyd yaratmır (pentest 2026-12-09).
REPLAY_WINDOW_SECONDS = 60


def lock_applications(cleaned) -> None:
    """25% müraciətlərini ``FOR UPDATE`` kilidlə və hələ də verilə bilən olduğunu TƏZƏ sətirdən yoxla.

    Çağıran tranzaksiyanın içindədir (``exam_chance_grant.grant``)."""
    from .models import RetakeApplication, RetakeKind, RetakeStatus

    applications = list((cleaned.get("applications") or {}).values())
    if not applications:
        return
    fresh = set(
        RetakeApplication.objects.select_for_update()
        .filter(
            pk__in=[a.pk for a in applications],
            kind=RetakeKind.RETAKE_25,
            status__in=(RetakeStatus.ADMITTED, RetakeStatus.EXAM_GRANTED),
            payment_verified_at__isnull=False,
        )
        .order_by("pk")
        .values_list("pk", flat=True)
    )
    if len(fresh) != len({a.pk for a in applications}):
        raise ValidationError(
            pgettext(_CTX, "Bu fənn üzrə ödənişi təsdiqlənmiş və buraxılmış 25% müraciəti yoxdur: {names}.").format(
                names="—"
            )
        )


def recent_duplicates(*, organization, exam, students, reason) -> dict:
    """``student_id`` → eyni imtahan + səbəb üzrə son ``REPLAY_WINDOW_SECONDS`` saniyədə verilmiş qeyd."""
    from django.utils import timezone

    since = timezone.now() - datetime.timedelta(seconds=REPLAY_WINDOW_SECONDS)
    rows = ExamChanceGrant.objects.filter(
        organization=organization,
        student_id__in=[s.pk for s in students],
        exam_id=int(exam["id"]),
        reason=reason,
        created_at__gte=since,
    ).order_by("-created_at")
    if not int(exam["id"]):  # kağız imtahan və «yalnız icazə» 0-dır — növ və fənnə görə ayrılır
        rows = rows.filter(exam_type=str(exam.get("exam_type") or ""), subject_id=exam.get("subject_id"))
    found: dict = {}
    for row in rows:
        found.setdefault(row.student_id, row)
    return found


def recent(*, organization, limit=15) -> list:
    return list(
        ExamChanceGrant.objects.filter(organization=organization)
        .select_related("student", "application")
        .order_by("-created_at")[:limit]
    )


def totals(*, organization) -> dict:
    from django.db.models import Count, Sum

    data = ExamChanceGrant.objects.filter(organization=organization).aggregate(
        n=Count("id"), students=Count("student_id", distinct=True), attempts=Sum("extra_attempts")
    )
    return {"count": data["n"] or 0, "students": data["students"] or 0, "attempts": data["attempts"] or 0}


__all__ = [
    "NOTE_MIN",
    "PAPER_EXAM_ID",
    "check_no_permission",
    "permission_exam",
    "REQUIREMENTS",
    "REPLAY_WINDOW_SECONDS",
    "document_block",
    "document_hint",
    "is_document_based",
    "grantable_applications",
    "lock_applications",
    "paper_exam",
    "reason_choices",
    "recent",
    "recent_duplicates",
    "record",
    "totals",
    "validate",
]
