"""Kurs statistikası və «Bəyən» (sahib 2026-12-02).

* ``/courses/stats/`` — bütün kurslarımın (və nəzarət əhatəsinin) statistikası (``apps.courses.analytics_overview``);
* ``/courses/<id>/stats/`` — bir kursun statistikası (``apps.courses.analytics_course``): sahib / idarə edən müəllim
  və ya nəzarət əhatəsi (yalnız yayımlanmış kurs); tələbə və üzv olmayan adi baxan 403 alır;
* ``POST /courses/<id>/like/`` — «Bəyən» (JSON): kursu görə bilən hər kəs, SAHİBDƏN başqa; view-as altında yox.
"""

from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import PermissionDenied
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.generic import View

from apps.courses.access import resolve_course_access
from apps.courses.analytics_course import build_course_stats
from apps.courses.analytics_overview import build_overview, overview_csv_response
from apps.courses.engagement import course_engagement, set_course_like
from apps.courses.oversight import can_oversee_course
from apps.courses.presentation import course_identity
from core.helpers import _safe_same_origin_redirect_path, _tenant_scoped_courses
from core.tenancy import get_request_organization, restore_request_organization_from_profile


def _organization_or_403(request):
    restore_request_organization_from_profile(request)
    organization = get_request_organization(request)
    if organization is None:
        raise PermissionDenied(pgettext("courses.view.permission", "active_organization_required"))
    return organization


class CourseAnalyticsView(LoginRequiredMixin, View):
    template_name = "courses/analytics.html"

    def get(self, request, *args, **kwargs):
        organization = _organization_or_403(request)
        section = build_overview(request=request, organization=organization, params=request.GET)
        if (request.GET.get("cs_export") or "") == "csv":
            return overview_csv_response(section)
        return render(request, self.template_name, {"stats": section})


class CourseStatsView(LoginRequiredMixin, View):
    template_name = "courses/course_stats.html"

    def get(self, request, course_id, *args, **kwargs):
        _organization_or_403(request)
        course = get_object_or_404(
            _tenant_scoped_courses(request).select_related("owner", "subject", "syllabus__subject", "unit"),
            pk=course_id,
        )
        access = resolve_course_access(request, course)
        can_manage = access.can_manage
        if not can_manage and not can_oversee_course(request, course):
            raise PermissionDenied(pgettext("courses.analytics", "Bu kursun statistikasına baxmaq icazəniz yoxdur."))
        section = build_course_stats(course=course, can_see_people=can_manage, params=request.GET)
        back_url = _safe_same_origin_redirect_path(request, request.GET.get("return_to")) or reverse(
            "courses:course_dashboard", args=[course.pk]
        )
        return render(
            request,
            self.template_name,
            {
                "course": course,
                "course_identity": course_identity(course),
                "engagement": course_engagement(course, request.user),
                "stats": section,
                "back_url": back_url,
                "overview_url": reverse("courses:analytics"),
            },
        )


class CourseLikeView(LoginRequiredMixin, View):
    http_method_names = ["post"]

    def post(self, request, course_id, *args, **kwargs):
        _organization_or_403(request)
        if getattr(request, "is_view_as", False):
            return JsonResponse(
                {"ok": False, "error": pgettext("courses.analytics", "Başqasının adından baxışda bəyənmək olmaz.")},
                status=403,
            )
        course = get_object_or_404(_tenant_scoped_courses(request), pk=course_id)
        access = resolve_course_access(request, course)
        if access.is_owner:
            return JsonResponse(
                {"ok": False, "error": pgettext("courses.analytics", "Öz kursunuzu bəyənə bilməzsiniz.")}, status=400
            )
        wanted = (request.POST.get("action") or "").strip()
        if wanted not in {"like", "unlike"}:
            wanted = "unlike" if course_engagement(course, request.user)["liked"] else "like"
        liked, count = set_course_like(course, request.user, liked=wanted == "like")
        return JsonResponse({"ok": True, "liked": liked, "like_count": count})


__all__ = ["CourseAnalyticsView", "CourseLikeView", "CourseStatsView"]
