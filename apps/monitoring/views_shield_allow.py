"""«IP blokları → İcazəli IP-lər» API-ları (sahib 2026-12-23) — RİM rəhbəri və platforma superadmini.

* ``GET  ip-blocks/allow/``                 — aktiv icazələr + son bitmiş / çıxarılmışlar.
* ``POST ip-blocks/allow/create/``          — ``target`` (IP və ya kiçik şəbəkə), ``label`` (kim / nə üçün),
  ``duration`` (1d|7d|30d|permanent). Həmin ünvanın aktiv avtomatik bloku dərhal açılır.
* ``POST ip-blocks/allow/<id>/revoke/``     — siyahıdan çıxar (sətir silinmir).
* ``GET  ip-blocks/allow/<id>/activity/``   — ``range`` (1h|24h|7d): nə etdiyi (``ip_allow_activity.py``).

Giriş «IP blokları»nın qalanı ilə eynidir (``ip_block_manager_required``); hər dəyişiklik audit jurnalına və
təhlükəsizlik hadisələrinə (``ip_allow_change``) yazılır. İcazənin nəyi dəyişdiyi — ``shield/allow.py``.
"""

from __future__ import annotations

import logging

from django.http import JsonResponse
from django.utils import timezone
from django.utils.translation import pgettext
from django.views.decorators.cache import never_cache
from django.views.decorators.http import require_GET, require_POST

from .ip_allow_activity import last_event_at, rule_activity
from .ip_allow_models import IpAllowRule
from .permissions import ip_block_manager_required
from .security_ip import InvalidIpFilter
from .shield import allow
from .views_shield import _actor_ip

logger = logging.getLogger(__name__)

_CTX = "monitoring.ipallow"
ACTIVE_LIMIT = 100
HISTORY_LIMIT = 20


def _error(message: str, status: int) -> JsonResponse:
    return JsonResponse({"status": "error", "detail": message}, status=status)


def _row(rule: IpAllowRule, now) -> dict:
    return {
        "id": rule.pk,
        "network": rule.network,
        "label": rule.label,
        "permanent": rule.expires_at is None,
        "expires_at": rule.expires_at.isoformat() if rule.expires_at else None,
        "created_at": rule.created_at.isoformat(),
        "created_by": getattr(rule.created_by, "username", None),
        "revoked_at": rule.revoked_at.isoformat() if rule.revoked_at else None,
        "revoked_by": getattr(rule.revoked_by, "username", None),
        "active": rule.is_active(now),
    }


def _last_event(scope, rule: IpAllowRule) -> str | None:
    try:
        last = last_event_at(scope, rule.network)
    except InvalidIpFilter:  # şəbəkə filtri yalnız PostgreSQL-də var
        return None
    return last.isoformat() if last else None


def _audit(request, *, action: str, rule: IpAllowRule) -> None:
    from core.audit import log_action

    from .security import record_security_event

    added = action == "create"
    try:
        log_action(
            "create" if added else "update",
            user=request.user,
            obj=rule,
            resource_type="monitoring.ip_allow",
            resource_id=str(rule.pk),
            resource_repr=rule.network,
            reason=f"İcazəli IP: {action} — {rule.label}"[:500],
            request=request,
        )
    except Exception:  # pragma: no cover
        logger.exception("İcazəli IP audit yazısı alınmadı")
    until = "daimi" if rule.expires_at is None else timezone.localtime(rule.expires_at).strftime("%d.%m.%Y %H:%M")
    record_security_event(
        event_type="ip_allow_change",
        severity="medium" if added else "info",
        user=request.user,
        ip_address=_actor_ip(request),
        request=request,
        message=(
            f"İcazəli siyahıya əlavə edildi ({until}): {rule.network} — {rule.label}"
            if added
            else f"İcazəli siyahıdan çıxarıldı: {rule.network} — {rule.label}"
        ),
        dedup_extra=f"{action}{rule.pk}",
    )


@never_cache
@require_GET
@ip_block_manager_required
def ip_allow_list_api(request):
    now = timezone.now()
    people = IpAllowRule.objects.select_related("created_by", "revoked_by")
    active = list(people.filter(pk__in=allow.active_queryset(now).values("pk"))[:ACTIVE_LIMIT])
    past = people.exclude(pk__in=allow.active_queryset(now).values("pk"))[:HISTORY_LIMIT]
    scope = request.monitoring_scope
    data = {
        "items": [{**_row(rule, now), "last_event": _last_event(scope, rule)} for rule in active],
        "history": [_row(rule, now) for rule in past],
    }
    return JsonResponse({"status": "ok", "data": data})


@require_POST
@ip_block_manager_required
def ip_allow_create_api(request):
    label = " ".join((request.POST.get("label") or "").split())[:300]
    try:
        target = allow.validate_target(request.POST.get("target", ""))
        expires_at = allow.expires_for(request.POST.get("duration", ""))
        if len(label) < 3:
            raise allow.BlockRuleError(pgettext(_CTX, "Kimin üçün və nə məqsədlə olduğunu yazın (ən azı 3 simvol)."))
    except allow.BlockRuleError as error:
        return _error(str(error), 400)
    now = timezone.now()
    if allow.active_queryset(now).filter(network=target).exists():
        return _error(pgettext(_CTX, "Bu ünvan artıq icazəli siyahıdadır."), 409)
    rule = IpAllowRule.objects.create(network=target, label=label, expires_at=expires_at, created_by=request.user)
    allow.invalidate()
    lifted = allow.lift_auto_blocks(target)
    _audit(request, action="create", rule=rule)
    return JsonResponse({"status": "ok", "data": {**_row(rule, now), "lifted": lifted}})


@require_POST
@ip_block_manager_required
def ip_allow_revoke_api(request, rule_id: int):
    rule = IpAllowRule.objects.filter(pk=rule_id, revoked_at__isnull=True).first()
    if rule is None:
        return _error(pgettext(_CTX, "Aktiv icazə tapılmadı."), 404)
    rule.revoked_at = timezone.now()
    rule.revoked_by = request.user
    rule.save(update_fields=["revoked_at", "revoked_by"])
    allow.invalidate()
    _audit(request, action="revoke", rule=rule)
    return JsonResponse({"status": "ok", "data": _row(rule, timezone.now())})


@never_cache
@require_GET
@ip_block_manager_required
def ip_allow_activity_api(request, rule_id: int):
    rule = IpAllowRule.objects.select_related("created_by", "revoked_by").filter(pk=rule_id).first()
    if rule is None:
        return _error(pgettext(_CTX, "İcazə tapılmadı."), 404)
    try:
        data = rule_activity(request.monitoring_scope, rule, request.GET.get("range", ""))
    except InvalidIpFilter as error:
        return _error(str(error), 400)
    data["rule"] = _row(rule, timezone.now())
    return JsonResponse({"status": "ok", "data": data})
