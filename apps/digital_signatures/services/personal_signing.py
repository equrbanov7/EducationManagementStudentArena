"""Şəxsi imzanın iki addımı: hazırla → (brauzer imzalayır) → tamamla.

* ``prepare`` təzə kimlik təsdiqi (``SigningProof``) OLMADAN işləmir və bir neçə dəqiqəlik, birdəfəlik əməliyyat yaradır;
* ``complete`` hər şeyi yenidən yoxlayır (işçilik, hesab, sertifikat, fayl, vaxt) — ikisi arasında ləğv edilmiş
  sertifikat və ya bitmiş üzvlük imzanı dayandırır;
* hazır fayl ``inspect_pdf``-dən keçməsə heç nə yazılmır və qaytarılmır.
"""

from __future__ import annotations

import datetime as dt
import hashlib
from dataclasses import dataclass

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.utils import timezone
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction
from core.rate_limit import record_rate_limit_hit

from ..models import PersonSignature, SigningCertificate, SigningTransaction
from . import access, browser_keys, personal_pdf, x509_build
from .enrolment import usable_certificate
from .errors import PersonalSignatureError, SealingError
from .identity import SigningProof
from .inspection import Verdict, inspect_pdf, max_bytes
from .pdf_sandbox import SandboxBusy
from .tenant import organization_context

TRANSACTION_LIFETIME = dt.timedelta(minutes=5)
PREPARE_RATE = "60/10m"
AUDIT_SIGNATURE = "digital_signatures.person_signature"


@dataclass(frozen=True)
class PreparedSignature:
    transaction_id: str
    to_sign: bytes
    key_blob: bytes
    key_params: dict
    key_fingerprint: str
    expires_at: dt.datetime

    def for_browser(self) -> dict:
        """``EMSPersonalSign.sign({prepared, password})`` gözlədiyi JSON. Şifrli açar sirr deyil, amma keşlənməməlidir."""
        return {
            "transaction": self.transaction_id,
            "to_sign": browser_keys.b64(self.to_sign),
            "key": {
                "blob": browser_keys.b64(self.key_blob),
                "params": self.key_params,
                "fingerprint": self.key_fingerprint,
            },
            "expires_at": self.expires_at.isoformat(),
        }


@dataclass(frozen=True)
class CompletedSignature:
    pdf_bytes: bytes
    #: ``esign:<uuid>`` — imza qeydinin istinadı (255 simvoldan qısadır).
    reference: str
    sha256: str
    signed_at: dt.datetime
    signer_name: str
    certificate_serial: str
    #: Hazırlıqda verilmiş kimlik təsdiqi (Authenticator kodu birdəfəlikdir, ikinci dəfə soruşulmur).
    identity_method: str
    identity_confirmed_at: dt.datetime


def _refuse(code, message):
    raise PersonalSignatureError(code, message)


def _refuse_busy():
    _refuse("limit.busy", pgettext("esign.error", "Hazırda çox sayda fayl yoxlanılır. Bir az sonra yenidən cəhd edin."))


def _require_signer(user, organization):
    active = get_user_model().objects.filter(pk=user.pk, is_active=True).exists()
    if not active or not access.is_staff_member(user, organization):
        _refuse("permission.staff", pgettext("esign.error", "Şəxsi elektron imza yalnız işçilər üçündür."))


def _require_certificate(user, organization) -> SigningCertificate:
    row = usable_certificate(user, organization)
    if row is None:
        _refuse("conflict.no_certificate", pgettext("esign.error", "Qüvvədə olan elektron imzanız yoxdur."))
    return SigningCertificate.objects.select_related("issuer__parent", "organization", "enrolment").get(pk=row.pk)


def _clean_reference(reference) -> str:
    text = str(reference or "")
    if not text or len(text) > 255:
        raise ValueError("reference: 1–255 simvol olmalıdır.")
    return text


def _require_signable(data: bytes, organization):
    if not data.startswith(b"%PDF-") or len(data) > max_bytes():
        _refuse("field.file", pgettext("esign.error", "Fayl PDF deyil və ya həddindən böyükdür."))
    verdict = inspect_pdf(data, organization=organization).verdict
    if verdict is Verdict.BUSY:
        _refuse_busy()
    if verdict not in {Verdict.NO_SIGNATURE, Verdict.VALID}:
        _refuse(
            "field.file",
            pgettext("esign.error", "Fayl oxunmur və ya içindəki əvvəlki imza etibarlı deyil — imzalamaq olmaz."),
        )


