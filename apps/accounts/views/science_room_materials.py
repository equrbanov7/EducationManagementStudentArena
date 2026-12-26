"""Laboratoriya — «Materiallar» API-si (2026-12-25): yükləmə, təsdiq növbəsi və faylın verilməsi.

Qaydalar ``apps.labs.exhibition.materials``-dadır. Fayl yalnız bu uçdan verilir; sənəd həmişə endirmə kimi gedir.
"""

from __future__ import annotations

import os

from django.http import FileResponse, Http404
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from apps.labs.public import exhibition as service
from apps.labs.public import materials as rules

from .science_room_exhibition import UPLOADS_PER_MINUTE, _body, _endpoint, _limited, _ok


@require_http_methods(["GET", "POST"])
@_endpoint
def materials(request, viewer):
    if request.method == "POST":
        if (limited := _limited(request, "upload", UPLOADS_PER_MINUTE)) is not None:
            return limited
        row = rules.add_material(viewer, request.POST.dict(), request.FILES.get("file"))
        return _ok(material=rules.material_data(viewer, row))
    view = request.GET.get("view")
    if view == "queue":
        return _ok(**rules.list_queue(viewer))
    if view == "mine":
        return _ok(**rules.list_mine(viewer))
    if "hall" in request.GET:
        return _ok(**rules.list_hall(viewer, request.GET["hall"]))
    if "place" in request.GET:
        return _ok(**rules.list_place(viewer, request.GET["place"]))
    return _ok(**rules.summary(viewer))


@require_POST
@_endpoint
def material_update(request, viewer, pk):
    upload = request.FILES.get("file")
    if upload is None:
        row = rules.update_material(viewer, pk, _body(request))
    elif (limited := _limited(request, "upload", UPLOADS_PER_MINUTE)) is not None:
        return limited
    else:
        row = rules.update_material(viewer, pk, request.POST.dict(), upload)
    return _ok(material=rules.material_data(viewer, row))


@require_POST
@_endpoint
def material_review(request, viewer, pk):
    data = _body(request)
    row = rules.review_material(viewer, pk, str(data.get("status") or ""), str(data.get("note") or ""))
    return _ok(material=rules.material_data(viewer, row))


@require_POST
@_endpoint
def material_delete(request, viewer, pk):
    rules.delete_material(viewer, pk)
    return _ok()


@require_GET
@_endpoint
def material_file(request, viewer, pk):
    row = rules.get_material(viewer, pk)
    image = row.kind == "image"
    field = row.thumb if image and request.GET.get("size") == "thumb" else row.file
    try:
        handle = field.open("rb")
    except (OSError, ValueError) as exc:
        raise Http404 from exc
    kind = "image/jpeg" if image else rules.FILE_TYPES.get(os.path.splitext(field.name)[1], "application/octet-stream")
    response = FileResponse(handle, content_type=kind, as_attachment=not image, filename=row.file_name or "material")
    response["X-Content-Type-Options"] = "nosniff"
    response["Cache-Control"] = "private, max-age=3600" if row.status == "approved" else "private, no-store"
    return response


@require_POST
@_endpoint
def exhibition_approve(request, viewer, pk):
    hall = service.approve_hall(viewer, pk, _body(request))
    return _ok(hall=service.hall_data(viewer, hall))
