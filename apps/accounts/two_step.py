"""Könüllü iki addımlı giriş — siyasət (sahib 2026-12-24: «istəyən aktiv edə bilsin»).

Kimə: özü qoşan istənilən hesab (tələbə, müəllim, əməkdaş). Məcburi qapılar (``outside_totp`` — superadmin / RİM /
bal rolları; ``privileged_login_otp`` — rəhbərlər) dəyişmir və ƏVVƏL işləyir: onlardan birini keçən sessiya burada da
təsdiqli sayılır, kod iki dəfə soruşulmur. Nə vaxt: məcburi qapılar kimi yalnız universitet şəbəkəsindən KƏNARDA —
imtahan zalında və auditoriyada heç kim kod gözləyib qalmasın.

Pillələr (sahib 2026-12-26): e-poçt kodu — 2 addımlı giriş; üstünə Authenticator qoşulanda — 3 addımlı: parol, e-poçt
kodu, tətbiqin kodu, HƏR İKİSİ soruşulur. Ehtiyat kodu (birdəfəlik) çatmayan bir addımı əvəz edir. Telefon itəndə —
ehtiyat kodu və ya RİM-də sıfırlama (``services.rim.two_step``). Məcburi Authenticator qapısındakı hesab (RİM, bal
rolları) e-poçt kodunu əlavə qoşa bilər: onda o da 3 addımlıdır.

Qərar və menyudakı göstəricinin pilləsi girişdə sessiyaya yazılır (:data:`SESSION_NEED`) və :data:`RECHECK_SECONDS` sonra yenilənir; WebSocket qapısı onu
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
SESSION_NEED = "two_step_need"  # [hesab, gözlənilən addım sayı, vaxt, pillə (0 / 2 / 3)]
SESSION_STEPS = "two_step_steps"  # [hesab, [keçilmiş addımlar]] — 3 addımlı girişin yarısı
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


def factors_for(user, methods=None) -> list[str]:
    """Paroldan sonrakı addımlar, soruşulma sırası ilə: e-poçt, Authenticator (məcburi qoşulmuş cihaz da sayılır)."""
    methods = methods_for(user) if methods is None else methods
    found = [item for item in (METHOD_EMAIL, METHOD_TOTP) if item in methods]
    if METHOD_TOTP not in found and has_required_totp(user):
        found.append(METHOD_TOTP)
    return found


def has_required_totp(user) -> bool:
    """Authenticator bu hesabın rolu üçün məcburidir və artıq qoşulub."""
    return (
        outside_totp.gate_enabled()
        and outside_totp.requirement_for(user)[0]
        and outside_totp.confirmed_device(user) is not None
    )


def _remember(session, user) -> list:
    methods = methods_for(user)
    factors = factors_for(user, methods)
    # Yalnız məcburi Authenticator varsa, onu öz qapısı soruşur — burada gözlənilən addım yoxdur.
    session[SESSION_NEED] = [
        str(user.pk),
        len(factors) if methods else 0,
        int(time.time()),
        len(factors) + 1 if factors else 0,
    ]
    return session[SESSION_NEED]


def _cached(session, user):
    cached = session.get(SESSION_NEED) if session is not None else None
    if isinstance(cached, list) and len(cached) >= 3 and str(cached[0]) == str(getattr(user, "pk", "")):
        return cached
    return None


def remember_at_login(request, user) -> None:
    if request is not None and getattr(request, "session", None) is not None and user is not None:
        _remember(request.session, user)


def login_level(request, user) -> int:
    """Menyudakı göstərici: 0 — söndürülüb, 2 və ya 3 — addım sayı. Girişdə hesablanır, sonra sessiyadan oxunur."""
    cached = _cached(request.session, user)
    if cached is None or len(cached) < 4:
        cached = _remember(request.session, user)
    return int(cached[3])


def passed_steps(session, user) -> set[str]:
    """Bu sessiyada keçilmiş addımlar — məcburi qapılarda təsdiqlənən kod da sayılır (iki dəfə soruşulmur)."""
    uid = str(getattr(user, "pk", ""))
    stored = session.get(SESSION_STEPS)
    done = set(stored[1]) if isinstance(stored, list) and len(stored) == 2 and str(stored[0]) == uid else set()
    if str(session.get(outside_totp.SESSION_VERIFIED, "")) == uid:
        done.add(METHOD_TOTP)
    if str(session.get(privileged_login_otp.SESSION_VERIFIED, "")) == uid:
        done.add(METHOD_EMAIL)
    return done


def is_verified_session(session, user) -> bool:
    """Bu sessiya bütün əlavə addımları (burada və ya məcburi qapılarda) keçibmi."""
    if session is None or user is None:
        return False
    if str(session.get(SESSION_VERIFIED, "")) == str(getattr(user, "pk", "")):
        return True
    cached = _cached(session, user)
    return len(passed_steps(session, user)) >= max(1, int(cached[1]) if cached else 1)


def pending_factors(session, user, factors) -> list[str]:
    done = passed_steps(session, user)
    return [] if len(done) >= max(1, len(factors)) else [item for item in factors if item not in done]


def pass_step(request, user, factor) -> bool:
    """Bir addımı keçilmiş yazır; hamısı keçilibsə sessiya təsdiqlənir və ``True`` qayıdır."""
    stored = request.session.get(SESSION_STEPS)
    mine = stored[1] if isinstance(stored, list) and len(stored) == 2 and str(stored[0]) == str(user.pk) else []
    request.session[SESSION_STEPS] = [str(user.pk), sorted({*mine, factor})]
    if pending_factors(request.session, user, factors_for(user)):
        return False
    mark_verified(request, user)
    return True


def mark_verified(request, user) -> None:
    request.session[SESSION_VERIFIED] = str(user.pk)
    request.session.pop(SESSION_STEPS, None)
    _remember(request.session, user)


def required(request) -> bool:
    """Bu sorğu könüllü ikinci addımı gözləyirmi."""
    user = outside_totp.actor(request)
    if user is None or not getattr(user, "is_authenticated", False) or not getattr(user, "is_active", False):
        return False
    if not outside_totp.is_external(request) or str(request.session.get(SESSION_VERIFIED, "")) == str(user.pk):
        return False
    cached = _cached(request.session, user)
    if cached is None or int(time.time()) - int(cached[2] or 0) >= RECHECK_SECONDS:
        cached = _remember(request.session, user)
    return bool(cached[1]) and not is_verified_session(request.session, user)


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
    "factors_for",
    "has_required_totp",
    "is_verified_session",
    "issue_recovery_codes",
    "login_level",
    "mark_verified",
    "methods_for",
    "pass_step",
    "pending_factors",
    "preference",
    "remember_at_login",
    "required",
    "use_recovery_code",
    "ws_pending",
]
