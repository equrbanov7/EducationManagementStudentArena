"""Şəxsi imzanın atılması: birdəfəlik əməliyyat və dəyişməz qeyd.

``PersonSignature`` imzanın NƏ VAXT atıldığının sübutudur (serverin saatı). PDF-in içindəki vaxta bu məqsədlə heç
vaxt inanılmır: sertifikat sonradan ləğv olunsa, köhnə imzanı yalnız bu sətir qüvvədə saxlayır.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models

from .certificates import SigningCertificate


class SigningTransaction(models.Model):
    """Bir şəxsin, BİR faylın, BİR yerin (``reference``) imzası üçün bir neçə dəqiqəlik əməliyyat."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    certificate = models.ForeignKey(SigningCertificate, on_delete=models.CASCADE, related_name="+")
    reference = models.CharField(max_length=255)
    reason = models.CharField(max_length=200, blank=True, default="")
    input_sha256 = models.CharField(max_length=64)
    #: Brauzerin imzaladığı baytlar (sənədin özü saxlanmır).
    to_sign = models.BinaryField()
    signing_time = models.DateTimeField()
    identity_method = models.CharField(max_length=32)
    identity_confirmed_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=["organization", "user", "created_at"], name="dsig_txn_user_idx")]


class PersonSignature(models.Model):
    """Append-only (miqrasiya ``0004`` trigger-i)."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="person_signatures"
    )
    certificate = models.ForeignKey(SigningCertificate, on_delete=models.PROTECT, related_name="signatures")
    signer = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    signer_name = models.CharField(max_length=200)
    #: Çağıranın verdiyi istinad (məs. marşrut addımı).
    reference = models.CharField(max_length=255)
    reason = models.CharField(max_length=200, blank=True, default="")
    input_sha256 = models.CharField(max_length=64)
    output_sha256 = models.CharField(max_length=64)
    #: Məhz bu imzanı tanıdan iki iz: imzanın qiyməti və imzalanmış xüsusiyyətlər.
    signature_sha256 = models.CharField(max_length=64)
    signed_attributes_sha256 = models.CharField(max_length=64)
    signed_at = models.DateTimeField()

    class Meta:
        ordering = ["-signed_at"]
        indexes = [models.Index(fields=["organization", "signer", "signed_at"], name="dsig_sign_signer_idx")]
        constraints = [models.UniqueConstraint(fields=["certificate", "signature_sha256"], name="dsig_sign_value_uniq")]

    def __str__(self) -> str:
        return f"{self.signer_name} · {self.signed_at:%d.%m.%Y %H:%M}"


__all__ = ["PersonSignature", "SigningTransaction"]
