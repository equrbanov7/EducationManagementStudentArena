"""Əl ilə IP / şəbəkə blokları — «Sistem idarəetməsi → IP blokları» (sahib 2026-12-15).

Platforma-səviyyə cədvəldir (tenant yox): blok bütün sistemə aiddir. Sətir silinmir — açılanda
``revoked_at``/``revoked_by`` yazılır ki, kim nəyi nə vaxt bağlayıb-açıb tarixçədə qalsın.
``expires_at`` boşdursa blok daimidir. Middleware bu cədvəli birbaşa oxumur: aktiv qaydalar
keşdə saxlanılır (``apps/monitoring/shield/manual.py``) və hər dəyişiklikdə yenilənir.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone


class IpBlockRule(models.Model):
    #: Normallaşdırılmış ünvan (``203.0.113.7``) və ya şəbəkə (``203.0.113.0/24``).
    network = models.CharField(max_length=64, db_index=True)
    reason = models.CharField(max_length=300)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="monitoring_ip_blocks_created",
    )
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="monitoring_ip_blocks_revoked",
    )

    class Meta:
        ordering = ["-created_at", "-pk"]
        indexes = [models.Index(fields=["revoked_at", "expires_at"])]

    @property
    def is_permanent(self) -> bool:
        return self.expires_at is None

    def is_active(self, now=None) -> bool:
        now = now or timezone.now()
        return self.revoked_at is None and (self.expires_at is None or self.expires_at > now)

    def __str__(self):
        until = "daimi" if self.expires_at is None else self.expires_at.strftime("%Y-%m-%d %H:%M")
        return f"{self.network} ({until})"
