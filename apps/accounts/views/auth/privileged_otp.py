"""«Giriş təsdiqi» — kənardan girən ``*`` rollu hesabın e-poçt kodu (təhlükəsizlik auditi 2026-12-12, PLAT-05).

GET: kod hələ göndərilməyibsə göndərir (mövcud idempotent ``request_email_otp``, məqsəd ``login``) və formanı
göstərir. POST ``action=verify``: kodu yoxlayır → sessiyada təsdiq, audit, ``next``-ə keçid. POST ``action=send``:
yenidən göndəriş (cooldown daxilində yeni kod vermir). Qapı: ``apps/accounts/middleware_privileged_otp.py``.
"""

from __future__ import annotations

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.shortcuts import redirect, render
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache

from apps.accounts import privileged_login_otp as policy
from apps.accounts.middleware_privileged_otp import is_page_navigation
from apps.accounts.models import EmailOTP
from core.admin_auth import is_local_redirect_path
from core.audit import log_action
from core.constants import AuditAction
from core.security_metrics import record_security_event

from ...services import OTPRateLimitError, get_otp_timer_context, request_email_otp, verify_email_otp
from ...services.otp_messages import otp_already_sent_message, otp_failure_message, otp_hourly_limit_message

_CTX = "accounts.privileged_otp"
_NEXT_KEY = "priv_otp_next"
_SENT_KEY = "priv_otp_sent_uid"
PURPOSE = EmailOTP.Purpose.LOGIN


def _audit(request, user, *, action, reason):
    try:
        log_action(
            action=action,
            user=user,
            request=request,
            reason=reason,
            resource_type="accounts.privileged_otp",
            resource_id=str(user.pk),
            resource_repr=user.get_username(),
        )
    except Exception:  # noqa: BLE001 — audit girişi dayandırmır
        pass


def _remember_next(request):
    # Arxa plan yükləməsi (yönləndirilmiş manifest/şəkil sorğusu) əsl ``next``-in üstünə yazmasın (2026-12-13).
    if request.method == "GET" and not is_page_navigation(request):
        return
    candidate = (request.GET.get("next") or request.POST.get("next") or "").strip()
    if candidate and is_local_redirect_path(candidate):
        request.session[_NEXT_KEY] = candidate


def _send(request, user, *, announce):
    try:
        result = request_email_otp(user.email, user=user, purpose=PURPOSE, request=request)
    except OTPRateLimitError as exc:
        messages.error(request, otp_hourly_limit_message(exc.retry_after))
        return
    except Exception:  # noqa: BLE001 — məktub getmədisə istifadəçiyə deyilir
        messages.error(request, pgettext(_CTX, "Kod göndərilə bilmədi. Bir az sonra yenidən cəhd edin."))
        return
    request.session[_SENT_KEY] = str(user.pk)
    if result.reused:
        if announce:
            messages.info(request, otp_already_sent_message(result.resend_available_in))
        return
    _audit(request, user, action=AuditAction.CREATE, reason="privileged_otp_sent")
    messages.success(request, pgettext(_CTX, "Təsdiq kodu e-poçt ünvanınıza göndərildi."))


def _verify(request, user):
    code = "".join(ch for ch in (request.POST.get("code") or "") if ch.isdigit())
    result = verify_email_otp(email=user.email, code=code, user=user, purpose=PURPOSE)
    if not result.success:
        _audit(request, user, action=AuditAction.DENY, reason="privileged_otp_failed")
        record_security_event("privileged_otp_failed")
        messages.error(request, otp_failure_message(result))
        return None
    policy.mark_verified(request, user)
    _audit(request, user, action=AuditAction.VERIFY, reason="privileged_otp_verified")
    target = str(request.session.pop(_NEXT_KEY, "") or "")
    return redirect(target if is_local_redirect_path(target) else "accounts:profile")


@never_cache
@login_required
def privileged_otp_view(request):
    user = policy.actor(request)
    if not policy.otp_required(request):
        target = str(request.session.pop(_NEXT_KEY, "") or "")
        return redirect(target if is_local_redirect_path(target) else "accounts:profile")
    _remember_next(request)
    has_email = bool((user.email or "").strip())
    if request.method == "POST" and has_email:
        action = (request.POST.get("action") or "").strip()
        if action == "verify":
            response = _verify(request, user)
            if response is not None:
                return response
        elif action == "send":
            _send(request, user, announce=True)
        return redirect("accounts:privileged_otp")
    if has_email and str(request.session.get(_SENT_KEY, "")) != str(user.pk):
        _send(request, user, announce=False)
    context = {
        "has_email": has_email,
        "masked_email": policy.masked_email(user.email),
        "user_display": user.get_full_name() or user.get_username(),
        **(get_otp_timer_context(user, email=user.email, purpose=PURPOSE) if has_email else {}),
    }
    return render(request, "accounts/privileged_otp.html", context)


__all__ = ["privileged_otp_view"]
