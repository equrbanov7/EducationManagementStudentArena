"""«Sistem idarəetməsi → IP blokları» API-ları (sahib 2026-12-15) — RİM rəhbəri və platforma superadmini.

* ``GET  ip-blocks/``                 — əl ilə qaydalar (aktiv + son tarixçə), avtomatik bloklar, son 24 saatın
  hücum mənbələri (``SecurityEvent``), son 15 dəqiqənin ən aktiv IP-ləri (nginx logu, Loki; ``?traffic=1``).
* ``GET  ip-blocks/detail/?ip=``      — bir IP / şəbəkədən daxil olan hesablar, uğursuz cəhdlər, hadisələr (ip_detail.py).
* ``POST ip-blocks/create/``          — ``target`` (IP/CIDR), ``duration`` (1h|6h|24h|7d|30d|permanent), ``reason``.
* ``POST ip-blocks/<id>/revoke/``     — əl ilə bloku aç.
* ``POST ip-blocks/auto/unblock/``    — avtomatik bloku aç (``ip``).

Hər dəyişiklik audit jurnalına (``core.audit.log_action``) və təhlükəsizlik hadisələrinə (``ip_block_manual``) yazılır.
«İcazəli IP-lər» — ``views_shield_allow.py``. Özünü kilidləmə qoruması ``shield/manual.validate_target``-dadır.
"""

from __future__ import annotations

import logging
import time
from datetime import timedelta

from django.conf import settings
from django.db.models import Count, Max, Sum
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET, require_POST

from .ip_block_models import IpBlockRule
from .ip_detail import ip_detail
from .models import SecurityEvent, SecurityEventType
from .permissions import ip_block_manager_required
from .security_ip import InvalidIpFilter, parse_ip_filter
from .shield import allow, blocklist, manual

logger = logging.getLogger(__name__)

HISTORY_LIMIT = 50
ATTACKERS_LIMIT = 20
AUTO_HISTORY_DAYS = 30
TRAFFIC_MINUTES = 15
_ATTACK_TYPES = (
    "attack_probe",
    "attack_payload",
    "scan_404_flood",
    "ip_blocked",
    "blocked_ip_hit",
    "credential_spray",
    "account_targeted",
    "decoy_login",
    "login_brute_force",
    "login_failed",
)
_NGINX_LINE = r'^(?P<ip>[0-9a-fA-F:.]+) peer=\S+ - \S+ \[[^\]]+\] "[^"]*" (?P<status>\d{3}) '


def _actor_ip(request) -> str | None:
    from core.utils import get_client_ip

    return blocklist.normalize_ip(get_client_ip(request))


def _rule_row(rule: IpBlockRule, now) -> dict:
    return {
        "id": rule.pk,
        "network": rule.network,
        "reason": rule.reason,
        "permanent": rule.expires_at is None,
        "expires_at": rule.expires_at.isoformat() if rule.expires_at else None,
        "created_at": rule.created_at.isoformat(),
        "created_by": getattr(rule.created_by, "username", None),
        "revoked_at": rule.revoked_at.isoformat() if rule.revoked_at else None,
        "revoked_by": getattr(rule.revoked_by, "username", None),
        "active": rule.is_active(now),
    }


def _attackers(since) -> list[dict]:
    rows = (
        SecurityEvent.objects.filter(last_seen_at__gte=since, ip_address__isnull=False, event_type__in=_ATTACK_TYPES)
        .values("ip_address")
        .annotate(hits=Sum("count"), kinds=Count("event_type", distinct=True), last_seen=Max("last_seen_at"))
        .order_by("-hits")[:ATTACKERS_LIMIT]
    )
    items = []
    for row in rows:
        ip = row["ip_address"]
        types = list(
            SecurityEvent.objects.filter(ip_address=ip, last_seen_at__gte=since, event_type__in=_ATTACK_TYPES)
            .order_by("event_type")  # Meta.ordering (last_seen_at) DISTINCT-ə qatılıb növü təkrarlayırdı
            .values_list("event_type", flat=True)
            .distinct()[:6]
        )
        labels = dict(SecurityEventType.choices)
        items.append(
            {
                "ip": ip,
                "hits": int(row["hits"] or 0),
                "types": [str(labels.get(code, code)) for code in types],
                "last_seen": row["last_seen"].isoformat(),
                "internal": blocklist.is_exempt(ip),
                "blocked": allow.is_effectively_blocked(ip),
                "allowed": allow.match(ip) is not None,
            }
        )
    return items


