"""«İmtahan balının daxil edilməsi» — tələbənin adına klik → «İmtahan şansı» dialoqu (sahib 2026-12-09).

Sahib: səhifədən çıxmadan tələbəyə imtahan şansı vermək — SƏBƏB seçimdən: «25% müraciəti» (YALNIZ final), sistemin
mövcud səbəb kataloqu (``ExamChanceReason``: universitet güzəşti, texniki problem, apellyasiya qərarı) və sonda
«Digər» (sərbəst mətn məcburi). Əsas sənəd KÖNÜLLÜDÜR (sahib 2026-12-23; PDF / Word / şəkil, 10 MB, imza yoxlaması).
Yenidən imtahan şansı həm midterm, həm final üçündür; 25 % yalnız final (sahib 2026-12-09 düzəlişi).
2026-12-10 (sahib): «25% müraciəti» ödənişi təsdiqlənmiş müraciət olmadan da seçilir — onda tələbəyə ödənişsiz
25 % müraciəti açılır (``registrar.retake_document_chance``).

``GET  /accounts/imtahan-bali/sans/?offering=&enrollment=&assessment=final|midterm[&org=]`` — dialoqun JSON-u;
``POST`` eyni ünvan (multipart): ``exam_id``, ``reason``, ``reference_number`` / ``reference_date``, ``note``,
``document``.

YAZI YOLU YENİ DEYİL: ``services.exam_chance_grant.grant`` — «İmtahan şansı ver» bölməsinin özü (``SECURE_EXAM_
CATEGORIES`` = final + midterm; səbəb / sənəd qaydası; cəhd + yeni PIN + bilet; audit; tələbə bildirişi; 25 %-də
müraciət ``exam_granted``). Qapılar:

* oxu — bal ekranı ilə eyni (``final_score.entry`` + jurnal aktorun əhatəsində);
* yazı — üstəlik ``exam_center.decide`` («İmtahan şansı ver» bölməsi ilə eyni), view-as rejimində yazı yoxdur;
* imtahan — həmin fənnin silinməmiş, bu komponentə (final / midterm) aid imtahanı (bu jurnala bağlananlar əvvəldə);
* 2026-12-23 (sahib): bitmiş semestrin (məzun qrupun) imtahanı sistemdə yoxdur — 25 % səbəbində «Kağız üzərində
  təkrar imtahan» da seçilir (``retake_chance.paper_exam``): cəhd / PIN açılmır;
* 25 % midterm-də rədd olunur (burada və ``retake_chance.validate``-də).

Bal heç vaxt yazılmır / silinmir. Geri alma YOXDUR: şans qeydi append-only-dir və «İmtahan şansı ver» bölməsində də
geri alma yoxdur (cəhdin geri alınması yalnız 25 % müraciətinin rəsmi bağlanmasında — ``retake_closure``).
"""

from __future__ import annotations

from uuid import UUID

from django.apps import apps as django_apps
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied, ValidationError
from django.http import JsonResponse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.http import require_http_methods

from apps.accounts.services import exam_chance_grant
from apps.accounts.services.exam_center_decide import can_exam_center_decide
from apps.exams.models import Exam
from apps.exams.public import SecondChanceError
from apps.registrar.public import exam_score_retake, retake_chance
from core.media_urls import protected_media_url

from ._helpers import _get_active_organization
from .exam_score_draft import _resolve
from .exam_score_entry import _can_manage

ExamChanceReason = retake_chance.ExamChanceReason
RetakeStatus = exam_score_retake.RetakeStatus

_CTX = "accounts.exam_score_chance"
FINAL = "final"
ASSESSMENTS = ("final", "midterm")
ACCEPT = ".pdf,.doc,.docx,.jpg,.jpeg,.png"


def _bad(message, status=400):
    return JsonResponse({"ok": False, "error": str(message)}, status=status)


def midterm_message() -> str:
    return pgettext(_CTX, "25% təkrar imtahan yalnız yekun (final) imtahana aiddir — midterm üçün verilmir.")


def _target(request, params):
    """``(offering, assessment, enrollment)`` və ya ``JsonResponse`` (xəta)."""
    organization = _get_active_organization(request)
    if not _can_manage(request.user, organization):
        return _bad(pgettext(_CTX, "Bu əməliyyat üçün icazəniz yoxdur."), status=403)
    assessment = str(params.get("assessment") or FINAL).strip()
    if assessment not in ASSESSMENTS:
        return _bad(pgettext(_CTX, "İmtahan komponenti düzgün deyil."))
    offering, _ = _resolve(
        request, organization, {"offering": params.get("offering"), "org": params.get("org"), "assessment": assessment}
    )
    if offering is None:
        return _bad(pgettext(_CTX, "Fənn jurnalı tapılmadı."), status=404)
    try:
        enrollment_id = UUID(str(params.get("enrollment") or ""))
    except (TypeError, ValueError):
        return _bad(pgettext(_CTX, "Tələbə tapılmadı."), status=404)
    enrollment = (
        django_apps.get_model("registrar", "Enrollment")
        .objects.filter(pk=enrollment_id, offering=offering, organization_id=offering.organization_id)
        .select_related("student", "offering", "offering__subject", "organization")
        .first()
    )
    if enrollment is None:
        return _bad(pgettext(_CTX, "Tələbə bu jurnalda tapılmadı."), status=404)
    return offering, assessment, enrollment


