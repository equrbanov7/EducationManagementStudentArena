"""Yüklənən faylların ClamAV (clamd) ilə yoxlanışı — təhlükəsizlik sərtləşdirməsi 2026-12-19.

Asılılıq yoxdur: clamd-in ``zINSTREAM`` protokolu stdlib ``socket`` ilə danışılır — fayl 64 KiB-lıq
hissələrlə (hər birinin önündə 4 baytlıq big-endian uzunluq) göndərilir, sıfır uzunluqlu hissə axını bitirir.
Cavab: ``stream: OK`` / ``stream: <imza> FOUND`` / ``... ERROR``.

Tənzimləmələr (``getattr(settings, ...)`` ilə oxunur, defoltlar aşağıda):

* ``CLAMAV_ENABLED`` (False) — söndürülübsə yoxlama ümumiyyətlə işləmir;
* ``CLAMAV_HOST`` ("clamav"), ``CLAMAV_PORT`` (3310), ``CLAMAV_TIMEOUT`` (10 s);
* ``CLAMAV_FAIL_CLOSED`` (False) — clamd əlçatmazdırsa: False → fayl buraxılır, True → yükləmə rədd edilir;
* ``CLAMAV_MAX_SCAN_BYTES`` (64 MiB) — daha böyük fayl (məs. kurs videosu) yoxlanmadan keçir, log yazılır.
  clamd tərəfdə ``StreamMaxLength`` bu dəyərdən kiçik olmamalıdır (defolt 25M), əks halda cavab ERROR olur.

İstifadəçiyə imza adı GÖSTƏRİLMİR — o yalnız loga və audit qeydinə düşür.
"""

from __future__ import annotations

import logging
import socket
import struct
from dataclasses import dataclass

from django.conf import settings
from django.core.exceptions import ValidationError
from django.utils.translation import pgettext

from core.security_metrics import record_security_event

logger = logging.getLogger(__name__)

CHUNK_SIZE = 64 * 1024
DEFAULT_HOST = "clamav"
DEFAULT_PORT = 3310
DEFAULT_TIMEOUT = 10.0
DEFAULT_MAX_SCAN_BYTES = 64 * 1024 * 1024
_MAX_REPLY_BYTES = 4096
#: Eyni fayl obyekti bir sorğuda bir neçə dəfə yoxlanır (forma + model validatoru) — təmiz nəticə yadda qalır.
_CLEAN_MARK = "_ems_av_clean"

CLEAN = "clean"
INFECTED = "infected"
ERROR = "error"
SKIPPED = "skipped"


@dataclass(frozen=True)
class ScanResult:
    status: str
    signature: str = ""
    detail: str = ""

    @property
    def is_clean(self) -> bool:
        return self.status == CLEAN

    @property
    def is_infected(self) -> bool:
        return self.status == INFECTED

    @property
    def is_error(self) -> bool:
        return self.status == ERROR


def _setting(name, default):
    value = getattr(settings, name, None)
    return default if value in (None, "") else value


def av_enabled() -> bool:
    return bool(getattr(settings, "CLAMAV_ENABLED", False))


def max_scan_bytes() -> int:
    return int(_setting("CLAMAV_MAX_SCAN_BYTES", DEFAULT_MAX_SCAN_BYTES))


def _parse_reply(raw: bytes) -> ScanResult:
    text = raw.split(b"\0", 1)[0].decode("utf-8", "replace").strip()
    body = text.split(":", 1)[1].strip() if text.startswith("stream:") else text
    if body == "OK":
        return ScanResult(CLEAN)
    if body.endswith(" FOUND"):
        return ScanResult(INFECTED, signature=body[: -len(" FOUND")].strip() or "unknown")
    return ScanResult(ERROR, detail=(text or "empty reply")[:200])


def _iter_chunks(uploaded_file, limit):
    sent = 0
    while True:
        chunk = uploaded_file.read(CHUNK_SIZE)
        if not chunk:
            return
        if isinstance(chunk, str):
            chunk = chunk.encode("utf-8")
        sent += len(chunk)
        if sent > limit:
            raise OverflowError(sent)
        yield chunk


def _recv_reply(sock) -> bytes:
    reply = b""
    while b"\0" not in reply and len(reply) < _MAX_REPLY_BYTES:
        part = sock.recv(1024)
        if not part:
            break
        reply += part
    return reply


def _stream_to_clamd(uploaded_file, limit) -> ScanResult:
    host = str(_setting("CLAMAV_HOST", DEFAULT_HOST))
    port = int(_setting("CLAMAV_PORT", DEFAULT_PORT))
    timeout = float(_setting("CLAMAV_TIMEOUT", DEFAULT_TIMEOUT))
    with socket.create_connection((host, port), timeout=timeout) as sock:
        sock.settimeout(timeout)
        sock.sendall(b"zINSTREAM\0")
        for chunk in _iter_chunks(uploaded_file, limit):
            sock.sendall(struct.pack(">I", len(chunk)) + chunk)
        sock.sendall(struct.pack(">I", 0))
        return _parse_reply(_recv_reply(sock))


