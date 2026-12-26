"""Qeydiyyata alınmış sənədin son nüsxəsinə universitetin möhürü.

Möhürdə reyestr nömrəsi yazılır, nömrə isə yalnız qeydiyyatda verilir. Ona görə möhür qeydiyyat COMMIT olunandan sonra
(``transaction.on_commit``) ayrıca işdir: nömrə sayğacının kilidi həmin anda artıq buraxılıb. Faylın yoxlanması və
möhürlənməsi (yavaş hissə) heç bir ESD kilidi olmadan gedir; sənəd sətri yalnız nəticə yazılanda qısa kilidlənir və
faylın bu arada dəyişmədiyi yenidən yoxlanılır.

Möhürün alınmaması qeydiyyatı dayandırmır: log və audit yazılır, səhifədə «möhür vurulmayıb» görünür, qeydiyyat icazəsi
olan şəxs yenidən cəhd edə bilir (:func:`retry`).
"""

from __future__ import annotations

import logging
from contextlib import contextmanager

from django.conf import settings
from django.db import transaction
from django.utils.translation import pgettext

from apps.digital_signatures.public import (
    NoActiveSealError,
    Verdict,
    has_active_seal,
    inspect_pdf,
    seal_pdf,
)
from core.audit import log_action
from core.constants import AuditAction
from core.rls import set_rls_tenant

from .. import access
from ..constants import CopyKind, DocumentStatus, EventKind
from ..errors import EsdError
from ..models import Document
from . import signed_copies, vault
from ._base import denied, lock_document
from .files import is_pdf
from .history import record_event

logger = logging.getLogger(__name__)

#: Möhür mətni fayldadır — baxanın dilindən asılı olmasın deyə tərcümə edilmir.
_REASON = "Sənəd qeydiyyata alınıb: № {number}"


def enabled() -> bool:
    return bool(getattr(settings, "ESD_PDF_SEAL_ENABLED", False))


def expected(document, version) -> bool:
    """Bu sənədin faylında möhür olmalıdırmı (vurulub-vurulmadığını DEMİR)."""
    return bool(
        enabled()
        and document.registration_number
        and document.status != DocumentStatus.CANCELLED
        and version is not None
        and version.pk == document.current_version_id
        and is_pdf(version)
    )


def state(document, version, copies) -> str:
    """``sealed`` / ``missing`` / ``""`` (möhür gözlənilmir). ``copies`` — versiyanın nüsxələri."""
    if any(copy.kind == CopyKind.SEAL for copy in copies):
        return "sealed"
    return "missing" if expected(document, version) else ""


@contextmanager
def _tenant(document):
    """Commit-dən sonra sorğunun tranzaksiyası bağlıdır — təşkilat konteksti öz blokumuzda qurulur."""
    with transaction.atomic():
        set_rls_tenant(document.organization_id, local=True)
        yield


def _failed(code, message) -> EsdError:
    return EsdError(f"seal.{code}", message)


def _inspect(source, organization) -> None:
    verdict = inspect_pdf(source.data, organization=organization).verdict
    if verdict is Verdict.BUSY:
        raise _failed(
            "busy", pgettext("esd.error", "Hazırda çox sayda fayl yoxlanılır. Bir az sonra yenidən cəhd edin.")
        )
    if verdict not in (Verdict.VALID, Verdict.NO_SIGNATURE):
        raise _failed(
            "file", pgettext("esd.error", "Faylın içindəki əvvəlki imza təsdiqlənmədi — üstünə möhür vurmaq olmaz.")
        )


