"""Faylın yeganə çıxış yolu: görünüş yoxlanır, blob açılır, SHA-256 tutuşdurulur, yükləmə auditə düşür."""

from __future__ import annotations

import io
import logging
from dataclasses import dataclass

from django.http import FileResponse, Http404
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction
from core.download_types import content_type_for_name

from ... import viewpoint
from ...constants import PDF_MAGIC
from ...models import DocumentAttachment, SignedCopy
from ...services import signature_check, signed_copies, vault
from ...services.files import PDF_TYPE
from ._base import error, ok, read_endpoint, visible_or_404

logger = logging.getLogger(__name__)


def _send(request, organization, document, row, part):
    try:
        plaintext = vault.load(row.storage_name, sha256=row.sha256)
    except vault.VaultError:
        logger.exception("esd: %s %s could not be opened", part, row.pk)
        return error(
            pgettext("esd.error", "Fayl açılmadı: bütövlük yoxlaması uğursuzdur. RİM-ə bildirin."),
            status=500,
            code="file.damaged",
        )
    log_action(
        AuditAction.EXPORT,
        user=request.user,
        organization=organization,
        obj=document,
        request=request,
        changes={"part": part, "id": str(row.pk), "sha256": row.sha256},
    )
    # Brauzerdə yalnız həqiqi PDF açılır (öz tabında, `nosniff` ilə); qalan hər şey yüklənir.
    inline = request.GET.get("view") == "1" and row.content_type == PDF_TYPE and plaintext.startswith(PDF_MAGIC)
    response = FileResponse(io.BytesIO(plaintext), as_attachment=not inline, filename=row.original_name)
    response["Content-Type"] = content_type_for_name(row.original_name)
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response


@read_endpoint
def version_download(request, document_id, version_id, *, organization):
    document = visible_or_404(request, organization, document_id)
    version = viewpoint.versions(document, request.user).filter(pk=version_id).first()
    if version is None:
        raise Http404
    return _send(request, organization, document, version, "version")


@dataclass(frozen=True)
class _SignedFile:
    """Nüsxənin öz adı yoxdur — ad versiyanın adından düzəlir, növ həmişə PDF-dir."""

    pk: object
    storage_name: str
    sha256: str
    original_name: str
    content_type: str = PDF_TYPE


@read_endpoint
def signed_download(request, document_id, copy_id, *, organization):
    document = visible_or_404(request, organization, document_id)
    copy = (
        SignedCopy.objects.select_related("version")
        .filter(pk=copy_id, version__in=viewpoint.versions(document, request.user), organization=organization)
        .first()
    )
    if copy is None:
        raise Http404
    row = _SignedFile(copy.pk, copy.storage_name, copy.sha256, signed_copies.file_name(copy.version))
    return _send(request, organization, document, row, "signed_copy")


@read_endpoint
def version_signatures(request, document_id, version_id, *, organization):
    """İmzaların indiki nəticəsi — yalnız «İmzaları yoxla» düyməsi ilə çağırılır."""
    document = visible_or_404(request, organization, document_id)
    version = viewpoint.versions(document, request.user).filter(pk=version_id).first()
    if version is None:
        raise Http404
    return ok({"check": signature_check.check(version, organization=organization, user=request.user)})


@read_endpoint
def attachment_download(request, document_id, attachment_id, *, organization):
    document = visible_or_404(request, organization, document_id)
    attachment = DocumentAttachment.objects.filter(
        pk=attachment_id, version__in=viewpoint.versions(document, request.user), organization=organization
    ).first()
    if attachment is None:
        raise Http404
    return _send(request, organization, document, attachment, "attachment")


__all__ = ["attachment_download", "signed_download", "version_download", "version_signatures"]
