"""Faylın yeganə çıxış yolu: görünüş yoxlanır, blob açılır, SHA-256 tutuşdurulur, yükləmə auditə düşür."""

from __future__ import annotations

import io
import logging

from django.http import FileResponse, Http404
from django.utils.translation import pgettext

from core.audit import log_action
from core.constants import AuditAction
from core.download_types import content_type_for_name

from ... import viewpoint
from ...constants import PDF_MAGIC
from ...models import DocumentAttachment
from ...services import vault
from ...services.files import PDF_TYPE
from ._base import error, read_endpoint, visible_or_404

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


@read_endpoint
def attachment_download(request, document_id, attachment_id, *, organization):
    document = visible_or_404(request, organization, document_id)
    attachment = DocumentAttachment.objects.filter(
        pk=attachment_id, version__in=viewpoint.versions(document, request.user), organization=organization
    ).first()
    if attachment is None:
        raise Http404
    return _send(request, organization, document, attachment, "attachment")


__all__ = ["attachment_download", "version_download"]
