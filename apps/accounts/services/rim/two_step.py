"""RİM istifadəçi kartı — «İki addımlı giriş» vəziyyəti və sıfırlanması (sahib 2026-12-22).

Kənardan girişdə Authenticator kodu tələb olunan hesab (superadmin, RİM rəhbəri, bal dəyişə bilən rollar —
:func:`apps.accounts.outside_totp.requirement_for`) və ya artıq qoşulmuş tətbiqi olan hesab üçün kartda vəziyyət
görünür. «Sıfırla» — telefon itəndə / dəyişəndə: qoşulma silinir, hesabın bütün açıq sessiyaları bitir, şəxs növbəti
kənardan girişdə tətbiqi yenidən qoşur (superadmin — yalnız universitet şəbəkəsindən). ``reset_totp`` əmrinin UI
qarşılığıdır; eyni audit (``accounts.outside_totp`` / ``totp_reset``) və metrika.

Qapı: hədəf aktorun idarə sahəsindədir (``assert_can_manage``) + ``user.credentials`` (parol təyini ilə eyni açar) +
başqa təşkilatdakı səlahiyyət yoxlaması (``assert_no_foreign_authority``). Səbəb məcburidir.
"""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from .policy import PERM_CREDENTIALS, assert_can_manage, assert_no_foreign_authority, require_permission

_CTX = "accounts.rim.modal"
RESOURCE = "accounts.outside_totp"


def _device(user):
    from apps.accounts.totp_models import TOTPDevice

    return TOTPDevice.objects.filter(user_id=user.pk).first()


def card(actor, user, *, manageable: bool):
    """Kart məlumatı; hesab üçün iki addımlı giriş aktual deyilsə ``None``."""
    from apps.accounts.outside_totp import requirement_for
    from apps.accounts.two_step import METHOD_EMAIL, METHOD_TOTP, methods_for

    try:
        required = requirement_for(user)[0]
        device = _device(user)
        voluntary = [] if required else methods_for(user)
    except Exception:  # noqa: BLE001 — kart detal panelini sındırmasın
        return None
    if not required and device is None and not voluntary:
        return None
    enrolled = device is not None and device.is_confirmed
    if enrolled and required:
        status = pgettext(
            _CTX, "Qoşulub (%(date)s). Universitet şəbəkəsindən kənardan girişdə telefondakı tətbiqin kodu soruşulur."
        ) % {"date": timezone.localtime(device.confirmed_at).strftime("%d.%m.%Y")}
    elif voluntary:
        names = {METHOD_TOTP: pgettext(_CTX, "Authenticator"), METHOD_EMAIL: pgettext(_CTX, "e-poçt kodu")}
        status = pgettext(
            _CTX, "Könüllü qoşub: %(methods)s. Universitet şəbəkəsindən kənardan girişdə kod soruşulur."
        ) % {"methods": ", ".join(names[item] for item in voluntary if item in names)}
    elif enrolled:
        status = pgettext(_CTX, "Qoşulub, amma bu hesabın hazırkı rolları üçün artıq tələb olunmur.")
    else:
        status = pgettext(
            _CTX, "Hələ qoşulmayıb. Şəxs universitet şəbəkəsindən kənardan ilk dəfə girəndə e-poçt kodu ilə qoşacaq."
        )
    return {
        "required": bool(required),
        "enrolled": enrolled or bool(voluntary),
        "status_text": status,
        "can_reset": bool(manageable and (device is not None or voluntary) and actor.has(PERM_CREDENTIALS)),
    }


def reset(actor, target, *, reason="", request=None) -> dict:
    """Qoşulmanı sil + sessiyaları bitir. Qoşulma yoxdursa ``RimAccessError``."""
    from apps.accounts import two_step
    from apps.accounts.totp_models import TOTPDevice
    from apps.audit.public import log_action
    from core.constants import AuditAction
    from core.security_metrics import record_security_event

    from .lifecycle import normalize_reason
    from .policy import RimAccessError

    require_permission(actor, PERM_CREDENTIALS)
    assert_can_manage(actor, target)
    assert_no_foreign_authority(actor, target)
    text = normalize_reason(reason)
    with transaction.atomic():
        device = TOTPDevice.objects.select_for_update().filter(user_id=target.pk).first()
        voluntary = two_step.clear(target)
        if device is None and not voluntary:
            raise RimAccessError(
                "two_step_not_enrolled",
                pgettext(_CTX, "Bu hesabda iki addımlı giriş qoşulmayıb — sıfırlanacaq heç nə yoxdur."),
                status=400,
            )
        was_confirmed = device is not None and device.is_confirmed
        if device is not None:
            device.delete()
        log_action(
            AuditAction.DELETE,
            user=actor.user,
            organization=getattr(actor, "organization", None),
            request=request,
            reason=f"totp_reset: RİM: {text}",
            resource_type=RESOURCE,
            resource_id=str(target.pk),
            resource_repr=target.username,
            changes={"operation": "totp_reset", "was_confirmed": was_confirmed, "source": "rim_card"},
        )
    record_security_event("totp_reset")
    return {"sessions_ended": end_user_sessions(target.pk)}


def end_user_sessions(user_pk) -> int:
    """İstifadəçinin bütün aktiv sessiyalarını bitirir (``reset_totp`` / ``security_shield --revoke-sessions`` üsulu)."""
    from django.conf import settings
    from django.contrib.sessions.models import Session
    from django.utils.module_loading import import_string

    store_class = import_string(settings.SESSION_ENGINE + ".SessionStore")
    ended = 0
    for session in Session.objects.filter(expire_date__gt=timezone.now()).iterator(chunk_size=2000):
        if str(session.get_decoded().get("_auth_user_id")) == str(user_pk):
            store_class(session_key=session.session_key).delete()
            ended += 1
    return ended


__all__ = ["card", "end_user_sessions", "reset"]
