"""Sənəd növləri kataloqu və reyestr nömrəsinin sayğacı."""

from __future__ import annotations

from django.db import models
from django.db.models import Q

from core.models import OrderedModel, TimeStampedModel, UUIDModel

from ..constants import NUMBER_PREFIX_REGEX, Direction


class DocumentKind(UUIDModel, TimeStampedModel, OrderedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="esd_document_kinds"
    )
    code = models.SlugField(max_length=40)
    name = models.CharField(max_length=160)
    direction = models.CharField(max_length=16, choices=Direction.choices, default=Direction.INTERNAL)
    number_prefix = models.CharField(max_length=10)
    requires_signature = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["order", "name"]
        verbose_name = "sənəd növü"
        verbose_name_plural = "sənəd növləri"
        constraints = [
            models.UniqueConstraint(fields=["organization", "code"], name="esd_kind_org_code_uniq"),
            models.CheckConstraint(
                condition=Q(number_prefix__regex=NUMBER_PREFIX_REGEX), name="esd_kind_prefix_format"
            ),
        ]

    def __str__(self) -> str:
        return self.name


class NumberCounter(models.Model):
    """Təşkilat + prefiks + il üzrə son nömrə. Sətir ``select_for_update`` ilə kilidlənir; rollback nömrəni qaytarır."""

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="esd_number_counters"
    )
    prefix = models.CharField(max_length=10)
    year = models.PositiveSmallIntegerField()
    last_number = models.PositiveIntegerField(default=0)

    class Meta:
        verbose_name = "nömrə sayğacı"
        verbose_name_plural = "nömrə sayğacları"
        constraints = [
            models.UniqueConstraint(fields=["organization", "prefix", "year"], name="esd_counter_org_prefix_year_uniq")
        ]

    def __str__(self) -> str:
        return f"{self.prefix}-{self.year}: {self.last_number}"


__all__ = ["DocumentKind", "NumberCounter"]
