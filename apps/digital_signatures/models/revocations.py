"""``RevocationList`` — imzalanmış ləğv siyahısının (CRL) buraxılmış nüsxələri (append-only)."""

from __future__ import annotations

import uuid

from django.db import models

from .authorities import CertificateAuthority


class RevocationList(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="certificate_revocation_lists"
    )
    authority = models.ForeignKey(CertificateAuthority, on_delete=models.PROTECT, related_name="revocation_lists")
    number = models.PositiveBigIntegerField()
    this_update = models.DateTimeField()
    next_update = models.DateTimeField()
    entry_count = models.PositiveIntegerField(default=0)
    der = models.BinaryField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-number"]
        constraints = [models.UniqueConstraint(fields=["authority", "number"], name="dsig_crl_number_uniq")]

    def __str__(self) -> str:
        return f"CRL #{self.number} · {self.authority_id}"


__all__ = ["RevocationList"]
