"""İmza əməliyyatından əvvəl kimliyin yenidən təsdiqi: cari hesab parolu + Authenticator kodu.

Authenticator cihazı accounts-dadır, amma bu app onu import edə bilməz (accounts → registrar → verification →
digital_signatures zənciri dövrə çevrilərdi). Ona görə yoxlamalar accounts-un ``ready()``-sindən qeydiyyatdan
keçir. Qeydiyyat yoxdursa HƏR əməliyyat bağlıdır (fail-closed).

Şəxsi imza üçün təsdiqlənmiş cihaz MƏCBURİDİR — yalnız parolla heç vaxt keçilmir. Elektron imzanın öz parolu buraya
heç vaxt gəlmir: o, brauzerdən kənara çıxmır.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Callable
from dataclasses import dataclass

from django.utils import timezone
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from .errors import PersonalSignatureError

PROOF_LIFETIME = dt.timedelta(minutes=2)
METHOD = "password+totp"
_SCOPES = {"scope": "esign_reauth", "user_scope": "esign_reauth_user"}


@dataclass(frozen=True)
class IdentityChecks:
    """accounts-un verdiyi funksiyalar (imzalar ``apps.accounts.public``-dəki kimidir)."""

    confirmed_device: Callable
    check_device_code: Callable
    rate_limited: Callable
    record_failure: Callable
    clear_failures: Callable


@dataclass(frozen=True)
class SigningProof:
    """Bir istifadəçinin BİR iş (``reference``) üçün təzə təsdiqi. Çağıran özü qurursa, yoxlamanı özü etmiş olmalıdır."""

    user_id: str
    reference: str
    method: str
    issued_at: dt.datetime

    def is_valid_for(self, user, reference: str) -> bool:
        age = timezone.now() - self.issued_at
        return (
            self.user_id == str(user.pk)
            and self.reference == str(reference)
            and self.method == METHOD
            and dt.timedelta(0) <= age <= PROOF_LIFETIME
        )


_checks: IdentityChecks | None = None


def register_identity_checks(checks: IdentityChecks) -> None:
    global _checks
    _checks = checks


def _registered() -> IdentityChecks:
    if _checks is None:
        raise PersonalSignatureError(
            "permission.identity", pgettext("esign.error", "Kimlik yoxlaması hazırda mümkün deyil.")
        )
    return _checks


def has_confirmed_device(user) -> bool:
    return _checks is not None and _checks.confirmed_device(user) is not None


def confirm_identity(request, *, user, organization, reference: str, password: str, code: str) -> SigningProof:
    """Parol koddan ƏVVƏL yoxlanılır — səhv parol birdəfəlik kodu «yandırmır»."""
    checks = _registered()
    if checks.rate_limited(request, user, **_SCOPES):
        _audit(request, user, organization, reference, "rate_limited")
        raise PersonalSignatureError(
            "limit.reauth", pgettext("esign.error", "Çox sayda uğursuz cəhd oldu. Bir az sonra yenidən yoxlayın.")
        )
    if checks.confirmed_device(user) is None:
        raise PersonalSignatureError(
            "permission.device",
            pgettext("esign.error", "Şəxsi imza üçün əvvəlcə hesabınıza Authenticator tətbiqini qoşun."),
        )
    if not password or not user.check_password(password):
        _fail(checks, request, user, organization, reference, "bad_password")
        raise PersonalSignatureError("permission.reauth", pgettext("esign.error", "Hesab parolu yanlışdır."))
    if not checks.check_device_code(user, code or ""):
        _fail(checks, request, user, organization, reference, "bad_code")
        raise PersonalSignatureError(
            "permission.reauth", pgettext("esign.error", "Authenticator kodu yanlışdır və ya köhnəlib.")
        )
    checks.clear_failures(request, user, **_SCOPES)
    return SigningProof(str(user.pk), str(reference), METHOD, timezone.now())


def _fail(checks, request, user, organization, reference, reason):
    checks.record_failure(request, user, **_SCOPES)
    _audit(request, user, organization, reference, reason)


def _audit(request, user, organization, reference, reason):
    log_action(
        AuditAction.DENY,
        user=user,
        organization=organization,
        request=request,
        reason=f"esign_{reason}",
        resource_type="digital_signatures.identity",
        resource_id=str(user.pk),
        resource_repr=str(reference)[:200],
    )


__all__ = [
    "METHOD",
    "PROOF_LIFETIME",
    "IdentityChecks",
    "SigningProof",
    "confirm_identity",
    "has_confirmed_device",
    "register_identity_checks",
]
