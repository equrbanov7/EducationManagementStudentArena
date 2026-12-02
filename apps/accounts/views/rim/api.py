"""RİM oxu endpoint-ləri — axtarış və istifadəçi detalı (JSON).

Hər ikisi ``@login_required`` + ``@never_cache`` + `user.search` icazə qapılıdır.
İcazə həlli `services.rim.policy`-dədir; view yalnız sorğunu oxuyub cavabı
serializasiya edir (fail-closed: icazə yoxdursa 403).
"""

from __future__ import annotations

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.http import JsonResponse
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET

from apps.accounts.services.rim import (
    PERM_SEARCH,
    RimAccessError,
    manageable_users_queryset,
    prefetch_memberships,
    require_permission,
    resolve_actor,
    search_users,
    serialize_detail,
    serialize_row,
)

User = get_user_model()


def _error_response(exc: RimAccessError) -> JsonResponse:
    return JsonResponse(
        {"ok": False, "error": exc.reason_code, "message": exc.message},
        status=exc.status,
    )


@never_cache
@login_required
@require_GET
def rim_user_search(request):
    """Ad + soyad + ata adı (və ya email/FİN/username) ilə istifadəçi axtarışı."""
    actor = resolve_actor(request)
    try:
        payload = search_users(
            actor,
            query=request.GET.get("q", ""),
            status=request.GET.get("status", "all"),
            page=request.GET.get("page", 1),
            page_size=request.GET.get("page_size", 20),
            kind=request.GET.get("kind", ""),
            flag=request.GET.get("flag", ""),
            sort=request.GET.get("sort", ""),
            # Tab sayları yalnız istənəndə (səhifə dəyişəndə təkrar hesablanmır).
            with_counts=request.GET.get("counts") == "1",
        )
    except RimAccessError as exc:
        return _error_response(exc)

    results = payload["results"]
    # PERF-1 F-02: sətirlərin üzvlükləri bir sorğu ilə (əvvəl hər sətir ayrıca sorğu atırdı).
    prefetch_memberships(results, actor.organization if not actor.is_superadmin else None)
    return JsonResponse(
        {
            "ok": True,
            "query": payload["query"],
            "status": payload["status"],
            "kind": payload["kind"],
            "flag": payload["flag"],
            "sort": payload["sort"],
            "counts": payload["counts"],
            "page": payload["page"],
            "num_pages": payload["num_pages"],
            "total": payload["total"],
            "has_next": payload["has_next"],
            "has_previous": payload["has_previous"],
            "results": [_with_fin_match(serialize_row(user, actor), payload["fin_matches"]) for user in results],
        }
    )


def _with_fin_match(row: dict, fin_matches: dict) -> dict:
    """Sahib 2026-12-02: dəqiq FİN üzrə tapılan sətir — «FİN üzrə tapıldı · üzvlüyü yoxdur / silinib / arxiv» nişanı."""
    if row["id"] in fin_matches:
        row["fin_match"] = {"flags": fin_matches[row["id"]]}
    return row


@never_cache
@login_required
@require_GET
def rim_user_detail(request, user_id):
    """Bir istifadəçinin detal kartı (rollar, status, mümkün əməliyyatlar)."""
    actor = resolve_actor(request)
    try:
        require_permission(actor, PERM_SEARCH)
    except RimAccessError as exc:
        return _error_response(exc)

    # Hədəf aktorun idarə sahəsindən KƏNARDIRSA 404 — mövcudluq sızdırılmır.
    target = manageable_users_queryset(actor).filter(pk=user_id).first()
    fin_lookup = False
    if target is None:
        # Sahib 2026-12-02: idarə sahəsindən kənar, amma dəqiq FİN üzrə tapılan hesab (üzvlüksüz) — kart açılır.
        from apps.accounts.services.rim.fin_lookup import card_target

        target = card_target(actor, user_id)
        fin_lookup = target is not None
    if target is None:
        return JsonResponse(
            {"ok": False, "error": "target_not_found", "message": "İstifadəçi tapılmadı."},
            status=404,
        )

    card = serialize_detail(target, actor)
    card["fin_lookup"] = fin_lookup
    return JsonResponse({"ok": True, "user": card})


__all__ = ["rim_user_detail", "rim_user_search"]
