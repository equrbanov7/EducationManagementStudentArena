"""Kənardan girən ``*`` rollu hesab üçün e-poçt kodu (təhlükəsizlik auditi 2026-12-12, PLAT-05, sahib təsdiqi).

Kimə: aktiv üzvlüyündə RİM rəhbəri / rektor / QŞ sədri rolu, ``*`` və ya ``user.grant_privileged`` açarı olan hesab
(superadmin deyil — o kənardan heç girmir, admin 2FA isə öz qapısındadır). Nə vaxt: sorğu universitet şəbəkəsindən
KƏNARDAN gəlir (``NETWORK_ZONE_ENFORCED`` + ``PRIVILEGED_OUTSIDE_OTP_REQUIRED``). Daxildən giriş dəyişmir.

Axın: parol keçəndən sonra hər səhifə «Giriş təsdiqi»nə yönlənir; kod hesabın e-poçtuna gedir (mövcud
``request_email_otp`` / ``verify_email_otp``, məqsəd ``login``); təsdiq sessiyaya yazılır (hesab id-si ilə) və sessiya
bitənə qədər qüvvədədir. View-as altında ƏSL istifadəçi yoxlanır (``network_zone.gate_actor``).

RİM rəhbəri (sərtləşdirmə 2026-12-19): kənardan TOTP qapısındadır (``outside_totp``) — e-poçt qapısı ona tətbiq
olunmur (:func:`totp_gated`); qapı söndürülsə yenidən e-poçt kodu.

Sorğu büdcəsi: daxili zona və ya qapı söndürülüdürsə SIFIR sorğu; kənar zonada «rəhbərdirmi» nəticəsi sessiyada
:data:`RECHECK_SECONDS` saniyə saxlanır.
"""

from __future__ import annotations

import time

from django.conf import settings

SESSION_VERIFIED = "priv_otp_verified_uid"
SESSION_NEED = "priv_otp_need"
RECHECK_SECONDS = 600
PRIVILEGED_PERMISSIONS = ("*", "user.grant_privileged")


def gate_enabled() -> bool:
    return bool(
        getattr(settings, "NETWORK_ZONE_ENFORCED", False) and getattr(settings, "PRIVILEGED_OUTSIDE_OTP_REQUIRED", True)
    )


def holds_privileged_role(user) -> bool:
    """Aktiv üzvlükdə rəhbər rolu və ya ``*`` / ``user.grant_privileged`` açarı (RLS-dən asılı olmadan)."""
    from django.db.models import Q

    from apps.accounts.password_policy import PRIVILEGED_ROLE_NAMES
    from apps.organizations.models import Membership
    from core.rls import bypass_rls

    keys = Q()
    for key in PRIVILEGED_PERMISSIONS:
        keys |= Q(role__permissions__contains=[key])
    with bypass_rls():
        return (
            Membership.objects.filter(user_id=user.pk, is_active=True, role__is_active=True)
            .filter(Q(role__name__in=PRIVILEGED_ROLE_NAMES) | keys)
            .exists()
        )


def totp_gated(user) -> bool:
    """Sərtləşdirmə 2026-12-19 (sahib): RİM rəhbəri kənardan Authenticator kodu (TOTP) ilə girir — e-poçt kodu ondan
    İKİNCİ dəfə soruşulmur (:mod:`apps.accounts.outside_totp`). TOTP qapısı söndürüləndə e-poçt qapısı geri qayıdır."""
    from apps.accounts import outside_totp

    return outside_totp.gate_enabled() and outside_totp.holds_totp_role(user)


def _cached_need(request, user) -> bool:
    session = request.session
    cached = session.get(SESSION_NEED)
    now = int(time.time())
    if (
        isinstance(cached, list)
        and len(cached) == 3
        and str(cached[0]) == str(user.pk)
        and now - cached[2] < RECHECK_SECONDS
    ):
        return bool(cached[1])
    from core.permissions import is_superadmin_user

    need = not is_superadmin_user(user) and holds_privileged_role(user) and not totp_gated(user)
    session[SESSION_NEED] = [str(user.pk), need, now]
    return need


def actor(request):
    from apps.accounts.network_zone import gate_actor

    return gate_actor(request)


def is_verified(request, user) -> bool:
    return str(request.session.get(SESSION_VERIFIED, "")) == str(getattr(user, "pk", ""))


def otp_required(request) -> bool:
    """Bu sorğu «Giriş təsdiqi»ni tələb edirmi."""
    if not gate_enabled():
        return False
    user = actor(request)
    if user is None or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
        return False
    from core.network_zone import ZONE_EXTERNAL, request_network_zone

    if request_network_zone(request) != ZONE_EXTERNAL or is_verified(request, user):
        return False
    return _cached_need(request, user)


def mark_verified(request, user) -> None:
    request.session[SESSION_VERIFIED] = str(user.pk)
    request.session.modified = True


def masked_email(email: str) -> str:
    local, _, domain = str(email or "").partition("@")
    if not domain:
        return ""
    return f"{local[:1]}{'•' * max(2, len(local) - 1)}@{domain}"


__all__ = [
    "RECHECK_SECONDS",
    "SESSION_NEED",
    "SESSION_VERIFIED",
    "actor",
    "gate_enabled",
    "holds_privileged_role",
    "is_verified",
    "mark_verified",
    "masked_email",
    "otp_required",
    "totp_gated",
]