def _auto_history(since) -> list[dict]:
    """Avtomatik blokların tarixçəsi (sahib 2026-12-17: «bildirişdə bloklanan IP görünür, burada yoxdur»).

    Aktiv blok yalnız keşdədir və müddəti (defolt 15 dəq) bitəndə siyahıdan itir; hər blok həm də ``ip_blocked``
    hadisəsi kimi bazada qalır — bildirişin mənbəyi də odur."""
    events = SecurityEvent.objects.filter(
        event_type="ip_blocked", ip_address__isnull=False, last_seen_at__gte=since
    ).order_by("-last_seen_at")[:HISTORY_LIMIT]
    # Sahib 2026-12-22: bu ünvana görə avtomatik xəbərdarlıq almış hesablar (shield/repeat_block.py).
    warned = _warned_users(since)
    return [
        {
            "ip": event.ip_address,
            "reason": event.message,
            "count": event.count,
            "last_seen": event.last_seen_at.isoformat(),
            "blocked": allow.is_effectively_blocked(event.ip_address),
            "warned": warned.get(str(event.ip_address), []),
        }
        for event in events
    ]


def _warned_users(since) -> dict[str, list[str]]:
    from .shield.repeat_block import warned_users_by_ip

    try:
        return warned_users_by_ip(since)
    except Exception:  # pragma: no cover - nişan olmasa da tarixçə görünsün
        logger.warning("shield: xəbərdarlıq nişanları oxunmadı", exc_info=True)
        return {}


def _traffic() -> dict:
    """Son 15 dəqiqədə ən çox sorğu göndərən IP-lər (nginx access log → Loki). Monitorinq söndürülübsə boş."""
    from .clients import LokiClient
    from .switches import current_gate

    gate = current_gate()
    if not gate.active:
        return {"status": "paused", "items": []}
    selector = '{container="emsarena-nginx"} | regexp `' + _NGINX_LINE + "`"
    window = f"[{TRAFFIC_MINUTES}m]"
    client = LokiClient()
    now_ns = time.time_ns()
    total = client.instant(f"topk(20, sum by (ip) (count_over_time({selector} {window})))", time_ns=now_ns)
    if total is None:
        return {"status": "degraded", "items": []}
    errors = client.instant(f"sum by (ip) (count_over_time({selector} | status >= 400 {window}))", time_ns=now_ns) or []
    error_map = {row.get("metric", {}).get("ip"): float(row.get("value", [0, 0])[1]) for row in errors}
    items = []
    for row in total:
        ip = (row.get("metric") or {}).get("ip")
        if not ip:
            continue
        count = float((row.get("value") or [0, 0])[1])
        items.append(
            {
                "ip": ip,
                "requests": int(count),
                "per_minute": round(count / TRAFFIC_MINUTES, 1),
                "errors": int(error_map.get(ip, 0)),
                "internal": blocklist.is_exempt(ip),
                "blocked": allow.is_effectively_blocked(ip),
                "allowed": allow.match(ip) is not None,
            }
        )
    items.sort(key=lambda item: item["requests"], reverse=True)
    return {"status": "ok", "items": items, "minutes": TRAFFIC_MINUTES}


@require_GET
@ip_block_manager_required
def ip_blocks_api(request):
    now = timezone.now()
    rules = list(IpBlockRule.objects.select_related("created_by", "revoked_by").order_by("-created_at")[:200])
    active = [_rule_row(rule, now) for rule in rules if rule.is_active(now)]
    history = [_rule_row(rule, now) for rule in rules if not rule.is_active(now)][:HISTORY_LIMIT]
    data = {
        "manual": active,
        "history": history,
        "auto": [block.as_dict() for block in blocklist.active_blocks()],
        "auto_history": _auto_history(now - timedelta(days=AUTO_HISTORY_DAYS)),
        "attackers": _attackers(now - timedelta(hours=24)),
        "durations": list(manual.DURATION_CHOICES),
        "my_ip": _actor_ip(request),
        "shield": {
            "enabled": blocklist.enabled(),
            "auto_block": blocklist.blocking_enabled(),
            "threshold": blocklist.block_threshold(),
            "window_seconds": blocklist.strike_window(),
            "durations_seconds": list(blocklist.block_durations()),
        },
    }
    if request.GET.get("traffic") == "1":
        data["traffic"] = _traffic()
    return JsonResponse({"status": "ok", "data": data})


