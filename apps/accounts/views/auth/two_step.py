"""Könüllü iki addımlı giriş (sahib 2026-12-24): idarə səhifəsi və kənardan girişdə kod səhifəsi.

``two_step_settings_view`` — əvvəl hazırkı parol (10 dəqiqəlik təsdiq), sonra e-poçt kodu və / və ya Authenticator qoşulur:
üsul YALNIZ düz kod daxil ediləndən sonra aktivləşir. Pillə (sahib 2026-12-26): e-poçt — 2 addım, sonra Authenticator —
3 addım (e-poçtu olmayan hesab birbaşa Authenticator qoşur). İlk qoşulmada 10 ehtiyat kodu bir dəfə göstərilir. Məcburi
Authenticator (``outside_totp.requirement_for``) buradan söndürülmür, üstünə e-poçt kodu qoşula bilər. View-as altında açılmır.

``two_step_verify_view`` — qapı (``PrivilegedOTPGateMiddleware``) bura yönləndirir: gözlənilən addımın kodu və ya ehtiyat
kodu; 3 addımlı girişdə e-poçtdan sonra Authenticator soruşulur.
Sürət həddi ``totp.rate_limited`` (hesab+IP və hesab üzrə); audit ``accounts.outside_totp`` resursunda.
"""

from __future__ import annotations

import time

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache

from apps.accounts import outside_totp
from apps.accounts import totp as totp_math
from apps.accounts import two_step
from apps.accounts.models import EmailOTP
from apps.accounts.privileged_login_otp import masked_email
from core.constants import AuditAction

from ...services import OTPRateLimitError, get_otp_timer_context, request_email_otp, verify_email_otp
from ...services.otp_messages import otp_already_sent_message, otp_failure_message, otp_hourly_limit_message
from . import totp as shared
from .totp_enroll import confirm_pending, pending_secret

CTX = "accounts.two_step"
PURPOSE = EmailOTP.Purpose.LOGIN
REAUTH_KEY = "two_step_reauth"
REAUTH_SECONDS = 600
SENT_KEY = "two_step_sent_uid"
SCOPE, SCOPE_USER = "two_step_verify", "two_step_verify_user"
SCOPE_PW, SCOPE_PW_USER = "two_step_password", "two_step_password_user"


def _wrong_code(request):
    messages.error(request, pgettext(CTX, "Kod yanlışdır və ya vaxtı keçib."))


def _send(request, user, *, announce):
    try:
        result = request_email_otp(user.email, user=user, purpose=PURPOSE, request=request)
    except OTPRateLimitError as exc:
        messages.error(request, otp_hourly_limit_message(exc.retry_after))
        return
    except Exception:  # noqa: BLE001 — məktub getmədisə istifadəçiyə deyilir
        messages.error(request, pgettext(CTX, "Kod göndərilə bilmədi. Bir az sonra yenidən cəhd edin."))
        return
    request.session[SENT_KEY] = str(user.pk)
    if result.reused:
        if announce:
            messages.info(request, otp_already_sent_message(result.resend_available_in))
        return
    messages.success(request, pgettext(CTX, "Təsdiq kodu e-poçt ünvanınıza göndərildi."))


def _email_context(user):
    return {
        "masked_email": masked_email(user.email),
        **get_otp_timer_context(user, email=user.email, purpose=PURPOSE),
    }


# ── İdarə səhifəsi ──────────────────────────────────────────────────────────


def _level(factors) -> int:
    return len(factors) + 1 if factors else 0


def _reauthenticated(request, user) -> bool:
    stamp = request.session.get(REAUTH_KEY)
    return (
        isinstance(stamp, list) and str(stamp[0]) == str(user.pk) and int(time.time()) - int(stamp[1]) < REAUTH_SECONDS
    )


def _check_password(request, user):
    if shared.rate_limited(request, user, SCOPE_PW, SCOPE_PW_USER):
        return shared.locked_response(request, user)
    if not user.check_password(request.POST.get("password") or ""):
        shared.record_failure(request, user, SCOPE_PW, SCOPE_PW_USER)
        shared.audit(request, user, action=AuditAction.DENY, reason="two_step_password_failed")
        messages.error(request, pgettext(CTX, "Parol yanlışdır."))
        return redirect("accounts:two_step")
    shared.clear_failures(request, user, SCOPE_PW, SCOPE_PW_USER)
    request.session[REAUTH_KEY] = [str(user.pk), int(time.time())]
    if (user.email or "").strip() and not two_step.factors_for(user):  # «Aktivləşdir» → birbaşa e-poçt kodu
        return redirect(f"{request.path}?m={two_step.METHOD_EMAIL}")
    return redirect("accounts:two_step")


