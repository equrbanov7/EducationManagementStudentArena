"""Sənəd, onun versiyaları və qoşmaları.

Fayl sahələri ``FileField`` DEYİL: diskdə yalnız şifrli blob var (``services.vault``), ``storage_name`` onun yoludur və
heç vaxt birbaşa URL-ə çevrilmir. Dondurulmuş versiya və onun qoşmaları DB trigger-i ilə də qorunur (miqrasiya 0002).
"""

from __future__ import annotations

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel, UUIDModel

from ..constants import SHA256_REGEX, Confidentiality, Direction, DocumentStatus


class Document(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="esd_documents"
    )
    kind = models.ForeignKey("esd.DocumentKind", on_delete=models.PROTECT, related_name="documents")
    direction = models.CharField(max_length=16, choices=Direction.choices)
    #: Qeydiyyata qədər NULL; sonra dəyişmir.
    registration_number = models.CharField(max_length=32, null=True, blank=True, editable=False)
    registered_at = models.DateTimeField(null=True, blank=True)
    registered_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    registration_key = models.CharField(max_length=80, blank=True, default="", editable=False)
    subject = models.CharField(max_length=255)
    summary = models.TextField(blank=True, default="")
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="esd_documents")
    author_name = models.CharField(max_length=200)
    author_unit = models.ForeignKey(
        "organizations.OrgUnit", null=True, blank=True, on_delete=models.SET_NULL, related_name="esd_documents"
    )
    #: Müəllifin bölməsinin yolu yaradılma anında; boşdursa yalnız təşkilat səviyyəli baxış görür.
    scope_path = models.CharField(max_length=1000, blank=True, default="")
    status = models.CharField(max_length=16, choices=DocumentStatus.choices, default=DocumentStatus.DRAFT)
    confidentiality = models.CharField(max_length=16, choices=Confidentiality.choices, default=Confidentiality.NORMAL)
    current_version = models.ForeignKey(
        "esd.DocumentVersion", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    due_date = models.DateField(null=True, blank=True)
    correspondent = models.CharField(max_length=255, blank=True, default="")
    external_number = models.CharField(max_length=64, blank=True, default="")
    external_date = models.DateField(null=True, blank=True)
    #: Tarixçə zəncirinin başı — sondan silinmiş hadisəni də aşkarlamaq üçün (``services.history``).
    event_count = models.PositiveIntegerField(default=0, editable=False)
    last_event_hash = models.CharField(max_length=64, blank=True, default="", editable=False)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "sənəd"
        verbose_name_plural = "sənədlər"
        indexes = [
            models.Index(fields=["organization", "status", "-created_at"], name="esd_doc_org_status_idx"),
            models.Index(fields=["organization", "author", "-created_at"], name="esd_doc_org_author_idx"),
        ]
        constraints = [
            models.UniqueConstraint(fields=["organization", "registration_number"], name="esd_doc_number_uniq"),
            models.CheckConstraint(
                condition=Q(registration_number__isnull=True, registered_at__isnull=True)
                | Q(registration_number__isnull=False, registered_at__isnull=False),
                name="esd_doc_number_with_date",
            ),
        ]

    def __str__(self) -> str:
        return self.registration_number or self.subject[:60]


class DocumentVersion(UUIDModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.PROTECT, related_name="+")
    document = models.ForeignKey(Document, on_delete=models.PROTECT, related_name="versions")
    number = models.PositiveIntegerField()
    storage_name = models.CharField(max_length=255)
    original_name = models.CharField(max_length=255)
    size = models.PositiveBigIntegerField()
    content_type = models.CharField(max_length=120)
    sha256 = models.CharField(max_length=64)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)
    frozen_at = models.DateTimeField(null=True, blank=True)
    #: Göndərilən andakı rekvizitlər (``constants.CONTENT_FIELDS``) — müəllifdən başqa hamı sənədi bununla görür.
    submitted_fields = models.JSONField(default=dict, blank=True, editable=False)

    class Meta:
        ordering = ["document", "number"]
        verbose_name = "sənəd versiyası"
        verbose_name_plural = "sənəd versiyaları"
        constraints = [
            models.UniqueConstraint(fields=["document", "number"], name="esd_version_doc_number_uniq"),
            models.CheckConstraint(condition=Q(sha256__regex=SHA256_REGEX), name="esd_version_sha_hex"),
        ]

    def __str__(self) -> str:
        return f"{self.document_id} v{self.number}"

    def _refuse_if_frozen(self):
        if not self._state.adding and type(self).objects.filter(pk=self.pk, frozen_at__isnull=False).exists():
            raise ValidationError("A frozen document version cannot change.")

    def save(self, *args, **kwargs):
        self._refuse_if_frozen()
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Document versions cannot be deleted.")


class DocumentAttachment(UUIDModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.PROTECT, related_name="+")
    version = models.ForeignKey(DocumentVersion, on_delete=models.PROTECT, related_name="attachments")
    storage_name = models.CharField(max_length=255)
    original_name = models.CharField(max_length=255)
    size = models.PositiveBigIntegerField()
    content_type = models.CharField(max_length=120)
    sha256 = models.CharField(max_length=64)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        verbose_name = "sənəd qoşması"
        verbose_name_plural = "sənəd qoşmaları"
        constraints = [models.CheckConstraint(condition=Q(sha256__regex=SHA256_REGEX), name="esd_attachment_sha_hex")]

    def __str__(self) -> str:
        return self.original_name


__all__ = ["Document", "DocumentAttachment", "DocumentVersion"]
