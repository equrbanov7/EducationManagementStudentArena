"""«Yeni il yolkası» (2026-12-25): hər istifadəçinin BİR oyuncağı, içindəki arzu və yolkanın ulduzu.

* :class:`YolkaOrnament` — bir mövsümdə bir istifadəçiyə bir sətir (``labs_yolka_one_ornament`` — qərarı baza verir).
  ``wish`` müəllifi ilə birlikdə MƏXFİDİR: kimin yazdığını yalnız özü və RİM rəhbəri görür (``apps.labs.yolka.access``).
  ``wish_shared`` olan arzunu hamı ADSIZ oxuyur (sahib 2026-12-26); əvvəl yazılanlar məxfi qalır.
* :class:`YolkaStar` — mövsümdə təşkilat üzrə TƏK ulduz; onu ən yüksək ortalamalı tələbə taxır.

``season`` — qarşılanan ildir (2026-cı ilin dekabrı → 2027). Hər ikisində ``organization_id`` var və RLS ilə
qorunur (miqrasiya 0016).
"""

from django.conf import settings
from django.db import models
from django.db.models import Q

from core.models import TimeStampedModel, UUIDModel

WISH_MAX = 280
#: Yer mində bir hissə ilə saxlanır (0…1000) — ekranın ölçüsündən asılı deyil.
GRID = 1000


class YolkaOrnament(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="yolka_ornaments")
    season = models.PositiveSmallIntegerField()
    kind = models.CharField(max_length=12)
    color = models.CharField(max_length=8)
    x = models.PositiveSmallIntegerField()
    y = models.PositiveSmallIntegerField()
    #: Müəllifi ilə birlikdə yalnız özünə və RİM rəhbərinə görünür.
    wish = models.CharField(max_length=WISH_MAX, blank=True, default="", db_default="")
    #: Müəllif «hamı adsız oxuyur» izahını görüb yazıb — ümumi siyahıya yalnız belə arzular düşür.
    wish_shared = models.BooleanField(default=False, db_default=False)
    #: RİM rəhbəri arzunu ümumi siyahıdan çıxarıb; mətn sonra dəyişsə də qalır — yalnız rəhbər yenidən açır.
    wish_hidden = models.BooleanField(default=False, db_default=False)

    class Meta:
        ordering = ("created_at",)
        constraints = [
            models.UniqueConstraint(fields=["organization", "season", "user"], name="labs_yolka_one_ornament"),
            models.CheckConstraint(condition=Q(x__lte=GRID) & Q(y__lte=GRID), name="labs_yolka_spot_in_grid"),
        ]
        indexes = [models.Index(fields=["organization", "season", "created_at"], name="labs_yolka_season_time")]

    def __str__(self):
        return f"{self.season}:{self.user_id}:{self.kind}"


class YolkaStar(UUIDModel, TimeStampedModel):
    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.CASCADE, related_name="+", db_index=False
    )
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="yolka_stars")
    season = models.PositiveSmallIntegerField()
    #: Taxılan andakı ortalama (ÜMG, 100 bal) — sonradan dəyişsə də ulduzun kimə niyə verildiyi qalır.
    average = models.DecimalField(max_digits=5, decimal_places=2)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["organization", "season"], name="labs_yolka_one_star")]

    def __str__(self):
        return f"{self.season}:{self.user_id}:{self.average}"


__all__ = ["GRID", "WISH_MAX", "YolkaOrnament", "YolkaStar"]
