"""«Giriş təsdiqi» qapısı — kənardan girən ``*`` rollu hesab e-poçt kodunu təsdiqləyənə qədər (PLAT-05, 2026-12-12).

``NetworkZoneMiddleware``-dən SONRA durur (``request.network_zone`` hazırdır), ilk-giriş axınından ƏVVƏL (parolu
bilən, kodu bilməyən şəxs heç bir səhifə görməsin). Siyasət: :mod:`apps.accounts.privileged_login_otp`.

HTML → 302 «Giriş təsdiqi» (GET-də ``?next=``); XHR/JSON → 403 ``{"privileged_otp_required": true, "redirect": …}``.
Açıq qalan yollar: səhifənin özü, çıxış, şəbəkə zonası izahı, statik / dil / sağlamlıq ucları.
"""

from __future__ import annotations

from urllib.parse import urlencode

from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import NoReverseMatch, reverse

from . import privileged_login_otp as policy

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
_EXEMPT_URL_NAMES = ("accounts:privileged_otp", "accounts:logout")


def is_page_navigation(request) -> bool:
    """Sorğu səhifə keçididir (sənəd), arxa plan yükləməsi (manifest, şəkil, skript) deyil. Köhnə brauzer
    ``Sec-Fetch-Dest`` göndərmir — onda keçid sayılır (əvvəlki davranış)."""
    dest = (request.headers.get("Sec-Fetch-Dest") or "").lower()
    return dest in ("", "document")


class PrivilegedOTPGateMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response
        self._exempt = None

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

    def __call__(self, request):
        if not policy.gate_enabled():
            return self.get_response(request)
        path = request.path_info or request.path
        paths, prefixes = self._exempt_paths()
        if path in paths or path.startswith(prefixes) or not policy.otp_required(request):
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

    @staticmethod
    def _wants_json(request) -> bool:
        accept = (request.headers.get("Accept") or "").lower()
        return (
            request.headers.get("x-requested-with") == "XMLHttpRequest"
            or "application/json" in accept
            or request.headers.get("HX-Request") == "true"
        )


__all__ = ["PrivilegedOTPGateMiddleware"]
