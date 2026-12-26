"""Laboratoriya — «Dizayn» otağının virtual sərgi API-si (2026-12-25).

Qaydalar ``apps.labs.exhibition.service``-dədir; burada bölmə qapısı, view-as, tezlik həddi və JSON çevrilməsi var.
Şəkil yalnız bu uçdan verilir (əsəri görə bilən üzvə) — media qovluğuna birbaşa keçid yoxdur.
"""

from __future__ import annotations

import time
from functools import wraps

from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.http import FileResponse, Http404, JsonResponse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from apps.labs.public import exhibition as service
from apps.labs.public import exhibition_music as music_service
from apps.labs.public import exhibition_portfolio as portfolio

from .profile.faq_media import _stream
from .science_room_saves import _CTX, _error, _payload, _section_denied, _write_blocked

WRITES_PER_MINUTE = 40
UPLOADS_PER_MINUTE = 20  # hazır sərginin köçürülməsi bir dəfəyə 13 lövhə göndərir


def _limited(request, kind: str, limit: int) -> JsonResponse | None:
    key = f"labs:exhibition:{kind}:{request.user.pk}:{int(time.time() // 60)}"
    cache.add(key, 0, 70)
    try:
        count = cache.incr(key)
    except ValueError:
        count = 1
    if count > limit:
        return _error(pgettext(_CTX, "Çox tez-tez sorğu göndərirsiniz. Bir dəqiqə gözləyin."), status=429, code="rate")
    return None


def _endpoint(view):
    """Giriş + bölmə qapısı + (yazıda) view-as və tezlik; ``service.Refused`` → oxunaqlı JSON."""

    @login_required
    @wraps(view)
    def wrapper(request, *args, **kwargs):
        denied = _section_denied(request)
        if denied is None and request.method == "POST":
            denied = _write_blocked(request) or _limited(request, "write", WRITES_PER_MINUTE)
        if denied is not None:
            return denied
        viewer = service.Viewer(request.user, getattr(request, "organization", None), request)
        try:
            return view(request, viewer, *args, **kwargs)
        except service.Refused as exc:
            return _error(exc.message, status=exc.status, code="exhibition")

    return wrapper


def _body(request) -> dict:
    data = _payload(request)
    if data is None:
        raise service.Refused(pgettext(_CTX, "Sorğu oxunmadı."))
    return data


def _ok(**data) -> JsonResponse:
    return JsonResponse({"success": True, **data})


@require_http_methods(["GET", "POST"])
@_endpoint
def exhibitions(request, viewer):
    if request.method == "POST":
        hall = service.create_hall(viewer, _body(request))
        return _ok(hall=service.hall_data(viewer, hall))
    return _ok(**service.list_halls(viewer))


@require_GET
@_endpoint
def my_works(request, viewer):
    return _ok(works=portfolio.my_works(viewer))


@require_http_methods(["GET", "POST"])
@_endpoint
def exhibition_detail(request, viewer, pk):
    if request.method == "POST":
        hall = service.update_hall(viewer, pk, _body(request))
        return _ok(hall=service.hall_data(viewer, hall))
    return _ok(**service.open_hall(viewer, pk))


@require_POST
@_endpoint
def exhibition_archive(request, viewer, pk):
    service.archive_hall(viewer, pk)
    return _ok()


@require_POST
@_endpoint
def work_add(request, viewer, pk):
    if (limited := _limited(request, "upload", UPLOADS_PER_MINUTE)) is not None:
        return limited
    work = service.add_work(viewer, pk, request.POST, request.FILES.get("image"))
    return _ok(work=service.work_data(viewer, work, viewer.manages(work.exhibition)))


@require_POST
@_endpoint
def work_update(request, viewer, pk):
    """Mətn JSON ilə, yeni şəkil isə (istəyə bağlı) multipart ilə gəlir."""
    if request.content_type != "multipart/form-data":
        work, managed = service.update_work(viewer, pk, _body(request))
    elif (limited := _limited(request, "upload", UPLOADS_PER_MINUTE)) is not None:
        return limited
    else:
        work, managed = service.update_work(viewer, pk, request.POST, request.FILES.get("image"))
    return _ok(work=service.work_data(viewer, work, managed))


@require_POST
@_endpoint
def work_review(request, viewer, pk):
    data = _body(request)
    work = service.review_work(viewer, pk, str(data.get("status") or ""), str(data.get("note") or ""))
    return _ok(work=service.work_data(viewer, work, True))


@require_POST
@_endpoint
def work_move(request, viewer, pk):
    service.move_work(viewer, pk, -1 if _body(request).get("step") == -1 else 1)
    return _ok()


@require_POST
@_endpoint
def work_delete(request, viewer, pk):
    service.delete_work(viewer, pk)
    return _ok()


@require_POST
@_endpoint
def hall_music(request, viewer, place):
    """Zalın musiqisi: fayl (istəyə bağlı), ad, ifaçı."""
    if (limited := _limited(request, "upload", UPLOADS_PER_MINUTE)) is not None:
        return limited
    row = music_service.save_music(viewer, place, request.POST, request.FILES.get("file"))
    return _ok(music=music_service.music_data(row))


@require_POST
@_endpoint
def hall_music_delete(request, viewer, place):
    music_service.delete_music(viewer, place)
    return _ok()


@require_GET
@_endpoint
def hall_music_file(request, viewer, place):
    """Hissə-hissə (Range) verilir: Safari onsuz audio açmır."""
    row = music_service.get_music(viewer, place)

    def opened(start, _end, _has_range):
        handle = row.file.storage.open(row.file.name, "rb")
        handle.seek(start)
        return handle

    try:
        response = _stream(
            request, size=row.file.size, open_stream=opened, content_type=music_service.content_type(row)
        )
    except (OSError, ValueError) as exc:
        raise Http404 from exc
    response["Content-Disposition"] = "inline"
    return response


@require_GET
@_endpoint
def work_image(request, viewer, pk):
    work, _managed = service.get_work(viewer, pk)
    field = work.thumb if request.GET.get("size") == "thumb" else work.image
    try:
        handle = field.open("rb")
    except (OSError, ValueError) as exc:
        raise Http404 from exc
    response = FileResponse(handle, content_type="image/jpeg")
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, max-age=3600"
    response["Content-Disposition"] = "inline"
    return response
