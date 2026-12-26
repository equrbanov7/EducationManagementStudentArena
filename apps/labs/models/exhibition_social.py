"""Virtual sərginin iki əlavəsi (2026-12-26): «Ayın tələbə işi» səsi və müəllimin turu.

* :class:`ExhibitionVote` — bir ayda bir istifadəçiyə bir sətir (``labs_exhvote_one_a_month`` — qərarı baza verir).
  Kimin kimə səs verdiyi heç kimə göstərilmir: cavablarda, admin paneldə və audit qeydində yoxdur.
* :class:`ExhibitionTour` / :class:`ExhibitionTourStop` — əsərlər üzrə hazır gəzinti; dayanacaq ya istifadəçi zalının
  əsəridir (``work``), ya da hazır zalın lövhəsi (``exhibit`` = ``<zal>-<açar>``). Tur sərgi təsdiqindən sonra açılır.

Hər cədvəldə ``organization_id`` var və RLS ``rls_tenant_isolation`` siyasəti ilə qorunur (miqrasiya 0023).
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel, UUIDModel

from .exhibition import TITLE_MAX, ExhibitionWork

INTRO_MAX = 600
NOTE_MAX = 600
QUESTION_MAX = 300
EXHIBIT_MAX = 60


class ExhibitionVote(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")
    work = models.ForeignKey(ExhibitionWork, on_delete=models.CASCADE, related_name="votes")
    #: Ayın birinci günü (Bakı vaxtı).
    month = models.DateField()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["organization", "month", "user"], name="labs_exhvote_one_a_month")
        ]
        indexes = [models.Index(fields=["organization", "month", "work"], name="labs_exhvote_count")]

    def __str__(self):
        return f"{self.month:%Y-%m}"


class ExhibitionTour(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    title = models.CharField(max_length=TITLE_MAX)
    intro = models.TextField(blank=True, default="")
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    #: Müəllifin bölməsi — hansı kafedra müdiri / dekan təsdiqləyir (``LabMaterial.unit`` ilə eyni).
    unit = models.ForeignKey(
        "organizations.OrgUnit", null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    #: Təsdiqə qədər turu yalnız müəllifi və təsdiqləyən görür.
    is_approved = models.BooleanField(default=False)
    approved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    approved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-updated_at",)
        indexes = [
            models.Index(fields=["organization", "created_by"], name="labs_exhtour_mine"),
            models.Index(
                fields=["organization", "created_at"], condition=Q(is_approved=False), name="labs_exhtour_queue"
            ),
        ]

    def __str__(self):
        return self.title


class ExhibitionTourStop(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    tour = models.ForeignKey(ExhibitionTour, on_delete=models.CASCADE, related_name="stops")
    position = models.PositiveSmallIntegerField()
    work = models.ForeignKey(ExhibitionWork, null=True, blank=True, on_delete=models.CASCADE, related_name="+")
    #: Hazır zalın lövhəsi (``history-nizami``) — yalnız ``work`` boş olanda.
    exhibit = models.CharField(max_length=EXHIBIT_MAX, blank=True, default="")
    note = models.TextField(blank=True, default="")
    #: Yalnız oxunur: cavab və qiymət toplanmır.
    question = models.CharField(max_length=QUESTION_MAX, blank=True, default="")

    class Meta:
        ordering = ("position",)
        constraints = [
            models.CheckConstraint(condition=Q(work__isnull=True) ^ Q(exhibit=""), name="labs_exhstop_one_target"),
            models.CheckConstraint(
                condition=~Q(exhibit__startswith="heroes-") | Q(question=""), name="labs_exhstop_heroes_quiet"
            ),
        ]

    def __str__(self):
        return f"{self.position}"


__all__ = [
    "EXHIBIT_MAX",
    "ExhibitionTour",
    "ExhibitionTourStop",
    "ExhibitionVote",
    "INTRO_MAX",
    "NOTE_MAX",
    "QUESTION_MAX",
]
