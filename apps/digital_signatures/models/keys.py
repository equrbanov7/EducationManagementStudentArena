"""Şifrlənmiş gizli açarın ortaq sahələri.

``key_blob`` HEÇ VAXT açıq açar deyil. Kimin aça bildiyini ``key_wrap`` deyir:

* ``server`` — serverin master açarı (AES-256-GCM, ``services.keyvault``): buraxan mərkəz və qurum möhürü;
* ``passphrase`` — növbəti mərhələ: açar brauzerdə yaranır və şəxsin parolu ilə ORADA şifrlənir; server açıq
  açarı görmür, ``key_params``-da yalnız KDF parametrləri (alqoritm, duz, iterasiya, IV) saxlanılır.
"""

from django.db import models
from django.db.models import Q


class KeyWrap(models.TextChoices):
    NONE = "none", "—"
    SERVER = "server", "server"
    PASSPHRASE = "passphrase", "passphrase"


class ProtectedKeyFields(models.Model):
    key_blob = models.BinaryField(null=True, blank=True, editable=False)
    key_wrap = models.CharField(max_length=16, choices=KeyWrap.choices, default=KeyWrap.NONE)
    #: ``server``: {alg, key_id, nonce}; ``passphrase``: {alg, kdf, salt, iterations, iv}. Sirr saxlanılmır.
    key_params = models.JSONField(default=dict, blank=True)

    class Meta:
        abstract = True

    @property
    def has_key(self) -> bool:
        return self.key_wrap != KeyWrap.NONE


#: ``key_wrap`` və ``key_blob`` həmişə birlikdə dolu və ya birlikdə boşdur.
KEY_FIELDS_CONSISTENT = Q(key_wrap=KeyWrap.NONE, key_blob__isnull=True) | (
    ~Q(key_wrap=KeyWrap.NONE) & Q(key_blob__isnull=False)
)
