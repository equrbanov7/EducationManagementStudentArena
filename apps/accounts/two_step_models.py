"""Könüllü iki addımlı giriş seçimi (sahib 2026-12-24): istəyən hər hesab özü qoşur, defolt söndürülüdür.

Bir hesab = bir sətir (OneToOne); sətir yalnız istifadəçi nəyisə qoşanda yaranır. Authenticator sirri ``TOTPDevice``-da
qalır. Ehtiyat kodları yalnız heş kimi saxlanır (``apps.accounts.two_step``), istifadə olunan kod siyahıdan silinir.
Cədvəl tenant-sızdır (``TOTPDevice`` presedenti): giriş qapısı tenant kontekstindən əvvəl oxuyur.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models


class TwoStepPreference(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="two_step_preference",
        verbose_name="Hesab",
    )
    totp_enabled_at = models.DateTimeField(null=True, blank=True, verbose_name="Authenticator qoşulma vaxtı")
    email_enabled_at = models.DateTimeField(null=True, blank=True, verbose_name="E-poçt kodu qoşulma vaxtı")
    recovery_hashes = models.JSONField(default=list, blank=True, verbose_name="Ehtiyat kodları (heş)")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Könüllü iki addımlı giriş"
        verbose_name_plural = "Könüllü iki addımlı girişlər"

    def __str__(self) -> str:  # heşlər GÖSTƏRİLMİR
        return f"TwoStepPreference(user={self.user_id}, totp={bool(self.totp_enabled_at)}, email={bool(self.email_enabled_at)})"


__all__ = ["TwoStepPreference"]
