"""«Yeni il yolkası» (2026-12-25): laboratoriyanın bayram otağı — səhifə və API.

Hər istifadəçi (tələbə və əməkdaş) BİR oyuncaq asır; içindəki arzunu hamı ADSIZ oxuyur, kimin
yazdığını isə yalnız RİM rəhbəri görür (``apps.labs.yolka.access``). Qaydalar ``apps.labs.yolka``-dadır. Yolka bağlıdırsa (mövsüm deyil / açar sönülüdür)
API 404 ``off`` qaytarır; başqasının adından baxış (view-as) heç nə yazmır və arzu göstərmir.
"""

from __future__ import annotations

import time
from functools import wraps

from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.http import JsonResponse
from django.shortcuts import render
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_POST

from apps.labs.public import yolka as service
from apps.labs.public import yolka_access as access
from apps.labs.public import yolka_rules as rules
from apps.organizations.public import create_audit_log
from core.constants import AuditAction

from . import science_room_saves
from .science_room_saves import _error, _payload

_CTX = rules.CTX
WRITES_PER_MINUTE = 20
READS_PER_MINUTE = 60


def _limited(request) -> JsonResponse | None:
    write = request.method == "POST"
    key = f"labs:yolka:rpm:{int(write)}:{request.user.pk}:{int(time.time() // 60)}"
    cache.add(key, 0, 70)
    try:
        count = cache.incr(key)
    except ValueError:
        count = 1
    if count > (WRITES_PER_MINUTE if write else READS_PER_MINUTE):
        return _error(pgettext(_CTX, "Çox tez-tez sorğu göndərirsiniz. Bir dəqiqə gözləyin."), status=429, code="rate")
    return None


def state(request, organization, season) -> dict:
    """Brauzerə gedən vəziyyət. Oyuncağı kimin asdığını hamı görür; başqalarının arzusu burada YOXDUR."""
    person = service.profile(request.user, organization)
    scene = service.scene(organization, season)
    average = person["average"]
    return {
        "items": scene["items"],
        "total": scene["total"],
        "star": service.public_star(scene["star"], request.user),
        "mine": service.mine(request.user, organization, season, with_wish=access.can_see_own_wish(request)),
        "me": {
            "student": person["student"],
            "average": None if average is None else f"{average:.2f}",
            "kinds": list(person["kinds"]),
            "can_star": bool(person["leader"] and scene["star"] is None),
        },
    }


def _endpoint(view):
    @login_required
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        organization = getattr(request, "organization", None)
        season = rules.current_season() if organization is not None else None
        if season is None:
            return _error(pgettext(_CTX, "Yolka hazırda bağlıdır."), status=404, code="off")
        if request.method == "POST" and getattr(request, "is_view_as", False):
            return _error(
                pgettext(_CTX, "Başqa istifadəçinin adından baxarkən yolkada heç nə dəyişmir."),
                status=403,
                code="view_as",
            )
        denied = _limited(request)
        if denied is not None:
            return denied
        try:
            response = view(request, organization, season, *args, **kwargs)
        except service.Refused as exc:
            return _error(exc.message, status=exc.status, code="yolka")
        response["Cache-Control"] = "private, no-store"
        return response

    return wrapper


def _ok(request, organization, season, **extra) -> JsonResponse:
    return JsonResponse({"success": True, "state": state(request, organization, season), **extra})


@require_GET
@_endpoint
def yolka_state(request, organization, season):
    return _ok(request, organization, season)


@require_POST
@_endpoint
def yolka_hang(request, organization, season):
    service.hang(request.user, organization, season, _payload(request) or {})
    return _ok(request, organization, season)


@require_POST
@_endpoint
def yolka_remove(request, organization, season):
    service.remove(request.user, organization, season)
    return _ok(request, organization, season)


@require_POST
@_endpoint
def yolka_star(request, organization, season):
    service.place_star(request.user, organization, season)
    return _ok(request, organization, season)


