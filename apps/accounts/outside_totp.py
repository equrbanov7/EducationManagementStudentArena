"""Kənardan giriş üçün iki addımlı təsdiq (Authenticator / TOTP) — sərtləşdirmə 2026-12-19, sahib qərarı.

Kimə: superadmin (``core.permissions.is_superadmin_user``) və aktiv üzvlüyündə RİM rəhbəri (``ikt_rehber``) rolu
olan hesab. Nə vaxt: sorğu universitet şəbəkəsindən KƏNARDAN gəlir (``core.network_zone.request_network_zone`` —
``NETWORK_ZONE_ENFORCED``-dən ASILI DEYİL). Daxili zonada heç nə dəyişmir. Ayar: ``PRIVILEGED_OUTSIDE_TOTP_REQUIRED``
(defolt açıq).

* Digər rəhbər rollar (rektor, QŞ sədri, ``*`` / ``user.grant_privileged``) e-poçt kodu qapısında qalır (PLAT-05,
  :mod:`apps.accounts.privileged_login_otp`); TOTP qapısındakı hesab e-poçt qapısına düşmür.
* Superadmin: ``NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP`` (defolt açıq) olanda kənar zonada sərt rədd əvəzinə TOTP
  soruşulur; qoşulmayıbsa — «İki addımlı təsdiq qoşulmayıb» + çıxış (qoşulma YALNIZ daxili şəbəkədən).
* RİM rəhbəri kənardan ilk dəfə: əvvəl e-poçt kodu, sonra QR + təsdiq (``views/auth/totp.py``).

Vəziyyət (:func:`totp_gate_state`): ``none`` | ``need_code`` | ``need_enroll`` | ``enroll_blocked``. Təsdiq sessiyaya
hesab id-si ilə yazılır (view-as altında ƏSL istifadəçi — ``network_zone.gate_actor``). «TOTP lazımdırmı» nəticəsi
sessiyada :data:`RECHECK_SECONDS` saxlanır; WebSocket qapısı onu DB-siz oxuyur.
"""

from __future__ import annotations

import time

from django.conf import settings

SESSION_VERIFIED = "outside_totp_verified_uid"
SESSION_NEED = "outside_totp_need"
RECHECK_SECONDS = 600
TOTP_ROLE_NAMES = ("ikt_rehber",)

STATE_NONE = "none"
STATE_NEED_CODE = "need_code"
STATE_NEED_ENROLL = "need_enroll"
STATE_ENROLL_BLOCKED = "enroll_blocked"


def gate_enabled() -> bool:
    return bool(getattr(settings, "PRIVILEGED_OUTSIDE_TOTP_REQUIRED", True))


def superadmin_outside_allowed() -> bool:
    """Superadmin kənardan TOTP ilə işləyə bilərmi (əks halda köhnə sərt rədd — ``network_zone``)."""
    return gate_enabled() and bool(getattr(settings, "NETWORK_ZONE_SUPERADMIN_OUTSIDE_TOTP", True))


def holds_totp_role(user) -> bool:
    """Aktiv üzvlükdə RİM rəhbəri rolu (RLS-dən asılı olmadan — giriş qapısı tenant kontekstindən əvvəldir)."""
    if user is None or not getattr(user, "pk", None):
        return False
    from apps.organizations.models import Membership
    from core.rls import bypass_rls

    with bypass_rls():
        return Membership.objects.filter(
            user_id=user.pk, is_active=True, role__is_active=True, role__name__in=TOTP_ROLE_NAMES
        ).exists()


def _is_superadmin(user) -> bool:
    from core.permissions import is_superadmin_user

    return is_superadmin_user(user)


def _temporary_superuser(user) -> bool:
    # Sahib 2026-10-27: müddətli superadmin girişi (``grant_temporary_superuser``, defolt bağlı) hər yerdən işləyir —
    # o, zona qaydasından azad olduğu kimi superadmin TOTP tələbindən də azaddır (RİM rəhbəri rolu varsa TOTP qalır).
    from .network_zone import _temporary_superuser_until

    return _temporary_superuser_until(user) is not None


def requirement_for(user) -> tuple[bool, bool]:
    """``(need, is_superadmin_rule)`` — DB ilə (keşsiz)."""
    if user is None or not getattr(user, "is_authenticated", False):
        return False, False
    if _is_superadmin(user) and not _temporary_superuser(user):
        return True, True
    return holds_totp_role(user), False


