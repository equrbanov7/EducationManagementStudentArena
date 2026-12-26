"""Virtual sərginin «Ayın tələbə işi» səsverməsi və müəllim turları — JSON API (``/labs/exhibitions/…``).

Qaydalar ``apps/labs/exhibition/vote.py`` və ``tours.py``-dədir; burada giriş, təşkilat qapısı, view-as və tezlik həddi.
"""

from __future__ import annotations

import json
from functools import wraps

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from apps.organizations.models import Membership
from core.permissions import is_superadmin_user
from core.rate_limit import record_rate_limit_hit

from ..exhibition import tours, vote
from ..exhibition.service import CTX, Refused, Viewer
from ..race.players import NEUTRAL_ROLES

WRITE_RATE = "40/1m"


def _error(message: str, status: int, code: str = "exhibition") -> JsonResponse:
    return JsonResponse({"success": False, "error": code, "message": message}, status=status)


def _is_member(user, organization) -> bool:
    """Laboratoriya bölməsinin qaydası: təşkilatda tələbə və ya heyət rolu (qonaq və məzun yox)."""
    if organization is None:
        return False
    rows = Membership.objects.filter(user=user, organization=organization, is_active=True)
    return is_superadmin_user(user) or rows.exclude(role__name__in=NEUTRAL_ROLES).exists()


def _endpoint(view):
    @login_required
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        organization = getattr(request, "organization", None)
        if request.method == "POST":
            if getattr(request, "is_view_as", False):
                text = pgettext(CTX, "Başqa istifadəçinin adından baxarkən təcrübə saxlanmır.")
                return _error(text, 403, "view_as")
            limited, _retry = record_rate_limit_hit("labs-exhibition-social", WRITE_RATE, request.user.pk)
            if limited:
                text = pgettext(CTX, "Çox tez-tez sorğu göndərirsiniz. Bir dəqiqə gözləyin.")
                return _error(text, 429, "rate")
        if not _is_member(request.user, organization):
            return _error(pgettext(CTX, "Laboratoriya otağı sizin üçün açıq deyil."), 403, "forbidden")
        try:
            data = view(request, Viewer(request.user, organization, request), *args, **kwargs)
        except Refused as exc:
            return _error(exc.message, exc.status)
        response = JsonResponse({"success": True, **data})
        response["Cache-Control"] = "private, no-store"
        return response

    return wrapper


def _body(request) -> dict:
    try:
        data = json.loads(request.body or b"{}")
    except (ValueError, RecursionError):
        data = None
    if not isinstance(data, dict):
        raise Refused(pgettext(CTX, "Sorğu oxunmadı."))
    return data


@require_http_methods(["GET", "POST"])
@_endpoint
def exhibition_vote(request, viewer):
    if request.method == "POST":
        return {"mine": vote.cast(viewer, _body(request).get("work"))}
    return vote.state(viewer)


@require_GET
@_endpoint
def exhibition_vote_hall(request, viewer, pk):
    return {"works": vote.votable(viewer, pk)}


@require_http_methods(["GET", "POST"])
@_endpoint
def exhibition_tours(request, viewer):
    if request.method == "POST":
        return {"tour": tours.create_tour(viewer, _body(request))}
    return tours.list_mine(viewer)


@require_http_methods(["GET", "POST"])
@_endpoint
def exhibition_tour(request, viewer, pk):
    if request.method == "POST":
        return {"tour": tours.update_tour(viewer, pk, _body(request))}
    return {"tour": tours.open_tour(viewer, pk)}


@require_POST
@_endpoint
def exhibition_tour_approve(request, viewer, pk):
    return {"tour": tours.approve_tour(viewer, pk, _body(request))}


@require_POST
@_endpoint
def exhibition_tour_delete(request, viewer, pk):
    tours.delete_tour(viewer, pk)
    return {}