def _enabled(request, user, method):
    codes = two_step.enable(user, method)
    two_step.mark_verified(request, user)
    shared.audit(request, user, action=AuditAction.CREATE, reason=f"two_step_{method}_enabled")
    if len(two_step.factors_for(user)) > 1:
        messages.success(request, pgettext(CTX, "Üç addımlı giriş aktivləşdi."))
    else:
        messages.success(request, pgettext(CTX, "İki addımlı giriş aktivləşdi."))
    return _show_codes(request, codes) if codes else redirect("accounts:two_step")


def _show_codes(request, codes):
    # Kodlar yönləndirməsiz, birbaşa cavabda göstərilir — sessiyaya və bazaya açıq mətnlə yazılmır.
    return render(request, "accounts/two_step.html", {"step": "codes", "codes": codes})


def _confirm(request, user, method):
    if shared.rate_limited(request, user, SCOPE, SCOPE_USER):
        return shared.locked_response(request, user)
    if method == two_step.METHOD_TOTP:
        passed = confirm_pending(user, request.POST.get("code"))
        if not passed:
            _wrong_code(request)
    else:
        result = verify_email_otp(email=user.email, code=request.POST.get("code") or "", user=user, purpose=PURPOSE)
        passed = result.success
        if not passed:
            messages.error(request, otp_failure_message(result))
    if not passed:
        shared.record_failure(request, user, SCOPE, SCOPE_USER)
        shared.audit(request, user, action=AuditAction.DENY, reason=f"two_step_{method}_enable_failed")
        return redirect(f"{request.path}?m={method}")
    shared.clear_failures(request, user, SCOPE, SCOPE_USER)
    return _enabled(request, user, method)


def _can_add_totp(methods, *, has_email, required) -> bool:
    """Authenticator üçüncü addımdır: əvvəl e-poçt kodu qoşulur (ünvanı olmayan hesab istisnadır)."""
    return not required and two_step.METHOD_TOTP not in methods and (not has_email or two_step.METHOD_EMAIL in methods)


def _settings_post(request, user, *, has_email, required):
    action = (request.POST.get("action") or "").strip()
    methods = two_step.methods_for(user)
    if action == "confirm_email" and has_email:
        return _confirm(request, user, two_step.METHOD_EMAIL)
    if action == "confirm_totp" and _can_add_totp(methods, has_email=has_email, required=required):
        return _confirm(request, user, two_step.METHOD_TOTP)
    if action == "send_email" and has_email:
        _send(request, user, announce=True)
        return redirect(f"{request.path}?m={two_step.METHOD_EMAIL}")
    if action == "new_codes" and methods:
        shared.audit(request, user, action=AuditAction.UPDATE, reason="two_step_recovery_reissued")
        return _show_codes(request, two_step.issue_recovery_codes(user))
    if action in ("disable_email", "disable_totp") and action.removeprefix("disable_") in methods:
        method = action.removeprefix("disable_")
        two_step.disable(user, method)
        two_step.mark_verified(request, user)
        shared.audit(request, user, action=AuditAction.DELETE, reason=f"two_step_{method}_disabled")
        messages.success(request, pgettext(CTX, "Üsul söndürüldü."))
    return redirect("accounts:two_step")


