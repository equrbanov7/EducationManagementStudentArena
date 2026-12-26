"""Deploy check-i — production-da imza mərkəzinin master açarı mütləq verilməlidir.

Açar yoxdursa / yanlışdırsa ``check --deploy`` ``Error`` verir (``remote_deploy.sh`` preflight və CI bunu
bloklayır). Lokal/test mühitdə açar ``SECRET_KEY``-dən törəyir, ona görə orada yalnız səhv format xəbərdarlıqdır.
"""

from __future__ import annotations

from django.conf import settings
from django.core.checks import Error, Tags
from django.core.checks import Warning as CheckWarning
from django.core.checks import register

E_CA_KEYS = "digital_signatures.E001"
W_CA_KEYS = "digital_signatures.W001"

_HINT = (
    "ESD_CA_KEYS=<id>:<base64, 32 bayt> və ESD_CA_ACTIVE_KEY_ID=<id> mühit dəyişənlərini verin və "
    "docker-compose.prod.yml-də konteynerə ötürün (config/settings/components/digital_signatures.py)."
)


@register(Tags.security, deploy=True)
def check_ca_keys(app_configs, **kwargs):
    from .services.errors import KeyProtectionError
    from .services.keyvault import load_keyring

    try:
        load_keyring()
    except KeyProtectionError as exc:
        message = f"Elektron imza mərkəzinin açar dəsti hazır deyil: {exc}"
        if getattr(settings, "MANAGEMENT_COMMAND_ENVIRONMENT", "") == "production":
            return [Error(message, hint=_HINT, id=E_CA_KEYS)]
        return [CheckWarning(message, hint=_HINT, id=W_CA_KEYS)]
    return []


__all__ = ["E_CA_KEYS", "W_CA_KEYS", "check_ca_keys"]
