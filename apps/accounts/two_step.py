"""Könüllü iki addımlı giriş — siyasət (sahib 2026-12-24: «istəyən aktiv edə bilsin»).

Kimə: özü qoşan istənilən hesab (tələbə, müəllim, əməkdaş). Məcburi qapılar (``outside_totp`` — superadmin / RİM /
bal rolları; ``privileged_login_otp`` — rəhbərlər) dəyişmir və ƏVVƏL işləyir: onlardan birini keçən sessiya burada da
təsdiqli sayılır, kod iki dəfə soruşulmur. Nə vaxt: məcburi qapılar kimi yalnız universitet şəbəkəsindən KƏNARDA —
imtahan zalında və auditoriyada heç kim kod gözləyib qalmasın.

Üsullar: Authenticator, e-poçt kodu, ehtiyat kodu (birdəfəlik). İkisi də qoşulubsa biri kifayətdir. Telefon itəndə —
ehtiyat kodu, e-poçt kodu və ya RİM-də sıfırlama (``services.rim.two_step``).

Qərar girişdə sessiyaya yazılır (:data:`SESSION_NEED`) və :data:`RECHECK_SECONDS` sonra yenilənir; WebSocket qapısı onu
DB-siz oxuyur (:func:`ws_pending`).
"""

from __future__ import annotations

import secrets
import time

from django.db import transaction
from django.utils import timezone
from django.utils.crypto import constant_time_compare, salted_hmac

from . import outside_totp, privileged_login_otp

SESSION_VERIFIED = "two_step_verified_uid"
SESSION_NEED = "two_step_need"
RECHECK_SECONDS = 600
METHOD_TOTP = "totp"
METHOD_EMAIL = "email"
METHOD_RECOVERY = "recovery"
RECOVERY_COUNT = 10
_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"  # oxşar simvollar (0/O, 1/I/L) yoxdur
_SALT = "accounts.two_step.recovery"


def preference(user):
    from .two_step_models import TwoStepPreference

    return TwoStepPreference.objects.filter(user_id=user.pk).first()


def methods_for(user) -> list[str]:
    """Hesabın qoşduğu üsullar. Cihazı silinmiş Authenticator və ünvansız e-poçt sayılmır (hesab bağlı qalmasın)."""
    pref = preference(user)
    if pref is None:
        return []
    found = []
    if pref.totp_enabled_at and outside_totp.confirmed_device(user) is not None:
        found.append(METHOD_TOTP)
    if pref.email_enabled_at and (user.email or "").strip():
        found.append(METHOD_EMAIL)
    if found and pref.recovery_hashes:
        found.append(METHOD_RECOVERY)
    return found


def _remember(session, user) -> bool:
    need = bool(methods_for(user))
    session[SESSION_NEED] = [str(user.pk), need, int(time.time())]
    return need


def _cached(session, user):
    cached = session.get(SESSION_NEED) if session is not None else None
    if isinstance(cached, list) and len(cached) == 3 and str(cached[0]) == str(getattr(user, "pk", "")):
        return cached
    return None


def remember_at_login(request, user) -> None:
    if request is not None and getattr(request, "session", None) is not None and user is not None:
        _remember(request.session, user)


def is_verified_session(session, user) -> bool:
    """Bu sessiya ikinci addımı (burada və ya məcburi qapıların birində) keçibmi."""
    if session is None or user is None:
        return False
    uid = str(getattr(user, "pk", ""))
    keys = (SESSION_VERIFIED, outside_totp.SESSION_VERIFIED, privileged_login_otp.SESSION_VERIFIED)
    return any(str(session.get(key, "")) == uid for key in keys)


def mark_verified(request, user) -> None:
    request.session[SESSION_VERIFIED] = str(user.pk)
    _remember(request.session, user)


def required(request) -> bool:
    """Bu sorğu könüllü ikinci addımı gözləyirmi."""
    user = outside_totp.actor(request)
    if user is None or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
        return False
    if not outside_totp.is_external(request) or is_verified_session(request.session, user):
        return False
    cached = _cached(request.session, user)
    if cached is not None and int(time.time()) - int(cached[2] or 0) < RECHECK_SECONDS:
        return bool(cached[1])
    return _remember(request.session, user)


