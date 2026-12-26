"""Deploy yoxlaması: production-da ESD fayl açarları düzgün təyin olunmalıdır (``esd.E001``)."""

from __future__ import annotations

from django.conf import settings
from django.core.checks import Error, Tags
from django.core.checks import Warning as CheckWarning
from django.core.checks import register

_HINT = (
    "ESD_FILE_KEYS=<id>:<base64, 32 bayt> və ESD_FILE_ACTIVE_KEY_ID=<id> təyin edin; "
    "docker-compose.prod.yml hər ikisini konteynerə ötürməlidir."
)


@register(Tags.security, deploy=True)
def check_file_keys(app_configs, **kwargs):
    from .services.vault import VaultError, configured_keys

    try:
        configured_keys()
    except VaultError as exc:
        return [Error(f"Sənəd fayllarının şifrələmə açarı yararsızdır: {exc}.", hint=_HINT, id="esd.E001")]
    if not getattr(settings, "ESD_FILE_KEYS", None):
        return [CheckWarning("Sənəd faylları SECRET_KEY-dən törəyən açarla şifrlənir.", hint=_HINT, id="esd.W001")]
    return []


__all__ = ["check_file_keys"]
