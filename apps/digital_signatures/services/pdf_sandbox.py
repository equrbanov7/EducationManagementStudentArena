"""Yad PDF-i ayrıca, limitli prosesdə emal edir (``pdf_worker``).

Kitabxana kiçik, amma bilərəkdən pozulmuş faylda dəqiqələrlə dönə bilir (1 KB-lıq fayl milyonlarla xəyali sətir elan
edir) və proses daxilində onu dayandırmaq mümkün deyil. Ona görə:

* hər fayl üçün təzə proses: mühit dəyişənləri, baza və açarlar ona VERİLMİR;
* ``WORK_SECONDS`` divar saatı keçsə proses öldürülür; CPU, yaddaş, fayl və proses limitlərini özünə qoyur;
* eyni anda işləyən proseslərin sayı məhduddur (konteyner üzrə, fayl kilidi ilə). Publik səhifənin yerləri işçilərinkindən
  ayrıdır: kənardan gələn fayllar işçilərin imzasını dayandıra bilməz.

Üç nəticə var: cavab; ``SandboxRejected`` — fayl oxunmur və ya limiti aşdı; ``SandboxBusy`` — faylla bağlı deyil, bir az
sonra yenidən yoxlamaq lazımdır.
"""

from __future__ import annotations

import enum
import fcntl
import json
import logging
import os
import selectors
import stat
import subprocess  # nosec B404 — sabit əmr, istifadəçi girişi arqumentlərə düşmür
import sys
import tempfile
import time
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from ..pdf_worker import run as worker

logger = logging.getLogger("digital_signatures")

#: Fayla ayrılan divar saatı (proses hazır olandan sonra).
WORK_SECONDS = 3.0
#: Prosesin başlaması (kitabxanaların yüklənməsi) — faylla əlaqəsi yoxdur.
STARTUP_SECONDS = 10.0
CPU_SECONDS = 3
_CHUNK = 256 * 1024
_SCRIPT = str(Path(worker.__file__).resolve())


class SandboxError(Exception):
    pass


class SandboxRejected(SandboxError):  # noqa: N818
    """Fayl oxunmadı, limiti aşdı və ya prosesi dayandırdı."""


class SandboxBusy(SandboxError):  # noqa: N818
    """Bütün yerlər tutulub və ya proses başlamadı."""


@dataclass(frozen=True)
class PoolLimits:
    slots: int
    memory_mb: int
    #: Yer boşalana qədər gözləmə.
    wait_seconds: float


class Pool(enum.Enum):
    #: Girişsiz istifadəçi (sənəd yoxlama səhifəsi; fayl onsuz da 2 MB-dan kiçikdir).
    PUBLIC = PoolLimits(slots=2, memory_mb=192, wait_seconds=0.5)
    STAFF = PoolLimits(slots=2, memory_mb=320, wait_seconds=3.0)


def _lock_folder() -> Path:
    folder = Path(tempfile.gettempdir()) / f"ems-pdf-{os.getuid()}"
    folder.mkdir(mode=0o700, exist_ok=True)
    info = folder.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid():
        raise SandboxBusy("kilid qovluğu başqasınındır")
    return folder


def _try_slot(folder: Path, pool: Pool) -> int | None:
    for number in range(pool.value.slots):
        descriptor = os.open(
            folder / f"{pool.name.lower()}-{number}.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW | os.O_CLOEXEC, 0o600
        )
        try:
            fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            os.close(descriptor)
            continue
        return descriptor
    return None


@contextmanager
def _slot(pool: Pool):
    """Kilid prosesin ölümü ilə özü açılır — ilişib qalmış yer olmur."""
    give_up = time.monotonic() + pool.value.wait_seconds
    try:
        folder = _lock_folder()
        descriptor = _try_slot(folder, pool)
        while descriptor is None and time.monotonic() < give_up:
            time.sleep(0.05)
            descriptor = _try_slot(folder, pool)
    except OSError as exc:
        logger.error("digital_signatures: PDF prosesinin kilidi alınmadı (%s)", type(exc).__name__)
        raise SandboxBusy("kilid") from exc
    if descriptor is None:
        logger.warning("digital_signatures: PDF yoxlamasının bütün yerləri tutulub (%s)", pool.name.lower())
        raise SandboxBusy("yer yoxdur")
    try:
        yield
    finally:
        os.close(descriptor)


