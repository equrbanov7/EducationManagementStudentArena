"""Servislərin ortaq köməkçiləri: sətir kilidi, mətn təmizliyi, səlahiyyət xətaları."""

from __future__ import annotations

from django.utils.translation import pgettext

from .. import access
from ..constants import (
    CONTENT_FIELDS,
    EDITABLE_STATUSES,
    MAX_COMMENT_LENGTH,
    MAX_IDEMPOTENCY_KEY,
    MIN_IDEMPOTENCY_KEY,
    MIN_REASON_LENGTH,
)
from ..errors import EsdError
from ..models import Document


def denied() -> EsdError:
    return EsdError("permission.denied", pgettext("esd.error", "Bu əməl üçün səlahiyyətiniz yoxdur."))


def lock_document(document_id, organization) -> Document:
    """Sənəd sətrini kilidləyir. Bütün yazı servisləri ƏVVƏL bunu çağırır — kilid sırası həmişə eynidir."""
    document = (
        Document.objects.select_for_update(of=("self",))
        .select_related("organization", "kind", "author", "current_version")
        .filter(pk=document_id, organization=organization)
        .first()
    )
    if document is None:
        raise EsdError("not_found", pgettext("esd.error", "Sənəd tapılmadı."))
    return document


def lock_for_author(document_id, organization, actor) -> Document:
    """Müəllif + redaktə oluna bilən status."""
    document = lock_document(document_id, organization)
    if document.author_id != actor.pk or not access.is_staff_member(actor, organization):
        raise denied()
    if document.status not in EDITABLE_STATUSES:
        raise EsdError("conflict.locked", pgettext("esd.error", "Marşrutda olan sənəd dəyişdirilə bilməz."))
    return document


def content_fields(document) -> dict:
    """Müəllifin yazdığı rekvizitlər JSON üçün (tarix — ISO mətn, boş tarix — ``None``)."""
    values = {name: getattr(document, name) for name in CONTENT_FIELDS}
    return {name: value.isoformat() if hasattr(value, "isoformat") else value for name, value in values.items()}


def clean_comment(text, *, required: bool) -> str:
    text = str(text or "").strip()
    if required and len(text) < MIN_REASON_LENGTH:
        raise EsdError(
            "comment.required",
            pgettext("esd.error", "Səbəbi yazın (ən azı {count} simvol).").format(count=MIN_REASON_LENGTH),
        )
    if len(text) > MAX_COMMENT_LENGTH:
        raise EsdError("comment.too_long", pgettext("esd.error", "Mətn çox uzundur."))
    return text


def clean_key(key) -> str:
    key = str(key or "").strip()
    if not MIN_IDEMPOTENCY_KEY <= len(key) <= MAX_IDEMPOTENCY_KEY:
        raise EsdError("idempotency.required", pgettext("esd.error", "Əməlin təkrar açarı göndərilməyib."))
    return key
