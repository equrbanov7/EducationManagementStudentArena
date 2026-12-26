"""Marşrut addımı — eyni ``order`` daşıyan addımlar paraleldir."""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel, UUIDModel

from ..constants import StepAction, StepStatus


class RouteStep(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.PROTECT, related_name="+")
    document = models.ForeignKey("esd.Document", on_delete=models.PROTECT, related_name="steps")
    version = models.ForeignKey("esd.DocumentVersion", on_delete=models.PROTECT, related_name="steps")
    order = models.PositiveSmallIntegerField()
    action = models.CharField(max_length=16, choices=StepAction.choices)
    assignee = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="esd_steps")
    assignee_name = models.CharField(max_length=200)
    assignee_position = models.CharField(max_length=300, blank=True, default="")
    status = models.CharField(max_length=16, choices=StepStatus.choices, default=StepStatus.PENDING)
    activated_at = models.DateTimeField(null=True, blank=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    comment = models.TextField(blank=True, default="")
    due_date = models.DateField(null=True, blank=True)
    #: Kriptoqrafik imzanın istinadı (``signers`` hook-u); hesab təsdiqində NULL.
    signature_ref = models.CharField(max_length=255, null=True, blank=True)
    idempotency_key = models.CharField(max_length=80, blank=True, default="", editable=False)

    class Meta:
        ordering = ["document", "version", "order", "created_at", "id"]
        verbose_name = "marşrut addımı"
        verbose_name_plural = "marşrut addımları"
        indexes = [
            models.Index(fields=["organization", "assignee", "status"], name="esd_step_org_assignee_idx"),
            models.Index(fields=["document", "version", "order"], name="esd_step_doc_order_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["version", "order", "action", "assignee"], name="esd_step_same_person_once"
            ),
            models.CheckConstraint(
                condition=Q(status__in=["done", "returned", "rejected"], decided_at__isnull=False)
                | Q(status__in=["pending", "active", "skipped"], decided_at__isnull=True),
                name="esd_step_decided_with_date",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.document_id} · {self.order} · {self.action}"


__all__ = ["RouteStep"]
