"""Hesabın tanınan giriş cihazları — «yeni cihazdan giriş» bildirişi üçün (sahib 2026-12-22).

Bir sətir = hesabın bir cihazı. Cihaz iki əlamətlə tanınır (:mod:`apps.accounts.new_device_notice`):

* ``device_hash`` — giriş səhifəsinin uzunömürlü imzalı kukisinin (``ems_auth_device``; HttpOnly, SameSite=Lax,
  HTTPS-də Secure) SHA-256-sı. Xam kuki dəyəri bazaya YAZILMIR.
* ``fingerprint`` — ehtiyat əlamət: brauzer ailəsi + əməliyyat sistemi + şəbəkə prefiksi (IPv4 /16, IPv6 /48) üzrə
  SHA-256. Kuki silinəndə eyni brauzer eyni şəbəkədən yenə «tanış» sayılır; xam IP saxlanmır.

``label`` — insan üçün qısa ad («Chrome · Windows»). ``notified_at`` — bu cihaz üçün bildiriş göndərilən an (1 dəqiqə
qaydası). Saxlama: ``last_seen_at`` 180 gündən köhnə sətirlər gecəlik silinir (``retention.purge_stale_login_devices``).
Cədvəl tenant-sızdır (``TOTPDevice`` presedenti): giriş tenant kontekstindən əvvəl yazılır.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models


class KnownLoginDevice(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="known_login_devices",
        verbose_name="Hesab",
        db_index=False,  # (user, device_hash) unikal indeksinin prefiksi
    )
    device_hash = models.CharField(max_length=64, verbose_name="Cihaz kukisinin heşi")
    fingerprint = models.CharField(max_length=64, blank=True, default="", verbose_name="Ehtiyat əlamət (heş)")
    label = models.CharField(max_length=120, blank=True, default="", verbose_name="Cihaz")
    first_seen_at = models.DateTimeField(auto_now_add=True, verbose_name="İlk giriş")
    last_seen_at = models.DateTimeField(db_index=True, verbose_name="Son giriş")
    notified_at = models.DateTimeField(null=True, blank=True, verbose_name="Bildiriş göndərilib")

    class Meta:
        verbose_name = "Tanınan giriş cihazı"
        verbose_name_plural = "Tanınan giriş cihazları"
        constraints = [
            models.UniqueConstraint(fields=["user", "device_hash"], name="accounts_login_device_user_hash_uniq"),
        ]

    def __str__(self) -> str:
        return f"KnownLoginDevice(user={self.user_id}, label={self.label!r})"


__all__ = ["KnownLoginDevice"]