def _start(pool: Pool) -> subprocess.Popen:
    command = [sys.executable, "-I", _SCRIPT, str(pool.value.memory_mb), str(CPU_SECONDS)]
    return subprocess.Popen(  # nosec B603  # noqa: S603
        command,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        env={"LC_ALL": "C.UTF-8"},
        cwd="/",
        close_fds=True,
        start_new_session=True,
    )


def _wait_until_ready(process: subprocess.Popen):
    with selectors.DefaultSelector() as selector:
        selector.register(process.stdout, selectors.EVENT_READ)
        if selector.select(STARTUP_SECONDS) and os.read(process.stdout.fileno(), 1) == worker.READY:
            return
    logger.error("digital_signatures: PDF prosesi başlamadı (kod %s)", process.poll())
    raise SandboxBusy("proses başlamadı")


def _exchange(process: subprocess.Popen, payload: bytes, max_output: int) -> bytes:
    """Yazma və oxuma birlikdə: böyük fayl kanalı doldurub tərəfləri bir-birini gözlətməsin."""
    deadline = time.monotonic() + WORK_SECONDS
    source, target = process.stdin, process.stdout
    os.set_blocking(source.fileno(), False)
    os.set_blocking(target.fileno(), False)
    pending, output = memoryview(payload), bytearray()
    with selectors.DefaultSelector() as selector:
        selector.register(source, selectors.EVENT_WRITE)
        selector.register(target, selectors.EVENT_READ)
        while True:
            left = deadline - time.monotonic()
            if left <= 0:
                raise SandboxRejected("vaxt bitdi")
            for key, _events in selector.select(left):
                if key.fileobj is source:
                    try:
                        pending = pending[os.write(source.fileno(), pending[:_CHUNK]) :]
                    except BlockingIOError:
                        continue
                    except BrokenPipeError:
                        pending = pending[:0]
                    if not pending:
                        selector.unregister(source)
                        _close(source)
                    continue
                chunk = os.read(target.fileno(), _CHUNK)
                if not chunk:
                    return bytes(output)
                output += chunk
                if len(output) > max_output:
                    raise SandboxRejected("cavab çox böyükdür")


def _close(stream):
    try:
        stream.close()
    except OSError:
        pass


def _stop(process: subprocess.Popen):
    process.kill()
    process.wait()
    _close(process.stdin)
    _close(process.stdout)


def run(job: dict, data: bytes, *, pool: Pool = Pool.STAFF) -> tuple[dict, bytes]:
    """``pdf_worker`` əməliyyatı → ``(faktlar, baytlar)``."""
    payload = json.dumps(job).encode() + b"\n" + data
    with _slot(pool):
        try:
            process = _start(pool)
        except OSError as exc:
            logger.error("digital_signatures: PDF prosesi yaradılmadı (%s)", type(exc).__name__)
            raise SandboxBusy("proses yaradılmadı") from exc
        try:
            _wait_until_ready(process)
            answer = _exchange(process, payload, max_output=2 * len(data) + 4 * 1024 * 1024)
        finally:
            _stop(process)
    head, separator, body = answer.partition(b"\n")
    if not separator:
        raise SandboxRejected("proses dayandırıldı")
    try:
        facts = json.loads(head)
    except ValueError as exc:
        raise SandboxRejected("cavab oxunmadı") from exc
    if "error" in facts:
        raise SandboxRejected(str(facts["error"])[:80])
    return facts, body


__all__ = ["Pool", "SandboxBusy", "SandboxError", "SandboxRejected", "run"]
