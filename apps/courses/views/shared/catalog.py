"""«Kurs kataloqu» səhifəsi — `/courses/catalog/` (sahib 2026-12-01).

YALNIZ OXU. Kim nə görür — ``apps.courses.catalog`` / ``apps.courses.oversight``. Kartdan kurs paneli açılır;
üzv olmayan baxan panelə ``CourseDashboardView``-un «ziyarətçi» qaydası ilə daxil olur (yalnız yayımlanmış kurs).
"""

from django.contrib.auth.mixins import LoginRequiredMixin
from django.core.exceptions import PermissionDenied
from django.shortcuts import render
from django.utils.translation import pgettext
from django.views.generic import View

from apps.courses.catalog import build_course_catalog
from core.tenancy import get_request_organization, restore_request_organization_from_profile


class CourseCatalogView(LoginRequiredMixin, View):
    template_name = "courses/catalog.html"

    def get(self, request, *args, **kwargs):
        restore_request_organization_from_profile(request)
        organization = get_request_organization(request)
        if organization is None:
            raise PermissionDenied(pgettext("courses.view.permission", "active_organization_required"))
        section = build_course_catalog(request=request, organization=organization, params=request.GET)
        return render(request, self.template_name, {"catalog": section})
