"""Profil «Şifrəni dəyiş» bölməsindəki «İki addımlı təsdiq (Authenticator)» kartı (sərtləşdirmə 2026-12-19).

Kart yalnız TOTP tələb olunan hesaba (superadmin / RİM rəhbəri — ``outside_totp.requirement_for``) görünür;
view-as altında göstərilmir (qoşulma ƏSL hesabın öz işidir). Sorğu: yalnız bu bölmə render olunanda.
"""

from django import template

register = template.Library()


@register.simple_tag(takes_context=True)
def totp_card_state(context):
    request = context.get("request")
    if request is None or getattr(request, "is_view_as", False):
        return {"eligible": False}
    from ..outside_totp import confirmed_device, requirement_for

    user = getattr(request, "user", None)
    if user is None or not getattr(user, "is_authenticated", False):
        return {"eligible": False}
    try:
        need, _is_sa = requirement_for(user)
        if not need:
            return {"eligible": False}
        device = confirmed_device(user)
    except Exception:  # noqa: BLE001 — kart bölməni sındırmasın
        return {"eligible": False}
    return {"eligible": True, "enrolled": device is not None, "confirmed_at": getattr(device, "confirmed_at", None)}


@register.simple_tag(takes_context=True)
def two_step_level(context) -> int:
    """Menyudakı yanılı / sönülü göstərici: 0, 2 və ya 3 (``two_step.login_level`` — girişdə sessiyaya yazılır)."""
    from .. import two_step

    request = context.get("request")
    user = getattr(request, "user", None)
    if not getattr(user, "is_authenticated", False) or getattr(request, "session", None) is None:
        return 0
    try:
        return two_step.login_level(request, user)
    except Exception:  # noqa: BLE001 — göstərici menyunu sındırmasın
        return 0
