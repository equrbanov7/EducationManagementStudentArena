"""Virtual sərgi zalı (2026-12-25) — laboratoriya dəhlizinin «Dizayn» otağı.

* :class:`Exhibition` — bir zal: müəllim, kafedra və ya dekanlıq yaradır; bölmə (``unit``) idarə əhatəsini verir.
* :class:`ExhibitionMusic` — zalın fon musiqisi: istifadəçi zalının (``exhibition``) və ya hazır zalın (``builtin``).
* :class:`ExhibitionWork` — divardakı əsər. Hər əsər yalnız kafedra müdiri / dekan / RİM təsdiqindən sonra hamıya görünür.

Hər cədvəldə ``organization_id`` var və RLS ``rls_tenant_isolation`` siyasəti ilə qorunur (miqrasiya 0008, 0021).
Şəkil faylları yalnız icazə qapılı uçla verilir; diskdə orijinal ad və metadata saxlanılmır.
"""

from __future__ import annotations

import uuid

from django.conf import settings
from django.db import models

from core.models import TimeStampedModel, UUIDModel

TITLE_MAX = 120
TEXT_MAX = 1500
SHORT_MAX = 120
VIDEO_MAX = 300


def work_image_path(instance, filename: str) -> str:
    return f"exhibitions/{instance.organization_id}/{instance.exhibition_id}/{uuid.uuid4().hex}.jpg"


def music_path(instance, filename: str) -> str:
    suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else "bin"
    return f"exhibitions/{instance.organization_id}/music/{uuid.uuid4().hex}.{suffix}"


class Exhibition(UUIDModel, TimeStampedModel):
    class Theme(models.TextChoices):
        PLASTER = "plaster", "plaster"
        BRICK = "brick", "brick"
        NIGHT = "night", "night"
        WOOD = "wood", "wood"
        HERITAGE = "heritage", "heritage"  # tağlı tarix zalı
        TECH = "tech", "tech"  # altıbucaqlı İT tuneli
        MEMORIAL = "memorial", "memorial"  # xatirə zalı

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="lab_exhibitions"
    )
    #: Zalın bölməsi (kafedra / fakültə); boş = ümumi zal. Bölmə rəhbəri öz alt-ağacındakı zalları idarə edir.
    unit = models.ForeignKey(
        "organizations.OrgUnit", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    title = models.CharField(max_length=TITLE_MAX)
    description = models.TextField(blank=True, default="")
    theme = models.CharField(max_length=12, choices=Theme.choices, default=Theme.PLASTER)
    is_open = models.BooleanField(default=False)
    #: Kafedra müdiri / dekan / RİM təsdiqi — olmadan zal yalnız idarə edənlərə görünür (sahib, 2026-12-25).
    is_approved = models.BooleanField(default=False)
    accepts_works = models.BooleanField(default=True)
    is_archived = models.BooleanField(default=False)
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        ordering = ("-is_open", "-updated_at")
        indexes = [models.Index(fields=["organization", "is_archived", "is_open"], name="labs_exh_org_state")]

    def __str__(self):
        return self.title


class ExhibitionWork(UUIDModel, TimeStampedModel):
    class Status(models.TextChoices):
        PENDING = "pending", "pending"
        APPROVED = "approved", "approved"
        REJECTED = "rejected", "rejected"

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="lab_exhibition_works"
    )
    exhibition = models.ForeignKey(Exhibition, on_delete=models.CASCADE, related_name="works")
    title = models.CharField(max_length=TITLE_MAX)
    author = models.CharField(max_length=SHORT_MAX)
    technique = models.CharField(max_length=SHORT_MAX, blank=True, default="")
    year = models.PositiveSmallIntegerField(null=True, blank=True)
    description = models.TextField(blank=True, default="")
    #: Divardakı eni (sm) — hündürlük şəklin nisbətindən çıxır.
    width_cm = models.PositiveSmallIntegerField(default=90)
    #: Əsərin videosu (YouTube / Vimeo keçidi) — oynadıcı yalnız klikdən sonra qurulur.
    video = models.CharField(max_length=VIDEO_MAX, blank=True, default="")
    image = models.FileField(max_length=255, upload_to=work_image_path)
    thumb = models.FileField(max_length=255, upload_to=work_image_path)
    image_width = models.PositiveIntegerField(default=1)
    image_height = models.PositiveIntegerField(default=1)
    position = models.PositiveIntegerField(default=0)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    review_note = models.CharField(max_length=300, blank=True, default="")
    submitted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("position", "created_at")
        indexes = [models.Index(fields=["exhibition", "status", "position"], name="labs_exhwork_wall")]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(status__in=["pending", "approved", "rejected"]), name="labs_exhwork_status"
            )
        ]

    def __str__(self):
        return self.title


class ExhibitionMusic(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="lab_exhibition_music"
    )
    exhibition = models.OneToOneField(
        Exhibition, null=True, blank=True, on_delete=models.CASCADE, related_name="music"
    )
    #: Hazır zalın açarı (``heroes``, ``history`` …) — yalnız ``exhibition`` boş olanda.
    builtin = models.CharField(max_length=12, blank=True, default="")
    title = models.CharField(max_length=TITLE_MAX)
    #: İfaçı, bəstəkar və ya icazənin mənbəyi — hamıya göstərilir.
    source = models.CharField(max_length=SHORT_MAX, blank=True, default="")
    file = models.FileField(max_length=255, upload_to=music_path)
    uploaded_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "builtin"], condition=~models.Q(builtin=""), name="labs_exhmusic_builtin"
            ),
            models.CheckConstraint(
                condition=models.Q(exhibition__isnull=True) ^ models.Q(builtin=""), name="labs_exhmusic_one_hall"
            ),
        ]

    def __str__(self):
        return self.title


__all__ = ["Exhibition", "ExhibitionMusic", "ExhibitionWork", "SHORT_MAX", "TEXT_MAX", "TITLE_MAX", "VIDEO_MAX"]
