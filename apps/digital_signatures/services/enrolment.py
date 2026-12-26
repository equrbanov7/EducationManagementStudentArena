"""Şəxsin öz imzası: müraciət, imza parolunun dəyişdirilməsi, dayandırma.

Kimlik (hesab parolu + Authenticator kodu) hər açar əməliyyatından əvvəl ``identity.confirm_identity`` ilə
təsdiqlənir və birdəfəlik sual YALNIZ bundan sonra verilir; açar sual olmadan qəbul edilmir.
"""

from __future__ import annotations

import datetime as dt

from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction

from ..models import (
    OPEN_STATUSES,
    AuthorityKind,
    AuthorityStatus,
    CertificateAuthority,
    CertificateKind,
    CertificateStatus,
    EnrolmentStatus,
    KeyChallenge,
    KeyWrap,
    PersonalSignatureRequest,
    RevocationCause,
    SigningCertificate,
)
from . import access, browser_keys, keyvault, notify, x509_build
from .errors import PersonalSignatureError
from .identity import SigningProof
from .tenant import organization_context

AUDIT_REQUEST = "digital_signatures.request"
AUDIT_CERTIFICATE = "digital_signatures.certificate"
RENEW_BEFORE = dt.timedelta(days=30)
ENROL_REFERENCE = "esign:enrol"
PASSWORD_REFERENCE = "esign:password"
SUSPENSION_CAUSES = (RevocationCause.PASSWORD_LOST, RevocationCause.MISUSE)


def audit(action, row, *, user, reason, resource_type=AUDIT_REQUEST, request=None, values=None):
    log_action(
        action,
        user=user,
        organization=row.organization,
        request=request,
        resource_type=resource_type,
        resource_id=str(row.pk),
        resource_repr=str(row)[:200],
        reason=reason,
        new_values={"status": row.status, **(values or {})},
    )


def centre_is_ready(organization) -> bool:
    with organization_context(organization):
        return CertificateAuthority.objects.filter(
            organization=organization, kind=AuthorityKind.ISSUING, status=AuthorityStatus.ACTIVE
        ).exists()


def person_certificates(user, organization):
    """Tenant konteksti çağırandadır."""
    return (
        SigningCertificate.objects.select_related("issuer", "organization")
        .filter(organization=organization, owner=user, kind=CertificateKind.PERSON)
        .order_by("-created_at")
    )


def usable_certificate(user, organization, *, moment=None) -> SigningCertificate | None:
    """Bu an imza ata bilən sertifikat (açarı yerindədir, müddəti içindədir, mərkəzi ləğv olunmayıb)."""
    row = person_certificates(user, organization).filter(key_wrap=KeyWrap.PASSPHRASE).first()
    if row is None or row.issuer.revoked_at is not None:
        return None
    return row if row.status_at(moment or timezone.now()) == CertificateStatus.ACTIVE else None


def _require_staff(user, organization):
    if not access.is_staff_member(user, organization):
        raise PersonalSignatureError(
            "permission.staff", pgettext("esign.error", "Şəxsi elektron imza yalnız işçilər üçündür.")
        )


def _require_proof(proof, user, reference):
    if not isinstance(proof, SigningProof) or not proof.is_valid_for(user, reference):
        raise PersonalSignatureError(
            "permission.reauth", pgettext("esign.error", "Hesab parolunu və Authenticator kodunu yenidən daxil edin.")
        )


def _check_may_enrol(user, organization):
    _require_staff(user, organization)
    if not centre_is_ready(organization):
        raise PersonalSignatureError(
            "setup.centre", pgettext("esign.error", "Universitetin elektron imza mərkəzi hələ qurulmayıb.")
        )
    if PersonalSignatureRequest.objects.filter(
        organization=organization, applicant=user, status__in=OPEN_STATUSES
    ).exists():
        raise PersonalSignatureError(
            "conflict.open_request", pgettext("esign.error", "Baxılmamış müraciətiniz artıq var.")
        )
    current = usable_certificate(user, organization)
    if current is not None and current.not_after - timezone.now() > RENEW_BEFORE:
        raise PersonalSignatureError(
            "conflict.active", pgettext("esign.error", "Qüvvədə olan elektron imzanız artıq var.")
        )


