"""Məcburi kabinet videosunun səhifəsi (sahib 2026-12-21). Siyasət: ``apps/accounts/cabinet_film.py``."""

from __future__ import annotations

import math
from urllib.parse import urlsplit

from django.contrib.auth.decorators import login_required
from django.db import transaction
from django.http import Http404, JsonResponse
from django.shortcuts import redirect, render
from django.urls import reverse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST, require_safe

from core.helpers import _safe_same_origin_redirect_path

from .. import cabinet_film as policy


def _next_url(request, raw) -> str:
    target = _safe_same_origin_redirect_path(request, raw or "")
    if target and urlsplit(target).path.startswith(reverse("accounts:cabinet_film")):
        return ""
    return target


def _locked_row(request, film):
    """Baxış qeydi kilidlə (iki tab eyni vaxtı iki dəfə saymasın); çağıran ``atomic`` içindədir."""
    row = policy.progress_row(request, film)
    return type(row).objects.select_for_update().get(pk=row.pk)


@never_cache
@login_required
@require_GET
def cabinet_film_page(request):
    film = policy.required_film(request)
    next_url = _next_url(request, request.GET.get("next"))
    if not film:
        return redirect(next_url or "accounts:profile")
    row = policy.progress_row(request, film)
    state = policy.state_of(row, film)
    policy.remember(request, state)
    if state.done:
        return redirect(next_url or "accounts:profile")
    duration = policy.film_duration(film)
    guide = policy.guide_for(film)
    return render(
        request,
        "accounts/cabinet_film.html",
        {
            "film": state,
            "film_title": guide.topic,
            "film_minutes": max(1, math.ceil(duration / 60)),
            "film_duration": round(duration, 3),
            "film_position": round(row.position, 1),
            "film_percent": int(100 * row.position / duration),
            "film_captions": guide.has_subtitles,
            "grace_hours": policy.config.grace_hours(),
            "is_student_film": film == "telebe",
            "next_url": next_url,
            "leave_url": next_url or reverse("accounts:profile"),
            "user_display": request.user.get_full_name() or request.user.username,
        },
    )


@login_required
@require_POST
def cabinet_film_beat(request):
    """Pleyerin mövqe siqnalı → serverin təsdiqlədiyi mövqe."""
    film = policy.required_film(request)
    if not film:
        return JsonResponse({"ok": True, "done": True, "position": 0})
    try:
        position = float(request.POST.get("position") or 0)
    except ValueError:
        position = 0.0
    if not math.isfinite(position):
        position = 0.0
    with transaction.atomic():
        row = _locked_row(request, film)
        policy.record_beat(row, position, starting=request.POST.get("start") == "1")
    state = policy.state_of(row, film)
    if state.done:
        policy.remember(request, state)
    return JsonResponse({"ok": True, "done": state.done, "position": round(row.position, 1)})


@login_required
@require_POST
def cabinet_film_later(request):
    """«Sonra baxacağam» (bu gün üçün) və ya bağlı kabinetdə bir dəfəlik möhlət."""
    target = _next_url(request, request.POST.get("next")) or "accounts:profile"
    film = policy.required_film(request)
    if not film:
        return redirect(target)
    with transaction.atomic():
        row = _locked_row(request, film)
        if policy.state_of(row, film).blocked:
            policy.take_grace(row)
    state = policy.state_of(row, film)
    policy.remember(request, state)
    if state.blocked:
        return redirect("accounts:cabinet_film")
    policy.postpone_today(request)
    return redirect(target)


@require_safe
@never_cache
@login_required
def cabinet_film_media(request, extension):
    """Yalnız istifadəçinin ÖZ məcburi filmi — kabinet bağlı olanda da açılır."""
    from .profile.faq_media import _serve_guide

    film = policy.required_film(request)
    if not film:
        raise Http404
    return _serve_guide(request, policy.guide_for(film), extension)


__all__ = ["cabinet_film_beat", "cabinet_film_later", "cabinet_film_media", "cabinet_film_page"]
