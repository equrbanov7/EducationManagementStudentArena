"""İmzadan əvvəl yenidən təsdiq: cari parol, cihaz qoşulubsa əlavə olaraq Authenticator kodu.

* Parol koddan ƏVVƏL yoxlanılır — səhv parol birdəfəlik kodu «yandırmır».
* Təsdiqlənmiş cihazı olan hesab heç vaxt yalnız parolla keçmir.
* Cəhd parol yoxlanılmazdan ƏVVƏL atomik sayılır, uğurda sayğac silinir: eyni anda göndərilən cəhdlər də həddi keçə
  bilmir. Vedrələr öz adındadır (giriş sayğaclarına toxunmur), hədlər ``accounts`` ilə eyni ayarlardandır.
"""

from __future__ import annotations

import datetime
from dataclasses import dataclass

from django.conf import settings
from django.utils import timezone
from django.utils.translation import pgettext

from apps.accounts.public import check_device_code, confirmed_device
from core.audit import log_action
from core.constants import AuditAction
from core.rate_limit import clear_rate_limit, record_rate_limit_hit
from core.utils import get_client_ip

from ..errors import EsdError

PROOF_LIFETIME = datetime.timedelta(minutes=2)


@dataclass(frozen=True)
class ReauthProof:
    """Bir istifadəçinin BİR addım üçün təzə təsdiqi."""

    user_id: str
    step_id: str
    method: str
    issued_at: datetime.datetime

    def is_valid_for(self, user, step) -> bool:
        age = timezone.now() - self.issued_at
        return (
            self.user_id == str(user.pk)
            and self.step_id == str(step.pk)
            and datetime.timedelta(0) <= age <= PROOF_LIFETIME
        )


def _buckets(request, user) -> tuple:
    """``(vedrə, hədd, açar)`` — şəxs + ünvan və yalnız şəxs üzrə."""
    person, address = str(user.pk), get_client_ip(request) or "unknown"
    return (
        ("esd_sign_reauth", getattr(settings, "OTP_VERIFY_RATE_LIMIT", "") or "5/10m", (person, address)),
        ("esd_sign_reauth_user", getattr(settings, "TOTP_USER_RATE_LIMIT", "") or "15/1h", (person,)),
    )


def _reserve_attempt(request, user) -> bool:
    """Cəhdi hər iki vedrədə sayır (``cache.incr`` — atomik); ``False`` — hədd dolub, parol yoxlanılmır."""
    return not any(record_rate_limit_hit(scope, rate, *parts)[0] for scope, rate, parts in _buckets(request, user))


def confirm_identity(request, *, user, step, password: str, code: str) -> ReauthProof:
    if not _reserve_attempt(request, user):
        _audit(request, user, step, "rate_limited")
        raise EsdError(
            "limit.reauth", pgettext("esd.error", "Çox sayda uğursuz cəhd oldu. Bir az sonra yenidən yoxlayın.")
        )
    if not password or not user.check_password(password):
        _fail(request, user, step, "bad_password", pgettext("esd.error", "Parol yanlışdır."))
    method = "password"
    if confirmed_device(user) is not None:
        if not check_device_code(user, code or ""):
            _fail(
                request, user, step, "bad_code", pgettext("esd.error", "Authenticator kodu yanlışdır və ya köhnəlib.")
            )
        method = "password+totp"
    for scope, _rate, parts in _buckets(request, user):
        clear_rate_limit(scope, *parts)
    return ReauthProof(str(user.pk), str(step.pk), method, timezone.now())


def _fail(request, user, step, reason, message):
    _audit(request, user, step, reason)
    raise EsdError("permission.reauth", message)


def _audit(request, user, step, reason):
    log_action(
        AuditAction.DENY,
        user=user,
        organization=step.organization,
        request=request,
        reason=f"esd_sign_{reason}",
        resource_type="esd.routestep",
        resource_id=str(step.pk),
        resource_repr=str(step.document_id),
    )


__all__ = ["PROOF_LIFETIME", "ReauthProof", "confirm_identity"]
