"""«İcazəli IP-lər → İzlə»: icazəli ünvanın seçilmiş dövrdə nə etdiyi (sahib 2026-12-23).

* ``requests`` — nginx access logundan (Loki): cəmi, xəta cavabları (4xx/5xx) və son ``REQUEST_LIMIT`` sorğu. Loki
  əlçatmazdırsa ``status`` bunu açıq deyir — «sorğu yoxdur» kimi görünmür;
* ``events``   — təhlükəsizlik hadisələri, keşdə sayılıb hələ bazaya yazılmayan hissə ilə birlikdə;
* ``accounts`` / ``attempts`` — həmin ünvandan daxil olan hesablar və uğursuz cəhdlər (``ip_detail``, eyni əhatə).

Yol UI-a ``scrub_log_line``-dan keçib gedir (sirlər, tokenli yollar, şəxsi məlumat). LogQL-ə yalnız ədəddən yenidən
qurulan ünvan düşür (``_safe_network``) — bazadakı mətn sorğuya heç vaxt birbaşa yazılmır.
"""

from __future__ import annotations

import ipaddress
import re
import time
from datetime import timedelta

from django.db.models import Max, Q
from django.utils import timezone

from .clients import LokiClient
from .ip_detail import ip_detail
from .models import SecurityEvent
from .scrub import scrub_log_line
from .security_ip import IpFilter, parse_ip_filter
from .shield import allow
from .switches import current_gate, paused_message

RANGES = {"1h": 3600, "24h": 24 * 3600, "7d": 7 * 24 * 3600}
DEFAULT_RANGE = "24h"
REQUEST_LIMIT = 200
EVENT_LIMIT = 100
_PATH_MAX = 300

#: ``emsarena_main`` formatı (docker/nginx/nginx.conf). ``$remote_user`` müştərinin yazdığı mətndir və boşluq daşıya
#: bilər; dırnağı isə nginx ``\x22`` kimi yazır — ona görə sahə ilk dırnağa qədər oxunur.
_LOGQL_LINE = r'^(?P<addr>[0-9a-fA-F:.]+) peer=[^"]*"[^"]*" (?P<status>\d{3}) '
_LINE_RE = re.compile(r'^(?P<addr>[0-9a-fA-F:.]+) peer=[^"]*"(?P<request>[^"]*)" (?P<status>\d{3}) ')
_PROTOCOL_RE = re.compile(r" HTTP/[\d.]+$")


def _safe_network(raw: str):
    network = allow.parse_network(raw)
    return ipaddress.ip_network((int(network.network_address), network.prefixlen))


def _line_prefix(network) -> str:
    """Sətrin əvvəlindəki sabit hissə — ucuz mətn filtri; dəqiq uyğunluğu ``ip()`` filtri yoxlayır."""
    if network.num_addresses == 1:
        return f"{network.network_address} peer="
    text = str(network.network_address)
    if network.version == 4 and network.prefixlen >= 24:
        return text.rsplit(".", 1)[0] + "."
    first = text.split(":", 1)[0]
    return f"{first}:" if network.version == 6 and first else ""


def build_selector(raw: str) -> str:
    network = _safe_network(raw)
    prefix = _line_prefix(network)
    line_filter = f' |= "{prefix}"' if prefix else ""
    return f'{{container="emsarena-nginx"}}{line_filter} | regexp `{_LOGQL_LINE}` | addr = ip("{allow.canonical(network)}")'


def _shape(result, network) -> list[dict]:
    rows = []
    for stream in result:
        for value in stream.get("values") or []:
            try:
                ts_ns, line = int(value[0]), str(value[1])
                found = _LINE_RE.match(line)
                if found is None or ipaddress.ip_address(found["addr"]) not in network:
                    continue
            except (TypeError, ValueError, IndexError):
                continue
            method, _, path = _PROTOCOL_RE.sub("", found["request"]).partition(" ")
            rows.append(
                {
                    "_ts_ns": ts_ns,
                    "ts": ts_ns // 1_000_000,
                    "ip": found["addr"],
                    "method": method[:16],
                    "path": scrub_log_line(path[:_PATH_MAX]),
                    "status": int(found["status"]),
                }
            )
    rows.sort(key=lambda row: row["_ts_ns"], reverse=True)
    rows = rows[:REQUEST_LIMIT]
    for row in rows:
        del row["_ts_ns"]
    return rows


def _requests(raw: str, seconds: int) -> dict:
    empty = {"total": None, "errors": None, "items": [], "limit": REQUEST_LIMIT, "message": ""}
    gate = current_gate()
    if not gate.active:
        return {"status": "paused", **empty, "message": paused_message(gate)}
    selector = build_selector(raw)
    client = LokiClient()
    now_ns = time.time_ns()
    lines = client.query_range(
        selector, start_ns=now_ns - seconds * 1_000_000_000, end_ns=now_ns, limit=REQUEST_LIMIT, direction="backward"
    )
    if lines is None:
        return {"status": "degraded", **empty}
    data = {"status": "ok", **empty, "items": _shape(lines, _safe_network(raw))}
    totals = client.instant(f"sum by (status) (count_over_time({selector} [{seconds}s]))", time_ns=now_ns)
    if totals is None:  # siyahı gəldi, uzun dövrün sayı çatmadı — say «məlum deyil» qalır, 0 göstərilmir
        return data
    counts = {str((row.get("metric") or {}).get("status")): int(float(row["value"][1])) for row in totals}
    data["total"] = sum(counts.values())
    data["errors"] = sum(count for status, count in counts.items() if status[:1] in ("4", "5"))
    return data


def _events(scope, ip_filter: IpFilter):
    events = SecurityEvent.objects.filter(ip_filter.q())
    if scope.platform:
        return events
    if not scope.organization_id:
        return events.none()
    return events.filter(Q(organization_id__isnull=True) | Q(organization_id=scope.organization_id))


def last_event_at(scope, raw: str):
    """Ünvandan son təhlükəsizlik hadisəsi (siyahı sütunu — Loki-siz, bir indeksli sorğu)."""
    return _events(scope, parse_ip_filter(raw)).aggregate(last=Max("last_seen_at"))["last"]


def _event_rows(scope, ip_filter: IpFilter, since) -> list[dict]:
    events = list(
        _events(scope, ip_filter).filter(last_seen_at__gte=since).order_by("-last_seen_at", "-pk")[:EVENT_LIMIT]
    )
    pending = allow.pending_hits({(str(event.ip_address), event.event_type) for event in events})
    return [
        {
            "ip": str(event.ip_address),
            "type": str(event.get_event_type_display()),
            "severity": event.severity,
            "message": scrub_log_line(event.message),
            # Yazılmamış say ünvan + növün ən yeni sətrinə bir dəfə əlavə olunur.
            "hits": event.count + pending.pop((str(event.ip_address), event.event_type), 0),
            "last_seen": event.last_seen_at.isoformat(),
        }
        for event in events
    ]


def rule_activity(scope, rule, range_key: str) -> dict:
    range_key = range_key if range_key in RANGES else DEFAULT_RANGE
    seconds = RANGES[range_key]
    since = timezone.now() - timedelta(seconds=seconds)
    ip_filter = parse_ip_filter(rule.network)
    detail = ip_detail(scope, ip_filter, since=since)
    return {
        "range": range_key,
        "requests": _requests(rule.network, seconds),
        "events": _event_rows(scope, ip_filter, since),
        "accounts": detail["accounts"],
        "attempts": detail["attempts"],
    }


__all__ = ["DEFAULT_RANGE", "RANGES", "build_selector", "last_event_at", "rule_activity"]