@require_GET
@ip_block_manager_required
def ip_block_detail_api(request):
    """IP-yə klik → həmin ünvandan kim daxil olub (sahib 2026-12-16)."""
    try:
        ip_filter = parse_ip_filter(request.GET.get("ip"))
    except InvalidIpFilter as error:
        return JsonResponse({"status": "error", "detail": str(error)}, status=400)
    if ip_filter is None:
        return JsonResponse({"status": "error", "detail": "IP ünvanı göstərilməyib."}, status=400)
    data = ip_detail(request.monitoring_scope, ip_filter)
    address = str(ip_filter.network.network_address)
    data.update(
        ip=ip_filter.normalized,
        internal=blocklist.is_exempt(address),
        blocked=allow.is_effectively_blocked(address),
        allowed=allow.match(address) is not None,
        own=address == _actor_ip(request),
    )
    return JsonResponse({"status": "ok", "data": data})


def _audit(request, *, action: str, rule: IpBlockRule | None, target: str, reason: str) -> None:
    from core.audit import log_action

    from .security import record_security_event

    try:
        log_action(
            "update" if action == "revoke" else "create",
            user=request.user,
            obj=rule,
            resource_type="monitoring.ip_block",
            resource_id=str(getattr(rule, "pk", "") or target),
            resource_repr=target[:500],
            reason=f"IP blok: {action} — {reason}"[:500],
            request=request,
        )
    except Exception:  # pragma: no cover
        logger.exception("IP blok audit yazısı alınmadı")
    record_security_event(
        event_type="ip_block_manual",
        severity="info",
        user=request.user,
        ip_address=_actor_ip(request),
        request=request,
        message=f"{'Bloklandı' if action != 'revoke' else 'Blok açıldı'}: {target} — {reason}"[:500],
    )


@require_POST
@ip_block_manager_required
def ip_block_create_api(request):
    reason = (request.POST.get("reason") or "").strip()
    try:
        target = manual.validate_target(
            request.POST.get("target", ""),
            actor_ip=_actor_ip(request),
            internal_networks=getattr(settings, "INTERNAL_NETWORKS", []),
        )
        expires_at = manual.expires_for(request.POST.get("duration", ""))
        if len(reason) < 3:
            raise manual.BlockRuleError("Səbəbi yazın (ən azı 3 simvol).")
        allow.refuse_block(target)
    except manual.BlockRuleError as error:
        return JsonResponse({"status": "error", "detail": str(error)}, status=400)
    now = timezone.now()
    duplicate = IpBlockRule.objects.filter(network=target, revoked_at__isnull=True).exclude(expires_at__lte=now).first()
    if duplicate is not None:
        return JsonResponse({"status": "error", "detail": "Bu ünvan üçün aktiv blok artıq var."}, status=409)
    rule = IpBlockRule.objects.create(
        network=target, reason=reason[:300], expires_at=expires_at, created_by=request.user
    )
    manual.invalidate()
    _audit(request, action="create", rule=rule, target=target, reason=reason)
    return JsonResponse({"status": "ok", "data": _rule_row(rule, now)})


@require_POST
@ip_block_manager_required
def ip_block_revoke_api(request, rule_id: int):
    rule = IpBlockRule.objects.filter(pk=rule_id, revoked_at__isnull=True).first()
    if rule is None:
        return JsonResponse({"status": "error", "detail": "Aktiv blok tapılmadı."}, status=404)
    rule.revoked_at = timezone.now()
    rule.revoked_by = request.user
    rule.save(update_fields=["revoked_at", "revoked_by"])
    manual.invalidate()
    _audit(request, action="revoke", rule=rule, target=rule.network, reason=rule.reason)
    return JsonResponse({"status": "ok", "data": _rule_row(rule, timezone.now())})


@require_POST
@ip_block_manager_required
def ip_block_auto_unblock_api(request):
    ip = blocklist.normalize_ip(request.POST.get("ip"))
    if ip is None:
        return JsonResponse({"status": "error", "detail": "Yanlış IP ünvanı."}, status=400)
    existed = blocklist.unblock_ip(ip)
    _audit(request, action="revoke", rule=None, target=ip, reason="avtomatik blok əl ilə açıldı")
    return JsonResponse({"status": "ok", "data": {"ip": ip, "was_blocked": existed}})
