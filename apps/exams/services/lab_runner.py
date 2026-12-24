"""Laboratoriya otağının kod redaktoru üçün icra (sahib 2026-12-25) — imtahanla EYNİ sandbox, amma ayrıca aşağı limit.

İstifadəçi kodu web prosesində İCRA OLUNMUR: :func:`execute_code` onu Piston / Docker sandbox-una verir.
İcra serveri canlı imtahana da xidmət etdiyi üçün laboratoriya həmişə ikinci növbədədir:

* **söndürmə açarı** — «Sistem tənzimləmələri» → ``labs.code_runner_enabled``;
* **imtahan önceliyi** — kod imtahanı gedirsə (tələbənin istənilən imtahan sorğusu :func:`mark_exam_activity`
  yazır) laboratoriya icraları ``EXAM_PAUSE_SECONDS`` fasilədədir; açıq imtahan cəhdi olan istifadəçi heç işlətmir;
* **ayrıca tavan** — bütün replikalar üzrə eyni anda ``LAB_CODE_MAX_CONCURRENT`` icra (ümumi qapının dörddə birindən
  çox deyil); yer yoxdursa GÖZLƏMİR, 429 qaytarır — app thread-i tutulmur;
* **istifadəçi üzrə** — eyni anda 1 icra, dəqiqədə / gündə hədd. İmtahanın öz sayğacları (``coding_throttle``)
  işlənmir: laboratoriyada çox işlədən tələbənin imtahan limiti azalmır.

Publik emkc.org nümunəsinə laboratoriyadan kod GÖNDƏRİLMİR (tələbə kodu kənar xidmətə getməsin).
"""

from __future__ import annotations

import logging
import time
import uuid
from contextlib import contextmanager
from urllib.parse import urlsplit

from django.conf import settings
from django.core.cache import cache
from django.utils.translation import pgettext

from apps.exams.models import CodingSubmission
from apps.exams.services import coding_runner_gate as runner_gate
from apps.exams.services.open_attempts import user_has_open_exam_attempt

logger = logging.getLogger(__name__)

_CTX = "labs.science_room"

#: Dil → əsas faylın adı.
LANGUAGES = {"python": "main.py", "javascript": "main.js", "cpp": "main.cpp", "java": "Main.java"}
MAX_CODE_BYTES = 20_000
MAX_STDIN_BYTES = 8_000
MAX_OUTPUT_CHARS = 12_000
TIME_LIMIT_SECONDS = 2
MEMORY_LIMIT_MB = 128

EXAM_ACTIVITY_KEY = "coding:exam:activity"
EXAM_PAUSE_SECONDS = 600
_SLOT_PREFIX = "lab:code:slot:"
_USER_LOCK_PREFIX = "lab:code:user:"
_MINUTE_PREFIX = "lab:code:rpm:"
_DAY_PREFIX = "lab:code:day:"
#: Bir yoxlama ən çox bir neçə ardıcıl icradır; proses çökərsə yer bu müddətdən sonra özü boşalır.
SLOT_TTL_SECONDS = 90

_PUBLIC_RUNNER_HOSTS = {"emkc.org", "www.emkc.org"}


class LabRunRefused(Exception):
    """İcra başlamadı: ``code`` — səbəb, ``message`` — istifadəçiyə mətn, ``retry_after`` — saniyə."""

    def __init__(self, code: str, message: str, retry_after: int = 0):
        super().__init__(code, message, retry_after)
        self.code = code
        self.message = message
        self.retry_after = retry_after


def _int_setting(name: str, default: int) -> int:
    try:
        return max(int(getattr(settings, name, default)), 1)
    except (TypeError, ValueError):
        return default


def runs_per_minute() -> int:
    return _int_setting("LAB_CODE_RUNS_PER_MINUTE", 10)


def runs_per_day() -> int:
    return _int_setting("LAB_CODE_RUNS_PER_DAY", 300)