def component_exams(offering, assessment) -> list:
    """Həmin fənnin silinməmiş ``assessment`` (final / midterm) imtahanları — bu jurnala bağlananlar əvvəldə."""
    exams = list(
        Exam.objects.filter(
            organization_id=offering.organization_id,
            subject_id=offering.subject_id,
            exam_type_extended=assessment,
            is_deleted=False,
        ).order_by("-start_datetime", "-pk")[:30]
    )
    linked = set()
    if exams:
        linked = set(
            Exam.objects.filter(pk__in=[e.pk for e in exams], journal_offerings=offering).values_list("pk", flat=True)
        )
    return sorted(exams, key=lambda exam: exam.pk not in linked)


def exam_row(exam) -> dict:
    start = exam.start_datetime
    return {
        "id": exam.pk,
        "title": exam.title,
        "type": exam.exam_type or "",
        "date": timezone.localtime(start).strftime("%d.%m.%Y") if start else "",
    }


def paper_option(offering, assessment):
    return retake_chance.paper_exam(offering) if assessment == FINAL else None


def _reference(grant) -> str:
    date = grant.reference_date.strftime("%d.%m.%Y") if grant.reference_date else ""
    return " · ".join(part for part in (grant.reference_number, date) if part)


def _grant_row(grant) -> dict:
    return {
        "date": timezone.localtime(grant.created_at).strftime("%d.%m.%Y %H:%M"),
        "reason": str(grant.get_reason_display()),
        "is_retake": grant.reason == ExamChanceReason.RETAKE_25,
        "category": grant.exam_category,
        "exam": grant.exam_title,
        "by": grant.granted_by_name or "—",
        "note": grant.note,
        "reference": _reference(grant),
        "document_url": protected_media_url(grant.document) if grant.document else "",
        "receipt_url": protected_media_url(grant.payment_receipt) if grant.payment_receipt else "",
        "extra": grant.extra_attempts,
        # Sənədsiz qeyd «Təkrar imtahan (25%)» növündən gəlir (2026-12-22) — «sənədlə» nişanı ona aid deyil.
        "by_document": bool(grant.document)
        and grant.reason == ExamChanceReason.RETAKE_25
        and retake_chance.is_document_based(grant.application),
    }


def _retake_option(enrollment) -> tuple:
    """``(why, hint)`` — 25 % şansı verilə bilməzsə ``why``; ödənişli müraciət yoxdursa izah (``hint``).

    Sahib 2026-12-10: ödənişi təsdiqlənmiş + buraxılmış müraciət olmadan da seçilir
    (``retake_chance.validate`` + ``retake_document_chance``); bağlı qalır yalnız qayda pozulanda (kəsr deyil,
    qayıb, cəhd limiti, qəbzi yoxlanılan müraciət)."""
    grantable = retake_chance.grantable_applications(
        organization=enrollment.organization, student_ids=[enrollment.student_id]
    ).get(enrollment.student_id, [])
    if any(application.subject_id == enrollment.offering.subject_id for application in grantable):
        return "", ""
    block = retake_chance.document_block(enrollment)
    return (block, "") if block else ("", retake_chance.document_hint())


def _reasons(enrollment, assessment) -> list:
    """Səbəb seçimi: 25 % (yalnız final) → mövcud kataloq → «Digər» sonda."""
    items = []
    for value, label in retake_chance.reason_choices():
        if value == ExamChanceReason.RETAKE_25 and assessment != FINAL:
            continue
        needs_reference, needs_note = retake_chance.REQUIREMENTS[value]
        why, hint = _retake_option(enrollment) if value == ExamChanceReason.RETAKE_25 else ("", "")
        items.append(
            {
                "value": value,
                "label": str(label),
                "needs_reference": needs_reference,
                "needs_note": needs_note,
                "is_retake": value == ExamChanceReason.RETAKE_25,
                "free_text": value in (ExamChanceReason.OTHER, ExamChanceReason.RETAKE_25),
                "disabled": bool(why),
                "why": why,
                "hint": hint,
            }
        )
    return sorted(items, key=lambda item: item["value"] == ExamChanceReason.OTHER)