def ws_pending(session, user) -> bool:
    """WebSocket (yalnız kənar zona): DB-siz — qərar girişdə / HTTP qapısında sessiyaya yazılıb."""
    cached = _cached(session, user)
    return bool(cached and cached[1]) and not is_verified_session(session, user)


# ── Ehtiyat kodları ─────────────────────────────────────────────────────────


def _hash(user, code: str) -> str:
    return salted_hmac(_SALT, f"{user.pk}:{code}", algorithm="sha256").hexdigest()


def _clean(code) -> str:
    return "".join(ch for ch in str(code or "").upper() if ch in _ALPHABET)


def issue_recovery_codes(user) -> list[str]:
    """Yeni 10 kod (köhnələri etibarsız olur). Açıq mətn yalnız bu çağırışdan qayıdır — saxlanmır, loglanmır."""
    from .two_step_models import TwoStepPreference

    raw = ["".join(secrets.choice(_ALPHABET) for _ in range(10)) for _ in range(RECOVERY_COUNT)]
    TwoStepPreference.objects.update_or_create(user=user, defaults={"recovery_hashes": [_hash(user, c) for c in raw]})
    return [f"{code[:5]}-{code[5:]}" for code in raw]


def use_recovery_code(user, code) -> bool:
    from .two_step_models import TwoStepPreference

    clean = _clean(code)
    if len(clean) != 10:
        return False
    digest = _hash(user, clean)
    with transaction.atomic():
        pref = TwoStepPreference.objects.select_for_update().filter(user_id=user.pk).first()
        if pref is None:
            return False
        left = [item for item in pref.recovery_hashes if not constant_time_compare(item, digest)]
        if len(left) == len(pref.recovery_hashes):
            return False
        pref.recovery_hashes = left
        pref.save(update_fields=["recovery_hashes", "updated_at"])
    return True


# ── Qoşmaq / söndürmək ──────────────────────────────────────────────────────

_FIELDS = {METHOD_TOTP: "totp_enabled_at", METHOD_EMAIL: "email_enabled_at"}


def enable(user, method) -> list[str]:
    """Üsulu qoşur; hesabda hələ ehtiyat kodu yoxdursa yenilərini qaytarır."""
    from .two_step_models import TwoStepPreference

    pref, _created = TwoStepPreference.objects.update_or_create(user=user, defaults={_FIELDS[method]: timezone.now()})
    return [] if pref.recovery_hashes else issue_recovery_codes(user)


def disable(user, method) -> None:
    """Üsulu söndürür; sonuncu üsul gedəndə ehtiyat kodları da silinir."""
    from .totp_models import TOTPDevice
    from .two_step_models import TwoStepPreference

    with transaction.atomic():
        pref = TwoStepPreference.objects.select_for_update().filter(user_id=user.pk).first()
        if pref is None:
            return
        if method == METHOD_TOTP and not outside_totp.requirement_for(user)[0]:
            TOTPDevice.objects.filter(user_id=user.pk).delete()
        setattr(pref, _FIELDS[method], None)
        if not pref.totp_enabled_at and not pref.email_enabled_at:
            pref.delete()
        else:
            pref.save()


def clear(user) -> bool:
    """RİM sıfırlaması / ``reset_totp``: könüllü seçimi tam silir."""
    from .two_step_models import TwoStepPreference

    return bool(TwoStepPreference.objects.filter(user_id=user.pk).delete()[0])


__all__ = [
    "METHOD_EMAIL",
    "METHOD_RECOVERY",
    "METHOD_TOTP",
    "clear",
    "disable",
    "enable",
    "is_verified_session",
    "issue_recovery_codes",
    "mark_verified",
    "methods_for",
    "preference",
    "remember_at_login",
    "required",
    "use_recovery_code",
    "ws_pending",
]