def scan_uploaded_file(uploaded_file) -> ScanResult:
    """Faylı clamd-ə göndər; nəticə ``clean`` / ``infected`` / ``error`` / ``skipped``.

    Faylın oxuma mövqeyi həmişə əvvəlki yerinə qaytarılır (87 çağıran sonradan faylı özü oxuyur/saxlayır).
    ``CLAMAV_ENABLED`` burada yoxlanmır — onu :func:`enforce_upload_av` edir.
    """
    limit = max_scan_bytes()
    size = getattr(uploaded_file, "size", None)
    if isinstance(size, int) and size > limit:
        logger.info("upload AV skipped: size %s > CLAMAV_MAX_SCAN_BYTES %s", size, limit)
        return ScanResult(SKIPPED, detail="oversize")
    try:
        position = uploaded_file.tell()
    except Exception:  # noqa: BLE001 — tell() olmayan obyekt: başdan oxunur, başa qaytarılır
        position = 0
    try:
        uploaded_file.seek(0)
        return _stream_to_clamd(uploaded_file, limit)
    except OverflowError:
        logger.info("upload AV skipped: stream exceeded CLAMAV_MAX_SCAN_BYTES %s", limit)
        return ScanResult(SKIPPED, detail="oversize")
    except Exception as exc:  # noqa: BLE001 — timeout/bağlantı/protokol xətası yükləməni 500 ilə sındırmır
        return ScanResult(ERROR, detail=f"{type(exc).__name__}: {exc}"[:200])
    finally:
        try:
            uploaded_file.seek(position)
        except Exception:  # noqa: BLE001
            logger.debug("upload AV: file position not restored", exc_info=True)


def _audit_malware(uploaded_file, result: ScanResult) -> None:
    try:
        from core.audit import log_action
        from core.constants import AuditAction
        from core.request_context import get_request_id

        log_action(
            action=AuditAction.DENY,
            reason="upload_malware_blocked",
            resource_type="upload.malware_blocked",
            resource_repr=str(getattr(uploaded_file, "name", "") or "")[:200],
            new_values={
                "signature": result.signature,
                "size": getattr(uploaded_file, "size", None),
                "request_id": get_request_id(),
            },
        )
    except Exception:  # noqa: BLE001 — audit yazılmasa da yükləmə rədd edilir (log qalır)
        logger.warning("upload AV: audit entry not written", exc_info=True)


def _mark_targets(uploaded_file):
    """«Təmiz» işarəsinin daşıyıcıları: faylın özü + içindəki UploadedFile + xam fayl obyekti.

    Review 2026-12-19 #6: forma ``UploadedFile``-ı, model validatoru isə eyni yükləməni saran ``FieldFile``-ı görür —
    işarə yalnız birinə yazılsaydı fayl iki dəfə skan olunardı. ``__dict__``-dən oxunur ki, ``FieldFile.file`` xassəsi
    storage-dan fayl AÇMASIN.
    """
    inner = getattr(uploaded_file, "__dict__", {}).get("_file")
    base = inner if inner is not None else uploaded_file
    raw = getattr(base, "__dict__", {}).get("file")
    return [obj for obj in (uploaded_file, inner, raw) if obj is not None]


def enforce_upload_av(uploaded_file) -> None:
    """``CLAMAV_ENABLED`` olanda faylı yoxla; virus → ``ValidationError``; clamd xətası → fail-open/closed."""
    if uploaded_file is None or not av_enabled():
        return
    targets = _mark_targets(uploaded_file)
    if any(getattr(obj, _CLEAN_MARK, False) for obj in targets):
        return
    result = scan_uploaded_file(uploaded_file)
    if result.is_clean:
        for obj in targets:
            try:
                setattr(obj, _CLEAN_MARK, True)
            except Exception:  # noqa: BLE001
                pass
        return
    if result.is_infected:
        record_security_event("upload_malware")
        logger.warning(
            "upload AV: malware blocked signature=%s name=%s size=%s",
            result.signature,
            getattr(uploaded_file, "name", ""),
            getattr(uploaded_file, "size", None),
        )
        _audit_malware(uploaded_file, result)
        raise ValidationError(
            pgettext("upload.security.error", "Faylda zərərli proqram aşkarlandı, yükləmə rədd edildi.")
        )
    if result.is_error:
        record_security_event("upload_av_error")
        logger.warning("upload AV: scan failed (%s)", result.detail)
        if bool(getattr(settings, "CLAMAV_FAIL_CLOSED", False)):
            raise ValidationError(
                pgettext("upload.security.error", "Fayl yoxlanıla bilmədi, bir az sonra yenidən cəhd edin.")
            )


__all__ = ["ScanResult", "av_enabled", "enforce_upload_av", "max_scan_bytes", "scan_uploaded_file"]
