"""Laboratoriya — Kod otağının API-si (2026-12-25): tapşırıqlar, «İşlət» və «Yoxla».

İstifadəçi kodu burada İCRA OLUNMUR: ``apps.exams.public.run_lab_code`` onu imtahanın sandbox-una ayrıca aşağı
limitlə verir (imtahan önceliyi, söndürmə açarı, tezlik həddi — ``apps/exams/services/lab_runner.py``).
Gizli testlərin girişi və gözlənilən cavabı brauzerə qaytarılmır, yalnız neçəncidə dayandığı deyilir.
"""

from __future__ import annotations

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.utils.crypto import salted_hmac
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_POST

from apps.exams.public import (
    LAB_CODE_LANGUAGES,
    LAB_CODE_MAX_BYTES,
    LabRunRefused,
    lab_code_pause_reason,
    run_lab_code,
)
from apps.labs.public import code_tasks
from apps.labs.public import science_progress as progress

from .science_room_saves import _CTX, _error, _payload, _section_denied, _write_blocked, race_award


def _refused(exc: LabRunRefused) -> JsonResponse:
    status = 429 if exc.retry_after else 503 if exc.code in {"paused", "unavailable", "daily"} else 400
    response = JsonResponse(
        {"success": False, "error": exc.code, "message": exc.message, "retry_after": exc.retry_after}, status=status
    )
    if exc.retry_after:
        response["Retry-After"] = str(exc.retry_after)
    return response


def _source(data: dict) -> tuple[str, str]:
    language, code = data.get("language"), data.get("code")
    return (language if isinstance(language, str) else ""), (code if isinstance(code, str) else "")


@login_required
@require_GET
def code_state(request):
    if (denied := _section_denied(request)) is not None:
        return denied
    rows = progress.progress_map(request.user, "code")
    return JsonResponse(
        {
            "success": True,
            "languages": list(LAB_CODE_LANGUAGES),
            "max_bytes": LAB_CODE_MAX_BYTES,
            "paused": lab_code_pause_reason(),
            # Brauzerdəki ehtiyat qaralamanın açarı: ümumi kompüterdə başqasının kodu görünməsin.
            "draft_key": salted_hmac("labs.code.draft", str(request.user.pk)).hexdigest()[:16],
            "tasks": [code_tasks.public_task(task, rows.get(task.id)) for task in code_tasks.TASKS],
        }
    )


@login_required
@require_POST
def code_run(request):
    if (blocked := _section_denied(request) or _write_blocked(request)) is not None:
        return blocked
    if (data := _payload(request)) is None:
        return _error(pgettext(_CTX, "Sorğu oxunmadı."))
    language, code = _source(data)
    stdin = data.get("stdin") if isinstance(data.get("stdin"), str) else ""
    try:
        result = run_lab_code(user=request.user, language=language, code=code, inputs=[stdin])[0]
    except LabRunRefused as exc:
        return _refused(exc)
    return JsonResponse({"success": True, "result": result})


@login_required
@require_POST
def code_check(request):
    if (blocked := _section_denied(request) or _write_blocked(request)) is not None:
        return blocked
    if (data := _payload(request)) is None:
        return _error(pgettext(_CTX, "Sorğu oxunmadı."))
    task = code_tasks.TASKS_BY_ID.get(str(data.get("task") or ""))
    if task is None:
        return _error(pgettext(_CTX, "Belə tapşırıq yoxdur."), status=404, code="task")
    language, code = _source(data)

    def failed(index: int, result: dict) -> bool:
        return not (result["ok"] and code_tasks.output_matches(task, task.tests[index], result["output"]))

    try:
        results = run_lab_code(user=request.user, language=language, code=code, inputs=list(task.tests), stop=failed)
    except LabRunRefused as exc:
        return _refused(exc)
    passed = sum(not failed(index, result) for index, result in enumerate(results))
    solved = passed == len(task.tests)
    row = progress.record_check(request.user, f"code:{task.id}", solved=solved, points=task.points)
    last = results[-1]
    return JsonResponse(
        {
            "success": True,
            "solved": solved,
            "passed": passed,
            "total": len(task.tests),
            "status": "success" if solved else ("wrong_answer" if last["ok"] else last["status"]),
            # Gizli testin çıxışı yox, yalnız proqramın öz xətası (sintaksis, istisna) göstərilir.
            "error": "" if last["ok"] else last["error"],
            "task": code_tasks.public_task(task, row),
            **(race_award(request, f"code_{task.set}") if solved else {}),
        }
    )
