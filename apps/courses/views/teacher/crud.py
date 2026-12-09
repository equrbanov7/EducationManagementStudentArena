"""
courses/views/crud.py
─────────────────────
CRUD operations for courses.

Contains:
- CreateCourseView
- EditCourseView
- DeleteCourseView
"""

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import PermissionDenied
from django.db import transaction
from django.http import HttpResponse, JsonResponse
from django.shortcuts import redirect, render
from django.template.loader import render_to_string
from django.urls import reverse, reverse_lazy
from django.utils.translation import pgettext
from django.views.decorators.http import require_POST
from django.views.generic import CreateView, UpdateView, View

from apps.courses.certificates.access import can_manage_certificates_form, certificate_form_kwargs
from apps.courses.forms import COURSE_STATUS_CHOICES, CourseForm
from apps.courses.group_attach import attach_subject_groups, subject_rows_for_course
from apps.courses.models import Course
from apps.organizations.models import Organization
from apps.registrar.public import course_groups
from core.helpers import _safe_same_origin_redirect_path
from core.permissions import is_superadmin_user
from core.tenancy import get_request_organization, restore_request_organization_from_profile

from ..shared._helpers import (
    IsCourseOwnerMixin,
    _get_owner_course_or_404,
    _require_org_permission,
)

# ════════════════════════════════════════════════════════════════════════════
# Create Course
# ════════════════════════════════════════════════════════════════════════════


class CreateCourseView(LoginRequiredMixin, CreateView):
    """Kurs yaratma view-u.

    Authorization: user must be logged in and have the ``course.create``
    RBAC permission in the active organisation (checked in ``dispatch``).
    """

    model = Course
    form_class = CourseForm
    template_name = "courses/create_course.html"
    modal_form_template_name = "courses/partials/_create_course_modal_form.html"

    def dispatch(self, request, *args, **kwargs):
        if not request.user.is_authenticated:
            return self.handle_no_permission()
        restore_request_organization_from_profile(request)
        if not self._can_superadmin_select_organization(request):
            _require_org_permission(request, "course.create")
        return super().dispatch(request, *args, **kwargs)

    def _is_modal_request(self):
        return self.request.GET.get("modal") == "1"

    def _can_superadmin_select_organization(self, request=None):
        current_request = request or self.request
        return (
            is_superadmin_user(getattr(current_request, "user", None))
            and get_request_organization(current_request) is None
        )

    def _organization_selection_queryset(self):
        return Organization.objects.filter(is_active=True, status="active").order_by("name")

    def _bind_selected_organization(self, organization):
        self.request.organization = organization
        self.request.org_memberships = []
        self.request.org_permissions = list(getattr(self.request, "org_permissions", []) or [])
        if hasattr(self.request, "session"):
            self.request.session["active_organization"] = organization.slug
        if hasattr(self.request.user, "set_active_organization_context"):
            self.request.user.set_active_organization_context(
                organization,
                memberships=self.request.org_memberships,
                permissions=self.request.org_permissions,
            )

    def _subject_rows(self):
        """Müəllimin cari semestrdə dərs dediyi fənlər + qrupları (fənn seçicisi; bir dəfə hesablanır)."""
        if not hasattr(self, "_cached_subject_rows"):
            organization = get_request_organization(self.request)
            self._cached_subject_rows = course_groups.taught_subject_rows(
                organization=organization, teacher=self.request.user
            )
        return self._cached_subject_rows

    def get_form_kwargs(self):
        kwargs = super().get_form_kwargs()
        kwargs["subject_rows"] = self._subject_rows()
        kwargs["allow_certificate"] = can_manage_certificates_form(self.request)
        if self._can_superadmin_select_organization():
            kwargs["allow_organization_selection"] = True
            kwargs["organization_queryset"] = self._organization_selection_queryset()
        return kwargs

    def get(self, request, *args, **kwargs):
        if self._is_modal_request():
            self.object = None
            form = self.get_form()
            return render(request, self.modal_form_template_name, {"form": form})
        # Düz GET sorğusu standalone kurs yaratma formasını render edir.
        # İcazə yoxlaması artıq ``dispatch``-də aparılır (course.create), ona
        # görə bura çatan istifadəçi formaya baxa bilər.
        return super().get(request, *args, **kwargs)

    def form_valid(self, form):
        organization = get_request_organization(self.request)
        if organization is None and self._can_superadmin_select_organization():
            organization = form.cleaned_data.get("organization")
            if organization is not None:
                self._bind_selected_organization(organization)
        if organization is None:
            raise PermissionDenied(pgettext("courses.view.permission", "active_organization_required"))
        form.instance.owner = self.request.user
        form.instance.status = "draft"
        form.instance.organization = organization
        subject_row = form.selected_subject_row()
        subject = None
        if subject_row is not None:
            subject = course_groups.resolve_subject(organization=organization, subject_id=subject_row["id"])
        if subject is not None:
            form.instance.subject = subject
            form.instance.unit_id = subject.chair_unit_id
        with transaction.atomic():
            super().form_valid(form)
            group_names, added = [], 0
            if subject is not None:
                group_names, added = attach_subject_groups(
                    course=self.object,
                    organization=organization,
                    subject_id=subject.pk,
                    teacher=self.request.user,
                    request=self.request,
                )
        messages.success(
            self.request,
            pgettext("courses.view.message", "course_created_successfully").format(title=form.instance.title),
        )
        if group_names:
            messages.info(
                self.request,
                pgettext("courses.create_page", "Kursa əlavə olunan qruplar: {groups} ({count} tələbə).").format(
                    groups=", ".join(group_names), count=added
                ),
            )
        if self._is_modal_request():
            return JsonResponse(
                {
                    "success": True,
                    "course_id": self.object.id,
                    "dashboard_url": str(self.get_success_url()),
                }
            )
        return redirect(self.get_success_url())

    def form_invalid(self, form):
        if self._is_modal_request():
            html = render_to_string(self.modal_form_template_name, {"form": form}, request=self.request)
            return JsonResponse({"success": False, "html": html}, status=400)
        return super().form_invalid(form)

    def get_success_url(self):
        return reverse_lazy("courses:course_dashboard", args=[self.object.id])


