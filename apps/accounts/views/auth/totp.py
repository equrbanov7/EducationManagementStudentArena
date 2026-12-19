"""«İki addımlı təsdiq» — kənardan girən superadmin / RİM rəhbərinin Authenticator kodu (sərtləşdirmə 2026-12-19).

Siyasət: :mod:`apps.accounts.outside_totp`; qapı: ``middleware_privileged_otp.PrivilegedOTPGateMiddleware``.

* ``need_code`` — 6 rəqəmli kod formu; düz kod → sessiyada təsdiq (hesab id-si ilə), ``next``-ə keçid.
* ``need_enroll`` (RİM rəhbəri, kənardan, qoşulmayıb) → qoşulma səhifəsinə (``totp_enroll``).
* ``enroll_blocked`` (superadmin, kənardan, qoşulmayıb) → izah + çıxış (qoşulma yalnız universitet şəbəkəsindən).

Yoxlama sürəti: hesab+IP üzrə ``OTP_VERIFY_RATE_LIMIT`` (defolt 5/10 dəq.) və hesab üzrə ``TOTP_USER_RATE_LIMIT``
(defolt 15/saat); həddə çatanda 429. Audit: ``accounts.outside_totp``; metrika: ``core.security_metrics``.
"""

from __future__ import annotations

import logging

from django.conf import settings
from django.contrib import messages
from django.contrib.auth import logout
from django.db import transaction
from django.shortcuts import redirect, render
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache

from apps.accounts import outside_totp
from apps.accounts import totp as totp_math
from apps.accounts.middleware_privileged_otp import is_page_navigation
from core.admin_auth import is_local_redirect_path
from core.audit import log_action
from core.constants import AuditAction
from core.rate_limit import clear_rate_limit, is_rate_limited, record_rate_limit_hit
from core.security_metrics import record_security_event
from core.utils import get_client_ip

logger = logging.getLogger(__name__)

CTX = "accounts.outside_totp"
NEXT_KEY = "outside_totp_next"
RESOURCE = "accounts.outside_totp"
SCOPE_VERIFY = "outside_totp_verify"
SCOPE_VERIFY_USER = "outside_totp_verify_user"
DEFAULT_USER_RATE = "15/1h"


def audit(request, user, *, action, reason):
    try:
        log_action(
            action=action,
            user=user,
            request=request,
            reason=reason,
            resource_type=RESOURCE,
            resource_id=str(user.pk),
            resource_repr=user.get_username(),
        )
    except Exception:  # noqa: BLE001 — audit girişi dayandırmır
        logger.exception("outside_totp: audit yazılmadı")


def remember_next(request):
    # Arxa plan yükləməsi (manifest/şəkil) əsl ``next``-in üstünə yazmasın (PLAT-05 presedenti, 2026-12-13).
    if request.method == "GET" and not is_page_navigation(request):
        return
    candidate = (request.GET.get("next") or request.POST.get("next") or "").strip()
    if candidate and is_local_redirect_path(candidate):
        request.session[NEXT_KEY] = candidate


def redirect_next(request):
    target = str(request.session.pop(NEXT_KEY, "") or "")
    return redirect(target if is_local_redirect_path(target) else "accounts:profile")


def rate_keys(request, user):
    return (str(user.pk), get_client_ip(request) or "unknown"), (str(user.pk),)


def rate_limited(request, user, scope=SCOPE_VERIFY, user_scope=SCOPE_VERIFY_USER):
    pair, single = rate_keys(request, user)
    limited, _ = is_rate_limited(scope, _rate(), *pair)
    limited_user, _ = is_rate_limited(user_scope, _user_rate(), *single)
    return limited or limited_user


def record_failure(request, user, scope=SCOPE_VERIFY, user_scope=SCOPE_VERIFY_USER):
    pair, single = rate_keys(request, user)
    record_rate_limit_hit(scope, _rate(), *pair)
    record_rate_limit_hit(user_scope, _user_rate(), *single)


