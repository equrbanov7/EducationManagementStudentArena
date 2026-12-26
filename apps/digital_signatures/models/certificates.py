"""``SigningCertificate`` — qurum möhürünün (və növbəti mərhələdə şəxsin) sertifikatı.

«Bu sertifikat İNDİ işləyir?» sualının sistem daxilində yeganə mənbəyi buradakı ``status`` + müddətdir
(dərhal qüvvəyə minir); ləğv siyahısı (CRL) yalnız kənar proqramlar üçün ixrac edilən sənəddir.
«Vaxtı bitib» sətrə yazılmır, ``status_at`` ilə hesablanır — ayrıca fon işinə ehtiyac qalmır.
"""

from __future__ import annotations

import datetime as dt
import uuid

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from .authorities import CertificateAuthority
from .keys import KEY_FIELDS_CONSISTENT, ProtectedKeyFields


class CertificateKind(models.TextChoices):
    ORGANIZATION_SEAL = "org_seal", "Qurumun elektron möhürü"
    PERSON = "person", "Şəxsi imza"
    TIMESTAMP = "timestamp", "Vaxt möhürü"


class CertificateStatus(models.TextChoices):
    ACTIVE = "active", "Aktiv"
    SUSPENDED = "suspended", "Dayandırılıb"
    REVOKED = "revoked", "Ləğv edilib"
    EXPIRED = "expired", "Müddəti bitib"


class SigningCertificate(ProtectedKeyFields):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="signing_certificates"
    )
    kind = models.CharField(max_length=16, choices=CertificateKind.choices)
    #: Yalnız şəxsi imzada dolur; hesab silinsə sertifikat (sübut) qalır, sahib boşalır.
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="signing_certificates",
    )
    issuer = models.ForeignKey(CertificateAuthority, on_delete=models.PROTECT, related_name="certificates")
    certificate_pem = models.TextField()
    serial = models.CharField(max_length=40)
    subject = models.CharField(max_length=500)
    public_key_fingerprint = models.CharField(max_length=64)
    not_before = models.DateTimeField()
    not_after = models.DateTimeField()
    status = models.CharField(max_length=16, choices=CertificateStatus.choices, default=CertificateStatus.ACTIVE)
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    revoke_reason = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["organization", "kind", "status"], name="dsig_cert_org_kind_idx"),
            models.Index(fields=["organization", "owner"], name="dsig_cert_owner_idx"),
        ]
        constraints = [
            models.UniqueConstraint(fields=["organization", "serial"], name="dsig_cert_serial_uniq"),
            #: Möhür vurmağa qadir (açarı olan) yalnız BİR qurum sertifikatı ola bilər.
            models.UniqueConstraint(
                fields=["organization"],
                condition=Q(kind="org_seal", key_wrap="server"),
                name="dsig_cert_one_seal_key",
            ),
            models.CheckConstraint(
                condition=Q(kind="person") | Q(owner__isnull=True), name="dsig_cert_owner_only_for_person"
            ),
            #: Şəxsin açarı heç vaxt server açarı ilə, qurumunku heç vaxt parolla bükülmür.
            models.CheckConstraint(
                condition=(Q(kind="person") & ~Q(key_wrap="server")) | (~Q(kind="person") & ~Q(key_wrap="passphrase")),
                name="dsig_cert_wrap_by_kind",
            ),
            models.CheckConstraint(condition=KEY_FIELDS_CONSISTENT, name="dsig_cert_key_consistent"),
            models.CheckConstraint(
                condition=(~Q(status="revoked") & Q(revoked_at__isnull=True, revoke_reason=""))
                | (Q(status="revoked", revoked_at__isnull=False) & ~Q(revoke_reason="")),
                name="dsig_cert_revocation_has_reason",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.subject} · {self.serial}"

    def status_at(self, moment: dt.datetime) -> str:
        """Sertifikatın verilən andakı vəziyyəti (buraxan mərkəzin ləğvi də nəzərə alınır).

        Dayandırılma tarixçəsi saxlanmır — ``suspended`` istənilən an üçün qaytarılır (ehtiyatlı tərəf).
        """
        issuer = self.issuer
        for revoked_at in (self.revoked_at, issuer.revoked_at):
            if revoked_at is not None and revoked_at <= moment:
                return CertificateStatus.REVOKED
        if self.status == CertificateStatus.SUSPENDED:
            return CertificateStatus.SUSPENDED
        if not self.not_before <= moment <= self.not_after:
            return CertificateStatus.EXPIRED
        return CertificateStatus.ACTIVE

    @property
    def current_status(self) -> str:
        return self.status_at(timezone.now())


__all__ = ["CertificateKind", "CertificateStatus", "SigningCertificate"]