@require_GET
@_endpoint
def yolka_wishes(request, organization, season):
    """Arzular: hamıya ADSIZ mətnlər; adlı siyahı YALNIZ RİM rəhbərinə — onun hər açılışı auditə düşür (mətnsiz)."""
    try:
        page = int(request.GET.get("page") or 1)
    except ValueError:
        page = 1
    if not access.can_read_wishes(request):
        return JsonResponse({"success": True, **service.public_wishes(organization, season, page)})
    data = service.wishes(organization, season, page)
    if data["page"] == 1:
        create_audit_log(
            request.user,
            organization,
            AuditAction.VIEW,
            resource_type="yolka_wishes",
            resource_id=str(season),
            resource_repr="Yeni il yolkası — arzular",
            request=request,
        )
    return JsonResponse({"success": True, **data})


@require_POST
@_endpoint
def yolka_wish_hide(request, organization, season):
    """Uyğunsuz arzunu ümumi siyahıdan gizlətmək / qaytarmaq — YALNIZ RİM rəhbəri; auditə mətnsiz düşür."""
    if not access.can_read_wishes(request):
        return _error(pgettext(_CTX, "Arzunu yalnız RİM rəhbəri gizlədə bilər."), status=403, code="forbidden")
    data = _payload(request) or {}
    hidden = data.get("hidden") is True
    service.set_wish_hidden(organization, season, data.get("id"), hidden)
    create_audit_log(
        request.user,
        organization,
        AuditAction.UPDATE,
        resource_type="yolka_wish",
        resource_id=str(data.get("id")),
        resource_repr="Yeni il yolkası — arzu gizlədildi" if hidden else "Yeni il yolkası — arzu yenidən göstərildi",
        request=request,
    )
    return JsonResponse({"success": True, "hidden": hidden})


def _catalog(person) -> list[dict]:
    """Seçim formasının oyuncaqları: tələbədə pillə-pillə (bağlı olanlar da görünür), əməkdaşda öz dəsti."""
    if not person["student"]:
        return [{"label": rules.STAFF_LABEL, "open": True, "kinds": _kinds(rules.STAFF_KINDS)}]
    allowed = set(person["kinds"])
    return [
        {"label": label, "open": kinds[0] in allowed, "kinds": _kinds(kinds)} for _floor, label, kinds in rules.TIERS
    ]


def _kinds(names) -> list[dict]:
    return [{"id": name, "label": rules.KIND_LABELS[name], "index": rules.KINDS.index(name)} for name in names]


@login_required
@require_GET
def yolka_page(request):
    organization = getattr(request, "organization", None)
    season = rules.current_season() if organization is not None else None
    context = {
        "yolka_season": season,
        # Laboratoriya bölməsi hər kəsdə yoxdur — onda geri keçid kabinetə aparır.
        "yolka_lab_url": (
            reverse("accounts:science_room_page") if science_room_saves.profile_section_allowed(request.user) else ""
        ),
        "yolka_cabinet_url": reverse("accounts:profile"),
    }
    if season is not None:
        person = service.profile(request.user, organization)
        context.update(
            {
                "yolka_state": state(request, organization, season) | {"geometry": rules.geometry()},
                "yolka_art": rules.tree_art(),
                "yolka_catalog": _catalog(person),
                "yolka_colors": [
                    {"id": name, "label": rules.COLOR_LABELS[name], "index": index}
                    for index, name in enumerate(rules.COLORS)
                ],
                "yolka_person": person,
                "yolka_reads_wishes": access.can_read_wishes(request),
                "yolka_view_as": bool(getattr(request, "is_view_as", False)),
                "yolka_wish_max": service.WISH_MAX,
                "yolka_min_credits": rules.STAR_MIN_CREDITS,
            }
        )
    response = render(request, "labs/yolka/page.html", context)
    response["Cache-Control"] = "private, no-store"
    return response
