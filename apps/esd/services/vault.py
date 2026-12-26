"""Fayl anbarı — diskdə yalnız AES-256-GCM ilə şifrlənmiş blob (zərf şifrələməsi).

Blob: ``magic(4) | format(1) | açar-id uzunluğu(1) | açar-id | nonce(12) | bükülmüş açar(48) | nonce(12) | mətn+tag``.
Hər fayl öz təsadüfi açarı ilə şifrlənir, həmin açar əsas açarla bükülür. Hər iki qat faylın saxlama yoluna bağlıdır
(AAD): blob başqa sənədin yerinə köçürülsə açılmır. Oxuyanda açıq mətnin SHA-256-sı bazadakı qiymətlə tutuşdurulur.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import logging
import os
import secrets
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass

from django.conf import settings
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.db import transaction

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

logger = logging.getLogger(__name__)

MAGIC = b"ESDV"
FORMAT_VERSION = 1
STORAGE_PREFIX = "esd/"
_NONCE = 12
_KEY = 32
_WRAPPED = _KEY + 16
_DEV_KEY_ID = "dev"


class VaultError(Exception):
    """Fayl yazıla və ya açıla bilmir. Mətn texnikidir — istifadəçiyə göstərilmir."""


@dataclass(frozen=True)
class StoredFile:
    storage_name: str
    sha256: str
    size: int


def configured_keys() -> tuple[dict[str, bytes], str]:
    """``(açarlar, aktiv id)``; səhv konfiqurasiya — :class:`VaultError` (açarın özü mətndə yoxdur)."""
    keys: dict[str, bytes] = {}
    for key_id, encoded in (getattr(settings, "ESD_FILE_KEYS", None) or {}).items():
        try:
            raw = base64.b64decode(encoded, validate=True)
        except ValueError as exc:
            raise VaultError(f"master key '{key_id}' is not valid base64") from exc
        if not key_id or len(key_id.encode()) > 255 or len(raw) != _KEY:
            raise VaultError(f"master key '{key_id}' must be 32 bytes with a non-empty id")
        keys[key_id] = raw
    active = getattr(settings, "ESD_FILE_ACTIVE_KEY_ID", "") or ""
    if keys:
        if active not in keys:
            raise VaultError("ESD_FILE_ACTIVE_KEY_ID does not name a configured key")
        return keys, active
    if getattr(settings, "MANAGEMENT_COMMAND_ENVIRONMENT", "production") == "production":
        raise VaultError("ESD_FILE_KEYS is not configured")
    derived = hashlib.sha256(b"esd-file-vault-dev:" + settings.SECRET_KEY.encode()).digest()
    return {_DEV_KEY_ID: derived}, _DEV_KEY_ID


def _aad(purpose: bytes, storage_name: str, key_id: str = "") -> bytes:
    return b"\x00".join([MAGIC, bytes([FORMAT_VERSION]), purpose, key_id.encode(), storage_name.encode()])


def encrypt(plaintext: bytes, storage_name: str) -> bytes:
    keys, key_id = configured_keys()
    data_key = AESGCM.generate_key(bit_length=256)
    wrap_nonce, data_nonce = os.urandom(_NONCE), os.urandom(_NONCE)
    wrapped = AESGCM(keys[key_id]).encrypt(wrap_nonce, data_key, _aad(b"key", storage_name, key_id))
    body = AESGCM(data_key).encrypt(data_nonce, plaintext, _aad(b"data", storage_name))
    encoded_id = key_id.encode()
    header = MAGIC + bytes([FORMAT_VERSION, len(encoded_id)]) + encoded_id
    return header + wrap_nonce + wrapped + data_nonce + body


def decrypt(blob: bytes, storage_name: str) -> bytes:
    if len(blob) < 6 or blob[:4] != MAGIC:
        raise VaultError("not a vault blob")
    if blob[4] != FORMAT_VERSION:
        raise VaultError("unknown vault format")
    offset = 6 + blob[5]
    if len(blob) < offset + _NONCE + _WRAPPED + _NONCE + 16:
        raise VaultError("vault blob is truncated")
    try:
        key_id = blob[6:offset].decode()
    except UnicodeDecodeError as exc:
        raise VaultError("vault header is damaged") from exc
    keys, _active = configured_keys()
    if key_id not in keys:
        raise VaultError(f"master key '{key_id}' is not configured")
    wrap_nonce = blob[offset : offset + _NONCE]
    offset += _NONCE
    wrapped = blob[offset : offset + _WRAPPED]
    offset += _WRAPPED
    data_nonce = blob[offset : offset + _NONCE]
    offset += _NONCE
    try:
        data_key = AESGCM(keys[key_id]).decrypt(wrap_nonce, wrapped, _aad(b"key", storage_name, key_id))
        return AESGCM(data_key).decrypt(data_nonce, blob[offset:], _aad(b"data", storage_name))
    except InvalidTag as exc:
        raise VaultError("vault blob failed authentication") from exc


def store(plaintext: bytes, *, organization_id, document_id) -> StoredFile:
    """Açıq mətni şifrləyib saxlayır. Təhlükəsizlik yoxlamaları (``services.files``) BUNDAN ƏVVƏL keçməlidir."""
    storage_name = f"{STORAGE_PREFIX}{organization_id}/{document_id}/{secrets.token_hex(24)}.bin"
    blob = encrypt(plaintext, storage_name)
    saved = default_storage.save(storage_name, ContentFile(blob))
    bucket = _written.get()
    if bucket is not None:
        bucket.append(saved)
    if saved != storage_name:  # ad AAD-dədir — dəyişibsə fayl açılmazdı
        default_storage.delete(saved)
        raise VaultError("storage changed the file name")
    return StoredFile(storage_name, hashlib.sha256(plaintext).hexdigest(), len(plaintext))


def load(storage_name: str, *, sha256: str) -> bytes:
    """Deşifrə olunmuş və SHA-256-sı təsdiqlənmiş məzmun; uyğunsuzluqda :class:`VaultError`."""
    if not storage_name.startswith(STORAGE_PREFIX):
        raise VaultError("path is outside the vault")
    try:
        with default_storage.open(storage_name, "rb") as handle:
            blob = handle.read()
    except OSError as exc:
        raise VaultError("vault file is missing or unreadable") from exc
    plaintext = decrypt(blob, storage_name)
    if not hmac.compare_digest(hashlib.sha256(plaintext).hexdigest(), sha256):
        raise VaultError("stored SHA-256 does not match")
    return plaintext


_written: ContextVar = ContextVar("esd_written_files", default=None)


@contextmanager
def discard_on_error():
    """Blok istisna ilə bitsə, içində yazılmış blob-lar silinir (DB sətirləri onsuz da geri qayıdır)."""
    bucket: list = []
    token = _written.set(bucket)
    try:
        yield
    except BaseException:
        for name in bucket:
            _delete(name)
        raise
    finally:
        _written.reset(token)


def _delete(name: str) -> None:
    try:
        default_storage.delete(name)
    except Exception:  # noqa: BLE001 — təmizlik əsas əməli pozmur
        logger.warning("esd: could not delete vault file %s", name, exc_info=True)


def delete_after_commit(storage_name: str) -> None:
    """Çıxarılmış qoşmanın blob-u yalnız commit-dən sonra silinir (istinadsızlığı çağıran yoxlayır)."""
    transaction.on_commit(lambda: _delete(storage_name))


__all__ = [
    "STORAGE_PREFIX",
    "StoredFile",
    "VaultError",
    "configured_keys",
    "decrypt",
    "delete_after_commit",
    "discard_on_error",
    "encrypt",
    "load",
    "store",
]
