"""Prosesin giriş nöqtəsi: ``python -I run.py <yaddaş, MB> <CPU, saniyə>`` (çağıran — ``services.pdf_sandbox``).

Ardıcıllıq vacibdir: kitabxanalar yüklənir → limitlər qoyulur → «hazıram» baytı → yalnız bundan sonra yad fayl oxunur.

* giriş: bir sətir JSON (``op`` və parametrlər), ardınca faylın baytları;
* çıxış: ``+``, sonra bir sətir JSON, ardınca (varsa) nəticənin baytları.
"""

from __future__ import annotations

import base64
import datetime as dt
import json
import math
import os
import resource
import sys
from pathlib import Path

READY = b"+"
_MIB = 1024 * 1024


def _address_space() -> int:
    """Hazırda tutulan ünvan sahəsi (Linux); başqa sistemdə 0."""
    try:
        pages = int(Path("/proc/self/statm").read_text().split()[0])
    except (OSError, ValueError, IndexError):
        return 0
    return pages * resource.getpagesize()


def _lower(kind, soft: int, hard: int | None = None):
    try:
        resource.setrlimit(kind, (soft, soft if hard is None else hard))
    except (OSError, ValueError):
        # macOS yaddaş limitini qəbul etmir (yalnız inkişaf mühiti). Linux-da bu, səssiz keçilə bilməz.
        if sys.platform.startswith("linux"):
            raise


def _restrict(memory_mb: int, cpu_seconds: int):
    if sys.platform.startswith("linux"):
        # Konteynerdə yaddaş çatmasa birinci bu proses dayandırılsın, saytın özü yox.
        try:
            Path("/proc/self/oom_score_adj").write_text("1000")
        except OSError:
            pass
    usage = resource.getrusage(resource.RUSAGE_SELF)
    spent = math.ceil(usage.ru_utime + usage.ru_stime)
    _lower(resource.RLIMIT_CPU, spent + cpu_seconds, spent + cpu_seconds + 1)
    _lower(resource.RLIMIT_AS, _address_space() + memory_mb * _MIB)
    _lower(resource.RLIMIT_CORE, 0)
    _lower(resource.RLIMIT_FSIZE, 0)
    _lower(resource.RLIMIT_NPROC, 0)
    _lower(resource.RLIMIT_NOFILE, 32)


def _handle(job: dict, data: bytes, facts, signing) -> tuple[dict, bytes]:
    if job["op"] == "facts":
        return {"signatures": facts.read(data)}, b""
    values = {
        "certificate": base64.b64decode(job["certificate"]),
        "chain": [base64.b64decode(der) for der in job["chain"]],
        "reason": job["reason"],
        "signing_time": dt.datetime.fromisoformat(job["signing_time"]),
    }
    if job["op"] == "to_be_signed":
        return {}, signing.to_be_signed(data, **values)
    if job["op"] == "embed":
        values["to_sign"] = base64.b64decode(job["to_sign"])
        values["signature"] = base64.b64decode(job["signature"])
        return {}, signing.embed_signature(data, **values)
    raise ValueError("op")


def main():
    memory_mb, cpu_seconds = int(sys.argv[1]), int(sys.argv[2])
    # Kitabxananın təsadüfi çapı cavaba qarışmasın.
    channel = os.fdopen(os.dup(1), "wb")
    silence = os.open(os.devnull, os.O_WRONLY)
    os.dup2(silence, 1)
    # Layihənin kökü SONA əlavə olunur: quraşdırılmış paketləri kölgələyə bilməz.
    sys.path.append(str(Path(__file__).resolve().parents[3]))
    from apps.digital_signatures.pdf_worker import facts, signing

    _restrict(memory_mb, cpu_seconds)
    channel.write(READY)
    channel.flush()
    job = json.loads(sys.stdin.buffer.readline())
    try:
        answer, body = _handle(job, sys.stdin.buffer.read(), facts, signing)
    except Exception as exc:  # noqa: BLE001 — düşmən girişi: yalnız xətanın NÖVÜ qaytarılır
        answer, body = {"error": type(exc).__name__}, b""
    channel.write(json.dumps(answer).encode() + b"\n" + body)
    channel.flush()


if __name__ == "__main__":
    main()
