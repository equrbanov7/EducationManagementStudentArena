"""``CertificateAuthority`` — hər təşkilatın öz etibar zənciri: kök (oflayn) → buraxan mərkəz.

Kökün gizli açarı sistemdə YOXDUR (DB CHECK ``dsig_ca_root_has_no_key``) — yalnız ``esd_ca_bootstrap``
əmrinin yazdığı, parolla şifrlənmiş faylda qalır. Buraxan mərkəzin açarı server master açarı ilə şifrlidir.
Sertifikat sütunları dəyişməzdir, sətir silinmir (miqrasiya ``0002`` trigger-i).
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q

from .keys import KEY_FIELDS_CONSISTENT, KeyWrap, ProtectedKeyFields


class AuthorityKind(models.TextChoices):
    ROOT = "root", "Kök mərkəz"
    ISSUING = "issuing", "Buraxan mərkəz"


class AuthorityStatus(models.TextChoices):
    ACTIVE = "active", "Aktiv"
    #: Yenisi ilə əvəz olunub: yeni sertifikat buraxmır, verdiyi sertifikatlar və ləğv siyahısı qüvvədədir.
    RETIRED = "retired", "Əvəz olunub"
    REVOKED = "revoked", "Ləğv edilib"


class CertificateAuthority(ProtectedKeyFields):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="certificate_authorities"
    )
    kind = models.CharField(max_length=16, choices=AuthorityKind.choices)
    parent = models.ForeignKey("self", null=True, blank=True, on_delete=models.PROTECT, related_name="children")
    generation = models.PositiveIntegerField(default=1)
    certificate_pem = models.TextField()
    #: Onaltılıq seriya nömrəsi (kiçik hərf, prefikssiz) — publik ünvanda da işlənir.
    serial = models.CharField(max_length=40)
    subject = models.CharField(max_length=500)
    public_key_fingerprint = models.CharField(max_length=64)
    not_before = models.DateTimeField()
    not_after = models.DateTimeField()
    status = models.CharField(max_length=16, choices=AuthorityStatus.choices, default=AuthorityStatus.ACTIVE)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoke_reason = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(fields=["organization", "serial"], name="dsig_ca_serial_uniq"),
            models.UniqueConstraint(fields=["organization"], condition=Q(kind="root"), name="dsig_ca_one_root"),
            models.UniqueConstraint(
                fields=["organization"],
                condition=Q(kind="issuing", status="active"),
                name="dsig_ca_one_active_issuing",
            ),
            models.CheckConstraint(
                condition=~Q(kind="root") | Q(key_wrap=KeyWrap.NONE), name="dsig_ca_root_has_no_key"
            ),
            models.CheckConstraint(
                condition=Q(kind="root", parent__isnull=True) | Q(kind="issuing", parent__isnull=False),
                name="dsig_ca_parent_by_kind",
            ),
            models.CheckConstraint(condition=KEY_FIELDS_CONSISTENT, name="dsig_ca_key_consistent"),
            models.CheckConstraint(
                condition=(~Q(status="revoked") & Q(revoked_at__isnull=True, revoke_reason=""))
                | (Q(status="revoked", revoked_at__isnull=False) & ~Q(revoke_reason="")),
                name="dsig_ca_revocation_has_reason",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.subject} · {self.serial}"


__all__ = ["AuthorityKind", "AuthorityStatus", "CertificateAuthority"]
