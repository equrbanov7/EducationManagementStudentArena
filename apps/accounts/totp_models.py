"""İki addımlı təsdiq (Authenticator, RFC 6238) cihazı — sərtləşdirmə 2026-12-19, sahib qərarı.

Bir hesab = bir cihaz (OneToOne). Sirr bazada Fernet ilə şifrlənmiş saxlanır (``apps.accounts.totp``), xam sirr heç
vaxt yazılmır və loglanmır. ``confirmed_at`` boşdursa qoşulma tamamlanmayıb (kod hələ soruşulmur).
``pending_secret`` — yenidən qoşulma / ilk qoşulma zamanı QR-da göstərilən, hələ təsdiqlənməmiş sirr (köhnə sirr
təsdiq olunana qədər işləməyə davam edir). ``last_used_step`` — sonuncu qəbul olunmuş 30 saniyəlik addım (replay
qadağası). Cədvəl tenant-sızdır (``RemoteJournalAccess`` presedenti): giriş qapısı tenant kontekstindən əvvəl oxuyur.

Ölçü büdcəsi: ``models.py`` SOFT_CAP-a yaxındır — model ayrıca modulda, ``models.py``-dan yenidən ixrac olunur.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models


class TOTPDevice(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="totp_device",
        verbose_name="Hesab",
    )
    secret_encrypted = models.TextField(blank=True, default="", verbose_name="Sirr (şifrli)")
    pending_secret_encrypted = models.TextField(blank=True, default="", verbose_name="Gözləyən sirr (şifrli)")
    pending_created_at = models.DateTimeField(null=True, blank=True, verbose_name="Gözləyən sirrin yaranma vaxtı")
    confirmed_at = models.DateTimeField(null=True, blank=True, verbose_name="Qoşulma vaxtı")
    last_used_step = models.BigIntegerField(null=True, blank=True, verbose_name="Sonuncu addım")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "İki addımlı təsdiq cihazı"
        verbose_name_plural = "İki addımlı təsdiq cihazları"

    def __str__(self) -> str:  # sirr GÖSTƏRİLMİR
        return f"TOTPDevice(user={self.user_id}, confirmed={bool(self.confirmed_at)})"

    @property
    def is_confirmed(self) -> bool:
        return bool(self.confirmed_at and self.secret_encrypted)

    def secret(self) -> str:
        from .totp import decrypt_secret

        return decrypt_secret(self.secret_encrypted)

    def pending_secret(self) -> str:
        from .totp import decrypt_secret

        return decrypt_secret(self.pending_secret_encrypted)


__all__ = ["TOTPDevice"]