# ════════════════════════════════════════════════════════════════════════════
# Edit Course
# ════════════════════════════════════════════════════════════════════════════


class EditCourseView(IsCourseOwnerMixin, UpdateView):
    """Kurs məlumatını redaktə etmə — 2026-09-28-dən YALNIZ modal.

    Ayrıca redaktə səhifəsi (edit_course.html) silindi: forma kurs panelində
    Bootstrap modalı kimi render olunur (`_edit_course_modal.html`) və buraya
    AJAX ilə göndərilir. Köhnə birbaşa GET linkləri panelə `?edit=1` ilə
    yönləndirilir — panel modalı özü açır.

    - GET (AJAX)  → forma gövdəsinin HTML-i (`_edit_course_form_body.html`)
    - GET (adi)   → 302 kurs paneli `?edit=1`
    - POST (AJAX) → {"success": true, "redirect"} / 400 {"success": false, "html"}
    - POST (adi)  → 302 kurs paneli (köhnə davranış, testlər/fallback)
    """

    model = Course
    form_class = CourseForm
    context_object_name = "course"
    pk_url_kwarg = "course_id"
    body_template_name = "courses/partials/_edit_course_form_body.html"

    def dispatch(self, request, *args, **kwargs):
        if not request.user.is_authenticated:
            return self.handle_no_permission()
        _require_org_permission(request, "course.edit")
        return super().dispatch(request, *args, **kwargs)

    def _is_ajax(self):
        return self.request.headers.get("X-Requested-With") == "XMLHttpRequest"

    def get_form_kwargs(self):
        kwargs = super().get_form_kwargs()
        kwargs.update(certificate_form_kwargs(self.request, self.object))
        kwargs["subject_rows"] = subject_rows_for_course(self.object)
        return kwargs

    def _apply_subject(self, form):
        """2026-12-05 (sahib): redaktədə fənn bağlamaq / dəyişmək / silmək (məcburi deyil). Qruplara toxunulmur —
        üzvlər «Üzvlər» bölməsindən idarə olunur. Yeni fənn kursu onun kafedrasına (``unit``) yerləşdirir."""
        if "subject" not in form.fields:
            return
        course = form.instance
        value = str(form.cleaned_data.get("subject") or "")
        if value == str(course.subject_id or ""):
            return
        if not value:
            course.subject = None
            return
        subject = course_groups.resolve_subject(organization=course.organization, subject_id=value)
        if subject is None:
            return
        course.subject = subject
        if subject.chair_unit_id:
            course.unit_id = subject.chair_unit_id

    def _render_body(self, form):
        return render_to_string(
            self.body_template_name, {"edit_course_form": form, "course": self.object}, request=self.request
        )

    def get(self, request, *args, **kwargs):
        self.object = self.get_object()
        if self._is_ajax():
            return HttpResponse(self._render_body(self.get_form()))
        return redirect(f"{reverse('courses:course_dashboard', args=[self.object.id])}?edit=1")

    def form_valid(self, form):
        self._apply_subject(form)
        messages.success(
            self.request,
            pgettext("courses.view.message", "course_updated").format(title=form.instance.title),
        )
        response = super().form_valid(form)
        if self._is_ajax():
            return JsonResponse({"success": True, "redirect": str(self.get_success_url())})
        return response

    def form_invalid(self, form):
        if self._is_ajax():
            return JsonResponse({"success": False, "html": self._render_body(form)}, status=400)
        return redirect(f"{reverse('courses:course_dashboard', args=[self.object.id])}?edit=1")

    def get_success_url(self):
        return reverse_lazy("courses:course_dashboard", args=[self.object.id])


