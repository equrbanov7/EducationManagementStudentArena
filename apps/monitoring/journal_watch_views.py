"""Request boundaries for the RİM journal-watch panel and mailbox ownership confirmation."""

import json

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.http import HttpResponseBadRequest, JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.utils.translation import gettext as _
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from . import journal_watch_config as service

PAGE_SIZE = 20


def _int(value, default, upper):
    try:
        return max(0, min(int(value), upper))
    except (TypeError, ValueError):
        return default


@login_required
@never_cache
@require_GET
def people(request):
    """``?kind=&q=&offset=&limit=`` → ``{"results": [...], "has_more": bool}`` for the live person picker."""
    try:
        rows, has_more = service.search_people(
            request,
            request.GET.get("kind", ""),
            request.GET.get("q", "")[:80],
            offset=_int(request.GET.get("offset"), 0, 10_000),
            limit=max(1, _int(request.GET.get("limit"), PAGE_SIZE, 50)),
        )
    except ValidationError as exc:
        return JsonResponse({"results": [], "has_more": False, "message": " ".join(exc.messages)}, status=400)
    return JsonResponse({"results": rows, "has_more": has_more})


def _payload(request):
    if "application/json" in (request.content_type or "").lower():
        try:
            data = json.loads(request.body.decode("utf-8") or "{}")
        except ValueError:
            data = {}
        return data if isinstance(data, dict) else {}, True
    data = request.POST.dict()
    data["events"] = request.POST.getlist("events")
    data["recipients"] = request.POST.getlist("recipients")
    return data, False


def _list(value):
    if isinstance(value, (list, tuple)):
        return [str(item) for item in value][:50]
    return [str(value)] if value else []


def _flag(value):
    return value is True or value in ("on", "true", "1")


def _run(request, data):
    action = data.get("action")
    if action == "recipient":
        rec = service.request_recipient(request=request, email=data.get("email", ""))
        if rec.verified_at:
            return _("Ünvan təsdiqləndi və qaydalarda seçilə bilər.")
        return _("Təsdiq məktubu göndərildi. Ünvan məktubdakı keçidlə təsdiqlənəndən sonra seçilə bilər.")
    if action == "remove_recipient":
        service.delete_recipient(request=request, recipient_id=data.get("recipient_id"))
        return _("Bildiriş ünvanı siyahıdan çıxarıldı.")
    if action == "save":
        service.save_watch(
            request=request,
            person_id=data.get("person"),
            person_kind=data.get("kind"),
            events=_list(data.get("events")),
            recipient_ids=_list(data.get("recipients")),
            watch_id=data.get("watch_id") or None,
            active=_flag(data.get("active", True)),
        )
        return _("Nəzarət qaydası saxlanıldı.")
    if action == "toggle":
        watch = service.set_watch_active(
            request=request, watch_id=data.get("watch_id"), active=_flag(data.get("active"))
        )
        return _("Nəzarət bərpa olundu.") if watch.is_active else _("Nəzarət dayandırıldı.")
    if action == "remove":
        service.delete_watch(request=request, watch_id=data.get("watch_id"))
        return _("Nəzarət qaydası silindi.")
    return None


@login_required
@never_cache
@require_POST
def configure(request):
    data, is_json = _payload(request)
    try:
        message = _run(request, data)
    except ValidationError as exc:
        if is_json:
            return JsonResponse({"ok": False, "message": " ".join(exc.messages)}, status=400)
        messages.error(request, " ".join(exc.messages))
        return redirect(reverse("accounts:profile") + "?section=journal-watch")
    if message is None:
        return HttpResponseBadRequest()
    if is_json:
        return JsonResponse({"ok": True, "message": message})
    messages.success(request, message)
    return redirect(reverse("accounts:profile") + "?section=journal-watch")


@never_cache
@sensitive_post_parameters("token")
@require_http_methods(["GET", "POST"])
def confirm(request):
    status = 200
    outcome = ""
    if request.method == "POST":
        try:
            service.confirm_recipient(token=request.POST.get("token", "")[:1024])
            outcome = _("E-poçt ünvanı təsdiqləndi.")
        except ValidationError as exc:
            outcome = " ".join(exc.messages)
            status = 400
    response = render(request, "monitoring/journal_watch/confirm.html", {"outcome": outcome}, status=status)
    response["Referrer-Policy"] = "same-origin"
    response["X-Robots-Tag"] = "noindex, nofollow"
    return response
