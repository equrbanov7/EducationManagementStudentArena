"""«Elektron imza mərkəzi»: müraciətin iki nəfər tərəfindən təsdiqi, imtina, sertifikatın ləğvi.

Birinci şəxs (``esign.issue``) müraciət edənin sənədinə üzbəüz baxır, ikinci (``esign.approve``) vəzifəni təsdiqləyir.
Onlar fərqli adamlardır və heç biri müraciət edən deyil — servis yoxlayır, baza məhdudiyyətləri təkrar yoxlayır.
Hər ikisi müraciət edənin ekranındakı kodu ÖZÜ yazır: kod açıq açardan törəyir, ona görə yad açar təsdiqlənmir.
"""

from __future__ import annotations

import hmac

from django.utils import timezone
from django.utils.translation import pgettext

from core.constants import AuditAction

from ..models import (
    OPEN_STATUSES,
    CertificateAuthority,
    CertificateKind,
    EnrolmentStatus,
    PersonalSignatureRequest,
    RevocationCause,
    RevocationType,
    SigningCertificate,
)
from . import access, authority, browser_keys, notify
from .enrolment import audit
from .errors import AuthorityError, PersonalSignatureError
from .tenant import organization_context

MIN_REASON = authority.MIN_REVOKE_REASON
ORDINARY_CAUSES = (
    RevocationCause.LEFT,
    RevocationCause.POSITION_CHANGED,
    RevocationCause.PASSWORD_LOST,
    RevocationCause.RENEWED,
)


def _require(actor, organization, *permissions, request=None):
    """Nəsə bir icazə olmalıdır; view-as rejimi yazmır."""
    if access.is_read_only(request) or not any(access.can(actor, organization, key, request) for key in permissions):
        raise PersonalSignatureError("permission.centre", pgettext("esign.error", "Bu əməliyyat üçün icazəniz yoxdur."))


def _reason(text) -> str:
    text = " ".join(str(text or "").split())[:1000]
    if len(text) < MIN_REASON:
        raise PersonalSignatureError("field.reason", pgettext("esign.error", "Səbəbi ən azı 20 simvolla yazın."))
    return text


def _locked_request(organization, request_id) -> PersonalSignatureRequest:
    row = (
        PersonalSignatureRequest.objects.select_for_update(of=("self",))
        .select_related("organization", "applicant")
        .filter(organization=organization, pk=request_id)
        .first()
    )
    if row is None:
        raise PersonalSignatureError("not_found", pgettext("esign.error", "Müraciət tapılmadı."))
    return row


def _not_the_applicant(row, actor):
    if row.applicant_id == actor.pk:
        raise PersonalSignatureError(
            "permission.self", pgettext("esign.error", "Öz müraciətinizi özünüz təsdiqləyə bilməzsiniz.")
        )


def _expect(row, status):
    if row.status != status:
        raise PersonalSignatureError(
            "conflict.status", pgettext("esign.error", "Müraciətin vəziyyəti dəyişib. Səhifəni yeniləyin.")
        )


def _check_code(row, typed):
    clean = "".join(char for char in str(typed or "").upper() if char.isalnum())
    if not hmac.compare_digest(clean.encode(), row.compare_code.replace("-", "").encode()):
        raise PersonalSignatureError(
            "field.code",
            pgettext("esign.error", "Kod uyğun gəlmir. Müraciət edənin ekranındakı kodu yenidən yazın."),
        )


def _check_applicant(row):
    if row.applicant is None or not access.is_staff_member(row.applicant, row.organization):
        raise PersonalSignatureError(
            "conflict.staff", pgettext("esign.error", "Müraciət edən artıq universitetin işçisi deyil.")
        )


def confirm_identity_document(*, organization, request_id, actor, code, request=None) -> PersonalSignatureRequest:
    """Birinci təsdiq: şəxsiyyət vəsiqəsi üzbəüz yoxlanılıb."""
    _require(actor, organization, access.PERM_ISSUE, request=request)
    with organization_context(organization):
        row = _locked_request(organization, request_id)
        _expect(row, EnrolmentStatus.PENDING)
        _not_the_applicant(row, actor)
        _check_applicant(row)
        _check_code(row, code)
        row.status = EnrolmentStatus.ID_CHECKED
        row.id_checked_by, row.id_checked_by_name = actor, access.display_name(actor)
        row.id_checked_at = timezone.now()
        row.save(update_fields=["status", "id_checked_by", "id_checked_by_name", "id_checked_at"])
        audit(AuditAction.UPDATE, row, user=actor, request=request, reason="Şəxsiyyət vəsiqəsi üzbəüz yoxlanıldı.")
        notify.identity_checked(row)
    return row


