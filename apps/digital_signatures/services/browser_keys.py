"""Brauzerdə yaranan açarın serverdəki tərəfi: açıq açarın, şifrli nüsxənin və imzaların yoxlanması.

Server gizli açarı və imza parolunu GÖRMÜR; burada yalnız parametrlərin kifayət qədər güclü olduğu yoxlanır
(zəif iterasiya sayı ilə şifrlənmiş açarı saxlamırıq).
"""

from __future__ import annotations

import base64
import binascii
import datetime as dt
import hashlib
import secrets

from django.utils import timezone
from django.utils.translation import pgettext

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature

from ..models import KeyChallenge
from .errors import PersonalSignatureError

CHALLENGE_LIFETIME = dt.timedelta(minutes=10)
MIN_ITERATIONS = 600_000
MAX_ITERATIONS = 5_000_000
_KDF = "PBKDF2-SHA256"
_CIPHER = "A256GCM"
_MAX_TEXT = 4096


def b64(data: bytes) -> str:
    return base64.b64encode(bytes(data)).decode()


def _invalid_key() -> PersonalSignatureError:
    return PersonalSignatureError("field.key", pgettext("esign.error", "Brauzerin göndərdiyi açar düzgün deyil."))


def unb64(value) -> bytes:
    if not isinstance(value, str) or not value or len(value) > _MAX_TEXT:
        raise _invalid_key()
    try:
        return base64.b64decode(value, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise _invalid_key() from exc


def load_public_key(spki: bytes) -> ec.EllipticCurvePublicKey:
    try:
        key = serialization.load_der_public_key(spki)
    except Exception as exc:  # noqa: BLE001 — kənar giriş; kitabxana müxtəlif xətalar atır
        raise _invalid_key() from exc
    if not isinstance(key, ec.EllipticCurvePublicKey) or not isinstance(key.curve, ec.SECP256R1):
        raise _invalid_key()
    return key


def canonical_spki(key: ec.EllipticCurvePublicKey) -> bytes:
    return key.public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)


def wrapped_key(blob_text, params) -> tuple[bytes, dict]:
    """Şifrli açar + yoxlanmış parametrlər (yalnız gözlənilən sahələr saxlanır)."""
    blob = unb64(blob_text)
    if not 100 <= len(blob) <= 512 or not isinstance(params, dict):
        raise _invalid_key()
    iterations = params.get("iterations")
    salt, iv = unb64(params.get("salt")), unb64(params.get("iv"))
    if (
        params.get("alg") != _CIPHER
        or params.get("kdf") != _KDF
        or not isinstance(iterations, int)
        or isinstance(iterations, bool)
        or not MIN_ITERATIONS <= iterations <= MAX_ITERATIONS
        or not 16 <= len(salt) <= 64
        or len(iv) != 12
    ):
        raise _invalid_key()
    return blob, {"alg": _CIPHER, "kdf": _KDF, "iterations": iterations, "salt": b64(salt), "iv": b64(iv)}


def der_signature(raw: bytes) -> bytes:
    """Web Crypto ``r‖s`` (64 bayt) → CMS-in istədiyi DER."""
    if len(raw) != 64:
        raise _bad_signature()
    r, s = int.from_bytes(raw[:32], "big"), int.from_bytes(raw[32:], "big")
    if not r or not s:
        raise _bad_signature()
    return encode_dss_signature(r, s)


def _bad_signature() -> PersonalSignatureError:
    return PersonalSignatureError(
        "field.signature", pgettext("esign.error", "İmza bu şəxsin açarına uyğun gəlmir. Yenidən cəhd edin.")
    )


def verified_signature(public_key, signature_text, message: bytes) -> bytes:
    """Brauzer imzasını yoxlayır → DER."""
    if not isinstance(signature_text, str) or len(signature_text) > 200:
        raise _bad_signature()
    try:
        der = der_signature(base64.b64decode(signature_text, validate=True))
        public_key.verify(der, message, ec.ECDSA(hashes.SHA256()))
    except (binascii.Error, ValueError, InvalidSignature) as exc:
        raise _bad_signature() from exc
    return der


# ── Açara sahibliyin sübutu ────────────────────────────────────────────────


def issue_challenge(*, user, organization, purpose, certificate=None) -> KeyChallenge:
    now = timezone.now()
    KeyChallenge.objects.filter(organization=organization, user=user, expires_at__lt=now).delete()
    return KeyChallenge.objects.create(
        organization=organization,
        user=user,
        purpose=purpose,
        certificate=certificate,
        nonce=secrets.token_hex(32),
        expires_at=now + CHALLENGE_LIFETIME,
    )


def consume_challenge(*, challenge_id, user, organization, purpose) -> KeyChallenge:
    """Sətir kilidi ilə bir dəfə işlədir. Uğursuz əməliyyat tranzaksiyanı geri qaytarsa sual yenə işləkdir."""
    row = (
        KeyChallenge.objects.select_for_update()
        .filter(pk=challenge_id, organization=organization, user=user, purpose=purpose, used_at__isnull=True)
        .first()
    )
    now = timezone.now()
    if row is None or row.expires_at <= now:
        raise PersonalSignatureError(
            "conflict.challenge", pgettext("esign.error", "Vaxt bitdi. Hesab parolunu və kodu yenidən daxil edin.")
        )
    row.used_at = now
    row.save(update_fields=["used_at"])
    return row


def possession_message(challenge: KeyChallenge, *, spki: bytes, blob: bytes) -> bytes:
    """Brauzerin yeni açarla imzaladığı mətn — sual, açıq açar və şifrli nüsxə bir-birinə bağlanır."""
    return "|".join(
        [
            f"ems-esign-{challenge.purpose}-v1",
            str(challenge.pk),
            challenge.nonce,
            hashlib.sha256(spki).hexdigest(),
            hashlib.sha256(blob).hexdigest(),
        ]
    ).encode()


__all__ = [
    "CHALLENGE_LIFETIME",
    "MAX_ITERATIONS",
    "MIN_ITERATIONS",
    "b64",
    "canonical_spki",
    "consume_challenge",
    "der_signature",
    "issue_challenge",
    "load_public_key",
    "possession_message",
    "unb64",
    "verified_signature",
    "wrapped_key",
]
