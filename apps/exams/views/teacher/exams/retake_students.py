"""teacher exams paketi — «Təkrar imtahan (25%)» növünün tələbə siyahısı və saxlama addımı (sahib 2026-12-22).

* :func:`retake_failed_students` — sehrbazın JSON siyahısı: fəndən kəsilən bütün tələbələr (səbəbi ilə birgə). Balları
  göstərdiyi üçün yalnız final hazırlaya bilən İmtahan Mərkəzinə / RİM-ə açıqdır (formanın öz qapısı ilə eyni);
* :func:`apply` — forma saxlananda alıcıları yazır və şansları verir (``services.retake_exam``).
"""

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.http import JsonResponse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET

from apps.exams.services import retake_exam
from apps.exams.services.access_policy import _ensure_teacher, can_manage_final_exam_content
from core.permissions import is_superadmin_user, request_has_permission

from ._shared import _ensure_exam_permission, _get_editable_exam_or_404, _resolve_required_organization
from .lookups import _uuid_param


@login_required
@require_GET
def retake_failed_students(request):
    """``?subject=<uuid>[&exam=<slug>]`` → ``{"students": […], "selectable": n, "journals": {id: {"label", "url"}}, "can_grant"}``.

    ``can_grant`` — xəbərdarlıq pəncərəsində «25% şansı ver» forması göstərilsinmi (yazını ``accounts:exam_chance``
    edir və açarı özü yoxlayır)."""
    _ensure_teacher(request.user)
    if not can_manage_final_exam_content(request.user):
        raise PermissionDenied(
            pgettext("exams.form.exam.error", "Final və midterm imtahanlarını yalnız imtahan mərkəzi yarada bilər.")
        )
    organization = _resolve_required_organization(request)
    subject_id = _uuid_param(request, "subject")
    if organization is None or not subject_id:
        return JsonResponse({"students": [], "selectable": 0, "journals": {}})
    slug = (request.GET.get("exam") or "").strip()
    _ensure_exam_permission(request, "exam.edit" if slug else "exam.create")
    exam = _get_editable_exam_or_404(request, slug) if slug else None
    if exam is not None and not exam.is_retake:
        exam = None
    failed = retake_exam.failed_rows(organization, subject_id, exam=exam)
    rows = retake_exam.picker_rows(organization, subject_id, exam=exam, rows=failed)
    return JsonResponse(
        {
            "students": rows,
            "selectable": sum(1 for row in rows if not row["block"]),
            "journals": retake_exam.permit_links(failed),
            "can_grant": is_superadmin_user(request.user) or request_has_permission(request, "exam_center.decide"),
        }
    )


def apply(request, exam, form) -> None:
    """25% imtahanı saxlananda: alıcılar + şanslar; əlavə olunmayan tələbənin səbəbi mesaj kimi göstərilir."""
    if not form.is_retake:
        return
    warnings = retake_exam.apply_selection(
        exam,
        student_ids=form.cleaned_data["retake_students"],
        new_rows=form.retake_new_rows,
        actor=request.user,
        request=request,
    )
    for warning in warnings:
        messages.warning(request, warning)


__all__ = ["apply", "retake_failed_students"]