def approve_and_issue(*, organization, request_id, actor, code, request=None) -> PersonalSignatureRequest:
    """İkinci təsdiq (vəzifə) və sertifikatın buraxılması — bir tranzaksiyada."""
    _require(actor, organization, access.PERM_APPROVE, request=request)
    now = timezone.now()
    with organization_context(organization):
        # Kilid sırası hər yerdə: mərkəz → müraciət → sertifikat.
        list(CertificateAuthority.objects.select_for_update().filter(organization=organization).order_by("pk"))
        row = _locked_request(organization, request_id)
        _expect(row, EnrolmentStatus.ID_CHECKED)
        _not_the_applicant(row, actor)
        if row.id_checked_by_id is None or row.id_checked_by_id == actor.pk:
            raise PersonalSignatureError(
                "permission.same_person",
                pgettext("esign.error", "Şəxsiyyəti yoxlayan şəxs vəzifəni də təsdiqləyə bilməz."),
            )
        _check_applicant(row)
        _check_code(row, code)
        row.approved_by, row.approved_by_name, row.approved_at = actor, access.display_name(actor), now
        row.save(update_fields=["approved_by", "approved_by_name", "approved_at"])
        _retire_previous(row, actor, now)
        try:
            certificate = authority.issue_person_certificate(
                organization=row.organization,
                applicant=row.applicant,
                full_name=row.full_name,
                public_key=browser_keys.load_public_key(bytes(row.public_key)),
                key_blob=bytes(row.key_blob),
                key_params=row.key_params,
                actor=actor,
                now=now,
            )
        except AuthorityError as exc:
            raise PersonalSignatureError("setup.centre", str(exc)) from exc
        row.certificate, row.status = certificate, EnrolmentStatus.ISSUED
        row.key_blob, row.key_params = None, {}
        row.save(update_fields=["certificate", "status", "key_blob", "key_params"])
        audit(
            AuditAction.UPDATE,
            row,
            user=actor,
            request=request,
            reason="Vəzifə təsdiqləndi, sertifikat verildi.",
            values={"serial": certificate.serial},
        )
        notify.signature_issued(row)
    return row


def _retire_previous(row, actor, now):
    """Yeni sertifikat köhnəni adi qaydada əvəz edir; şübhəli istifadəyə görə dayandırılana mərkəz əvvəlcə qərar verir."""
    previous = SigningCertificate.objects.select_for_update().filter(
        organization=row.organization, owner=row.applicant, kind=CertificateKind.PERSON, revoked_at__isnull=True
    )
    for certificate in previous.order_by("created_at"):
        if certificate.suspension_cause == RevocationCause.MISUSE:
            raise PersonalSignatureError(
                "conflict.misuse",
                pgettext(
                    "esign.error",
                    "Bu şəxsin əvvəlki imzasını başqası istifadə edə bilərdi. Əvvəlcə həmin sertifikatı ləğv edin.",
                ),
            )
        authority.revoke_certificate(
            organization=row.organization,
            serial=certificate.serial,
            reason="Şəxsə yeni imza sertifikatı verildi.",
            actor=actor,
            now=now,
            revocation_type=RevocationType.ORDINARY,
            cause=certificate.suspension_cause or RevocationCause.RENEWED,
        )


def refuse_request(*, organization, request_id, actor, reason, request=None) -> PersonalSignatureRequest:
    _require(actor, organization, access.PERM_ISSUE, access.PERM_APPROVE, request=request)
    text = _reason(reason)
    with organization_context(organization):
        row = _locked_request(organization, request_id)
        if row.status not in OPEN_STATUSES:
            _expect(row, EnrolmentStatus.PENDING)
        _not_the_applicant(row, actor)
        row.status, row.refuse_reason = EnrolmentStatus.REFUSED, text
        row.refused_by, row.refused_by_name, row.refused_at = actor, access.display_name(actor), timezone.now()
        row.key_blob, row.key_params = None, {}
        row.save(
            update_fields=[
                "status",
                "refuse_reason",
                "refused_by",
                "refused_by_name",
                "refused_at",
                "key_blob",
                "key_params",
            ]
        )
        audit(AuditAction.UPDATE, row, user=actor, request=request, reason=text)
        notify.request_refused(row)
    return row


def revoke_person_certificate(
    *, organization, certificate_id, actor, cause, reason, compromised_from=None, request=None
) -> SigningCertificate:
    """``cause="misuse"`` → açar başqasının əlinə keçə bilərdi; qalan səbəblər adi ləğvdir."""
    _require(actor, organization, access.PERM_REVOKE, request=request)
    text = _reason(reason)
    now = timezone.now()
    if cause == RevocationCause.MISUSE:
        kind = RevocationType.COMPROMISE
        if compromised_from is not None and compromised_from > now:
            raise PersonalSignatureError("field.date", pgettext("esign.error", "Tarix gələcəkdə ola bilməz."))
    elif cause in ORDINARY_CAUSES:
        kind, compromised_from = RevocationType.ORDINARY, None
    else:
        raise PersonalSignatureError("field.cause", pgettext("esign.error", "Səbəbi seçin."))
    with organization_context(organization):
        serial = (
            SigningCertificate.objects.filter(organization=organization, pk=certificate_id, kind=CertificateKind.PERSON)
            .values_list("serial", flat=True)
            .first()
        )
        if serial is None:
            raise PersonalSignatureError("not_found", pgettext("esign.error", "Sertifikat tapılmadı."))
        try:
            row = authority.revoke_certificate(
                organization=organization,
                serial=serial,
                reason=text,
                actor=actor,
                now=now,
                revocation_type=kind,
                cause=cause,
                compromised_from=compromised_from,
            )
        except AuthorityError as exc:
            raise PersonalSignatureError("conflict.status", str(exc)) from exc
        notify.signature_revoked(row)
    return row


__all__ = [
    "MIN_REASON",
    "ORDINARY_CAUSES",
    "approve_and_issue",
    "confirm_identity_document",
    "refuse_request",
    "revoke_person_certificate",
]
