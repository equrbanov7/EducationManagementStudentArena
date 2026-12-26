"""«Sərbəst otaq» divarı — JSON API (``/labs/exhibitions/wall/…``). Qaydalar ``apps/labs/exhibition/free_wall.py``-dədir."""

from __future__ import annotations

from functools import wraps

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from core.rate_limit import record_rate_limit_hit

from ..exhibition import free_wall as wall
from ..exhibition.service import CTX, Refused, Viewer
from .exhibition_social import _body, _error, _is_member

#: Rədd edilən yazı da sayılır: süzgəci sınaya-sınaya keçmək olmasın.
TEXT_RATES = (("labs-wall-text-minute", "3/1m"), ("labs-wall-text-hour", "20/1h"))
SPLASH_RATES = (("labs-wall-splash", "30/1m"),)
OTHER_RATES = (("labs-wall-other", "40/1m"),)


def _over(user, rates) -> JsonResponse | None:
    for scope, rate in rates:
        limited, retry = record_rate_limit_hit(scope, rate, user.pk)
        if limited:
            response = _error(pgettext(CTX, "Bir az tez-tez oldu. Qısa fasilədən sonra davam edin."), 429, "rate")
            response["Retry-After"] = str(retry or 60)
            return response
    return None


def _endpoint(view):
    @login_required
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        organization = getattr(request, "organization", None)
        if request.method == "POST" and getattr(request, "is_view_as", False):
            return _error(pgettext(CTX, "Başqa istifadəçinin adından baxarkən təcrübə saxlanmır."), 403, "view_as")
        if not _is_member(request.user, organization):
            return _error(pgettext(CTX, "Laboratoriya otağı sizin üçün açıq deyil."), 403, "forbidden")
        try:
            data = {} if request.method == "GET" else _body(request)
            if request.method == "POST":
                text, splash = data.get("kind") == "text", data.get("kind") == "splash"
                creating = view.__name__ == "free_wall"
                rates = TEXT_RATES if creating and text else SPLASH_RATES if creating and splash else OTHER_RATES
                if (limited := _over(request.user, rates)) is not None:
                    return limited
            answer = view(request, Viewer(request.user, organization, request), data, *args, **kwargs)
        except wall.Blocked as exc:
            return _error(exc.message, exc.status, exc.reason)
        except Refused as exc:
            return _error(exc.message, exc.status)
        response = JsonResponse({"success": True, **answer})
        response["Cache-Control"] = "private, no-store"
        return response

    return wrapper


@require_http_methods(["GET", "POST"])
@_endpoint
def free_wall(request, viewer, data):
    if request.method == "POST":
        return {"mark": wall.add_mark(viewer, data)}
    return wall.wall(viewer, request.GET.get("week"), request.GET.get("v", ""))


@require_POST
@_endpoint
def free_wall_report(request, viewer, data, pk):
    return wall.report(viewer, pk)


@require_POST
@_endpoint
def free_wall_delete(request, viewer, data, pk):
    return wall.remove_own(viewer, pk)


@require_POST
@_endpoint
def free_wall_moderate(request, viewer, data, pk):
    return wall.moderate(viewer, pk, data.get("action"))


@require_POST
@_endpoint
def free_wall_room(request, viewer, data):
    return wall.set_closed(viewer, data.get("closed"))


@require_GET
@_endpoint
def free_wall_journal(request, viewer, data):
    return wall.journal(viewer, request.GET.get("filter", "all"), request.GET.get("before", ""))