def clear_failures(request, user, scope=SCOPE_VERIFY, user_scope=SCOPE_VERIFY_USER):
    pair, single = rate_keys(request, user)
    clear_rate_limit(scope, *pair)
    clear_rate_limit(user_scope, *single)


def _rate():
    return getattr(settings, "OTP_VERIFY_RATE_LIMIT", "5/10m") or "5/10m"


def _user_rate():
    return getattr(settings, "TOTP_USER_RATE_LIMIT", DEFAULT_USER_RATE) or DEFAULT_USER_RATE


def locked_response(request, user):
    audit(request, user, action=AuditAction.DENY, reason="totp_rate_limited")
    record_security_event("totp_failed")
    return render(request, "accounts/totp_verify.html", {"locked": True}, status=429)


def block_unenrolled(request):
    """Superadmin kənardan, TOTP qoşulmayıb: audit + metrika + çıxış (sessiya bağlanır)."""
    user = outside_totp.actor(request)
    if user is not None and getattr(user, "is_authenticated", False):
        audit(request, user, action=AuditAction.DENY, reason="totp_blocked_unenrolled")
    record_security_event("totp_blocked_unenrolled")
    logout(request)


def blocked_response(request):
    block_unenrolled(request)
    return render(request, "accounts/totp_verify.html", {"blocked": True}, status=403)


def check_device_code(user, code) -> bool:
    """Təsdiqlənmiş cihazın sirri ilə kodu yoxla; uğurda ``last_used_step`` yazılır (sətir kilidi — replay yarışı)."""
    from apps.accounts.totp_models import TOTPDevice

    with transaction.atomic():
        device = TOTPDevice.objects.select_for_update().filter(user_id=user.pk).first()
        if device is None or not device.is_confirmed:
            return False
        step = totp_math.verify(device.secret(), code, device.last_used_step)
        if step is None:
            return False
        device.last_used_step = step
        device.save(update_fields=["last_used_step", "updated_at"])
    return True


def _verify(request, user):
    if rate_limited(request, user):
        return locked_response(request, user)
    if not check_device_code(user, request.POST.get("code")):
        record_failure(request, user)
        audit(request, user, action=AuditAction.DENY, reason="totp_failed")
        record_security_event("totp_failed")
        messages.error(request, pgettext(CTX, "Kod yanlışdır və ya vaxtı keçib. Tətbiqdəki təzə kodu daxil edin."))
        return redirect("accounts:totp_verify")
    clear_failures(request, user)
    outside_totp.mark_verified(request, user)
    audit(request, user, action=AuditAction.VERIFY, reason="totp_verified")
    record_security_event("totp_verified")
    if outside_totp.requirement_for(user)[1]:
        record_security_event("superadmin_outside_login")
    return redirect_next(request)


@never_cache
def totp_verify_view(request):
    user = outside_totp.actor(request)
    if user is None or not getattr(user, "is_authenticated", False):
        return redirect("accounts:login")
    state = outside_totp.totp_gate_state(request)
    if state == outside_totp.STATE_ENROLL_BLOCKED:
        return blocked_response(request)
    remember_next(request)
    if state == outside_totp.STATE_NEED_ENROLL:
        return redirect("accounts:totp_enroll")
    if state == outside_totp.STATE_NONE:
        return redirect_next(request)
    if request.method == "POST":
        return _verify(request, user)
    if rate_limited(request, user):
        return render(request, "accounts/totp_verify.html", {"locked": True}, status=429)
    return render(request, "accounts/totp_verify.html", {"user_display": user.get_full_name() or user.get_username()})


__all__ = [
    "audit",
    "block_unenrolled",
    "blocked_response",
    "check_device_code",
    "clear_failures",
    "locked_response",
    "rate_limited",
    "record_failure",
    "redirect_next",
    "remember_next",
    "totp_verify_view",
]
