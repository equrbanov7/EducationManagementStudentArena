"""Şəxsi imzanın alınması: açar yoxlaması üçün birdəfəlik sual və iki nəfərin təsdiq etdiyi müraciət.

Gizli açar brauzerdə yaranır və ORADA imza parolu ilə şifrlənir; bura yalnız açıq açar və şifrli nüsxə düşür.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models
from django.db.models import F, Q

from .certificates import SigningCertificate


class KeyChallenge(models.Model):
    """Brauzerin açara sahib olduğunu sübut etdiyi birdəfəlik sual. Yalnız kimlik yenidən təsdiqlənəndə verilir."""

    class Purpose(models.TextChoices):
        ENROL = "enrol", "enrol"
        PASSWORD = "password", "password"

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    purpose = models.CharField(max_length=16, choices=Purpose.choices)
    nonce = models.CharField(max_length=64)
    certificate = models.ForeignKey(
        SigningCertificate, null=True, blank=True, on_delete=models.CASCADE, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)


class EnrolmentStatus(models.TextChoices):
    PENDING = "pending", "Şəxsiyyətin yoxlanmasını gözləyir"
    ID_CHECKED = "id_checked", "Vəzifənin təsdiqini gözləyir"
    ISSUED = "issued", "Sertifikat verilib"
    REFUSED = "refused", "İmtina edilib"
    WITHDRAWN = "withdrawn", "Geri götürülüb"


OPEN_STATUSES = (EnrolmentStatus.PENDING, EnrolmentStatus.ID_CHECKED)
_OPEN = Q(status__in=[status.value for status in OPEN_STATUSES])


def _user_fk():
    return models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )


class PersonalSignatureRequest(models.Model):
    """Müraciət. Şəxsiyyəti bir nəfər, vəzifəni BAŞQA bir nəfər təsdiq edir; heç biri müraciət edən ola bilməz."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="personal_signature_requests"
    )
    applicant = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="personal_signature_requests",
    )
    #: Sertifikata yazılacaq ad və müraciət anındakı vəzifə (vəzifə sertifikata yazılmır).
    full_name = models.CharField(max_length=200)
    position = models.CharField(max_length=300, blank=True, default="")
    public_key = models.BinaryField(editable=False)
    public_key_fingerprint = models.CharField(max_length=64)
    #: Müraciət bağlananda boşalır (verilmiş açar sertifikatın sətrindədir).
    key_blob = models.BinaryField(null=True, blank=True, editable=False)
    key_params = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=16, choices=EnrolmentStatus.choices, default=EnrolmentStatus.PENDING)
    id_checked_by = _user_fk()
    id_checked_by_name = models.CharField(max_length=200, blank=True, default="")
    id_checked_at = models.DateTimeField(null=True, blank=True)
    approved_by = _user_fk()
    approved_by_name = models.CharField(max_length=200, blank=True, default="")
    approved_at = models.DateTimeField(null=True, blank=True)
    refused_by = _user_fk()
    refused_by_name = models.CharField(max_length=200, blank=True, default="")
    refused_at = models.DateTimeField(null=True, blank=True)
    refuse_reason = models.TextField(blank=True, default="")
    certificate = models.OneToOneField(
        SigningCertificate, null=True, blank=True, on_delete=models.PROTECT, related_name="enrolment"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["organization", "status", "created_at"], name="dsig_enrol_status_idx")]
        constraints = [
            models.UniqueConstraint(fields=["organization", "applicant"], condition=_OPEN, name="dsig_enrol_one_open"),
            models.UniqueConstraint(fields=["organization", "public_key_fingerprint"], name="dsig_enrol_key_uniq"),
            models.CheckConstraint(
                condition=Q(id_checked_by__isnull=True) | Q(applicant__isnull=True) | ~Q(id_checked_by=F("applicant")),
                name="dsig_enrol_checker_not_self",
            ),
            models.CheckConstraint(
                condition=Q(approved_by__isnull=True) | Q(applicant__isnull=True) | ~Q(approved_by=F("applicant")),
                name="dsig_enrol_approver_not_self",
            ),
            models.CheckConstraint(
                condition=Q(approved_by__isnull=True)
                | Q(id_checked_by__isnull=True)
                | ~Q(approved_by=F("id_checked_by")),
                name="dsig_enrol_two_people",
            ),
            models.CheckConstraint(
                condition=~Q(status="issued")
                | (Q(id_checked_at__isnull=False, approved_at__isnull=False, certificate__isnull=False)),
                name="dsig_enrol_issued_complete",
            ),
            models.CheckConstraint(
                condition=(_OPEN & Q(key_blob__isnull=False)) | (~_OPEN & Q(key_blob__isnull=True)),
                name="dsig_enrol_key_while_open",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.full_name} · {self.compare_code}"

    @property
    def is_open(self) -> bool:
        return self.status in OPEN_STATUSES

    @property
    def compare_code(self) -> str:
        """Ekranda tutuşdurulan qısa kod — açıq açarın izinin ilk 64 biti, «ABCD-1234-…»."""
        code = self.public_key_fingerprint[:16].upper()
        return "-".join(code[index : index + 4] for index in range(0, 16, 4))


__all__ = ["OPEN_STATUSES", "EnrolmentStatus", "KeyChallenge", "PersonalSignatureRequest"]
