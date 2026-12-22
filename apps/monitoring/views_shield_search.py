"""«IP blokları» — filtrlər, «Riskli hesablar» və sətir əməlləri (sahib 2026-12-22).

* ``GET  ip-blocks/search/``  — ``q``, ``group``, ``period`` (24h|7d|30d), ``kind`` (all|manual|auto), ``warned``,
  ``page``, ``risky_page`` → ``{blocks, risky, actions}`` (``ip_block_search.py``).
* ``GET  ip-blocks/groups/``  — qrup seçicisi (``q`` → ``{results: [{id, text}]}``).
* ``POST ip-blocks/warn/``    — bir nəfərə xəbərdarlıq (``user``, ``title``, ``message``) — «Bildiriş göndər»in
  «Bir nəfərə» yolu ilə eyni (hüquq, əhatə, audit) — ``apps.accounts.public.send_person_warning``.

Giriş: səhifənin özü kimi — superadmin və RİM rəhbəri (``ip_block_manager_required``), view-as heç vaxt.
"""

from __future__ import annotations

from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from .ip_block_search import Filters, search_blocks, search_groups
from .permissions import ip_block_manager_required


@never_cache
@require_GET
@ip_block_manager_required
def ip_block_search_api(request):
    from apps.accounts.public import account_block_url, can_warn_person

    data = search_blocks(Filters.from_query(request.GET), request.monitoring_scope)
    data["actions"] = {"can_warn": can_warn_person(request), "block_url": account_block_url(request)}
    return JsonResponse({"status": "ok", "data": data})


@never_cache
@require_GET
@ip_block_manager_required
def ip_block_groups_api(request):
    query = (request.GET.get("q") or "").strip()[:100]
    return JsonResponse({"results": search_groups(query, request.monitoring_scope)})


@require_POST
@ip_block_manager_required
def ip_block_warn_api(request):
    from apps.accounts.public import PersonWarningError, send_person_warning

    try:
        person = send_person_warning(
            request,
            person_id=request.POST.get("user"),
            title=request.POST.get("title", ""),
            message=request.POST.get("message", ""),
        )
    except PersonWarningError as error:
        return JsonResponse({"status": "error", "detail": str(error)}, status=400)
    return JsonResponse({"status": "ok", "data": {"user": person.pk, "username": person.get_username()}})
