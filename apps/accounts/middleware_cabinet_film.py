"""Məcburi kabinet videosunun qapısı (sahib 2026-12-21). Siyasət: ``apps/accounts/cabinet_film.py``.

``ProfileCompletionMiddleware``-dən SONRA, sorğu qapısından ƏVVƏL durur və onun açıq yollarını (giriş/çıxış, statik,
canlı test, imtahan VERƏNİN yolları, zal sessiyası) olduğu kimi miras alır — imtahan heç vaxt videoya görə kəsilmir.
Gedən imtahanı APARAN da saxlanmır (review 2026-12-21): zal / sessiya monitoru, nəzarət otağı, canlı testin aparıcı
ekranı, PIN və zal bölmələri. Parol dəyişmə təhlükəsizlik üçün həmişə açıqdır.

* Vaxt varkən: kabinet günün ilk açılışında video səhifəsinə aparır («Sonra baxacağam» həmin günü keçir).
* Vaxt bitəndə: hər SƏHİFƏ keçidi və kabinet bölməsinin fraqmenti video səhifəsinə aparır.

Yalnız GET səhifə keçidləri saxlanır: açıq qalmış səhifədən göndərilən yazı (məs. jurnal balı) itmir, amma yeni
səhifə açılmır. View-as içində yoxlanmır (aktor qapını view-as-a girəndə keçib).
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import Resolver404, resolve, reverse

from . import cabinet_film as policy
from .middleware_privileged_otp import is_page_navigation
from .middleware_profile_completion import ProfileCompletionMiddleware

_EXTRA_EXEMPT_PREFIXES = ("/logo.png", "/og-image.jpg", "/sitemap.xml", "/live/")
#: Gedən imtahanın idarəsi (``exams`` ad fəzası). Bal girişi, sual bankı və siyahılar qapılı qalır.
_EXAM_CONTROL_NAMES = (
    "exam_supervision_",
    "exam_center_room_",
    "exam_center_session_",
    "exam_center_ticket_",
    "exam_center_attempt_",
)
_OPEN_SECTIONS = frozenset(
    {"assigned-exams", "change-password", "account-password-reset", "exam-center-pins", "superadmin-exam-rooms"}
)


def _is_exam_control_path(path) -> bool:
    if not path.startswith("/exams/"):
        return False
    try:
        match = resolve(path)
    except Resolver404:
        return False
    return match.namespace == "exams" and (match.url_name or "").startswith(_EXAM_CONTROL_NAMES)


class CabinetFilmMiddleware(ProfileCompletionMiddleware):
    SECTION_API_PREFIX = "/accounts/profile/api/sections/"

    def __call__(self, request):
        user = getattr(request, "user", None)
        if request.method != "GET" or user is None or not getattr(user, "is_authenticated", False):
            return self.get_response(request)
        path = request.path_info or request.path
        fragment = path.startswith(self.SECTION_API_PREFIX)
        if not fragment and (self._wants_json(request) or not is_page_navigation(request)):
            return self.get_response(request)
        if self._is_open_path(request, path):
            return self.get_response(request)
        state = policy.state_for(request)
        if state is None or state.done:
            return self.get_response(request)
        if state.blocked:
            return self._film_response(request, fragment)
        if path == self._profile_path and not state.overdue and not policy.postponed_today(request):
            return self._film_response(request, fragment)
        return self.get_response(request)

    def _is_open_path(self, request, path) -> bool:
        if path.startswith(_EXTRA_EXEMPT_PREFIXES) or self._is_exempt_path(path):
            return True
        if path.startswith(reverse("accounts:cabinet_film")) or path == reverse("accounts:complete_profile"):
            return True
        if self._section(request, path) in _OPEN_SECTIONS or _is_exam_control_path(path):
            return True
        from .middleware_center_exam import is_center_exam_path

        return is_center_exam_path(request, path)

    def _section(self, request, path) -> str:
        if path.startswith(self.SECTION_API_PREFIX):
            return path[len(self.SECTION_API_PREFIX) :].strip("/")
        return (request.GET.get("section") or "") if path == self._profile_path else ""

    def _film_response(self, request, fragment):
        target = reverse("accounts:cabinet_film")
        if fragment:
            return JsonResponse(
                {"ok": False, "detail": "cabinet_film_required", "cabinet_film_required": True, "redirect": target},
                status=403,
            )
        next_path = request.get_full_path()
        if next_path not in ("/", reverse("accounts:profile")):
            target = f"{target}?{urlencode({'next': next_path})}"
        return redirect(target)
