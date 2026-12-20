"""coding_runtime paketi — Piston sorğusunun limitləri və cavabının oxunması (QA 2026-12-20).

Piston dayandırılmış proqramı ``code: null`` + ``signal`` + ``status`` (TO — vaxt, OL/EL — çıxış həddi, SG — siqnal,
RE — sıfırdan fərqli çıxış, XX — sandbox-un öz xətası) ilə qaytarır. Əvvəl ``code: null`` uğur sayılırdı: cavabı çap
edib sonsuz dövrə girən proqram tam bal alırdı, sonsuz dövr isə tələbəyə «çıxış vermədən tamamlandı» kimi görünürdü.
"""

from __future__ import annotations

from django.conf import settings

from apps.exams.models import CodingSubmission

from ._shared import ExecutionResult, truncate_capture

COMPILE_TIMEOUT_MS = 10_000
#: Kompilyatorun yaddaş həddi. Həddsiz g++ bir «template bomba» ilə 2,4 GB tuturdu (konteynerin cəmi 4 GB).
COMPILE_MEMORY_LIMIT_BYTES = 768 * 1024 * 1024
#: Sualın limitinə əlavə: interpretatorun / JVM-in başlanması və yüklü serverdə növbə.
RUN_GRACE_MS = 5_000
#: HTTP gözləməsinə əlavə: sandbox-un hazırlanması və cavabın ötürülməsi.
REQUEST_GRACE_SECONDS = 10

_STOPPED = {
    "TO": (CodingSubmission.STATUS_TIMEOUT, "Execution timed out."),
    "OL": (CodingSubmission.STATUS_RUNTIME_ERROR, "Output limit exceeded."),
    "EL": (CodingSubmission.STATUS_RUNTIME_ERROR, "Output limit exceeded."),
}


def run_timeout_ms(time_limit_seconds) -> int:
    """İcra limiti. Piston öz həddindən (``PISTON_RUN_TIMEOUT``) böyük dəyəri 400 ilə rədd edir — hədd aşılmır."""
    ceiling = int(getattr(settings, "CODING_PISTON_MAX_RUN_TIMEOUT_MS", 15_000) or 15_000)
    return min(max(int(time_limit_seconds or 2), 1) * 1000 + RUN_GRACE_MS, ceiling)


def run_cpu_time_ms(time_limit_seconds) -> int:
    """CPU vaxtı həddi. Piston-un öz həddi (``PISTON_RUN_CPU_TIME``, defolt 3 s) aşılsa sorğu 400 alır — 3 saniyədən
    çox hesablama istəyən suallar üçün həm konteynerdə, həm ``CODING_PISTON_MAX_RUN_CPU_MS``-də qaldırılmalıdır."""
    ceiling = int(getattr(settings, "CODING_PISTON_MAX_RUN_CPU_MS", 3_000) or 3_000)
    return min(max(int(time_limit_seconds or 2) * 1000 + 1_000, 3_000), ceiling)


def request_timeout_seconds(run_timeout: int) -> float:
    return (COMPILE_TIMEOUT_MS + run_timeout) / 1000 + REQUEST_GRACE_SECONDS


def _failed(stage) -> bool:
    return bool(stage) and (stage.get("code") != 0 or bool(stage.get("signal")))


def _stderr(stage) -> str:
    text = truncate_capture(stage.get("stderr"))
    for suffix in (".java", ".cpp"):  # Piston faylın adına uzantını ikinci dəfə əlavə edir (Main.java.java)
        text = text.replace(suffix * 2, suffix)
    lines = text.splitlines()
    return "\n".join(line for line in lines if not line.startswith("Sandbox keeper received fatal signal"))


def interpret_response(data, *, elapsed_ms) -> ExecutionResult:
    run = data.get("run") or {}
    compile_stage = data.get("compile") or {}

    if "XX" in (compile_stage.get("status"), run.get("status")) or not (run or compile_stage):
        # Sandbox işləmədi — tələbənin səhvi deyil, bal yazılmır.
        return ExecutionResult(
            status=CodingSubmission.STATUS_SANDBOX_UNAVAILABLE,
            error="Hosted code runner is currently unavailable. Please try again in a moment.",
            execution_time_ms=elapsed_ms,
        )

    if _failed(compile_stage):
        stopped = _STOPPED.get(compile_stage.get("status"))
        return ExecutionResult(
            status=CodingSubmission.STATUS_COMPILE_ERROR,
            output=truncate_capture(compile_stage.get("stdout")),
            error=_stderr(compile_stage) or (stopped[1] if stopped else "Compilation failed."),
            execution_time_ms=elapsed_ms,
        )

    stdout = truncate_capture(run.get("stdout"))
    stderr = _stderr(run)
    if not _failed(run):
        return ExecutionResult(
            status=CodingSubmission.STATUS_SUCCESS, output=stdout, error=stderr, execution_time_ms=elapsed_ms
        )

    code, signal = run.get("code"), run.get("signal")
    if run.get("status") in _STOPPED:
        status, reason = _STOPPED[run["status"]]
    elif code == 137 or signal == "SIGKILL":  # vaxt və çıxış yuxarıdadır — qalan SIGKILL cgroup yaddaş həddidir
        status, reason = CodingSubmission.STATUS_RUNTIME_ERROR, "Memory limit exceeded."
        stderr = "\n".join(line for line in stderr.splitlines() if " Killed " not in line)
    else:
        status = CodingSubmission.STATUS_RUNTIME_ERROR
        reason = "" if stderr.strip() else f"Process exited with code {signal or code}."
    return ExecutionResult(
        status=status,
        output=stdout,
        error="\n".join(part for part in (reason, stderr.strip()) if part),
        execution_time_ms=elapsed_ms,
    )
