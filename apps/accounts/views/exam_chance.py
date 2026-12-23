"""İmtahan Mərkəzi — «Yenidən imtahan cəhdi» bölməsinin view-u.

GET: profil SPA bölməsini render edir (sidebar itmir). POST: seçilmiş final / midterm imtahanı üzrə KONKRET
tələbələrə — bir neçəsinə birdən də — rəsmi şans verir. TƏK yazı yolu ``services.exam_chance_grant.grant``-dır (bal
ekranının dialoqu ilə eyni): səbəb qaydası, cəhd + yeni PIN + bilet, append-only qeyd, audit, bildiriş.

2026-12-23 (sahib): tələbələr jurnalın siyahısından işarələnir, «Şansı ver» pəncərəsi ``offering`` da göndərir —
onda 25% ödənişli müraciəti olmayan tələbəyə də verilir (qeydiyyat ötürülür) və bitmiş semestrdə «Kağız üzərində
təkrar imtahan» seçilir. AJAX sorğusuna cavab JSON-dur; adi forma göndərişi əvvəlki kimi yönləndirilir.
"""

from uuid import UUID

from django.contrib import messages
from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.http import Http404, HttpResponseForbidden, JsonResponse
from django.shortcuts import get_object_or_404, redirect
from django.urls import reverse
from django.utils.translation import pgettext

from apps.accounts.services import exam_chance_grant
from apps.accounts.services.exam_center_decide import can_exam_center_decide
from apps.exams.models import Exam
from apps.exams.public import SECURE_EXAM_CATEGORIES, SecondChanceError, is_exam_center_user
from apps.organizations.public import organization_user_queryset
from apps.registrar.public import retake_chance

from ._helpers import _append_query_params, _get_active_organization, _render_profile_section, _resolve_next_url

User = get_user_model()

#: Pəncərədə «imtahan sonra yaradılacaq» seçimi — yalnız 25% icazəsi (``retake_chance.permission_exam``).
PERMISSION_ONLY = "later"


def _collect_students(organization, student_ids=()):
    """Axtarışdan seçilmiş KONKRET tələbələr (hamısı org üzvlüyünə yoxlanır).

    2026-10-18 (sahib): şans yalnız konkret tələbə(lər)ə verilir — bütöv qrupa / ad siyahısına toplu şans
    forması götürüldü (hər tələbə axtarışdan seçilir və səbəb rəsmi qeydə düşür).
    """
    ids = [i for i in student_ids if str(i).isdigit()]
    if not ids:
        return []
    return list(organization_user_queryset(organization, queryset=User.objects.filter(pk__in=ids)).order_by("pk"))


def _keep_selection(next_url, post):
    """Xəta halında imtahan və seçilmiş tələbələr geri ön-doldurulur (2026-10-24)."""
    return _append_query_params(
        next_url,
        chance_exam=(post.get("exam_id") or "").strip(),
        chance_student=",".join(i for i in post.getlist("student_ids")[:20] if str(i).isdigit()),
        chance_focus="grant",
    )


def _is_ajax(request) -> bool:
    return request.headers.get("X-Requested-With") == "XMLHttpRequest"


def _journal(organization, raw_id):
    """Pəncərənin göndərdiyi jurnal (``offering``); boşdursa ``None`` (köhnə forma), yaddırsa 404."""
    from apps.registrar.models import CourseOffering

    if not raw_id:
        return None
    try:
        offering_id = UUID(raw_id)
    except ValueError as exc:
        raise Http404 from exc
    return get_object_or_404(
        CourseOffering.objects.select_related("subject", "period"), pk=offering_id, organization=organization
    )


def _enrollments(offering, students) -> dict:
    """``student_id`` → qeydiyyat; hamısı jurnalın aktiv tələbəsi olmalıdır."""
    from apps.registrar.models import Enrollment

    found = {
        enrollment.student_id: enrollment
        for enrollment in Enrollment.objects.filter(
            offering=offering, student__in=students, status=Enrollment.Status.ENROLLED
        ).select_related("student", "offering", "offering__subject", "organization")
    }
    if len(found) != len(students):
        raise ValidationError(pgettext("accounts.exam_chance", "Seçilmiş tələbə bu fənnin jurnalında yoxdur."))
    return found