def prepare_person_signature(
    *, pdf_bytes: bytes, organization, user, reference: str, proof: SigningProof, reason: str = "", request=None
) -> PreparedSignature:
    """``user``-in şəxsi imzası üçün birdəfəlik əməliyyat.

    :param reference: çağıranın qeyri-şəffaf istinadı (məs. marşrut addımı); ``complete``-də eynisi verilməlidir.
    :param proof: çağıranın apardığı təzə təsdiq (hesab parolu + Authenticator kodu), 2 dəqiqə etibarlıdır.
    """
    reference = _clean_reference(reference)
    data = bytes(pdf_bytes or b"")
    if access.is_read_only(request):
        _refuse("permission.view_as", pgettext("esign.error", "Başqasının adından imza atmaq olmaz."))
    if not isinstance(proof, SigningProof) or not proof.is_valid_for(user, reference):
        _refuse(
            "permission.reauth", pgettext("esign.error", "Hesab parolunu və Authenticator kodunu yenidən daxil edin.")
        )
    limited, _retry = record_rate_limit_hit("esign_prepare", PREPARE_RATE, user.pk)
    if limited:
        _refuse("limit.prepare", pgettext("esign.error", "Çox sayda imza cəhdi oldu. Bir az sonra yenidən yoxlayın."))
    with organization_context(organization):
        _require_signer(user, organization)
        row = _require_certificate(user, organization)
        _require_signable(data, organization)
        now = timezone.now()
        signing_time = timezone.localtime(now).replace(microsecond=0)
        note = " ".join(str(reason or "").split())[:200]
        try:
            to_sign = personal_pdf.to_be_signed(data, row, reason=note, signing_time=signing_time)
        except SandboxBusy:
            _refuse_busy()
        except SealingError as exc:
            raise PersonalSignatureError(
                "field.file", pgettext("esign.error", "Bu PDF faylını imzalamaq mümkün olmadı.")
            ) from exc
        mine = SigningTransaction.objects.filter(organization=organization, user=user, used_at__isnull=True)
        mine.filter(reference=reference).delete()
        mine.filter(expires_at__lt=now).delete()
        transaction = SigningTransaction.objects.create(
            organization=row.organization,
            user=user,
            certificate=row,
            reference=reference,
            reason=note,
            input_sha256=hashlib.sha256(data).hexdigest(),
            to_sign=to_sign,
            signing_time=signing_time,
            identity_method=proof.method,
            identity_confirmed_at=proof.issued_at,
            expires_at=now + TRANSACTION_LIFETIME,
        )
        return PreparedSignature(
            transaction_id=str(transaction.pk),
            to_sign=to_sign,
            key_blob=bytes(row.key_blob),
            key_params=dict(row.key_params),
            key_fingerprint=row.public_key_fingerprint,
            expires_at=transaction.expires_at,
        )


def _locked_transaction(transaction_id, *, organization, user, reference) -> SigningTransaction:
    try:
        row = (
            SigningTransaction.objects.select_for_update()
            .filter(pk=transaction_id, organization=organization, user=user, reference=reference)
            .first()
        )
    except (ValidationError, ValueError, TypeError):
        row = None
    if row is None:
        _refuse("not_found", pgettext("esign.error", "İmza əməliyyatı tapılmadı. Yenidən başlayın."))
    if row.used_at is not None:
        _refuse("conflict.used", pgettext("esign.error", "Bu imza əməliyyatı artıq istifadə olunub."))
    if row.expires_at <= timezone.now():
        _refuse("conflict.expired", pgettext("esign.error", "İmza üçün ayrılan vaxt bitdi. Yenidən başlayın."))
    return row