def may_enrol(user, organization) -> bool:
    try:
        with organization_context(organization):
            _check_may_enrol(user, organization)
    except PersonalSignatureError:
        return False
    return True


# ── Müraciət ────────────────────────────────────────────────────────────────


def start_enrolment(*, user, organization, proof: SigningProof) -> KeyChallenge:
    _require_proof(proof, user, ENROL_REFERENCE)
    with organization_context(organization):
        _check_may_enrol(user, organization)
        return browser_keys.issue_challenge(user=user, organization=organization, purpose=KeyChallenge.Purpose.ENROL)


def submit_enrolment(
    *, user, organization, challenge_id, public_key, key_blob, key_params, signature, request=None
) -> PersonalSignatureRequest:
    """Brauzerin yaratdığı açar + ona sahibliyin sübutu → təsdiq gözləyən müraciət."""
    key = browser_keys.load_public_key(browser_keys.unb64(public_key))
    spki = browser_keys.canonical_spki(key)
    blob, params = browser_keys.wrapped_key(key_blob, key_params)
    with organization_context(organization):
        challenge = browser_keys.consume_challenge(
            challenge_id=challenge_id, user=user, organization=organization, purpose=KeyChallenge.Purpose.ENROL
        )
        browser_keys.verified_signature(
            key, signature, browser_keys.possession_message(challenge, spki=spki, blob=blob)
        )
        _check_may_enrol(user, organization)
        try:
            with transaction.atomic():
                row = PersonalSignatureRequest.objects.create(
                    organization=organization,
                    applicant=user,
                    full_name=access.display_name(user),
                    position=access.position_of(user, organization),
                    public_key=spki,
                    public_key_fingerprint=x509_build.fingerprint(key),
                    key_blob=blob,
                    key_params=params,
                )
        except IntegrityError as exc:
            raise PersonalSignatureError(
                "conflict.open_request", pgettext("esign.error", "Baxılmamış müraciətiniz artıq var.")
            ) from exc
        audit(
            AuditAction.CREATE,
            row,
            user=user,
            request=request,
            reason="Şəxsi elektron imza üçün müraciət edildi.",
            values={"fingerprint": row.public_key_fingerprint},
        )
        notify.request_submitted(row)
    return row


def withdraw_request(*, user, organization, request=None) -> PersonalSignatureRequest:
    with organization_context(organization):
        row = (
            PersonalSignatureRequest.objects.select_for_update()
            .filter(organization=organization, applicant=user, status__in=OPEN_STATUSES)
            .first()
        )
        if row is None:
            raise PersonalSignatureError("not_found", pgettext("esign.error", "Açıq müraciət tapılmadı."))
        row.status, row.key_blob, row.key_params = EnrolmentStatus.WITHDRAWN, None, {}
        row.save(update_fields=["status", "key_blob", "key_params"])
        audit(AuditAction.UPDATE, row, user=user, request=request, reason="Müraciət geri götürüldü.")
    return row


# ── İmza parolunun dəyişdirilməsi (açar eyni qalır) ─────────────────────────


def _require_usable(user, organization, *, lock=False) -> SigningCertificate:
    row = usable_certificate(user, organization)
    if row is not None and lock:
        SigningCertificate.objects.select_for_update().get(pk=row.pk)
        row = usable_certificate(user, organization)
    if row is None:
        raise PersonalSignatureError(
            "conflict.no_certificate", pgettext("esign.error", "Qüvvədə olan elektron imzanız yoxdur.")
        )
    return row


def start_password_change(*, user, organization, proof: SigningProof) -> tuple[KeyChallenge, SigningCertificate]:
    _require_proof(proof, user, PASSWORD_REFERENCE)
    with organization_context(organization):
        _require_staff(user, organization)
        row = _require_usable(user, organization)
        challenge = browser_keys.issue_challenge(
            user=user, organization=organization, purpose=KeyChallenge.Purpose.PASSWORD, certificate=row
        )
    return challenge, row


