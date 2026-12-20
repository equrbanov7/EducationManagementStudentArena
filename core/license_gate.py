"""Lisenziya qapısı middleware — icazəsiz quraşdırmanı aşkarlayır və (enforce rejimində) bağlayır.

Rejimlər (`settings.LICENSE_MODE`):
  * ``off``     — heç nə etmir (dev / test / CI üçün defolt).
  * ``monitor`` — bağlamır, yalnız log + metrika + canary (xəbərdarlıq).
  * ``enforce`` — icazəsizdirsə bütün sorğulara 503 qaytarır (prod .env-də qoyulur).

İcazə BİR DƏFƏ (proses başında) hesablanır: nişan imzası düzgündür, vaxtı keçməyib və
nişandakı host == ``settings.LICENSE_HOST``. Bu, sorğudan asılı deyil — ona görə sağlamlıq
yoxlaması (Host: 127.0.0.1) icazəli prod-da da keçir, deploy özü-özünü kəsmir.

İcazəli prosesdə, kənar (loopback olmayan) Host başqa domendirsə, həmin sorğu bloklanır:
tam .env oğurlanıb başqa domendə qaldırılsa, nişan bizim host-a bağlı olduğu üçün istifadəçi
sorğuları 503 alır və bizə canary gəlir.

Təhlükəsiz uğursuzluq: nişan yoxdursa/yanlışdırsa prod-da yeni konteynerlər 503 verir → sağlamlıq
yoxlaması keçmir → rolling deploy LƏĞV olur, köhnə konteynerlər işləməyə davam edir (kəsinti yox).
"""

from __future__ import annotations

import json
import logging
import socket
import threading
import urllib.request

from django.conf import settings
from django.core.exceptions import DisallowedHost, MiddlewareNotUsed
from django.http import HttpResponse
from django.template.loader import render_to_string

from core.licensing import InvalidLicense, load_public_key, verify_license

logger = logging.getLogger("ems.licensing")

# Host başlığının bu dəyərləri daxili sayılır — kənar-domen yoxlamasından azaddır (sağlamlıq
# yoxlaması, konteyner adı, daxili prob-lar). Port ayrıca kəsilir.
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1", "nginx", "app", "testserver"})

_BEACON_SENT = threading.Event()


def _send_canary(url: str, reason: str, served_host: str) -> None:
    """İcazəsiz işə düşməni sahibin serverinə bildirir — proses başına BİR dəfə, best-effort."""
    if not url or _BEACON_SENT.is_set():
        return
    _BEACON_SENT.set()
    payload = json.dumps(
        {
            "reason": reason,
            "configured_host": getattr(settings, "LICENSE_HOST", ""),
            "served_host": served_host,
            "node": socket.gethostname(),
        }
    ).encode()

    def _fire() -> None:
        try:
            request = urllib.request.Request(  # noqa: S310 — sabit https URL, settings-dən
                url,
                data=payload,
                method="POST",
                headers={"Content-Type": "application/json", "User-Agent": "ems-license-canary"},
            )
            urllib.request.urlopen(request, timeout=4)  # nosec B310
        except Exception:  # noqa: BLE001 — tələ heç vaxt tətbiqi pozmamalıdır
            logger.warning("lisenziya canary göndərilmədi (həll: %s)", reason)

    threading.Thread(target=_fire, name="license-canary", daemon=True).start()


class LicenseGateMiddleware:
    """İcazəli quraşdırmanı yoxlayır; prosesin ömrü boyu bir dəfə qiymətləndirir."""

    def __init__(self, get_response):
        self.get_response = get_response
        self.mode = getattr(settings, "LICENSE_MODE", "off")
        self.canary_url = getattr(settings, "LICENSE_CANARY_URL", "")
        self.expected_host = getattr(settings, "LICENSE_HOST", "")
        self._authorized, self._reason = self._evaluate()
        if self.mode == "off":
            raise MiddlewareNotUsed
        if not self._authorized:
            logger.critical("lisenziya YOXLAMASI keçmədi (rejim=%s): %s", self.mode, self._reason)
            _send_canary(self.canary_url, self._reason, served_host="")

    def _evaluate(self) -> tuple[bool, str]:
        public_key_raw = getattr(settings, "LICENSE_PUBLIC_KEY", "")
        token = getattr(settings, "LICENSE_TOKEN", "")
        if not public_key_raw:
            return False, "açıq açar konfiqurasiya olunmayıb"
        if not self.expected_host:
            return False, "LICENSE_HOST konfiqurasiya olunmayıb"
        try:
            public_key = load_public_key(public_key_raw)
            lic = verify_license(token, public_key)
        except InvalidLicense as error:
            return False, str(error)
        if lic.host != self.expected_host:
            return False, f"nişan host-u ({lic.host}) LICENSE_HOST ({self.expected_host}) ilə uyğun deyil"
        return True, "ok"

    def __call__(self, request):
        if not self._authorized:
            return self._deny(request, self._reason, served_host="")
        try:
            served_host = request.get_host().split(":", 1)[0].lower()
        except DisallowedHost:
            # Host ALLOWED_HOSTS-da deyil — onsuz da icazəsiz; Django 400-dən əvvəl biz kəsirik.
            return self._deny(request, "icazəsiz host başlığı", served_host="?")
        if served_host not in _LOOPBACK_HOSTS and served_host != self.expected_host.lower():
            return self._deny(request, f"kənar host: {served_host}", served_host=served_host)
        return self.get_response(request)

    def _deny(self, request, reason: str, served_host: str):
        if self.mode == "monitor":
            if served_host:
                logger.warning("lisenziya monitor: %s", reason)
                _send_canary(self.canary_url, reason, served_host)
            return self.get_response(request)
        _send_canary(self.canary_url, reason, served_host)
        try:
            from core.metrics import license_block_total

            license_block_total.inc()
        except Exception:  # noqa: BLE001 — metrika tətbiqi bloklamamalıdır
            pass
        body = render_to_string("licensing/unlicensed.html", {"brand": getattr(settings, "SITE_BRAND_NAME", "")})
        return HttpResponse(body, status=503, content_type="text/html; charset=utf-8")
