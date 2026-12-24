"""«İki addımlı təsdiqi qoşmaq» — Authenticator (QR + təsdiq kodu) qoşulması (sərtləşdirmə 2026-12-19, sahib qərarı).

Kim: superadmin, RİM rəhbəri və bal dəyişə bilən rollar (``outside_totp.requirement_for``; 2026-12-22). Addımlar (``step``):

* ``blocked`` — superadmin kənardan, qoşulmayıb: izah + çıxış (qoşulma YALNIZ universitet şəbəkəsindən);
* ``email`` — RİM rəhbəri kənardan, ilk dəfə: əvvəl hesabın e-poçtuna gələn kod (PLAT-05 servisləri, məqsəd
  ``login``), sonra QR;
* ``current`` — artıq qoşulubsa (yalnız daxildən): yenidən qoşmaq üçün HAZIRKI Authenticator kodu;
* ``qr`` — QR + əl ilə açar (4-lük qruplar) + təsdiq kodu → sirr təsdiqlənir, sessiya təsdiqli sayılır.

Kənardan artıq qoşulmuş cihazı dəyişmək olmaz (yalnız daxildən və ya ``reset_totp`` əmri). View-as altında açılmır.
Sirr loglanmır; QR ``data:`` SVG kimi verilir (CSP ``img-src data:``).
"""

from __future__ import annotations

from datetime import timedelta

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.shortcuts import redirect, render
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache

from apps.accounts import outside_totp
from apps.accounts import totp as totp_math
from apps.accounts.models import EmailOTP
from apps.accounts.totp_models import TOTPDevice
from core.constants import AuditAction
from core.security_metrics import record_security_event

from ...services import OTPRateLimitError, get_otp_timer_context, request_email_otp, verify_email_otp
from ...services.otp_messages import otp_already_sent_message, otp_failure_message, otp_hourly_limit_message
from . import totp as shared

CTX = shared.CTX
PENDING_TTL = timedelta(minutes=15)
EMAIL_OK_KEY = "outside_totp_enroll_email_uid"
EMAIL_SENT_KEY = "outside_totp_enroll_sent_uid"
CURRENT_OK_KEY = "outside_totp_reenroll_uid"
SCOPE_ENROLL = "outside_totp_enroll"
SCOPE_ENROLL_USER = "outside_totp_enroll_user"
EMAIL_PURPOSE = EmailOTP.Purpose.LOGIN


def _flag(request, key, user) -> bool:
    return str(request.session.get(key, "")) == str(user.pk)


def pending_secret(user) -> str:
    """Göstəriləcək (hələ təsdiqlənməmiş) sirr — 15 dəqiqə eyni qalır (QR skan olunub səhifə yenilənsə də)."""
    device, _created = TOTPDevice.objects.get_or_create(user=user)
    fresh = device.pending_created_at and timezone.now() - device.pending_created_at < PENDING_TTL
    secret = device.pending_secret() if fresh else ""
    if not secret:
        secret = totp_math.generate_secret()
        device.pending_secret_encrypted = totp_math.encrypt_secret(secret)
        device.pending_created_at = timezone.now()
        device.save(update_fields=["pending_secret_encrypted", "pending_created_at", "updated_at"])
    return secret


def confirm_pending(user, code) -> bool:
    """Göstərilən (gözləyən) sirri düz kodla təsdiqləyir — cihaz yalnız bundan sonra aktiv olur."""
    with transaction.atomic():
        device = TOTPDevice.objects.select_for_update().filter(user_id=user.pk).first()
        pending = device.pending_secret() if device is not None else ""
        expired = (
            device is None
            or not device.pending_created_at
            or (timezone.now() - device.pending_created_at >= PENDING_TTL)
        )
        step = None if expired else totp_math.verify(pending, code)
        if step is not None:
            device.secret_encrypted = device.pending_secret_encrypted
            device.pending_secret_encrypted = ""
            device.pending_created_at = None
            device.confirmed_at = timezone.now()
            device.last_used_step = step
            device.save()
    return step is not None


def _confirm(request, user, *, reenroll: bool):
    if shared.rate_limited(request, user, SCOPE_ENROLL, SCOPE_ENROLL_USER):
        return shared.locked_response(request, user)
    if not confirm_pending(user, request.POST.get("code")):
        shared.record_failure(request, user, SCOPE_ENROLL, SCOPE_ENROLL_USER)
        shared.audit(request, user, action=AuditAction.DENY, reason="totp_enroll_failed")
        record_security_event("totp_failed")
        messages.error(request, pgettext(CTX, "Kod yanlışdır və ya vaxtı keçib. Tətbiqdəki təzə kodu daxil edin."))
        return redirect("accounts:totp_enroll")
    shared.clear_failures(request, user, SCOPE_ENROLL, SCOPE_ENROLL_USER)
    for key in (EMAIL_OK_KEY, EMAIL_SENT_KEY, CURRENT_OK_KEY):
        request.session.pop(key, None)
    outside_totp.mark_verified(request, user)
    shared.audit(
        request,
        user,
        action=AuditAction.UPDATE if reenroll else AuditAction.CREATE,
        reason="totp_reenrolled" if reenroll else "totp_enrolled",
    )
    record_security_event("totp_enrolled")
    messages.success(request, pgettext(CTX, "İki addımlı təsdiq qoşuldu."))
    return shared.redirect_next(request)


