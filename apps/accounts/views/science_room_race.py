"""Laboratoriya yarışının API-si (2026-12-25): zolaq, reytinq, ilk tapanlar, statistika və günün viktorinası.

Qaydalar ``apps.labs.race``-dədir. Söndürmə açarı bağlıdırsa bütün uclar 404 ``off`` qaytarır; başqasının adından
baxış (view-as) heç nə yazmır. Viktorinanın düzgün cavabı yalnız cavab veriləndən sonra göndərilir.
"""

from __future__ import annotations

import time
from functools import wraps

from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.http import JsonResponse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_POST

from apps.labs.public import race as service

from .science_room_saves import _CTX, _error, _payload, _section_denied, _write_blocked

READS_PER_MINUTE = 120
WRITES_PER_MINUTE = 60


def _limited(request) -> JsonResponse | None:
    write = request.method == "POST"
    key = f"labs:race:rpm:{int(write)}:{request.user.pk}:{int(time.time() // 60)}"
    cache.add(key, 0, 70)
    try:
        count = cache.incr(key)
    except ValueError:
        count = 1
    if count > (WRITES_PER_MINUTE if write else READS_PER_MINUTE):
        return _error(pgettext(_CTX, "Çox tez-tez sorğu göndərirsiniz. Bir dəqiqə gözləyin."), status=429, code="rate")
    return None


def _endpoint(view):
    @login_required
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        denied = _section_denied(request)
        if denied is None and not service.enabled():
            denied = _error(pgettext(_CTX, "Yarış hazırda söndürülüb."), status=404, code="off")
        if denied is None and request.method == "POST":
            denied = _write_blocked(request)
        if denied is None:
            denied = _limited(request)
        organization = getattr(request, "organization", None)
        if denied is None and organization is None:
            denied = _error(pgettext(_CTX, "Yarış üçün universitet seçilməyib."), status=404, code="off")
        if denied is not None:
            return denied
        try:
            response = view(request, organization, *args, **kwargs)
        except service.Refused as exc:
            return _error(exc.message, status=exc.status, code="race")
        response["Cache-Control"] = "private, no-store"
        return response

    return wrapper


def _ok(**data) -> JsonResponse:
    return JsonResponse({"success": True, **data})


def _moderator(request, organization) -> service.Viewer:
    return service.Viewer(request.user, organization, request)


@require_GET
@_endpoint
def race_overview(request, organization):
    data = service.overview(request.user, organization)
    data["staff"] = not data["student"] and _moderator(request, organization).holds_key
    return _ok(**data)


@require_GET
@_endpoint
def race_board(request, organization):
    staff = not service.who(request.user, organization).student and _moderator(request, organization).holds_key
    chosen = {name: request.GET.get(name, "") for name in ("period", "scope", "room")}
    return _ok(**service.board(request.user, organization, staff=staff, **chosen))


@require_GET
@_endpoint
def race_firsts(request, organization):
    return _ok(firsts=service.firsts(request.user, organization, request.GET.get("experiment", "")))


@require_GET
@_endpoint
def race_stats(request, organization):
    if not service.who(request.user, organization).student:
        return _error(pgettext(_CTX, "Şəxsi statistika yalnız tələbələrdədir."), status=403, code="student")
    return _ok(**service.my_stats(service.find_player(request.user, organization)))


@require_GET
@_endpoint
def race_staff(request, organization):
    if not _moderator(request, organization).holds_key:
        return _error(pgettext(_CTX, "Bu yekunlara baxmaq icazəniz yoxdur."), status=403, code="forbidden")
    return _ok(**service.staff_stats(organization))


@require_GET
@_endpoint
def race_season(request, organization):
    """Semestrin qalibləri və fakültələrarası cədvəl (cari və ya keçən semestr)."""
    return _ok(**service.season_winners(request.user, organization, request.GET.get("which", "")))


@require_POST
@_endpoint
def race_join(request, organization):
    service.join(request.user, organization, _payload(request) or {})
    return _ok(**service.overview(request.user, organization))


@require_POST
@_endpoint
def race_leave(request, organization):
    service.leave(request.user, organization)
    return _ok(**service.overview(request.user, organization))


@require_POST
@_endpoint
def race_reset_nickname(request, organization, pk):
    service.reset_nickname(_moderator(request, organization), pk)
    return _ok()


@require_GET
@_endpoint
def race_quiz(request, organization):
    return _ok(quiz=service.quiz.state(service.quiz.current(request.user, organization)))


@require_POST
@_endpoint
def race_quiz_start(request, organization):
    return _ok(quiz=service.quiz.state(service.quiz.start(request.user, organization)))


@require_POST
@_endpoint
def race_quiz_answer(request, organization):
    data = _payload(request) or {}
    row, result = service.quiz.answer(request.user, organization, data.get("number"), data.get("pick"))
    return _ok(quiz=service.quiz.state(row), result=result)


@require_POST
@_endpoint
def race_quiz_next(request, organization):
    return _ok(quiz=service.quiz.state(service.quiz.advance(request.user, organization)))