def _exam(request, organization, offering):
    """Seçilmiş imtahan; bitmiş semestrdə 25% üçün kağız imtahan da olar (``retake_chance.paper_exam``)."""
    exam_id = (request.POST.get("exam_id") or "").strip()
    retake = request.POST.get("reason") == retake_chance.ExamChanceReason.RETAKE_25
    if offering is not None and retake and exam_id == PERMISSION_ONLY:
        return retake_chance.permission_exam(offering)
    if not exam_id.isdigit():
        raise ValidationError(pgettext("accounts.exam_chance", "İmtahan seçin."))
    if offering is not None and retake and int(exam_id) == retake_chance.PAPER_EXAM_ID:
        paper = retake_chance.paper_exam(offering)
        if paper is not None:
            return paper
    exam = get_object_or_404(
        Exam,
        pk=int(exam_id),
        organization=organization,
        exam_type_extended__in=SECURE_EXAM_CATEGORIES,
        is_deleted=False,
    )
    if offering is not None and exam.subject_id != offering.subject_id:
        raise ValidationError(pgettext("accounts.exam_chance", "Bu imtahan seçilmiş fənnə aid deyil."))
    return exam


def _success_text(exam, summary) -> str:
    title = exam["title"] if isinstance(exam, dict) else exam.title
    if summary["duplicate"]:
        return pgettext("accounts.exam_chance", "Bu şans az öncə verilib — təkrar göndəriş yeni cəhd yaratmadı.")
    if isinstance(exam, dict) and exam.get("permission_only"):
        return pgettext(
            "accounts.exam_chance",
            "%(n)s tələbəyə 25%% icazəsi verildi. İndi «Təkrar imtahan (25%%)» imtahanı yaradanda onları seçə bilərsiniz.",
        ) % {"n": summary["students"]}
    text = pgettext("accounts.exam_chance", "«%(exam)s» üzrə %(n)s tələbəyə +%(extra)s cəhd verildi.") % {
        "exam": title,
        "n": summary["students"],
        "extra": summary["extra"],
    }
    if summary["pins_reissued"]:
        text += " " + pgettext("accounts.exam_chance", "Yeni PIN-lər yaradıldı: %(n)s.") % {
            "n": summary["pins_reissued"]
        }
    if summary["tickets_reset"]:
        text += " " + pgettext("accounts.exam_chance", "Final girişi yenidən açıldı: %(n)s.") % {
            "n": summary["tickets_reset"]
        }
    return text


def _grant(request, organization) -> tuple:
    """``(imtahan, xülasə)`` — ``exam_chance_grant.grant`` (hamısı BİR tranzaksiyada)."""
    offering = _journal(organization, (request.POST.get("offering") or "").strip())
    exam = _exam(request, organization, offering)
    students = _collect_students(organization, request.POST.getlist("student_ids"))
    enrollments = _enrollments(offering, students) if offering is not None and students else None
    retake = request.POST.get("reason") == retake_chance.ExamChanceReason.RETAKE_25
    summary = exam_chance_grant.grant(
        request=request,
        organization=organization,
        exam=exam,
        students=students,
        reason=request.POST.get("reason"),
        reference_number=request.POST.get("reference_number"),
        reference_date=request.POST.get("reference_date"),
        note=request.POST.get("note"),
        document=request.FILES.get("document"),
        payment_receipt=request.FILES.get("payment_receipt"),
        extra=request.POST.get("extra_attempts", 1),
        enrollments=enrollments if retake else None,
    )
    return exam, summary


@login_required
def exam_chance(request):
    """«Yenidən imtahan cəhdi» bölməsi (GET render + POST şans)."""
    if not is_exam_center_user(request.user):
        return HttpResponseForbidden(pgettext("accounts.exam_chance", "Bu bölmə yalnız imtahan mərkəzi üçündür."))
    if request.method != "POST":
        return _render_profile_section(request, "exam-chance")

    ajax = _is_ajax(request)
    # 2026-10-13 (rol auditi B1): işçi və RİM əməkdaşı bölməni GÖRÜR, şans vermək isə `exam_center.decide` açarı
    # ilədir (şablonda rəhbərdə).
    if not can_exam_center_decide(request):
        denied = pgettext("accounts.exam_chance", "Cəhd hüququ vermək üçün qərar səlahiyyətiniz yoxdur.")
        return JsonResponse({"ok": False, "error": denied}, status=403) if ajax else HttpResponseForbidden(denied)

    next_url = _resolve_next_url(request, _append_query_params(reverse("accounts:profile"), section="exam-chance"))
    organization = _get_active_organization(request)
    try:
        if organization is None:
            raise ValidationError(pgettext("accounts.exam_chance", "Aktiv təşkilat konteksti tapılmadı."))
        exam, summary = _grant(request, organization)
    except (ValidationError, SecondChanceError) as exc:
        error = "; ".join(str(m) for m in getattr(exc, "messages", None) or [exc])
        if ajax:
            return JsonResponse({"ok": False, "error": error}, status=400)
        messages.error(request, error)
        return redirect(_keep_selection(next_url, request.POST))
    text = _success_text(exam, summary)
    if ajax:
        return JsonResponse({"ok": True, "message": text})
    messages.success(request, text)
    return redirect(next_url)


__all__ = ["exam_chance"]
