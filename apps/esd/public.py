"""ESD-nin başqa app-lar üçün açıq müqaviləsi (model ixrac OLUNMUR).

* :func:`document_for_user` — istifadəçinin GÖRƏ BİLDİYİ sənədin qısa məlumatı, görünmürsə ``None``.
* :func:`register_document_signer` — kriptoqrafik imzalayıcını qoşur (``AppConfig.ready()``-dən).
"""

from __future__ import annotations

from .constants import (
    PERM_CREATE,
    PERM_MANAGE,
    PERM_REGISTER,
    PERM_VIEW_ALL,
    PERM_VIEW_CONFIDENTIAL,
    DocumentStatus,
)


def document_for_user(user, organization, document_id, request=None) -> dict | None:
    from . import viewpoint
    from .access import visible_documents

    row = (
        visible_documents(user, organization, request, shown=True).select_related("kind").filter(pk=document_id).first()
    )
    if row is None:
        return None
    version = viewpoint.current_version(row, user)
    return {
        "id": str(row.pk),
        "number": row.registration_number,
        "subject": viewpoint.fields(row)["subject"],
        "kind": row.kind.name,
        "status": row.status,
        "registered_at": row.registered_at,
        "sha256": version.sha256 if version else None,
    }


def register_document_signer(signer) -> None:
    from .services.signers import register_document_signer as register

    register(signer)


__all__ = [
    "PERM_CREATE",
    "PERM_MANAGE",
    "PERM_REGISTER",
    "PERM_VIEW_ALL",
    "PERM_VIEW_CONFIDENTIAL",
    "DocumentStatus",
    "document_for_user",
    "register_document_signer",
]
