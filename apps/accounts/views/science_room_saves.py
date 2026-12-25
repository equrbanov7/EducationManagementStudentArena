"""Laboratoriya otağı — saxlanmış təcrübələr üçün JSON API (2026-11-29).

Hər istifadəçi YALNIZ öz saxlamalarını görür və dəyişir (sorğular ``user=request.user``
ilə süzülür; başqasının ``id``-si 404 verir). View-as altında yazı bağlıdır: aktorun
masadakı işi hədəfin hesabına yazılmamalıdır — oxumaq (siyahı/açmaq) açıqdır.

Marşrutlar (``apps/accounts/urls.py``, ``/accounts/profile/api/science-room/…``). Model ``apps.labs``-dadır;
API isə bölmə görünürlüyünü (``_role_capabilities``) yoxladığı üçün kabinetdə (accounts) yaşayır:

* ``GET  …/saves/?experiment=<id>`` — adlı saxlamalar + avtomatik saxlama;
* ``POST …/saves/`` — yeni adlı saxlama və ya (``autosave: true``) avtomatik
  saxlamanın üzərinə yazma;
* ``GET  …/saves/<pk>/`` — bir saxlamanın tam vəziyyəti;
* ``POST …/saves/<pk>/`` — ad / vəziyyət yeniləmə;
* ``POST …/saves/<pk>/delete/`` — silmə.
"""

from __future__ import annotations

import json

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.cache import cache
from django.db import transaction
from django.db.models import F
from django.http import JsonResponse
from django.shortcuts import get_object_or_404
from django.utils.translation import pgettext
from django.views.decorators.http import require_http_methods, require_POST

from apps.labs.models import SCIENCE_EXPERIMENTS, SCIENCE_SAVE_MAX_BYTES, SCIENCE_SAVE_MAX_PER_USER, ScienceRoomSave
from apps.labs.public import race

from ._helpers.rbac import _role_capabilities

_CTX = "labs.science_room"


def _error(message: str, status: int = 400, code: str = "invalid") -> JsonResponse:
    return JsonResponse({"success": False, "error": code, "message": message}, status=status)


def _task_count(value) -> int:
    """Avtomatik saxlamadakı yerinə yetirilmiş tapşırıqların sayı (kataloq rozeti üçün)."""
    if not isinstance(value, list):
        return 0
    return len({item for item in value if isinstance(item, str)})


def _summary(save: ScienceRoomSave) -> dict:
    data = {
        "id": save.pk,
        "experiment": save.experiment,
        "title": save.title,
        "autosave": save.is_autosave,
        "updated_at": save.updated_at.isoformat(),
        "created_at": save.created_at.isoformat(),
    }
    if save.is_autosave:
        # Siyahı sorğusu ``state``-i tam yükləmir — yalnız ``state.tasks`` açarı annotasiya olunur.
        if hasattr(save, "task_ids"):
            tasks = save.task_ids
        elif "state" not in save.get_deferred_fields() and isinstance(save.state, dict):
            tasks = save.state.get("tasks")
        else:
            tasks = None
        data["tasks_done"] = _task_count(tasks)
    return data


def _detail(save: ScienceRoomSave) -> dict:
    return {**_summary(save), "state": save.state}


def _payload(request) -> dict | None:
    try:
        data = json.loads(request.body or b"{}")
    except (ValueError, RecursionError):  # pozulmuş / həddən dərin JSON → 400, 500 yox
        return None
    return data if isinstance(data, dict) else None


def _clean_state(value):
    """``state`` lüğət olmalı və ölçü limitini keçməməlidir; xətada ``None``."""
    if not isinstance(value, dict):
        return None
    encoded = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    # Postgres jsonb NUL simvolunu (\u0000) qəbul etmir — DataError (500) əvəzinə rədd et.
    if "\\u0000" in encoded or len(encoded.encode("utf-8")) > SCIENCE_SAVE_MAX_BYTES:
        return None
    return value


def _clean_title(value) -> str:
    return " ".join(str(value or "").replace("\x00", "").split())[:120]


def profile_section_allowed(user) -> bool:
    """Bölmə bu istifadəçiyə görünürmü — sidebar ilə EYNİ qayda (``_role_capabilities``)."""
    capabilities = _role_capabilities(user, getattr(user, "profile", None))
    return "science-room" in capabilities.get("allowed_sections", ())


def race_award(request, experiment: str, tasks=(), before=()) -> dict:
    """Yarış xalı (``{"race": …}`` və ya boş) — iş artıq saxlanıb, yarışın xətası cavabı dəyişmir."""
    earned = race.record(request.user, getattr(request, "organization", None), experiment, tasks, before)
    return {"race": earned} if earned else {}


def _section_denied(request) -> JsonResponse | None:
    """API bölmənin görünürlüyü ilə qapanır (sidebar qaydası); nəticə 5 dəq keşlənir,
    çünki avtomatik saxlama bir neçə saniyədən bir gəlir."""
    key = f"labs:science-room:allowed:{request.user.pk}"
    allowed = cache.get(key)
    if allowed is None:
        allowed = profile_section_allowed(request.user)
        cache.set(key, allowed, 300)
    if not allowed:
        return _error(pgettext(_CTX, "Laboratoriya otağı sizin üçün açıq deyil."), status=403, code="forbidden")
    return None


