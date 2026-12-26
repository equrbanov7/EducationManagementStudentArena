"""Versiyanın imzalanmış nüsxələri — hər şəxsi imza və sonda universitetin möhürü ayrıca fayldır.

Dondurulmuş versiyanın özü heç vaxt dəyişmir. Sətirlər yalnız əlavə olunur (DB qoruyucusu, miqrasiya 0008): nömrələr
1..n ardıcıldır, möhürdən sonra heç nə əlavə edilmir. Kimin imzaladığını addım (``step``) deyir.
"""

from __future__ import annotations

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from core.models import UUIDModel

from ..constants import SHA256_REGEX, CopyKind


class SignedCopy(UUIDModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.PROTECT, related_name="+")
    version = models.ForeignKey("esd.DocumentVersion", on_delete=models.PROTECT, related_name="signed_copies")
    #: İmza addımı; möhürdə NULL.
    step = models.OneToOneField(
        "esd.RouteStep", null=True, blank=True, on_delete=models.PROTECT, related_name="signed_copy"
    )
    kind = models.CharField(max_length=16, choices=CopyKind.choices)
    sequence = models.PositiveSmallIntegerField()
    storage_name = models.CharField(max_length=255)
    sha256 = models.CharField(max_length=64)
    size = models.PositiveBigIntegerField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["version", "sequence"]
        verbose_name = "imzalanmış nüsxə"
        verbose_name_plural = "imzalanmış nüsxələr"
        constraints = [
            models.UniqueConstraint(fields=["version", "sequence"], name="esd_signed_copy_order_uniq"),
            models.CheckConstraint(condition=Q(sha256__regex=SHA256_REGEX), name="esd_signed_copy_sha_hex"),
            models.CheckConstraint(
                condition=Q(kind="signature", step__isnull=False) | Q(kind="seal", step__isnull=True),
                name="esd_signed_copy_kind_step",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.version_id} · {self.kind} {self.sequence}"

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise ValidationError("A signed copy cannot change.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Signed copies cannot be deleted.")


__all__ = ["SignedCopy"]
