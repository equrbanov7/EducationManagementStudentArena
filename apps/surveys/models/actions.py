"""«Siz dediniz — biz etdik» (sahib 2026-12-08) — sorğudan sonra universitetin gördüyü tədbirlər.

Hər bənd bir sorğuya bağlıdır: «Siz dediniz» (``said`` — respondentlərin qaldırdığı məsələ), «Biz etdik»
(``did`` — görülən və ya planlaşdırılan iş), vəziyyət, istəyə görə məsul bölmə və tarix, sıra və dərc bayrağı.

* İdarə edən — sorğunun tam baxıcısı (yaradan / RİM / superadmin, ``survey_access.can_manage_survey``).
* Görən — sorğunun auditoriyası və nəticəni görə bilən əməkdaş; YALNIZ dərc olunmuş bənd
  (``is_published``). Nəticə, say və kimlik heç vaxt göstərilmir (``services/survey_actions.py``).
* ``notified_at`` — auditoriyaya «tədbirlər dərc olundu» bildirişi bu bəndi əhatə edib (bir dəfə; atomik bayraq).
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils.translation import pgettext_lazy

from core.models import TimeStampedModel, UUIDModel

from .builder import Survey

_CTX = "surveys.actions"

SAID_MAX_LENGTH = 300
DID_MAX_LENGTH = 2000
RESPONSIBLE_MAX_LENGTH = 200


class ActionStatus(models.TextChoices):
    PLANNED = "planned", pgettext_lazy(_CTX, "Planlaşdırılıb")
    IN_PROGRESS = "in_progress", pgettext_lazy(_CTX, "İcra olunur")
    DONE = "done", pgettext_lazy(_CTX, "Tamamlandı")


class SurveyActionItem(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="survey_action_items"
    )
    survey = models.ForeignKey(Survey, on_delete=models.CASCADE, related_name="action_items")
    said = models.CharField(max_length=SAID_MAX_LENGTH)
    did = models.TextField(max_length=DID_MAX_LENGTH)
    status = models.CharField(max_length=12, choices=ActionStatus.choices, default=ActionStatus.PLANNED)
    responsible = models.CharField(max_length=RESPONSIBLE_MAX_LENGTH, blank=True)
    due_on = models.DateField(null=True, blank=True)
    order = models.PositiveIntegerField(default=0)
    is_published = models.BooleanField(default=False)
    published_at = models.DateTimeField(null=True, blank=True)
    notified_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    class Meta:
        verbose_name = pgettext_lazy(_CTX, "görülən tədbir")
        verbose_name_plural = pgettext_lazy(_CTX, "görülən tədbirlər")
        ordering = ["survey", "order", "created_at"]
        indexes = [
            models.Index(fields=["survey", "is_published", "order"], name="surveys_action_survey_pub"),
            models.Index(fields=["organization", "is_published"], name="surveys_action_org_pub"),
        ]

    def __str__(self):
        return f"survey-action<{self.status}:{'pub' if self.is_published else 'draft'}>"
