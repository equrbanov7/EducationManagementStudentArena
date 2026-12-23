"""Hücum qalxanı middleware-i — blok yoxlaması + kəşfiyyat/zərərli yük aşkarlanması (SOC 2026-12-15).

Sıra: ``MetricsMiddleware``-dən dərhal sonra, sessiya/auth/DB işindən ƏVVƏL — bloklanmış IP-nin sorğusu
ucuz 403 alır (yalnız keş oxusu), kəşfiyyat yolu (``/wp-login.php``, ``/.env``…) tətbiqə çatmadan 404.

Axın:

1. Sağlamlıq yolları (``/ping/``, ``/health…``, ``/metrics/``) — toxunulmur (konteyner yoxlamaları).
2. Əl ilə blok (``IpBlockRule``, sahib seçir: saat / gün / daimi) → 403. Universitet şəbəkəsinə də şamil olur.
3. Avtomatik blok (xal sistemi, ``blocklist.py``) → 403. Daxili şəbəkəyə HEÇ VAXT şamil olmur.
4. Kəşfiyyat yolu → hadisə + 3 xal + 404. Zərərli yük → hadisə (+ anonimdirsə 2 xal), sorğu davam edir.
5. Cavab 404-dürsə və sorğu anonimdirsə — 404 seli sayğacı (yol təxmin edən skaner).

«İcazəli IP-lər» (``allow.py``, sahib 2026-12-23) yalnız 2 və 3-dən azaddır; 4 və 5 onlar üçün də işləyir.

WebSocket (ASGI) yolu bu middleware-dən keçmir — orada ``apps.accounts.ws_gate`` eyni ``blocked_reason``-u çağırır.
"""

from __future__ import annotations

import logging
import time

from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse, HttpResponseNotFound

from . import allow, blocklist, manual
from .rules import classify

logger = logging.getLogger(__name__)

_HEALTH_PREFIXES = ("/ping/", "/health", "/healthz", "/metrics/", "/readyz", "/livez")
_HIT_LOG_WINDOW = 15 * 60

BLOCKED_TEXT = (
    "403 — Bu IP ünvanından sorğular təhlükəsizlik səbəbi ilə müvəqqəti qəbul edilmir.\n"
    "Requests from this IP address are temporarily blocked for security reasons.\n"
    "Səhv olduğunu düşünürsünüzsə, universitetin İT xidmətinə müraciət edin.\n"
)


def _client_ip(request) -> str | None:
    from core.utils import get_client_ip

    return blocklist.normalize_ip(get_client_ip(request))


def _has_session(request) -> bool:
    return bool(request.COOKIES.get(getattr(settings, "SESSION_COOKIE_NAME", "sessionid")))


def blocked_reason(ip: str | None) -> tuple[str, float | None] | None:
    """Bu IP bloklanıbmı? ``("manual"|"auto", until_ts | None)`` — ws_gate da işlədir.

    İcazəli siyahı yalnız blok TAPILANDA soruşulur — adi sorğuda əlavə keş oxusu yoxdur."""
    if not blocklist.enabled() or not ip:
        return None
    denied = None
    rule = manual.match(ip)
    if rule is not None:
        denied = "manual", rule[1]
    else:
        block = blocklist.is_blocked(ip)
        if block is not None:
            denied = "auto", block.until
    if denied is None or allow.match(ip) is not None:
        return None
    return denied


def _record(event_type: str, severity: str, *, ip, request, message: str) -> None:
    from ..metrics import record_shield_event
    from ..security import record_security_event

    count = 1
    if allow.match(ip) is not None:
        # Adi IP iki kəşfiyyat sorğusundan sonra bloklanır; icazəli skaner isə dayanmır — baza yazısı seyrəldilir.
        count = allow.take_hits(ip, event_type)
        if not count:
            record_shield_event(event_type, severity)
            return
    record_security_event(
        event_type=event_type, severity=severity, ip_address=ip, request=request, message=message, count=count
    )


def _record_block(block, request, *, signal: str) -> None:
    from ..metrics import record_shield_block
    from ..security import record_security_event

    record_shield_block(signal)
    minutes = max(1, int((block.until - block.blocked_at) // 60))
    record_security_event(
        event_type="ip_blocked",
        severity="high",
        ip_address=block.ip,
        request=request,
        message=f"IP {minutes} dəqiqəlik avtomatik bloklandı ({block.level}-ci dəfə). Səbəb: {block.reason}"[:500],
    )


class AttackShieldMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not blocklist.enabled():
            return self.get_response(request)
        path = request.path_info or request.path or "/"
        if path.startswith(_HEALTH_PREFIXES):
            return self.get_response(request)

        ip = _client_ip(request)
        denied = blocked_reason(ip)
        if denied is not None:
            return self._blocked_response(request, ip, denied)

        match = classify(path, request.META.get("QUERY_STRING", ""))
        if match is not None:
            response = self._handle_match(request, ip, match)
            if response is not None:
                return response

        response = self.get_response(request)
        if response.status_code == 404 and ip and not _has_session(request) and blocklist.count_404(ip):
            _record("scan_404_flood", "medium", ip=ip, request=request, message="5 dəqiqədə çoxlu 404 — yol təxmini")
            block = blocklist.add_strike(ip, "scan_404_flood", reason="404 seli")
            if block is not None:
                _record_block(block, request, signal="scan_404_flood")
        return response

    def _handle_match(self, request, ip, match):
        if match.kind == "probe":
            _record("attack_probe", "medium", ip=ip, request=request, message=f"Kəşfiyyat yolu: {match.sample}")
            block = blocklist.add_strike(ip, "probe", reason=f"kəşfiyyat skanı ({match.sample[:80]})")
            if block is not None:
                _record_block(block, request, signal="probe")
            return HttpResponseNotFound("Not Found", content_type="text/plain; charset=utf-8")
        # Zərərli yük: sorğu davam edir; yalnız anonim sorğuda xal (axtarışda «union select» yazan tələbə sınmasın).
        _record(
            "attack_payload",
            "medium",
            ip=ip,
            request=request,
            message=f"İmza «{match.signature}»: {match.sample}",
        )
        if not _has_session(request):
            block = blocklist.add_strike(ip, "payload", reason=f"zərərli sorğu ({match.signature})")
            if block is not None:
                _record_block(block, request, signal="payload")
                return self._blocked_response(request, ip, ("auto", block.until), log_hit=False)
        return None

    def _blocked_response(self, request, ip, denied, *, log_hit: bool = True):
        from ..metrics import record_blocked_request

        kind, until = denied
        record_blocked_request(kind)
        if log_hit:
            try:
                first = cache.add(f"shield:v1:hitlog:{ip}", 1, _HIT_LOG_WINDOW)
            except Exception:  # pragma: no cover
                first = False
            if first:
                from ..security import record_security_event

                record_security_event(
                    event_type="blocked_ip_hit",
                    severity="low",
                    ip_address=ip,
                    request=request,
                    message=("Əl ilə" if kind == "manual" else "Avtomatik") + " bloklanmış IP-dən sorğu rədd edildi",
                )
        response = HttpResponse(BLOCKED_TEXT, status=403, content_type="text/plain; charset=utf-8")
        response["Cache-Control"] = "no-store"
        if until:
            response["Retry-After"] = str(max(1, int(until - time.time())))
        return response
