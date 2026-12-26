"""Serverdə saxlanan gizli açarların şifrlənməsi — AES-256-GCM, rotasiyalı açar dəsti.

* Açar dəsti ``ESD_CA_KEYS`` («id:base64», vergüllə), yeni şifrləmə ``ESD_CA_ACTIVE_KEY_ID`` ilə gedir;
  köhnə açarlar yalnız oxumaq üçündür (``esd_ca_rewrap_keys`` hamısını aktiv açara keçirir).
* Şifrli mətn sətrin öz id-sinə bağlanır (AAD): bir sətrin açarını başqa sətrə / təşkilata köçürmək olmur.
* Açıq açar yalnız istifadə anında yaddaşdadır; loga və xəta mətninə düşmür.
* Production-da açar verilməyibsə ``KeyProtectionError`` — ``SECRET_KEY``-dən törəmə YALNIZ lokal/test üçündür.
"""

from __future__ import annotations

import base64
import hashlib
import os

from django.conf import settings

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from ..models import KeyWrap
from .errors import KeyProtectionError

ALGORITHM = "AES-256-GCM"
KEY_BYTES = 32
NONCE_BYTES = 12
DEVELOPMENT_KEY_ID = "dev"
_DEVELOPMENT_ENVIRONMENTS = frozenset({"local", "test"})


def parse_keyring(raw: str) -> dict[str, bytes]:
    """«k1:base64,k2:base64» → {id: 32 bayt}. Səhv format → ``KeyProtectionError`` (dəyər mətnə düşmür)."""
    keyring: dict[str, bytes] = {}
    for position, chunk in enumerate((part.strip() for part in str(raw or "").split(",")), start=1):
        if not chunk:
            continue
        key_id, separator, encoded = chunk.partition(":")
        key_id = key_id.strip()
        if not separator or not key_id or len(key_id) > 32:
            raise KeyProtectionError(f"ESD_CA_KEYS: {position}-ci yazı «id:base64» formatında deyil.")
        try:
            key = base64.b64decode(encoded.strip(), validate=True)
        except ValueError:  # binascii.Error onun alt sinfidir
            raise KeyProtectionError(f"ESD_CA_KEYS: «{key_id}» açarı düzgün base64 deyil.") from None
        if len(key) != KEY_BYTES:
            raise KeyProtectionError(f"ESD_CA_KEYS: «{key_id}» açarı {KEY_BYTES} bayt olmalıdır.")
        if key_id in keyring:
            raise KeyProtectionError(f"ESD_CA_KEYS: «{key_id}» iki dəfə verilib.")
        keyring[key_id] = key
    return keyring


def load_keyring() -> tuple[dict[str, bytes], str]:
    """``(açar dəsti, aktiv id)``. Hər çağırışda ayarlardan oxunur — açar modul səviyyəsində keşlənmir."""
    keyring = parse_keyring(getattr(settings, "ESD_CA_KEYS", ""))
    active = str(getattr(settings, "ESD_CA_ACTIVE_KEY_ID", "") or "").strip()
    if not keyring:
        if getattr(settings, "MANAGEMENT_COMMAND_ENVIRONMENT", "") not in _DEVELOPMENT_ENVIRONMENTS:
            raise KeyProtectionError("ESD_CA_KEYS verilməyib — imza mərkəzinin açarları açıla bilməz.")
        derived = hashlib.sha256(b"esd-ca-development-key:" + str(settings.SECRET_KEY).encode()).digest()
        return {DEVELOPMENT_KEY_ID: derived}, DEVELOPMENT_KEY_ID
    if not active and len(keyring) == 1:
        active = next(iter(keyring))
    if active not in keyring:
        raise KeyProtectionError("ESD_CA_ACTIVE_KEY_ID açar dəstində yoxdur.")
    return keyring, active


def _binding(row) -> bytes:
    return f"esd-key-v1|{row._meta.label_lower}|{row.organization_id}|{row.pk}".encode()


def protect_private_key(row, private_key) -> None:
    """Açarı sətrin ``key_*`` sahələrinə şifrli yazır (``save()`` çağırandadır)."""
    keyring, active = load_keyring()
    plain = private_key.private_bytes(
        serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    _store(row, plain, keyring[active], active)


def _store(row, plain: bytes, key: bytes, key_id: str) -> None:
    nonce = os.urandom(NONCE_BYTES)
    row.key_blob = AESGCM(key).encrypt(nonce, plain, _binding(row))
    row.key_wrap = KeyWrap.SERVER
    row.key_params = {"alg": ALGORITHM, "key_id": key_id, "nonce": base64.b64encode(nonce).decode()}


def _open(row, keyring: dict[str, bytes]) -> bytes:
    if row.key_wrap != KeyWrap.SERVER or not row.key_blob:
        raise KeyProtectionError("Bu sertifikatın serverdə açarı yoxdur.")
    params = row.key_params or {}
    key = keyring.get(str(params.get("key_id") or ""))
    if key is None or params.get("alg") != ALGORITHM:
        raise KeyProtectionError("Şifrlənmiş açar üçün uyğun master açar tapılmadı.")
    try:
        nonce = base64.b64decode(str(params.get("nonce") or ""), validate=True)
        return AESGCM(key).decrypt(nonce, bytes(row.key_blob), _binding(row))
    except (InvalidTag, ValueError):
        raise KeyProtectionError("Şifrlənmiş açar açılmadı (master açar səhvdir və ya məlumat pozulub).") from None


def load_private_key(row):
    """Açıq gizli açar obyekti — çağıran onu saxlamamalıdır."""
    keyring, _active = load_keyring()
    return serialization.load_der_private_key(_open(row, keyring), password=None)


def rewrap(row) -> bool:
    """Açarı aktiv master açarla yenidən şifrləyir. Artıq aktivdədirsə ``False`` (``save()`` çağırandadır)."""
    keyring, active = load_keyring()
    if (row.key_params or {}).get("key_id") == active:
        return False
    _store(row, _open(row, keyring), keyring[active], active)
    return True


def destroy_key(row) -> None:
    """Şifrli açarı sətirdən silir — sertifikat yoxlama üçün qalır, imza ata bilmir."""
    row.key_blob, row.key_wrap, row.key_params = None, KeyWrap.NONE, {}


KEY_FIELDS = ("key_blob", "key_wrap", "key_params")

__all__ = [
    "KEY_FIELDS",
    "destroy_key",
    "load_keyring",
    "load_private_key",
    "parse_keyring",
    "protect_private_key",
    "rewrap",
]
