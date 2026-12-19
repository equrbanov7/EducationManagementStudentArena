"""RFC 6238 TOTP (Google / Microsoft Authenticator) — yalnız stdlib (sərtləşdirmə 2026-12-19, sahib qərarı).

* HMAC-SHA1, 30 saniyəlik addım, 6 rəqəm (Authenticator tətbiqlərinin defoltu).
* Sirr: 20 bayt ``secrets``-dən, base32 (padding-siz) — QR-da ``otpauth://`` URI ilə verilir.
* :func:`verify` ±1 addım pəncərəsi ilə yoxlayır, uyğun gələn addımı qaytarır; ``last_step``-dən kiçik və ya ona
  bərabər addım RƏDD olunur (eyni kodun ikinci dəfə işlənməsi — replay). Müqayisə sabit vaxtlıdır.
* Bazada sirr Fernet ilə şifrlənmiş saxlanır (:func:`encrypt_secret` / :func:`decrypt_secret`); açar
  ``SECRET_KEY``-dən törədilir (imtahan giriş kodu ``access_code_crypto`` presedenti). ``SECRET_KEY`` fırlansa
  qoşulmalar açılmır — ``reset_totp`` əmri ilə yenidən qoşulur.

Sirr heç vaxt loglanmır.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from base64 import urlsafe_b64encode
from urllib.parse import quote, urlencode

from django.conf import settings

STEP_SECONDS = 30
DIGITS = 6
SECRET_BYTES = 20
WINDOW = 1
DEFAULT_ISSUER = "WCU E-Universitet"


def generate_secret() -> str:
    """20 baytlıq təsadüfi sirr — base32, padding-siz (32 simvol)."""
    return base64.b32encode(secrets.token_bytes(SECRET_BYTES)).decode("ascii").rstrip("=")


def _secret_bytes(secret: str) -> bytes:
    cleaned = "".join(str(secret or "").split()).upper()
    cleaned += "=" * (-len(cleaned) % 8)
    return base64.b32decode(cleaned)


def hotp(key: bytes, counter: int, digits: int = DIGITS, digest=hashlib.sha1) -> str:
    """RFC 4226 HOTP — ``key`` xam bayt."""
    mac = hmac.new(key, struct.pack(">Q", int(counter)), digest).digest()
    offset = mac[-1] & 0x0F
    value = struct.unpack(">I", mac[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(value % (10**digits)).zfill(digits)


def time_step(at: float | None = None) -> int:
    return int((time.time() if at is None else at) // STEP_SECONDS)


def code_at(secret: str, at: float | None = None, digits: int = DIGITS) -> str:
    return hotp(_secret_bytes(secret), time_step(at), digits)


def normalize_code(raw) -> str:
    return "".join(ch for ch in str(raw or "") if ch.isdigit())


def verify(secret: str, code, last_step: int | None = None, *, at: float | None = None, window: int = WINDOW):
    """Kod düzdürsə uyğun gələn addımı (int), əks halda ``None`` qaytarır.

    ``last_step`` — bu cihazda sonuncu qəbul olunmuş addım; ona bərabər və ya kiçik addım replay sayılır.
    """
    candidate = normalize_code(code)
    if len(candidate) != DIGITS or not secret:
        return None
    try:
        key = _secret_bytes(secret)
    except (ValueError, TypeError):
        return None
    current = time_step(at)
    matched = None
    for step in range(current - window, current + window + 1):
        # Bütün pəncərə həmişə hesablanır — vaxt fərqi hansı addımın uyğun gəldiyini sızdırmasın.
        if hmac.compare_digest(hotp(key, step), candidate) and matched is None:
            matched = step
    if matched is None:
        return None
    if last_step is not None and matched <= int(last_step):
        return None
    return matched


def provisioning_uri(secret: str, account: str, issuer: str = DEFAULT_ISSUER) -> str:
    """``otpauth://totp/<issuer>:<account>?secret=…&issuer=…`` — Authenticator QR-ı."""
    label = quote(f"{issuer}:{account}", safe="")
    query = urlencode(
        {"secret": secret, "issuer": issuer, "algorithm": "SHA1", "digits": DIGITS, "period": STEP_SECONDS},
        quote_via=quote,
    )
    return f"otpauth://totp/{label}?{query}"


def grouped(secret: str, size: int = 4) -> str:
    """Əl ilə daxil etmək üçün: ``ABCD EFGH …``."""
    cleaned = str(secret or "")
    return " ".join(cleaned[i : i + size] for i in range(0, len(cleaned), size))


def _fernet():
    from cryptography.fernet import Fernet

    key = urlsafe_b64encode(hashlib.sha256(f"accounts-totp:{settings.SECRET_KEY}".encode()).digest())
    return Fernet(key)


def encrypt_secret(plain: str) -> str:
    if not plain:
        return ""
    return _fernet().encrypt(plain.encode()).decode()


def decrypt_secret(stored: str) -> str:
    """Şifrlənmiş sirri aç; açılmırsa (açar dəyişib / zədə) boş sətir — fail-closed (heç bir kod uyğun gəlmir)."""
    if not stored:
        return ""
    from cryptography.fernet import InvalidToken

    try:
        return _fernet().decrypt(stored.encode()).decode()
    except (InvalidToken, ValueError):
        return ""


def qr_svg_data_uri(uri: str) -> str:
    """``otpauth://`` URI → ``data:image/svg+xml;base64,…`` (CSP ``img-src data:`` icazəlidir)."""
    import io

    import qrcode
    import qrcode.image.svg

    image = qrcode.make(uri, image_factory=qrcode.image.svg.SvgPathImage, box_size=10, border=2)
    buffer = io.BytesIO()
    image.save(buffer)
    return "data:image/svg+xml;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


__all__ = [
    "DEFAULT_ISSUER",
    "DIGITS",
    "STEP_SECONDS",
    "code_at",
    "decrypt_secret",
    "encrypt_secret",
    "generate_secret",
    "grouped",
    "hotp",
    "normalize_code",
    "provisioning_uri",
    "qr_svg_data_uri",
    "time_step",
    "verify",
]
