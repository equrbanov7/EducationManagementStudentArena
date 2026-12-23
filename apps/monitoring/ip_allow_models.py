"""İcazəli IP-lər — «IP blokları → İcazəli IP-lər» (sahib 2026-12-23).

Sistemin sifarişlə yoxlanması (pentest) zamanı yoxlayıcının ünvanını hücum qalxanı bloklamasın deyə. İcazə YALNIZ IP
blokundan azad edir (``shield/allow.py``); nə etdikləri əvvəlki kimi qeydə alınır.

``IpBlockRule`` kimi platforma-səviyyə cədvəldir (tenant yox) və sətir silinmir — siyahıdan çıxarılanda
``revoked_at``/``revoked_by`` yazılır. ``expires_at`` boşdursa icazə daimidir.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone


class IpAllowRule(models.Model):
    #: Normallaşdırılmış ünvan (``203.0.113.7``) və ya kiçik şəbəkə (``203.0.113.0/28``).
    network = models.CharField(max_length=64, db_index=True)
    #: Kim / nə üçün — məcburidir; təhlükəsizlik hadisələrinin mətnində də göstərilir.
    label = models.CharField(max_length=300)
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="monitoring_ip_allows_created",
    )
    revoked_at = models.DateTimeField(null=True, blank=True)
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="monitoring_ip_allows_revoked",
    )

    class Meta:
        ordering = ["-created_at", "-pk"]
        indexes = [models.Index(fields=["revoked_at", "expires_at"])]

    def is_active(self, now=None) -> bool:
        now = now or timezone.now()
        return self.revoked_at is None and (self.expires_at is None or self.expires_at > now)

    def __str__(self):
        until = "daimi" if self.expires_at is None else self.expires_at.strftime("%d.%m.%Y %H:%M")
        return f"{self.network} ({until})"
