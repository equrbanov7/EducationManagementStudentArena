"""«Dəyişikliklərə nəzarət» — sətrin ətraflı izahı (JSON, GET; sahib 2026-12-15).

``GET /accounts/change-oversight/detail/?rule=&user=&day=`` (``bulk`` üçün ``hour=YYYY-MM-DDTHH``). Qapı bölmənin
data qapısı ilə EYNİDİR (:func:`apps.accounts.views.change_oversight._has_access`: superadmin, RİM rəhbəri və ya
``oversight.view``); təşkilat aktiv təşkilatdır — müştəri parametri yalnız sətri seçir. YALNIZ OXU, ona görə
«başqasının adından» rejimində də işləyir (bölmənin özü kimi).
"""

from __future__ import annotations

from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from apps.accounts.services import change_oversight_detail as detail
from apps.accounts.views.change_oversight import _has_access


@never_cache
@login_required
@require_GET
def change_oversight_detail(request):
    from apps.accounts.views._helpers.tenant import _get_active_organization

    organization = _get_active_organization(request)
    if not _has_access(request, organization):
        return JsonResponse({"ok": False, "error": "forbidden"}, status=403)
    query = detail.parse_query(request.GET)
    if query is None:
        return JsonResponse({"ok": False, "error": "bad_request"}, status=400)
    response = JsonResponse(detail.build_detail(organization, query))
    response["Cache-Control"] = "private, no-store"
    return response


__all__ = ["change_oversight_detail"]