def _write_blocked(request) -> JsonResponse | None:
    if getattr(request, "is_view_as", False):
        return _error(
            pgettext(_CTX, "Başqa istifadəçinin adından baxarkən təcrübə saxlanmır."),
            status=403,
            code="view_as",
        )
    return None


@login_required
@require_http_methods(["GET", "POST"])
def science_saves(request):
    denied = _section_denied(request)
    if denied:
        return denied
    if request.method == "GET":
        experiment = request.GET.get("experiment", "")
        qs = ScienceRoomSave.objects.filter(user=request.user)
        if experiment:
            if experiment not in SCIENCE_EXPERIMENTS:
                return _error(pgettext(_CTX, "Naməlum təcrübə."), code="experiment")
            qs = qs.filter(experiment=experiment)
        saves = list(
            qs.only("id", "experiment", "title", "is_autosave", "updated_at", "created_at").annotate(
                task_ids=F("state__tasks")
            )[:200]
        )
        autosave = None
        if experiment:
            if not getattr(request, "is_view_as", False):
                race.mark_open(request.user, getattr(request, "organization", None), experiment)
            auto = next((s for s in saves if s.is_autosave), None)
            if auto is not None:
                autosave = _detail(ScienceRoomSave.objects.get(pk=auto.pk))
        return JsonResponse(
            {
                "success": True,
                "saves": [_summary(s) for s in saves if not s.is_autosave],
                "autosaves": [_summary(s) for s in saves if s.is_autosave],
                "autosave": autosave,
            }
        )

    blocked = _write_blocked(request)
    if blocked:
        return blocked
    data = _payload(request)
    if data is None:
        return _error(pgettext(_CTX, "Sorğu oxunmadı."))
    experiment = data.get("experiment")
    if experiment not in SCIENCE_EXPERIMENTS:
        return _error(pgettext(_CTX, "Naməlum təcrübə."), code="experiment")
    state = _clean_state(data.get("state"))
    if state is None:
        return _error(pgettext(_CTX, "Təcrübənin vəziyyəti çox böyükdür və ya pozulub."), code="state")

    if data.get("autosave"):
        with transaction.atomic():
            save, _created = ScienceRoomSave.objects.select_for_update().get_or_create(
                user=request.user,
                experiment=experiment,
                is_autosave=True,
                defaults={"state": state},
            )
            before = () if _created else (save.state or {}).get("tasks")
            if not _created:
                save.state = state
                save.save(update_fields=["state", "updated_at"])
        earned = race_award(request, experiment, state.get("tasks"), before)
        return JsonResponse({"success": True, "save": _summary(save), **earned})

    title = _clean_title(data.get("title"))
    if not title:
        return _error(pgettext(_CTX, "Saxlama üçün ad yazın."), code="title")
    with transaction.atomic():
        # İstifadəçi sətri kilidlənir ki, paralel sorğular limiti birlikdə keçməsin.
        list(get_user_model().objects.select_for_update().filter(pk=request.user.pk).values_list("pk", flat=True))
        if ScienceRoomSave.objects.filter(user=request.user, is_autosave=False).count() >= SCIENCE_SAVE_MAX_PER_USER:
            return _error(
                pgettext(_CTX, "Saxlama limiti dolub. Köhnə saxlamalardan birini silin."),
                code="limit",
            )
        save = ScienceRoomSave.objects.create(user=request.user, experiment=experiment, title=title, state=state)
    return JsonResponse({"success": True, "save": _summary(save)}, status=201)


@login_required
@require_http_methods(["GET", "POST"])
def science_save_detail(request, pk: int):
    denied = _section_denied(request)
    if denied:
        return denied
    save = get_object_or_404(ScienceRoomSave, pk=pk, user=request.user)
    if request.method == "GET":
        return JsonResponse({"success": True, "save": _detail(save)})

    blocked = _write_blocked(request)
    if blocked:
        return blocked
    data = _payload(request)
    if data is None:
        return _error(pgettext(_CTX, "Sorğu oxunmadı."))
    fields = []
    if "title" in data and not save.is_autosave:
        title = _clean_title(data.get("title"))
        if not title:
            return _error(pgettext(_CTX, "Saxlama üçün ad yazın."), code="title")
        save.title = title
        fields.append("title")
    if "state" in data:
        state = _clean_state(data.get("state"))
        if state is None:
            return _error(pgettext(_CTX, "Təcrübənin vəziyyəti çox böyükdür və ya pozulub."), code="state")
        save.state = state
        fields.append("state")
    if fields:
        save.save(update_fields=[*fields, "updated_at"])
    return JsonResponse({"success": True, "save": _summary(save)})


@login_required
@require_POST
def science_save_delete(request, pk: int):
    blocked = _section_denied(request) or _write_blocked(request)
    if blocked:
        return blocked
    save = get_object_or_404(ScienceRoomSave, pk=pk, user=request.user)
    save.delete()
    return JsonResponse({"success": True})