def _row_state(enrollment, request, assessment):
    if assessment != FINAL:  # 25 % xanaları midterm-də yoxdur
        return None
    from apps.registrar.public import exam_score_entry as service

    row = {
        "enrollment": enrollment,
        "has_score": django_apps.get_model("registrar", "FinalGrade")
        .objects.filter(enrollment=enrollment, exam_score__isnull=False)
        .exists(),
    }
    can_appeal = service.exam_score_period_lock.change_permissions(request.user, enrollment.organization)[1]
    exam_score_retake.attach_rows([row], user=request.user, can_appeal=can_appeal)
    state = dict(row["rt"])
    state.pop("events", None)
    state["status_label"] = str(RetakeStatus(state["status"]).label) if state["status"] else ""
    return state


def _payload(request, offering, assessment, enrollment) -> dict:
    student = enrollment.student
    grants = (
        django_apps.get_model("registrar", "ExamChanceGrant")
        .objects.filter(organization_id=offering.organization_id, student=student, subject_id=offering.subject_id)
        .select_related("application")
        .order_by("-created_at")
    )
    paper = paper_option(offering, assessment)
    return {
        "ok": True,
        "assessment": assessment,
        "student": {"name": student.get_full_name() or student.username, "username": student.username},
        "can_grant": bool(can_exam_center_decide(request)),
        "exams": [exam_row(exam) for exam in component_exams(offering, assessment)],
        "paper_exam": {"id": paper["id"], "title": paper["title"], "date": ""} if paper else None,
        "reasons": _reasons(enrollment, assessment),
        "note_min": retake_chance.NOTE_MIN,
        "grants": [_grant_row(grant) for grant in grants[:30]],
        "row": _row_state(enrollment, request, assessment),
        "accept": ACCEPT,
    }


@login_required
@require_http_methods(["GET", "POST"])
def exam_score_chance(request):
    """GET — dialoqun məlumatı; POST — şans ver. Cavab həmişə JSON."""
    params = request.POST if request.method == "POST" else request.GET
    target = _target(request, params)
    if isinstance(target, JsonResponse):
        return target
    offering, assessment, enrollment = target
    if request.method == "GET":
        return JsonResponse(_payload(request, offering, assessment, enrollment))
    if getattr(request, "is_view_as", False):
        return JsonResponse({"ok": False, "view_as_blocked": True, "error": ""}, status=403)
    if not can_exam_center_decide(request):
        return _bad(pgettext(_CTX, "Şans vermək üçün qərar səlahiyyətiniz yoxdur."), status=403)
    try:
        message = _grant(request, offering, assessment, enrollment)
    except (ValidationError, SecondChanceError, PermissionDenied) as exc:
        messages = getattr(exc, "messages", None) or [str(exc)]
        return _bad("; ".join(str(m) for m in messages))
    return JsonResponse({**_payload(request, offering, assessment, enrollment), "message": message})


def _grant(request, offering, assessment, enrollment) -> str:
    reason = (request.POST.get("reason") or "").strip()
    if reason not in ExamChanceReason.values:
        raise ValidationError(pgettext(_CTX, "Şansın səbəbini seçin."))
    if reason == ExamChanceReason.RETAKE_25 and assessment != FINAL:
        raise ValidationError(midterm_message())
    exam_id = str(request.POST.get("exam_id") or "").strip()
    exam = next((e for e in component_exams(offering, assessment) if str(e.pk) == exam_id), None)
    if exam is None and reason == ExamChanceReason.RETAKE_25 and exam_id == str(retake_chance.PAPER_EXAM_ID):
        exam = paper_option(offering, assessment)
    if exam is None:
        raise ValidationError(pgettext(_CTX, "Bu fənnin həmin komponentə aid imtahanını seçin."))
    summary = exam_chance_grant.grant(
        request=request,
        organization=enrollment.organization,
        exam=exam,
        students=[enrollment.student],
        reason=reason,
        reference_number=request.POST.get("reference_number"),
        reference_date=request.POST.get("reference_date"),
        note=request.POST.get("note"),
        document=request.FILES.get("document"),
        payment_receipt=request.FILES.get("payment_receipt"),  # istəyə bağlı (sahib 2026-12-13)
        extra=1,
        # Sahib 2026-12-10: ödənişli müraciət yoxdursa da 25 % verilir — qeydiyyat bu dialoqdandır.
        enrollments={enrollment.student_id: enrollment} if reason == ExamChanceReason.RETAKE_25 else None,
    )
    if summary.get("duplicate"):
        return pgettext(_CTX, "Bu şans az öncə verilib — təkrar göndəriş yeni cəhd yaratmadı.")
    if reason == ExamChanceReason.RETAKE_25:
        return pgettext(_CTX, "25% təkrar imtahan şansı verildi — «Təkrar imtahan (25%)» xanası açıldı.")
    return pgettext(_CTX, "Yenidən imtahan şansı verildi (+%(n)s cəhd).") % {"n": summary["extra"]}


__all__ = ["component_exams", "exam_row", "exam_score_chance", "midterm_message", "paper_option"]
