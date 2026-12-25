"""«Akademik qeydlər» — tələbə səhifəsi (yeni tab), Excel yükləmə və bal düzəlişi (sahib 2026-12-25).

Qapı və əhatə bölmə ilə EYNİDİR (``views.academic_records._scope`` + ``student_in_scope``): əhatədən kənar tələbə 404.
«Başqasının adından» rejimində yükləmə və düzəliş bağlıdır.
"""

from __future__ import annotations

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied, ValidationError
from django.http import Http404, HttpResponse, JsonResponse
from django.shortcuts import render
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from apps.accounts import academic_records
from apps.accounts.services import student_results, student_results_export
from apps.registrar.public import records_correction, student_results_read
from core.http_ids import parse_uuid
from core.media_policies_records import can_review_documents

from .academic_records import _filters, _page, _scope, _search

CTX = student_results.CTX
_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
#: Siyahı faylı üçün bunlardan ən azı biri seçilməlidir (bütün universitet bir fayla sığmır).
_NARROWING = ("faculty", "department", "program", "group", "student", "subject")


def _student_or_404(request, student_id):
    organization, scope = _scope(request)
    if organization is None or scope is None or not scope.has_structure_access:
        raise Http404
    student = academic_records.student_in_scope(organization=organization, scope=scope, student_id=str(student_id))
    if student is None:
        raise Http404
    return organization, student


def _view_as(request) -> bool:
    return bool(getattr(request, "is_view_as", False))


def _page_url(student_id) -> str:
    return reverse("accounts:records_student_page", args=[student_id])


@never_cache
@login_required
@require_GET
def student_results_page(request, student_id):
    organization, student = _student_or_404(request, student_id)
    can_correct = not _view_as(request) and records_correction.can_correct(request.user, organization)
    page = student_results.build_student_results(student=student, organization=organization, can_correct=can_correct)
    return render(
        request,
        "accounts/academic_records/student_page.html",
        {
            "page": page,
            "can_download": not _view_as(request),
            "reason_min": records_correction.MIN_REASON_LENGTH,
            "reason_max": records_correction.MAX_REASON_LENGTH,
            "can_open_documents": can_review_documents(request.user, organization),
            "document_accept": records_correction.DOCUMENT_ACCEPT,
        },
    )


@never_cache
@login_required
@require_GET
def student_exam_attempts(request, student_id):
    """Səhifənin «İmtahan cəhdləri və apellyasiyalar» hissəsi — əsas nəticələr onu gözləməsin deyə ayrıca."""
    from apps.appeals.public import student_exam_history

    organization, student = _student_or_404(request, student_id)
    history = student_exam_history(student=student, organization=organization)
    return render(request, "accounts/academic_records/_exam_history.html", {"exam_history": history})


def _file(rows, name) -> HttpResponse:
    response = HttpResponse(student_results_export.build_xlsx(rows), content_type=_XLSX)
    stamp = timezone.localtime().strftime("%d.%m.%Y")
    response["Content-Disposition"] = f'attachment; filename="{name}-{stamp}.xlsx"'
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response


def _audit(request, organization, *, rows, filters) -> None:
    from core.audit import log_action
    from core.constants import AuditAction

    log_action(
        AuditAction.EXPORT,
        user=request.user,
        organization=organization,
        request=request,
        resource_type="accounts.academic_records",
        resource_repr=f"XLSX · {rows}",
        reason=pgettext(CTX, "Tələbə nəticələrinin yüklənməsi"),
        new_values={"format": "xlsx", "filters": {k: v for k, v in filters.items() if v}, "rows": rows},
    )


@never_cache
@login_required
@require_GET
def student_results_download(request, student_id):
    organization, student = _student_or_404(request, student_id)
    if _view_as(request):
        raise PermissionDenied
    page = student_results.build_student_results(student=student, organization=organization)
    rows = student_results_export.student_rows(page)
    _audit(request, organization, rows=len(rows), filters={"student": str(student.pk)})
    return _file(rows, "telebe-neticeleri")


