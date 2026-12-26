"""Sənədin tarixçəsi — yalnız əlavə olunur, hər sətir əvvəlkinin həşini daşıyır (``services.history``)."""

from __future__ import annotations

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from core.models import UUIDModel

from ..constants import SHA256_REGEX, EventKind


class DocumentEvent(UUIDModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.PROTECT, related_name="+")
    document = models.ForeignKey("esd.Document", on_delete=models.PROTECT, related_name="events")
    sequence = models.PositiveIntegerField()
    kind = models.CharField(max_length=24, choices=EventKind.choices)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    #: Hesabın dəyişməz id surəti: FK hesab silinəndə NULL olur, həş isə dəyişməməlidir.
    actor_ref = models.CharField(max_length=64, blank=True, default="")
    actor_name = models.CharField(max_length=200, blank=True, default="")
    actor_role = models.CharField(max_length=300, blank=True, default="")
    payload = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField()
    prev_hash = models.CharField(max_length=64, blank=True, default="")
    hash = models.CharField(max_length=64)

    class Meta:
        ordering = ["document", "sequence"]
        verbose_name = "sənəd hadisəsi"
        verbose_name_plural = "sənəd hadisələri"
        indexes = [models.Index(fields=["organization", "created_at"], name="esd_event_org_created_idx")]
        constraints = [
            models.UniqueConstraint(fields=["document", "sequence"], name="esd_event_doc_sequence_uniq"),
            models.CheckConstraint(condition=Q(hash__regex=SHA256_REGEX), name="esd_event_hash_hex"),
        ]

    def __str__(self) -> str:
        return f"{self.document_id} #{self.sequence} {self.kind}"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValidationError("Document events are append-only.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Document events cannot be deleted.")


__all__ = ["DocumentEvent"]
