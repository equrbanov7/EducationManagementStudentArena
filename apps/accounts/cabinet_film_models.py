"""Məcburi kabinet videosu — baxış qeydi (sahib 2026-12-21). Siyasət: ``apps/accounts/cabinet_film.py``."""

from __future__ import annotations

from django.conf import settings
from django.db import models


class CabinetFilmProgress(models.Model):
    """Bir hesab × təşkilat: müddət nə vaxt başlayıb, videonun harasına qədər baxılıb, bitib / azad edilib.

    Bir dəfə tam baxılan video bütün rolları bağlayır — sonradan rol dəyişəndə yenidən tələb olunmur.
    """

    organization = models.ForeignKey("organizations.Organization", on_delete=models.CASCADE, related_name="+")
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="cabinet_film_progress")
    #: Filmin rol açarı (``tour_catalog`` açarı); rol dəyişib film dəyişəndə mövqe sıfırlanır.
    film = models.CharField(max_length=50)
    #: Müddətin birinci günü (yerli tarix) — bağlanma günü canlı tənzimləmədən hesablanır.
    started_on = models.DateField()
    #: Serverin təsdiqlədiyi ən uzaq saniyə.
    position = models.FloatField(default=0)
    last_beat_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    #: Bir dəfəlik möhlət — bitmə vaxtı (dolu olması «istifadə edilib» deməkdir).
    grace_until = models.DateTimeField(null=True, blank=True)
    exempted_at = models.DateTimeField(null=True, blank=True)
    exempted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL, related_name="+"
    )
    exempt_reason = models.CharField(max_length=300, blank=True, default="")

    class Meta:
        verbose_name = "Kabinet videosunun baxış qeydi"
        verbose_name_plural = "Kabinet videosunun baxış qeydləri"
        constraints = [
            models.UniqueConstraint(fields=("organization", "user"), name="accounts_cabinet_film_once"),
        ]

    def __str__(self) -> str:
        return f"cabinet-film<{self.user_id}:{self.film}:{self.position:.0f}>"
