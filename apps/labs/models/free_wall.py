"""«Sərbəst otaq» (2026-12-27): hamının birlikdə rənglədiyi və yazdığı divar.

* :class:`FreeWallMark` — bir hərəkət: rəng sıçrayışı və ya yazı. Eyni cədvəl jurnaldır: silinmiş, gizlədilmiş və
  süzgəcin rədd etdiyi (``REJECTED``) cəhd də burada qalır. Divara yalnız ``VISIBLE`` sətirlər düşür.
* :class:`FreeWallReport` — şikayət; bir istifadəçidən bir yazıya bir dəfə.
* :class:`FreeWallRoom` — təşkilatın otağı bağlıdırsa sətir ``is_closed``-dur; sətir yoxdursa otaq açıqdır.

Müəllif yalnız moderatora göstərilir. RLS ``rls_tenant_isolation`` miqrasiya 0025-dədir.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel, UUIDModel

WALL_TEXT_MAX = 80


class FreeWallMark(UUIDModel, TimeStampedModel):
    class Kind(models.TextChoices):
        SPLASH = "splash", "splash"
        TEXT = "text", "text"

    class State(models.TextChoices):
        VISIBLE = "visible", "visible"
        #: Şikayət həddi: moderator baxana qədər gizlidir.
        REPORTED = "reported", "reported"
        HIDDEN = "hidden", "hidden"
        #: Müəllif özü silib.
        REMOVED = "removed", "removed"
        #: Süzgəcdən keçməyib, divara heç vaxt düşməyib.
        REJECTED = "rejected", "rejected"

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="+")
    #: Həftənin bazar ertəsi (Bakı vaxtı): hər həftə yeni təmiz divar.
    week = models.DateField()
    kind = models.CharField(max_length=8, choices=Kind.choices)
    color = models.CharField(max_length=12)
    size = models.CharField(max_length=8)
    #: Yazının görünüşü (marker, sprey, təbaşir) — sıçrayışda boşdur.
    look = models.CharField(max_length=8, blank=True, default="")
    x = models.FloatField()
    y = models.FloatField()
    text = models.CharField(max_length=WALL_TEXT_MAX, blank=True, default="")
    state = models.CharField(max_length=8, choices=State.choices, default=State.VISIBLE)
    #: Rədd səbəbinin növü (``word_guard.Reason``) — tutulan söz ayrıca yazılmır.
    reason = models.CharField(max_length=12, blank=True, default="")
    #: Moderator baxıb qaytarıbsa, köhnə və yeni şikayətlər yazını özbaşına gizlətmir.
    reviewed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-created_at",)
        indexes = [
            models.Index(
                fields=["organization", "week", "kind", "-created_at"],
                condition=Q(state="visible"),
                name="labs_wall_visible",
            ),
            models.Index(fields=["organization", "-created_at"], name="labs_wall_journal"),
        ]
        constraints = [
            models.CheckConstraint(
                condition=Q(kind="splash", text="") | (Q(kind="text") & ~Q(text="")), name="labs_wall_text_for_text"
            ),
            models.CheckConstraint(condition=Q(x__gte=0, x__lte=1, y__gte=0, y__lte=1), name="labs_wall_inside"),
        ]

    def __str__(self):
        return f"{self.kind} {self.week:%Y-%m-%d}"


class FreeWallReport(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    mark = models.ForeignKey(FreeWallMark, on_delete=models.CASCADE, related_name="reports", db_index=False)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+")

    class Meta:
        constraints = [models.UniqueConstraint(fields=["mark", "user"], name="labs_wallreport_once")]

    def __str__(self):
        return f"{self.mark_id}"


class FreeWallRoom(UUIDModel, TimeStampedModel):
    organization = models.OneToOneField("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    is_closed = models.BooleanField(default=False)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )

    def __str__(self):
        return "closed" if self.is_closed else "open"


__all__ = ["FreeWallMark", "FreeWallReport", "FreeWallRoom", "WALL_TEXT_MAX"]
