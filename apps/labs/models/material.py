"""Laboratoriyaya əlavə material (2026-12-25): müəllim və bölmə rəhbəri şəkil, mətn, video və fayl yükləyir.

``place`` materialın yerini göstərir: ``lab:<təcrübə>``, ``hall:<hazır zal>``, ``exhibit:<hazır lövhə>`` və ya
``work:<sərgi əsərinin id-si>``. Təsdiqlənməmiş material yalnız göndərənə və təsdiqləyənə görünür
(``apps/labs/exhibition/materials.py``). RLS siyasəti: miqrasiya 0013.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models

from core.models import TimeStampedModel, UUIDModel

from .exhibition import VIDEO_MAX

NAME_MAX = 160
BODY_MAX = 4000
SOURCE_MAX = 300
YEARS_MAX = 40
ROLE_MAX = 120


def material_path(instance, filename: str) -> str:
    suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    return f"lab_materials/{instance.organization_id}/{uuid.uuid4().hex}.{suffix}"


class LabMaterial(UUIDModel, TimeStampedModel):
    class Kind(models.TextChoices):
        TEXT = "text", "text"
        IMAGE = "image", "image"
        VIDEO = "video", "video"
        FILE = "file", "file"
        LINK = "link", "link"

    class Status(models.TextChoices):
        PENDING = "pending", "pending"
        APPROVED = "approved", "approved"
        REJECTED = "rejected", "rejected"

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="lab_materials"
    )
    place = models.CharField(max_length=80)
    kind = models.CharField(max_length=8, choices=Kind.choices)
    title = models.CharField(max_length=NAME_MAX)
    body = models.TextField(blank=True, default="")
    #: Müəllif, kitab, sayt və ya lisenziya — hamıya göstərilir.
    source = models.CharField(max_length=SOURCE_MAX, blank=True, default="")
    url = models.CharField(max_length=VIDEO_MAX, blank=True, default="")
    file = models.FileField(max_length=255, blank=True, upload_to=material_path)
    thumb = models.FileField(max_length=255, blank=True, upload_to=material_path)
    file_name = models.CharField(max_length=NAME_MAX, blank=True, default="")
    file_size = models.PositiveIntegerField(default=0)
    image_width = models.PositiveIntegerField(default=0)
    image_height = models.PositiveIntegerField(default=0)
    #: ``exhibit:`` — hazır lövhənin şəklini (şəkil) və ya yazısını (mətn) əvəz edir;
    #: ``hall:`` — zalın öz üslubunda yeni lövhə (şəkilli və ya şəkilsiz).
    is_main = models.BooleanField(default=False)
    #: Lövhənin alt yazısı: illər və kim olub (yalnız ``is_main``).
    years = models.CharField(max_length=YEARS_MAX, blank=True, default="", db_default="")
    role = models.CharField(max_length=ROLE_MAX, blank=True, default="", db_default="")
    #: Yeni lövhə hansı hazır lövhədən sonra asılır (``<zal>-<açar>``); boş — zalın sonunda.
    after = models.CharField(max_length=60, blank=True, default="", db_default="")
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    review_note = models.CharField(max_length=300, blank=True, default="")
    #: Göndərənin bölməsi — hansı kafedra müdiri / dekan təsdiqləyir.
    unit = models.ForeignKey(
        "organizations.OrgUnit", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("created_at",)
        indexes = [
            models.Index(fields=["organization", "place", "status"], name="labs_material_place"),
            models.Index(fields=["organization", "status", "created_at"], name="labs_material_queue"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status__in=["pending", "approved", "rejected"]), name="labs_material_status"
            )
        ]

    def __str__(self):
        return self.title


__all__ = ["BODY_MAX", "LabMaterial", "NAME_MAX", "ROLE_MAX", "SOURCE_MAX", "YEARS_MAX"]
