"""İmzadan əvvəl yenidən təsdiq: cari parol, cihaz qoşulubsa əlavə olaraq Authenticator kodu.

* Parol koddan ƏVVƏL yoxlanılır — səhv parol birdəfəlik kodu «yandırmır».
* Təsdiqlənmiş cihazı olan hesab heç vaxt yalnız parolla keçmir.
* Uğursuz cəhdlər öz vedrəsində sayılır (giriş sayğaclarına toxunmur) və auditə düşür.
"""

from __future__ import annotations

import datetime
from dataclasses import dataclass

from django.utils import timezone
from django.utils.translation import pgettext

from apps.accounts.public import (
    check_device_code,
    clear_reauth_failures,
    confirmed_device,
    reauth_rate_limited,
    record_reauth_failure,
)
from core.audit import log_action
from core.constants import AuditAction

from ..errors import EsdError

PROOF_LIFETIME = datetime.timedelta(minutes=2)
_SCOPES = {"scope": "esd_sign_reauth", "user_scope": "esd_sign_reauth_user"}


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


def confirm_identity(request, *, user, step, password: str, code: str) -> ReauthProof:
    if reauth_rate_limited(request, user, **_SCOPES):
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
    clear_reauth_failures(request, user, **_SCOPES)
    return ReauthProof(str(user.pk), str(step.pk), method, timezone.now())


def _fail(request, user, step, reason, message):
    record_reauth_failure(request, user, **_SCOPES)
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
