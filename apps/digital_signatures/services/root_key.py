"""Kök açarın oflayn faylı — parolla şifrlənmiş standart PKCS#8 (PBES2: PBKDF2-HMAC-SHA256 + AES-256-CBC).

``cryptography``-nin hazır ixracı PBKDF2-ni cəmi 2048 iterasiya ilə qurur — oğurlanmış USB-də parolu sınamaq
ucuz olardı. Ona görə eyni STANDART konteyner burada 600 000 iterasiya ilə yığılır; fayl ``openssl pkey`` və
``cryptography`` ilə adi qaydada açılır.
"""

from __future__ import annotations

import os
from pathlib import Path

from asn1crypto import algos, keys, pem
from cryptography.hazmat.primitives import hashes, padding, serialization
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from .errors import AuthorityError

ITERATIONS = 600_000
MIN_PASSPHRASE = 12


def encrypt_root_key(private_key, passphrase: str) -> bytes:
    if len(passphrase or "") < MIN_PASSPHRASE:
        raise AuthorityError(f"Kök açarın parolu ən azı {MIN_PASSPHRASE} simvol olmalıdır.")
    plain = private_key.private_bytes(
        serialization.Encoding.DER, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    salt, iv = os.urandom(16), os.urandom(16)
    key = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=ITERATIONS).derive(passphrase.encode())
    padder = padding.PKCS7(128).padder()
    encryptor = Cipher(algorithms.AES(key), modes.CBC(iv)).encryptor()
    encrypted = encryptor.update(padder.update(plain) + padder.finalize()) + encryptor.finalize()
    container = keys.EncryptedPrivateKeyInfo(
        {
            "encryption_algorithm": algos.EncryptionAlgorithm(
                {
                    "algorithm": "pbes2",
                    "parameters": {
                        "key_derivation_func": {
                            "algorithm": "pbkdf2",
                            "parameters": {
                                "salt": algos.Pbkdf2Salt(name="specified", value=salt),
                                "iteration_count": ITERATIONS,
                                "prf": {"algorithm": "sha256"},
                            },
                        },
                        "encryption_scheme": {"algorithm": "aes256_cbc", "parameters": iv},
                    },
                }
            ),
            "encrypted_data": encrypted,
        }
    )
    return pem.armor("ENCRYPTED PRIVATE KEY", container.dump())


def write_new_file(path: str | Path, content: bytes) -> None:
    """Yalnız sahibin oxuya bildiyi YENİ fayl (mövcud faylın üstünə yazılmır)."""
    try:
        descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except OSError as exc:
        raise AuthorityError(f"Kök açar faylı yaradılmadı: {exc.strerror}.") from None
    with os.fdopen(descriptor, "wb") as handle:
        handle.write(content)
        handle.flush()
        os.fsync(handle.fileno())


def read_root_key(path: str | Path, passphrase: str):
    try:
        data = Path(path).read_bytes()
    except OSError as exc:
        raise AuthorityError(f"Kök açar faylı oxunmadı: {exc.strerror}.") from None
    try:
        return serialization.load_pem_private_key(data, password=(passphrase or "").encode())
    except (ValueError, TypeError):
        raise AuthorityError("Kök açar açılmadı — parol səhvdir və ya fayl pozulub.") from None


__all__ = ["MIN_PASSPHRASE", "encrypt_root_key", "read_root_key", "write_new_file"]