def max_concurrent() -> int:
    """Eyni anda laboratoriya icralarının sayı — ümumi qapı açıqdırsa onun dörddə birini aşmır."""
    own = _int_setting("LAB_CODE_MAX_CONCURRENT", 2)
    shared = runner_gate.capacity()
    return min(own, max(shared // 4, 1)) if shared > 0 else own


def mark_exam_activity() -> None:
    """Kod imtahanının hər sorğusunda çağırılır. Keş xətası imtahana TƏSİR ETMƏMƏLİDİR."""
    try:
        cache.set(EXAM_ACTIVITY_KEY, 1, timeout=EXAM_PAUSE_SECONDS)
    except Exception:  # noqa: BLE001 — imtahan yolu heç vaxt bu işarəyə görə dayanmır
        logger.warning("lab_runner: exam activity mark failed", exc_info=True)


def exam_in_progress() -> bool:
    return bool(cache.get(EXAM_ACTIVITY_KEY))


def lab_code_enabled() -> bool:
    from core import runtime_settings
    from core.runtime_settings_labs import KEY_CODE_RUNNER_ENABLED

    return runtime_settings.get_bool(KEY_CODE_RUNNER_ENABLED)


def _runner_configured() -> bool:
    backend = str(getattr(settings, "CODING_EXECUTION_BACKEND", "") or "").lower()
    if backend in {"disabled", "none"}:
        return False
    if backend == "docker":
        return True
    host = (urlsplit(str(getattr(settings, "CODING_PISTON_URL", "") or "")).hostname or "").lower()
    if host and host not in _PUBLIC_RUNNER_HOSTS:
        return True
    if backend == "piston":
        return False
    from apps.exams.services import coding_runtime

    return coding_runtime._docker_available()


def pause_reason() -> str:
    """Boş sətir — işlətmək olar; əks halda istifadəçiyə göstərilən səbəb (redaktor açılanda da göstərilir)."""
    if not lab_code_enabled():
        return pgettext(_CTX, "Kod işlətmək hazırda söndürülüb. Kodunuzu yazıb saxlaya bilərsiniz.")
    if exam_in_progress():
        return pgettext(
            _CTX, "Hazırda kod imtahanı gedir, ona görə laboratoriyada kod işlətmək müvəqqəti dayandırılıb."
        )
    return ""


def _count(key: str, ttl: int) -> int:
    cache.add(key, 0, timeout=ttl)
    try:
        return cache.incr(key)
    except ValueError:
        cache.set(key, 1, timeout=ttl)
        return 1


def _check_user_rate(user_id: int) -> None:
    now = int(time.time())
    if _count(f"{_MINUTE_PREFIX}{user_id}:{now // 60}", 70) > runs_per_minute():
        raise LabRunRefused(
            "rate", pgettext(_CTX, "Çox tez-tez işlədirsiniz. Bir az gözləyib yenidən yoxlayın."),
            retry_after=60 - now % 60,
        )  # fmt: skip
    if _count(f"{_DAY_PREFIX}{user_id}:{now // 86400}", 86_400) > runs_per_day():
        raise LabRunRefused("daily", pgettext(_CTX, "Bu gün üçün kod işlətmə limiti dolub. Sabah davam edin."))


def _acquire(keys, token: str) -> str | None:
    return next((key for key in keys if cache.add(key, token, timeout=SLOT_TTL_SECONDS)), None)


def _release(key: str | None, token: str) -> None:
    if key and cache.get(key) == token:
        cache.delete(key)


@contextmanager
def _reserved(user_id: int):
    """İstifadəçinin tək icrası + ümumi laboratoriya yeri. Yer yoxdursa gözləmədən imtina."""
    token = uuid.uuid4().hex
    own = _acquire([f"{_USER_LOCK_PREFIX}{user_id}"], token)
    if own is None:
        raise LabRunRefused("running", pgettext(_CTX, "Əvvəlki icra hələ bitməyib. Bitməsini gözləyin."), retry_after=2)
    slot = None
    try:
        slot = _acquire([f"{_SLOT_PREFIX}{n}" for n in range(max_concurrent())], token)
        if slot is None:
            raise _busy()
        yield
    finally:
        _release(slot, token)
        _release(own, token)


def _busy() -> LabRunRefused:
    return LabRunRefused(
        "busy", pgettext(_CTX, "İcra serveri məşğuldur. Bir neçə saniyədən sonra yenidən yoxlayın."),
        retry_after=runner_gate.RETRY_AFTER_SECONDS,
    )  # fmt: skip


def _validate(language: str, code: str, inputs: list[str]) -> None:
    if language not in LANGUAGES:
        raise LabRunRefused("language", pgettext(_CTX, "Bu proqramlaşdırma dili dəstəklənmir."))
    if not code.strip():
        raise LabRunRefused("empty", pgettext(_CTX, "Əvvəlcə kod yazın."))
    if len(code.encode("utf-8", "ignore")) > MAX_CODE_BYTES:
        raise LabRunRefused("too_long", pgettext(_CTX, "Kod çox uzundur. Laboratoriyada 20 KB-a qədər kod işləyir."))
    if any(len(text.encode("utf-8", "ignore")) > MAX_STDIN_BYTES for text in inputs):
        raise LabRunRefused("stdin", pgettext(_CTX, "Giriş məlumatı çox uzundur (ən çox 8 KB)."))


def _execute(language: str, code: str, stdin: str) -> dict:
    from apps.exams.services import coding_runtime

    content = coding_runtime.normalize_python_indentation(code) if language == "python" else code
    files = [{"name": LANGUAGES[language], "content": content, "language": language, "is_main": True}]
    with runner_gate.wait_budget(0) as gate:  # imtahanın qapısında növbəyə durmur
        result = coding_runtime.execute_code(
            language=language,
            files=files,
            stdin=stdin,
            time_limit_seconds=TIME_LIMIT_SECONDS,
            memory_limit_mb=MEMORY_LIMIT_MB,
        )
    if gate.busy:
        raise _busy()
    if result.status == CodingSubmission.STATUS_SANDBOX_UNAVAILABLE:
        logger.warning("lab_runner: sandbox unavailable: %s", str(result.error)[:300])
        raise _unavailable()
    output, error = str(result.output or ""), str(result.error or "")
    return {
        "status": result.status,
        "ok": result.status == CodingSubmission.STATUS_SUCCESS,
        "output": output[:MAX_OUTPUT_CHARS],
        "error": error[:MAX_OUTPUT_CHARS],
        "truncated": len(output) > MAX_OUTPUT_CHARS or len(error) > MAX_OUTPUT_CHARS,
        "time_ms": result.execution_time_ms,
    }


def _unavailable() -> LabRunRefused:
    return LabRunRefused(
        "unavailable", pgettext(_CTX, "Kod icra serveri hazırda əlçatan deyil. Kodunuz saxlanılıb, sonra yoxlayın.")
    )


def run_lab_code(*, user, language: str, code: str, inputs: list[str], stop=None) -> list[dict]:
    """Kodu hər giriş üçün ardıcıl işlədir; ``stop(index, result)`` doğru qaytarsa qalan girişlər işləmir.

    Bir çağırış (neçə giriş olsa da) istifadəçinin limitindən BİR icra sayılır. İmtina → :class:`LabRunRefused`.
    """
    _validate(language, code, inputs)
    if reason := pause_reason():
        raise LabRunRefused("paused", reason)
    if user_has_open_exam_attempt(user):
        raise LabRunRefused(
            "exam", pgettext(_CTX, "Açıq imtahanınız var. Laboratoriyada kodu imtahandan sonra işlədə bilərsiniz.")
        )
    if not _runner_configured():
        raise _unavailable()
    _check_user_rate(user.pk)
    results: list[dict] = []
    with _reserved(user.pk):
        for index, stdin in enumerate(inputs):
            if index and exam_in_progress():
                raise LabRunRefused("paused", pause_reason())
            result = _execute(language, code, stdin)
            results.append(result)
            if stop is not None and stop(index, result):
                break
    return results


__all__ = [
    "LANGUAGES",
    "LabRunRefused",
    "MAX_CODE_BYTES",
    "MAX_STDIN_BYTES",
    "exam_in_progress",
    "lab_code_enabled",
    "mark_exam_activity",
    "pause_reason",
    "run_lab_code",
]