def finish_password_change(
    *, user, organization, challenge_id, key_blob, key_params, signature, request=None
) -> SigningCertificate:
    """Eyni açarın yeni parolla şifrlənmiş nüsxəsi. Açara sahiblik imza ilə sübut olunur."""
    blob, params = browser_keys.wrapped_key(key_blob, key_params)
    with organization_context(organization):
        challenge = browser_keys.consume_challenge(
            challenge_id=challenge_id, user=user, organization=organization, purpose=KeyChallenge.Purpose.PASSWORD
        )
        _require_staff(user, organization)
        row = _require_usable(user, organization, lock=True)
        if challenge.certificate_id != row.pk:
            raise PersonalSignatureError(
                "conflict.challenge", pgettext("esign.error", "Vaxt bitdi. Hesab parolunu və kodu yenidən daxil edin.")
            )
        key = x509_build.public_key_of(row.certificate_pem)
        spki = browser_keys.canonical_spki(key)
        browser_keys.verified_signature(
            key, signature, browser_keys.possession_message(challenge, spki=spki, blob=blob)
        )
        row.key_blob, row.key_params = blob, params
        row.save(update_fields=["key_blob", "key_params"])
        audit(
            AuditAction.UPDATE,
            row,
            user=user,
            request=request,
            resource_type=AUDIT_CERTIFICATE,
            reason="İmza parolu dəyişdirildi (açar eynidir).",
        )
    return row


# ── Şəxsin öz dayandırması ──────────────────────────────────────────────────


def suspend_own(*, user, organization, cause: str, suspected_from=None, request=None) -> SigningCertificate:
    """Dərhal: şifrli açar silinir, sertifikat bir daha imza ata bilmir. Son qərarı (ləğv növü) mərkəz verir."""
    if cause not in SUSPENSION_CAUSES:
        raise PersonalSignatureError("field.cause", pgettext("esign.error", "Səbəbi seçin."))
    now = timezone.now()
    if cause != RevocationCause.MISUSE:
        suspected_from = None
    if suspected_from is not None and suspected_from > now:
        raise PersonalSignatureError("field.date", pgettext("esign.error", "Tarix gələcəkdə ola bilməz."))
    with organization_context(organization):
        row = (
            SigningCertificate.objects.select_for_update(of=("self",))
            .select_related("organization")
            .filter(organization=organization, owner=user, kind=CertificateKind.PERSON, status=CertificateStatus.ACTIVE)
            .order_by("-created_at")
            .first()
        )
        if row is None:
            raise PersonalSignatureError(
                "conflict.no_certificate", pgettext("esign.error", "Qüvvədə olan elektron imzanız yoxdur.")
            )
        row.status, row.suspended_at = CertificateStatus.SUSPENDED, now
        row.suspension_cause, row.suspected_from = cause, suspected_from
        keyvault.destroy_key(row)
        row.save(update_fields=["status", "suspended_at", "suspension_cause", "suspected_from", *keyvault.KEY_FIELDS])
        audit(
            AuditAction.UPDATE,
            row,
            user=user,
            request=request,
            resource_type=AUDIT_CERTIFICATE,
            reason="Şəxs öz elektron imzasını dayandırdı.",
            values={
                "serial": row.serial,
                "cause": str(cause),
                "suspected_from": suspected_from.isoformat() if suspected_from else None,
            },
        )
        notify.suspended_by_owner(row)
    return row


__all__ = [
    "ENROL_REFERENCE",
    "PASSWORD_REFERENCE",
    "centre_is_ready",
    "finish_password_change",
    "may_enrol",
    "person_certificates",
    "start_enrolment",
    "start_password_change",
    "submit_enrolment",
    "suspend_own",
    "usable_certificate",
    "withdraw_request",
]
