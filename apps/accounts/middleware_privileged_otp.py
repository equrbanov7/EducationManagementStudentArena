"""«Giriş təsdiqi» qapısı — kənardan girən ``*`` rollu hesab e-poçt kodunu təsdiqləyənə qədər (PLAT-05, 2026-12-12).

``NetworkZoneMiddleware``-dən SONRA durur (``request.network_zone`` hazırdır), ilk-giriş axınından ƏVVƏL (parolu
bilən, kodu bilməyən şəxs heç bir səhifə görməsin). Siyasət: :mod:`apps.accounts.privileged_login_otp`.

Sərtləşdirmə 2026-12-19: eyni middleware kənardan TOTP qapısını da (``outside_totp`` — superadmin / RİM rəhbəri)
e-poçt qapısından ƏVVƏL tətbiq edir: HTML → 302 «İki addımlı təsdiq» / qoşulma səhifəsi; XHR/JSON → 403
``{"detail": "totp_required"}``.

HTML → 302 «Giriş təsdiqi» (GET-də ``?next=``); XHR/JSON → 403 ``{"privileged_otp_required": true, "redirect": …}``.
Açıq qalan yollar: səhifənin özü, çıxış, şəbəkə zonası izahı, statik / dil / sağlamlıq ucları.
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import NoReverseMatch, reverse

from . import outside_totp
from . import privileged_login_otp as policy
from . import two_step

#: 2026-12-13: brauzerin özü çəkdiyi kök fayllar (``<link rel="manifest">`` və s.) da açıqdır — əks halda OTP səhifəsi
#: açılanda manifest sorğusu ``?next=/site.webmanifest`` ilə yönləndirilir və təsdiqdən sonra istifadəçi JSON faylına
#: düşürdü (sahibin telefonunda, ilk girişdə).
_STATIC_EXEMPT_PREFIXES = (
    "/static/",
    "/i18n/",
    "/jsi18n/",
    "/health",
    "/ping/",
    "/favicon",
    "/robots.txt",
    "/site.webmanifest",
    "/logo.png",
    "/og-image.jpg",
    "/sitemap.xml",
)
_EXEMPT_URL_NAMES = (
    "accounts:privileged_otp",
    "accounts:logout",
    "accounts:totp_verify",
    "accounts:totp_enroll",
    "accounts:two_step_verify",
)
#: TOTP qapısı üçün əlavə açıq yollar — giriş səhifəsi (parol addımı) da açıqdır.
_TOTP_EXTRA_EXEMPT_URL_NAMES = ("accounts:login", "accounts:staff_login", "accounts:student_login")


def is_page_navigation(request) -> bool:
    """Sorğu səhifə keçididir (sənəd), arxa plan yükləməsi (manifest, şəkil, skript) deyil. Köhnə brauzer
    ``Sec-Fetch-Dest`` göndərmir — onda keçid sayılır (əvvəlki davranış)."""
    dest = (request.headers.get("Sec-Fetch-Dest") or "").lower()
    return dest in ("", "document")


class PrivilegedOTPGateMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response
        self._exempt = None
        self._totp_exempt = None

    def _exempt_paths(self):
        if self._exempt is None:
            paths, prefixes = set(), list(_STATIC_EXEMPT_PREFIXES)
            for name in _EXEMPT_URL_NAMES:
                try:
                    paths.add(reverse(name))
                except NoReverseMatch:  # pragma: no cover
                    continue
            try:
                prefixes.append(reverse("accounts:network_zone_denied", kwargs={"area": "x"})[: -len("x/")])
            except NoReverseMatch:  # pragma: no cover
                pass
            self._exempt = (frozenset(paths), tuple(prefixes))
        return self._exempt

    def _totp_exempt_paths(self):
        if self._totp_exempt is None:
            extra = set()
            for name in _TOTP_EXTRA_EXEMPT_URL_NAMES:
                try:
                    extra.add(reverse(name))
                except NoReverseMatch:  # pragma: no cover
                    continue
            self._totp_exempt = frozenset(extra)
        return self._totp_exempt

    def __call__(self, request):
        path = request.path_info or request.path
        paths, prefixes = self._exempt_paths()
        exempt = path in paths or path.startswith(prefixes)
        # Sərtləşdirmə 2026-12-19: kənardan TOTP (superadmin / RİM rəhbəri) — e-poçt qapısından ƏVVƏL və ondan asılı
        # olmadan (``NETWORK_ZONE_ENFORCED`` söndürülü olsa da işləyir).
        if not exempt and path not in self._totp_exempt_paths() and outside_totp.gate_enabled():
            state = outside_totp.totp_gate_state(request)
            if state != outside_totp.STATE_NONE:
                return self._totp_response(request, state)
        if exempt:
            return self.get_response(request)
        if not (policy.gate_enabled() and policy.otp_required(request)):
            # Sahib 2026-12-24: könüllü ikinci addım — məcburi qapılardan SONRA (giriş səhifələri açıq qalır).
            if path not in self._totp_exempt_paths() and two_step.required(request):
                return self._gate_response(request, reverse("accounts:two_step_verify"), "two_step_required")
            return self.get_response(request)
        target = reverse("accounts:privileged_otp")
        if self._wants_json(request):
            return JsonResponse(
                {"ok": False, "detail": "privileged_otp_required", "privileged_otp_required": True, "redirect": target},
                status=403,
            )
        if request.method == "GET" and is_page_navigation(request):
            next_path = request.get_full_path()
            if next_path and next_path != "/":
                return redirect(f"{target}?{urlencode({'next': next_path})}")
        return redirect(target)

    def _totp_response(self, request, state):
        if state == outside_totp.STATE_NEED_ENROLL:
            target = reverse("accounts:totp_enroll")
        else:
            target = reverse("accounts:totp_verify")
        if self._wants_json(request) or request.path.startswith("/api/"):
            if state == outside_totp.STATE_ENROLL_BLOCKED:
                from .views.auth.totp import block_unenrolled

                block_unenrolled(request)
        return self._gate_response(request, target, "totp_required")

    def _gate_response(self, request, target, code):
        if self._wants_json(request) or request.path.startswith("/api/"):
            return JsonResponse({"ok": False, "detail": code, code: True, "redirect": target}, status=403)
        if request.method == "GET" and is_page_navigation(request):
            next_path = request.get_full_path()
            if next_path and next_path != "/":
                return redirect(f"{target}?{urlencode({'next': next_path})}")
        return redirect(target)

    @staticmethod
    def _wants_json(request) -> bool:
        accept = (request.headers.get("Accept") or "").lower()
        return (
            request.headers.get("x-requested-with") == "XMLHttpRequest"
            or "application/json" in accept
            or request.headers.get("HX-Request") == "true"
        )


__all__ = ["PrivilegedOTPGateMiddleware"]
