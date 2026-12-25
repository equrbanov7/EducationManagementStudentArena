"""Laboratoriya — CTF otağının API-si (2026-12-25).

Düzgün cavab brauzerə HEÇ VAXT göndərilmir: siyahı yalnız şərti və materialı verir, ipucu və izah server icazəsi ilə
açılır, cavab ``apps.labs.science.progress.submit_answer``-da sətir kilidi altında yoxlanılır (5 səhv → 10 dəqiqə).
"""

from __future__ import annotations

import time

from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.http import HttpResponse, JsonResponse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_POST

from apps.labs.public import ctf
from apps.labs.public import science_progress as progress

from .science_room_saves import _CTX, _error, _payload, _section_denied, _write_blocked, race_award

#: Bir istifadəçinin dəqiqədə material / simulyator / cavab sorğusu.
REQUESTS_PER_MINUTE = 120
MAX_SIM_FIELDS = 10


def _guard(request, *, write: bool = False) -> JsonResponse | None:
    if (denied := _section_denied(request)) is not None:
        return denied
    if write and (blocked := _write_blocked(request)) is not None:
        return blocked
    key = f"labs:ctf:rpm:{request.user.pk}:{int(time.time() // 60)}"
    cache.add(key, 0, 70)
    try:
        count = cache.incr(key)
    except ValueError:
        count = 1
    if count > REQUESTS_PER_MINUTE:
        return _error(pgettext(_CTX, "Çox tez-tez sorğu göndərirsiniz. Bir dəqiqə gözləyin."), status=429, code="rate")
    return None


def _missing() -> JsonResponse:
    return _error(pgettext(_CTX, "Belə tapşırıq yoxdur."), status=404, code="task")


@login_required
@require_GET
def ctf_list(request):
    if (denied := _guard(request)) is not None:
        return denied
    category = request.GET.get("category", "")
    rows = progress.progress_map(request.user, "ctf")
    known = [challenge for challenge in ctf.CHALLENGES if challenge.id in rows and rows[challenge.id].solved_at]
    return JsonResponse(
        {
            "success": True,
            "score": sum(rows[challenge.id].points for challenge in known),
            "solved": len(known),
            "total": len(ctf.CHALLENGES),
            "max_score": sum(challenge.points for challenge in ctf.CHALLENGES),
            "hint_cost": ctf.HINT_COST_PERCENT,
            "wrong_limit": progress.MAX_WRONG_STREAK,
            "challenges": [
                ctf.summary(challenge, rows.get(challenge.id))
                for challenge in ctf.CHALLENGES
                if challenge.category == category
            ],
        }
    )


@login_required
@require_GET
def ctf_detail(request, pk):
    if (denied := _guard(request)) is not None:
        return denied
    if (challenge := ctf.BY_ID.get(pk)) is None:
        return _missing()
    return JsonResponse({"success": True, "parts": challenge.parts(challenge.puzzle(request.user.pk))})


@login_required
@require_POST
def ctf_answer(request, pk):
    if (blocked := _guard(request, write=True)) is not None:
        return blocked
    if (challenge := ctf.BY_ID.get(pk)) is None:
        return _missing()
    answer = (_payload(request) or {}).get("answer")
    if not isinstance(answer, str) or not answer.strip() or len(answer) > ctf.MAX_ANSWER_CHARS:
        return _error(pgettext(_CTX, "Cavabı yazın."), code="answer")
    result, row = progress.submit_answer(
        request.user,
        f"ctf:{challenge.id}",
        is_correct=lambda: challenge.is_correct(request.user.pk, answer),
        points_for=challenge.points_after_hints,
    )
    earned = race_award(request, f"ctf_{challenge.category}") if result == "correct" else {}
    return JsonResponse({"success": True, "result": result, "state": ctf.progress_state(challenge, row), **earned})


@login_required
@require_POST
def ctf_hint(request, pk):
    if (blocked := _guard(request, write=True)) is not None:
        return blocked
    if (challenge := ctf.BY_ID.get(pk)) is None:
        return _missing()
    row = progress.open_hint(request.user, f"ctf:{challenge.id}", total=len(challenge.hints))
    return JsonResponse({"success": True, "state": ctf.progress_state(challenge, row)})


@login_required
@require_GET
def ctf_file(request, pk):
    if (denied := _guard(request)) is not None:
        return denied
    challenge = ctf.BY_ID.get(pk)
    if challenge is None or challenge.file is None:
        return _missing()
    name, content_type, content = challenge.file(challenge.puzzle(request.user.pk))
    response = HttpResponse(content, content_type=content_type)
    response["Content-Disposition"] = f'attachment; filename="{name}"'
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, no-store"
    return response


def _strings(value, limit: int) -> dict[str, str]:
    items = value.items() if isinstance(value, dict) else ()
    pairs = [(k, v) for k, v in items if isinstance(k, str) and isinstance(v, str)][:MAX_SIM_FIELDS]
    return {k[:40]: v[:limit] for k, v in pairs}


@login_required
@require_POST
def ctf_sim(request, pk):
    """Simulyasiya olunan saytın cavabı. Vəziyyət saxlanmır, kənara heç bir sorğu getmir."""
    if (blocked := _guard(request, write=True)) is not None:
        return blocked
    challenge = ctf.BY_ID.get(pk)
    if challenge is None or challenge.sim is None:
        return _missing()
    data = _payload(request) or {}
    path = data.get("path")
    page = challenge.sim(
        challenge.puzzle(request.user.pk),
        {
            "method": "POST" if data.get("method") == "POST" else "GET",
            "path": path[:200] if isinstance(path, str) and path.startswith("/") else "/",
            "cookies": _strings(data.get("cookies"), 400),
            "form": _strings(data.get("form"), 200),
        },
    )
    return JsonResponse({"success": True, "page": page})