def totp_required_for(user) -> bool:
    return requirement_for(user)[0]


def actor(request):
    from .network_zone import gate_actor

    return gate_actor(request)


def _fresh_cached(session, user):
    cached = session.get(SESSION_NEED) if session is not None else None
    if (
        isinstance(cached, list)
        and len(cached) == 4
        and str(cached[0]) == str(getattr(user, "pk", ""))
        and int(time.time()) - int(cached[3] or 0) < RECHECK_SECONDS
    ):
        return bool(cached[1]), bool(cached[2])
    return None


def cached_requirement(request, user) -> tuple[bool, bool]:
    session = request.session
    cached = _fresh_cached(session, user)
    if cached is not None:
        return cached
    need, is_sa = requirement_for(user)
    session[SESSION_NEED] = [str(user.pk), need, is_sa, int(time.time())]
    # WS qapısı «superadmin» faktını sessiyadan DB-siz oxuyur (``core.access_facts``) — sərt zona rəddi söndürüləndə
    # (kənardan TOTP rejimi) bu faktı artıq ``NetworkZoneMiddleware`` yazmır.
    from core.access_facts import FACT_SUPERADMIN, remember_access_facts

    remember_access_facts(request, user, **{FACT_SUPERADMIN: _is_superadmin(user)})
    return need, is_sa


def is_verified_session(session, user) -> bool:
    if session is None or user is None:
        return False
    return str(session.get(SESSION_VERIFIED, "")) == str(getattr(user, "pk", ""))


def mark_verified(request, user) -> None:
    request.session[SESSION_VERIFIED] = str(user.pk)
    request.session.modified = True


def confirmed_device(user):
    from .totp_models import TOTPDevice

    device = TOTPDevice.objects.filter(user_id=user.pk).first()
    return device if device is not None and device.is_confirmed else None


def is_external(request) -> bool:
    from core.network_zone import ZONE_EXTERNAL, request_network_zone

    return request_network_zone(request) == ZONE_EXTERNAL


def totp_gate_state(request) -> str:
    """Bu sorğu üçün TOTP qapısının vəziyyəti (bax modul docstring-i)."""
    if not gate_enabled():
        return STATE_NONE
    user = actor(request)
    if user is None or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
        return STATE_NONE
    if not is_external(request) or is_verified_session(request.session, user):
        return STATE_NONE
    need, is_sa = cached_requirement(request, user)
    if not need:
        return STATE_NONE
    if confirmed_device(user) is not None:
        return STATE_NEED_CODE
    return STATE_ENROLL_BLOCKED if is_sa else STATE_NEED_ENROLL


def ws_requirement(session, user, *, superadmin_fact=None, kind_fact=None):
    """WebSocket: DB-siz qərar (``superadmin_fact`` — dəyər və ya tənbəl çağırış). ``True`` — TOTP lazımdır və təsdiqlənməyib; ``False`` — keç; ``None`` — bilinmir.

    Mənbələr: təsdiq açarı → TOTP «lazımdır» keşi → HTTP qapılarının sessiyaya yazdığı faktlar (superadmin → lazım;
    tələbə / müəllim / anonim → RİM rəhbəri ola bilməz).
    """
    if is_verified_session(session, user):
        return False
    cached = _fresh_cached(session, user)
    if cached is not None:
        return cached[0]
    if superadmin_fact is not None and (superadmin_fact() if callable(superadmin_fact) else superadmin_fact):
        return None  # müvəqqəti superadmin istisnası DB tələb edir — keş yoxdursa thread-də yoxlanır
    if kind_fact in ("student", "teacher", "anonymous"):
        return False
    return None


__all__ = [
    "RECHECK_SECONDS",
    "SESSION_NEED",
    "SESSION_VERIFIED",
    "STATE_ENROLL_BLOCKED",
    "STATE_NEED_CODE",
    "STATE_NEED_ENROLL",
    "STATE_NONE",
    "actor",
    "cached_requirement",
    "confirmed_device",
    "gate_enabled",
    "holds_totp_role",
    "is_external",
    "is_verified_session",
    "mark_verified",
    "requirement_for",
    "superadmin_outside_allowed",
    "totp_gate_state",
    "totp_required_for",
    "ws_requirement",
]