@never_cache
@login_required
@require_GET
def records_download(request):
    """Süzgəcə düşən tələbələrin nəticələri. Səhv — JSON mesaj (JS onu bölmədə göstərir)."""
    organization, scope = _scope(request)
    if organization is None or scope is None or not scope.has_structure_access or _view_as(request):
        return JsonResponse({"ok": False, "error": pgettext(CTX, "Bu fayl üçün icazəniz yoxdur.")}, status=403)
    filters = _filters(request)
    if not any(filters[key] for key in _NARROWING):
        message = pgettext(CTX, "Əvvəl süzgəcdən ən azı birini seçin: qrup, fənn, ixtisas, kafedra və ya fakültə.")
        return JsonResponse({"ok": False, "error": message}, status=400)
    try:
        rows = student_results_export.list_rows(organization=organization, scope=scope, filters=filters)
    except student_results_export.TooManyRows:
        message = pgettext(CTX, "Nəticə çoxdur (%(n)s sətirdən artıq) — semestr, qrup və ya fənn seçib daraldın.") % {
            "n": student_results_export.MAX_ROWS
        }
        return JsonResponse({"ok": False, "error": message}, status=400)
    if not rows:
        return JsonResponse({"ok": False, "error": pgettext(CTX, "Bu süzgəcdə nəticə yoxdur.")}, status=400)
    _audit(request, organization, rows=len(rows), filters=filters)
    return _file(rows, "akademik-neticeler")


@login_required
@require_GET
def subject_search(request):
    """Fənn seçicisi — əhatədəki tələbələrin götürdüyü fənlər; qrup seçilibsə yalnız onun fənləri."""
    organization, scope = _scope(request)
    if organization is None or scope is None or not scope.has_structure_access:
        return JsonResponse({"results": [], "has_more": False})
    filters = {key: value for key, value in _filters(request).items() if key != "subject"}
    student_ids = None
    if not scope.is_org_wide or scope.excluded_unit_ids or any(filters[key] for key in _NARROWING if key in filters):
        student_ids = academic_records._scoped_records(organization, scope, filters).order_by().values("student_id")
    subjects = student_results_read.subjects(organization, student_ids=student_ids)
    subjects = _search(subjects, request, ("name",), compact_fields=("code",))
    return _page(
        subjects.order_by("name", "code"), request, lambda s: {"id": str(s.pk), "text": f"{s.name} ({s.code})"}
    )


@login_required
@require_POST
def student_result_correct(request, student_id):
    organization, student = _student_or_404(request, student_id)
    if _view_as(request):
        return JsonResponse({"ok": False, "error": pgettext(CTX, "Bu rejimdə bal dəyişmir.")}, status=403)
    enrollment_id = parse_uuid(request.POST.get("enrollment"))
    if enrollment_id is None or not student_results_read.belongs_to_student(organization, student, enrollment_id):
        return JsonResponse({"ok": False, "error": pgettext(CTX, "Qeyd tapılmadı.")}, status=404)
    try:
        outcome = records_correction.correct(
            organization=organization,
            enrollment_id=enrollment_id,
            cell=request.POST.get("cell", ""),
            score=request.POST.get("score", ""),
            orig=request.POST.get("orig", ""),
            reason=request.POST.get("reason", ""),
            actor=request.user,
            request=request,
            staff_link=_page_url(student.pk),
            document=request.FILES.get("document"),
        )
    except PermissionDenied as exc:
        return JsonResponse({"ok": False, "error": str(exc) or pgettext(CTX, "İcazə yoxdur.")}, status=403)
    except ValidationError as exc:
        return JsonResponse({"ok": False, "error": " ".join(exc.messages)}, status=400)
    if outcome.changed:
        message = pgettext(CTX, "Bal dəyişdirildi: %(old)s → %(new)s") % {"old": outcome.old, "new": outcome.new}
    else:
        message = pgettext(CTX, "Bal dəqiqləşdirildi, dəyişmədi.")
    return JsonResponse({"ok": True, "message": message, "changed": outcome.changed})


__all__ = [
    "records_download",
    "student_result_correct",
    "student_results_download",
    "student_results_page",
    "subject_search",
]