def _seal(document, actor) -> None:
    organization = document.organization
    if not has_active_seal(organization):
        raise _failed("inactive", pgettext("esd.error", "Universitetin işlək elektron möhürü yoxdur. RİM-ə bildirin."))
    with _tenant(document):
        version = document.current_version
        if signed_copies.is_sealed(version):
            return
        source = signed_copies.current_input(version)
    _inspect(source, organization)
    sealed = seal_pdf(
        source.data,
        organization=organization,
        reason=_REASON.format(number=document.registration_number),
        actor=actor,
    )
    with vault.discard_on_error(), _tenant(document):
        current = lock_document(document.pk, organization)
        version = current.current_version
        if signed_copies.is_sealed(version):
            return  # paralel cəhd artıq möhürləyib
        if not expected(current, version) or signed_copies.current_input(version).sha256 != source.sha256:
            raise _failed("changed", pgettext("esd.error", "Sənəd bu arada dəyişib. Yenidən cəhd edin."))
        copy = signed_copies.add(version, document=current, data=sealed, kind=CopyKind.SEAL)
        record_event(
            current,
            EventKind.SEALED,
            actor=actor,
            payload={
                "version": version.number,
                "number": current.registration_number,
                "signed_copy": signed_copies.describe(copy),
            },
        )


def _attempt(document, actor) -> EsdError | None:
    """Möhür cəhdi; uğursuzluq log və auditə düşür, istisna atılmır."""
    try:
        _seal(document, actor)
        return None
    except EsdError as exc:
        problem, cause = exc, exc.code
        logger.warning("esd: document %s was not sealed (%s)", document.pk, cause)
    except NoActiveSealError:
        problem = _failed(
            "inactive", pgettext("esd.error", "Universitetin işlək elektron möhürü yoxdur. RİM-ə bildirin.")
        )
        cause = problem.code
        logger.warning("esd: document %s was not sealed (%s)", document.pk, cause)
    except Exception as exc:  # noqa: BLE001 — qeydiyyat dayanmamalıdır
        problem = _failed("failed", pgettext("esd.error", "Möhür vurmaq alınmadı. Bir az sonra yenidən cəhd edin."))
        cause = type(exc).__name__
        logger.exception("esd: document %s was not sealed", document.pk)
    try:
        with _tenant(document):
            log_action(
                AuditAction.DENY,
                user=actor,
                organization=document.organization,
                obj=document,
                reason="esd_seal_failed",
                changes={"cause": cause, "number": document.registration_number},
            )
    except Exception:  # noqa: BLE001
        logger.exception("esd: seal failure of document %s was not audited", document.pk)
    return problem


def seal_after_commit(document, actor) -> None:
    """Qeydiyyatın sonunda çağırılır (sənəd kilidli, nömrə yazılıb)."""
    if expected(document, document.current_version):
        document_id, organization = document.pk, document.organization

        def _run():
            fresh = _fresh(document_id, organization)
            if fresh is not None:
                _attempt(fresh, actor)

        transaction.on_commit(_run, robust=True)


def _fresh(document_id, organization) -> Document | None:
    with transaction.atomic():
        set_rls_tenant(organization.pk, local=True)
        return (
            Document.objects.select_related("organization", "current_version")
            .filter(pk=document_id, organization=organization)
            .first()
        )


def retry(*, document_id, organization, actor) -> Document:
    """Alınmamış möhürün yenidən vurulması (qeydiyyat icazəsi). Möhür artıq varsa heç nə dəyişmir."""
    # Kilidsiz oxunur: sorğunun öz tranzaksiyası var, kilid bütün yavaş hissə boyu qalardı.
    document = (
        access.visible_documents(actor, organization, shown=True)
        .select_related("organization", "current_version")
        .filter(pk=document_id)
        .first()
    )
    if document is None:
        raise EsdError("not_found", pgettext("esd.error", "Sənəd tapılmadı."))
    if not document.esd_whole or not access.can_register(actor, document):
        raise denied()
    if not expected(document, document.current_version):
        raise EsdError("conflict.seal", pgettext("esd.error", "Bu sənədə möhür vurulmur."))
    problem = _attempt(document, actor)
    if problem is not None:
        raise problem
    return document


__all__ = ["enabled", "expected", "retry", "seal_after_commit", "state"]
