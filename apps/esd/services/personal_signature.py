"""İmza addımının ŞƏXSİ elektron imza ilə bağlanması (açar brauzerdədir, server onu və imza parolunu görmür).

İşlək şəxsi imzası olan əməkdaş üçün bu yol MƏCBURİDİR (:func:`required`); olmayan əvvəlki kimi hesab təsdiqi ilə
imzalayır (:mod:`reauth`). İki sorğudur və aralarında baza tranzaksiyası açıq qalmır:

* :func:`prepare` — hesab parolu və Authenticator kodu yoxlanır, son nüsxə üçün birdəfəlik əməliyyat yaranır;
* :func:`complete` — sənəd sətri kilidli ikən imza fayla yerləşdirilir və yeni nüsxə yazılır. Bu arada başqası imzalayıbsa
  fayl artıq başqadır — imza rədd edilir və yenidən başlanmalıdır.
"""

from __future__ import annotations

from contextlib import contextmanager
from dataclasses import dataclass

from django.utils.translation import pgettext

from apps.digital_signatures.public import (
    PersonalSignatureError,
    can_person_sign,
    complete_person_signature,
    confirm_identity,
    prepare_person_signature,
)

from ..constants import CopyKind, SignatureMethod
from ..errors import EsdError
from . import signed_copies, vault

#: Faylın içində qalan mətn — imzalayanın dilindən asılı olmasın deyə tərcümə edilmir.
_REASON = "Sənədi imzaladım"
#: Yoxlama yeri tutulu olanda təkrar cəhd: Authenticator kodu artıq işlənib, onu yenidən soruşmamaq üçün.
_ATTEMPTS = 2


@dataclass(frozen=True)
class BrowserSignature:
    """Brauzerin ``prepare`` cavabına qaytardığı."""

    transaction: str
    signature: str
    #: İmzalanan nüsxənin həşi. Yalnız aydın mesaj üçündür — əsas yoxlamanı ``digital_signatures`` özü edir.
    base: str = ""
    request: object = None


def required(user, organization) -> bool:
    return can_person_sign(user, organization)


def refuse_account_only(user, organization) -> None:
    if required(user, organization):
        raise EsdError(
            "permission.personal_signature",
            pgettext(
                "esd.error",
                "Şəxsi elektron imzanız var — sənəd yalnız onunla imzalanır. Səhifəni yeniləyib davam edin.",
            ),
        )


def _reference(step) -> str:
    return f"esd:{step.pk}"


@contextmanager
def _refusals():
    """İmza mərkəzinin rəddi ESD xətasına çevrilir (kod və mətn saxlanılır)."""
    try:
        yield
    except PersonalSignatureError as exc:
        # «not_found» burada sənədin yox, imza əməliyyatının tapılmamasıdır — 404 verilmir.
        code = "conflict.missing" if exc.code == "not_found" else exc.code
        raise EsdError(code, str(exc)) from exc


def _input(version):
    try:
        return signed_copies.current_input(version)
    except vault.VaultError as exc:
        raise EsdError(
            "file.damaged", pgettext("esd.error", "Fayl açılmadı: bütövlük yoxlaması uğursuzdur. RİM-ə bildirin.")
        ) from exc


def prepare(request, *, step, user, password: str, code: str) -> dict:
    """Brauzer üçün hazırlıq. ``workflow.check_can_decide`` BUNDAN ƏVVƏL çağırılmalıdır."""
    version, organization = step.version, step.organization
    if version.frozen_at is None or step.document.current_version_id != version.pk:
        raise EsdError("conflict.version", pgettext("esd.error", "Sənədin versiyası dəyişib."))
    if not required(user, organization):
        raise EsdError(
            "conflict.no_certificate",
            pgettext("esd.error", "Qüvvədə olan şəxsi elektron imzanız yoxdur. Səhifəni yeniləyib yenidən yoxlayın."),
        )
    # Fayl əvvəl oxunur: zədəli faylda birdəfəlik kod boş yerə işlənməsin.
    source, reference = _input(version), _reference(step)
    with _refusals():
        proof = confirm_identity(
            request, user=user, organization=organization, reference=reference, password=password, code=code
        )
        for attempt in range(1, _ATTEMPTS + 1):
            try:
                prepared = prepare_person_signature(
                    pdf_bytes=source.data,
                    organization=organization,
                    user=user,
                    reference=reference,
                    proof=proof,
                    reason=_REASON,
                    request=request,
                )
                break
            except PersonalSignatureError as exc:
                if exc.code != "limit.busy" or attempt == _ATTEMPTS:
                    raise
    return {**prepared.for_browser(), "base": source.sha256}


def complete(document, step, *, actor, sent: BrowserSignature) -> tuple[str, dict]:
    """``(istinad, tarixçəyə yazılan)``. Sənəd və addım kilidli olmalıdır; xəta olsa heç nə yazılmır."""
    version = document.current_version
    source = _input(version)
    if sent.base and sent.base != source.sha256:
        raise EsdError(
            "conflict.signed", pgettext("esd.error", "Sənədi bu arada başqa şəxs imzaladı, yenidən imzalayın.")
        )
    with _refusals():
        done = complete_person_signature(
            transaction_id=sent.transaction,
            pdf_bytes=source.data,
            organization=document.organization,
            user=actor,
            reference=_reference(step),
            signature=sent.signature,
            request=sent.request,
        )
    copy = signed_copies.add(version, document=document, data=done.pdf_bytes, kind=CopyKind.SIGNATURE, step=step)
    return done.reference, {
        "method": SignatureMethod.PERSONAL.value,
        "identity_method": done.identity_method,
        "signer": done.signer_name,
        "certificate": done.certificate_serial,
        "signed_copy": signed_copies.describe(copy),
    }


__all__ = ["BrowserSignature", "complete", "prepare", "refuse_account_only", "required"]