# ════════════════════════════════════════════════════════════════════════════
# Delete Course
# ════════════════════════════════════════════════════════════════════════════


class DeleteCourseView(IsCourseOwnerMixin, View):
    """Kursun tam silinməsi."""

    def post(self, request, *args, **kwargs):
        course_id = kwargs.get("course_id")
        course = _get_owner_course_or_404(request, course_id)

        course_title = course.title
        course.delete()

        messages.success(
            request,
            pgettext("courses.view.message", "course_deleted").format(title=course_title),
        )
        return_to = _safe_same_origin_redirect_path(
            request,
            request.POST.get("return_to") or request.GET.get("return_to"),
        )
        if return_to:
            return redirect(return_to)

        return redirect(f"{reverse('accounts:profile')}?section=my-courses")


# ════════════════════════════════════════════════════════════════════════════
# Update Course Status
# ════════════════════════════════════════════════════════════════════════════


@login_required
@require_POST
def update_course_status(request, course_id):
    """Update the course visibility status from the dashboard panel."""

    _require_org_permission(request, "course.edit")
    course = _get_owner_course_or_404(request, course_id)

    requested_status = (request.POST.get("status") or "").strip().lower()
    normalized_status = {"active": "published", "published": "published", "draft": "draft"}.get(requested_status)

    if normalized_status is None:
        messages.error(request, pgettext("courses.view.message", "invalid_course_status"))
    else:
        course.status = normalized_status
        course.save(update_fields=["status", "updated_at"])
        messages.success(
            request,
            pgettext("courses.view.message", "course_status_updated").format(
                status=dict(COURSE_STATUS_CHOICES).get(course.status, course.status)
            ),
        )

    redirect_target = _safe_same_origin_redirect_path(
        request,
        request.POST.get("next") or request.GET.get("next"),
    )
    if redirect_target:
        return redirect(redirect_target)
    return redirect("courses:course_dashboard", course_id=course.id)