def _verify_current(request, user):
    if shared.rate_limited(request, user):
        return shared.locked_response(request, user)
    if not shared.check_device_code(user, request.POST.get("code")):
        shared.record_failure(request, user)
        shared.audit(request, user, action=AuditAction.DENY, reason="totp_failed")
        record_security_event("totp_failed")
        messages.error(request, pgettext(CTX, "Kod yanlışdır və ya vaxtı keçib. Tətbiqdəki təzə kodu daxil edin."))
        return redirect("accounts:totp_enroll")
    shared.clear_failures(request, user)
    request.session[CURRENT_OK_KEY] = str(user.pk)
    return redirect("accounts:totp_enroll")


def _send_email(request, user, *, announce):
    try:
        result = request_email_otp(user.email, user=user, purpose=EMAIL_PURPOSE, request=request)
    except OTPRateLimitError as exc:
        messages.error(request, otp_hourly_limit_message(exc.retry_after))
        return
    except Exception:  # noqa: BLE001 — məktub getmədisə istifadəçiyə deyilir
        messages.error(request, pgettext(CTX, "Kod göndərilə bilmədi. Bir az sonra yenidən cəhd edin."))
        return
    request.session[EMAIL_SENT_KEY] = str(user.pk)
    if result.reused:
        if announce:
            messages.info(request, otp_already_sent_message(result.resend_available_in))
        return
    shared.audit(request, user, action=AuditAction.CREATE, reason="totp_enroll_email_sent")
    messages.success(request, pgettext(CTX, "Təsdiq kodu e-poçt ünvanınıza göndərildi."))


def _verify_email(request, user):
    result = verify_email_otp(email=user.email, code=request.POST.get("code") or "", user=user, purpose=EMAIL_PURPOSE)
    if not result.success:
        shared.audit(request, user, action=AuditAction.DENY, reason="totp_enroll_email_failed")
        record_security_event("totp_failed")
        messages.error(request, otp_failure_message(result))
        return redirect("accounts:totp_enroll")
    request.session[EMAIL_OK_KEY] = str(user.pk)
    shared.audit(request, user, action=AuditAction.VERIFY, reason="totp_enroll_email_verified")
    return redirect("accounts:totp_enroll")


def _step(request, user, *, external, is_sa, device):
    confirmed = device is not None and device.is_confirmed
    if external and is_sa and not confirmed:
        return "blocked"
    if external and confirmed:
        return "outside_reenroll"
    if external and not _flag(request, EMAIL_OK_KEY, user):
        return "email"
    if confirmed and not _flag(request, CURRENT_OK_KEY, user):
        return "current"
    return "qr"


@never_cache
@login_required
def totp_enroll_view(request):
    user = outside_totp.actor(request)
    if getattr(request, "is_view_as", False):
        # Review 2026-12-19 #4: kənarda qoşulmamış hesab view-as altında profilə yönlənsəydi, qapı onu yenə bura
        # qaytarırdı (sonsuz dövr). Görünüş rejimində qoşulma yoxdur — izah səhifəsi.
        if outside_totp.is_external(request):
            return _view_as_outside_page(request)
        return redirect("accounts:profile")
    need, is_sa = outside_totp.requirement_for(user)
    if not need:
        return redirect("accounts:profile")
    external = outside_totp.is_external(request)
    device = TOTPDevice.objects.filter(user_id=user.pk).first()
    step = _step(request, user, external=external, is_sa=is_sa, device=device)
    if step == "blocked":
        return shared.blocked_response(request)
    if step == "outside_reenroll":
        messages.info(request, pgettext(CTX, "Authenticator-u dəyişmək yalnız universitet şəbəkəsindən mümkündür."))
        if outside_totp.is_verified_session(request.session, user):
            return redirect("accounts:profile")
        return redirect("accounts:totp_verify")
    shared.remember_next(request)
    has_email = bool((user.email or "").strip())
    if request.method == "POST":
        action = (request.POST.get("action") or "").strip()
        if step == "qr" and action == "confirm":
            return _confirm(request, user, reenroll=bool(device and device.is_confirmed))
        if step == "current" and action == "verify_current":
            return _verify_current(request, user)
        if step == "email" and has_email and action == "verify_email":
            return _verify_email(request, user)
        if step == "email" and has_email and action == "send_email":
            _send_email(request, user, announce=True)
        return redirect("accounts:totp_enroll")
    # Sahib 2026-12-22: bal dəyişə bilən rollara «niyə» sadə dillə izah olunur (superadmin üçün yox).
    context = {"step": step, "has_email": has_email, "is_external": external, "show_reason": not is_sa}
    if step == "email" and has_email:
        if not _flag(request, EMAIL_SENT_KEY, user):
            _send_email(request, user, announce=False)
        from apps.accounts.privileged_login_otp import masked_email

        context.update(masked_email=masked_email(user.email))
        context.update(get_otp_timer_context(user, email=user.email, purpose=EMAIL_PURPOSE))
    if step == "qr":
        secret = pending_secret(user)
        uri = totp_math.provisioning_uri(secret, user.get_username())
        context.update(qr_data_uri=totp_math.qr_svg_data_uri(uri), manual_key=totp_math.grouped(secret))
    return render(request, "accounts/totp_enroll.html", context)


__all__ = ["confirm_pending", "pending_secret", "totp_enroll_view"]


def _view_as_outside_page(request):
    from django.template.response import TemplateResponse

    response = TemplateResponse(request, "errors/network_zone.html", {"zone_reason": "totp_view_as"}, status=403)
    response.render()
    return response