@never_cache
@login_required
def two_step_settings_view(request):
    user = outside_totp.actor(request)
    if getattr(request, "is_view_as", False):
        return redirect("accounts:profile")
    required = outside_totp.requirement_for(user)[0]
    if required and outside_totp.confirmed_device(user) is None:
        return render(request, "accounts/two_step.html", {"step": "required"})
    if not user.has_usable_password():
        return render(request, "accounts/two_step.html", {"step": "no_password"})
    if not _reauthenticated(request, user):
        if request.method == "POST" and request.POST.get("action") == "password":
            return _check_password(request, user)
        context = {"step": "password", "level": _level(two_step.factors_for(user)), "required": required}
        return render(request, "accounts/two_step.html", context)
    has_email = bool((user.email or "").strip())
    if request.method == "POST":
        return _settings_post(request, user, has_email=has_email, required=required)
    pref = two_step.preference(user)
    methods = two_step.methods_for(user)
    context = {
        "step": "manage",
        "methods": methods,
        "level": _level(two_step.factors_for(user, methods)),
        "required": required,
        "can_add_totp": _can_add_totp(methods, has_email=has_email, required=required),
        "has_email": has_email,
        "masked_email": masked_email(user.email),
        "codes_left": len(pref.recovery_hashes) if pref else 0,
    }
    wanted = request.GET.get("m")
    if wanted == two_step.METHOD_EMAIL and has_email and wanted not in methods:
        if str(request.session.get(SENT_KEY, "")) != str(user.pk):
            _send(request, user, announce=False)
        context.update(step="email", **_email_context(user))
    elif wanted == two_step.METHOD_TOTP and context["can_add_totp"]:
        secret = pending_secret(user)
        uri = totp_math.provisioning_uri(secret, user.get_username())
        context.update(step="totp", qr_data_uri=totp_math.qr_svg_data_uri(uri), manual_key=totp_math.grouped(secret))
    return render(request, "accounts/two_step.html", context)


# ── Girişdə kod ─────────────────────────────────────────────────────────────


def _passes(user, method, code, request) -> bool:
    if method == two_step.METHOD_TOTP:
        passed = shared.check_device_code(user, code)
    elif method == two_step.METHOD_RECOVERY:
        passed = two_step.use_recovery_code(user, code)
    else:
        result = verify_email_otp(email=user.email, code=code or "", user=user, purpose=PURPOSE)
        if not result.success:
            messages.error(request, otp_failure_message(result))
        return result.success
    if not passed:
        _wrong_code(request)
    return passed


def _verify(request, user, method, factor):
    if shared.rate_limited(request, user, SCOPE, SCOPE_USER):
        return shared.locked_response(request, user)
    if not _passes(user, method, request.POST.get("code"), request):
        shared.record_failure(request, user, SCOPE, SCOPE_USER)
        shared.audit(request, user, action=AuditAction.DENY, reason=f"two_step_{method}_failed")
        return redirect(f"{request.path}?m={method}")
    shared.clear_failures(request, user, SCOPE, SCOPE_USER)
    request.session.pop(SENT_KEY, None)
    finished = two_step.pass_step(request, user, factor)
    shared.audit(request, user, action=AuditAction.VERIFY, reason=f"two_step_{method}_verified")
    return shared.redirect_next(request) if finished else redirect("accounts:two_step_verify")


@never_cache
def two_step_verify_view(request):
    user = outside_totp.actor(request)
    if user is None or not getattr(user, "is_authenticated", False):
        return redirect("accounts:login")
    shared.remember_next(request)
    if not two_step.required(request):
        return shared.redirect_next(request)
    methods = two_step.methods_for(user)
    factors = two_step.factors_for(user, methods)
    pending = two_step.pending_factors(request.session, user, factors)
    if not methods or not pending:  # qoşulma bu arada dəyişib (söndürülüb və ya RİM-də sıfırlanıb)
        two_step.remember_at_login(request, user)
        return shared.redirect_next(request)
    factor = pending[0]
    wanted = request.POST.get("method") or request.GET.get("m")
    method = wanted if wanted == two_step.METHOD_RECOVERY and wanted in methods else factor
    if request.method == "POST" and wanted in factors and wanted != method:
        return redirect("accounts:two_step_verify")  # köhnə səhifədən artıq keçilmiş addımın kodu gəlib
    if request.method == "POST":
        if request.POST.get("action") == "send" and method == two_step.METHOD_EMAIL:
            _send(request, user, announce=True)
            return redirect(f"{request.path}?m={method}")
        return _verify(request, user, method, factor)
    context = {
        "step": "verify",
        "method": method,
        "factor": factor,
        "methods": methods,
        "step_total": len(factors) + 1,
        "step_number": len(factors) - len(pending) + 2,
    }
    if method == two_step.METHOD_EMAIL:
        if str(request.session.get(SENT_KEY, "")) != str(user.pk):
            _send(request, user, announce=False)
        context.update(_email_context(user))
    return render(request, "accounts/two_step.html", context)


__all__ = ["two_step_settings_view", "two_step_verify_view"]