def complete_person_signature(
    *, transaction_id, pdf_bytes: bytes, organization, user, reference: str, signature: str, request=None
) -> CompletedSignature:
    """Brauzerin imzasını (base64, ``r‖s``) fayla yerləşdirir. ``pdf_bytes`` — ``prepare``-ə verilən EYNİ baytlar.

    Çağıran ``result.pdf_bytes``-i olduğu kimi saxlamalı və növbəti imzaya / möhürə məhz onu verməlidir.
    Çağıranın öz tranzaksiyası daxilində işləyir: o geri qaytarılsa, imza qeydi də qalmır.
    """
    reference = _clean_reference(reference)
    data = bytes(pdf_bytes or b"")
    if access.is_read_only(request):
        _refuse("permission.view_as", pgettext("esign.error", "Başqasının adından imza atmaq olmaz."))
    with organization_context(organization):
        transaction = _locked_transaction(transaction_id, organization=organization, user=user, reference=reference)
        if hashlib.sha256(data).hexdigest() != transaction.input_sha256:
            _refuse("conflict.file", pgettext("esign.error", "Fayl dəyişib. İmzanı yenidən başladın."))
        SigningCertificate.objects.select_for_update().filter(pk=transaction.certificate_id).first()
        _require_signer(user, organization)
        row = _require_certificate(user, organization)
        if row.pk != transaction.certificate_id:
            _refuse("conflict.certificate", pgettext("esign.error", "İmzanız dəyişib. İmzanı yenidən başladın."))
        to_sign = bytes(transaction.to_sign)
        der = browser_keys.verified_signature(x509_build.public_key_of(row.certificate_pem), signature, to_sign)
        try:
            signed = personal_pdf.embed_signature(
                data,
                row,
                reason=transaction.reason,
                signing_time=transaction.signing_time,
                to_sign=to_sign,
                signature=der,
            )
        except SandboxBusy:
            _refuse_busy()
        except SealingError as exc:
            raise PersonalSignatureError(
                "conflict.file", pgettext("esign.error", "Bu PDF faylını imzalamaq mümkün olmadı.")
            ) from exc
        now = timezone.now()
        evidence = PersonSignature.objects.create(
            organization=row.organization,
            certificate=row,
            signer=user,
            signer_name=row.enrolment.full_name,
            reference=reference,
            reason=transaction.reason,
            input_sha256=transaction.input_sha256,
            output_sha256=hashlib.sha256(signed).hexdigest(),
            signature_sha256=hashlib.sha256(der).hexdigest(),
            signed_attributes_sha256=hashlib.sha256(to_sign).hexdigest(),
            signed_at=now,
        )
        inspection = inspect_pdf(signed, organization=organization)
        if inspection.verdict is Verdict.BUSY:
            _refuse_busy()
        recorded = [report.recorded_time for report in inspection.signatures if report.covers_whole_file]
        if not inspection.is_valid or recorded != [now]:
            _refuse("conflict.file", pgettext("esign.error", "Bu PDF faylını imzalamaq mümkün olmadı."))
        transaction.used_at = now
        transaction.save(update_fields=["used_at"])
        log_action(
            AuditAction.CREATE,
            user=user,
            organization=row.organization,
            request=request,
            resource_type=AUDIT_SIGNATURE,
            resource_id=str(evidence.pk),
            resource_repr=str(evidence)[:200],
            reason=transaction.reason or "Sənəd şəxsi elektron imza ilə imzalandı.",
            new_values={
                "serial": row.serial,
                "reference": reference,
                "input_sha256": evidence.input_sha256,
                "output_sha256": evidence.output_sha256,
                "identity_method": transaction.identity_method,
            },
        )
    return CompletedSignature(
        pdf_bytes=signed,
        reference=f"esign:{evidence.pk}",
        sha256=evidence.output_sha256,
        signed_at=now,
        signer_name=evidence.signer_name,
        certificate_serial=row.serial,
        identity_method=transaction.identity_method,
        identity_confirmed_at=transaction.identity_confirmed_at,
    )


def can_person_sign(user, organization) -> bool:
    """Ekranda «İmzala» düyməsi üçün: işçidir və işlək şəxsi sertifikatı var (son yoxlama ``prepare``-dədir)."""
    if not access.is_staff_member(user, organization):
        return False
    with organization_context(organization):
        return usable_certificate(user, organization) is not None


__all__ = [
    "CompletedSignature",
    "PreparedSignature",
    "can_person_sign",
    "complete_person_signature",
    "prepare_person_signature",
]
