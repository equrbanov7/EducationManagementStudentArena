"""Mənbə kodunun qorunması — lisenziya nişanının yoxlanması (Django-suz, sırf məntiq).

Niyə var: repo artıq private-dir (ən güclü qoruma), amma kodun bir nüsxəsi kənara düşsə,
bu modul tətbiqin yalnız icazəli quraşdırmada (bizim domen) işləməsini təmin edir və
icazəsiz işə düşmələri `core.license_gate` vasitəsilə aşkarlayır.

Nişan asimmetrik imzalıdır (Ed25519): SERVERDƏ yalnız AÇIQ açar olur, ona görə bütün .env
ələ keçsə belə başqa domen üçün yeni nişan düzəldilə bilməz — gizli açar yalnız sahibdədir
(GitHub secret `LICENSE_SIGNING_KEY`, `.github/workflows/license-sign.yml`).

Bu, qırılmaz DRM deyil: kodu tam ələ keçirən adam `LICENSE_MODE=off` qoyub yan keçə bilər.
Məqsəd — asан oğurluğa maneə + tələ (canary) + hüquqi sübut (LICENSE). Əsas qoruma private repo-dur.
"""

from __future__ import annotations

import base64
import json
import time
from dataclasses import dataclass

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

__all__ = ["License", "InvalidLicense", "verify_license", "load_public_key"]


class InvalidLicense(Exception):
    """Nişan yoxdur, formatı pozuqdur, imzası yanlışdır və ya vaxtı keçib."""


@dataclass(frozen=True)
class License:
    host: str
    exp: int  # 0 = heç vaxt bitmir
    iss: str = ""
    iat: int = 0


def _b64u_decode(value: str) -> bytes:
    pad = "=" * (-len(value) % 4)
    return base64.urlsafe_b64decode(value + pad)


def load_public_key(raw: str) -> Ed25519PublicKey:
    """Açıq açarı base64url (xam 32 bayt) kodlaşmasından yükləyir."""
    key_bytes = _b64u_decode(raw.strip())
    if len(key_bytes) != 32:
        raise InvalidLicense("açıq açar 32 bayt olmalıdır")
    return Ed25519PublicKey.from_public_bytes(key_bytes)


def verify_license(token: str, public_key: Ed25519PublicKey, *, now: float | None = None) -> License:
    """Nişanı yoxlayır; uğurlu olanda `License`, əks halda `InvalidLicense` qaytarır.

    Format: ``base64url(payload_json) + "." + base64url(signature)``.
    """
    if not token or "." not in token:
        raise InvalidLicense("nişan yoxdur və ya formatı yanlışdır")
    message_part, signature_part = token.split(".", 1)
    try:
        message = _b64u_decode(message_part)
        signature = _b64u_decode(signature_part)
    except (ValueError, TypeError) as error:
        raise InvalidLicense("nişan base64 deyil") from error
    try:
        public_key.verify(signature, message)
    except InvalidSignature as error:
        raise InvalidLicense("imza yanlışdır") from error
    try:
        payload = json.loads(message)
    except ValueError as error:
        raise InvalidLicense("payload JSON deyil") from error
    host = payload.get("host")
    if not isinstance(host, str) or not host:
        raise InvalidLicense("payload-da host yoxdur")
    exp = payload.get("exp", 0)
    if not isinstance(exp, int):
        raise InvalidLicense("exp tam ədəd olmalıdır")
    if exp and exp < (now if now is not None else time.time()):
        raise InvalidLicense("nişanın vaxtı keçib")
    return License(host=host, exp=exp, iss=str(payload.get("iss", "")), iat=int(payload.get("iat", 0)))
