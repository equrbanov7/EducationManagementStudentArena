"""Giriş analitikası — parol çiləmə, hesaba paylanmış hücum, uğursuzluqdan sonra uğur, «admin» tələsi.

MITRE ATT&CK T1110.003 (password spraying) / T1110.004 (credential stuffing) aşkarlanması, SOC 2026-12-15.
Mövcud qoruma (``apps/accounts/views/auth`` limitləri + ``security.py`` brute-force) GİRİŞİ MƏHDUDLAŞDIRIR;
bu modul isə NÜMUNƏNİ tanıyıb hadisə + bildiriş yaradır. Heç nə bloklamır — yalnız mövcud olmayan
klassik hesab adlarına («admin», «root»…) giriş xal yazır (``blocklist.WEIGHTS['decoy_login']``).
Data mərkəzi IP-si (``datacenter.py``) isə ilk «admin» girişində və ya parol çiləməsində dərhal bloklanır.

Keşdə yalnız istifadəçi adının qısa SHA-256 həşi saxlanır (açıq ad yox), parol heç vaxt toxunulmur.
"""

from __future__ import annotations

import hashlib
import logging

from django.contrib.auth import get_user_model
from django.contrib.auth.signals import user_logged_in, user_login_failed
from django.core.cache import cache
from django.dispatch import receiver

from . import blocklist
from .rules import is_decoy_username

logger = logging.getLogger(__name__)

SPRAY_WINDOW = 10 * 60
SPRAY_THRESHOLD = 10  # bir IP → 10 fərqli hesab adı / 10 dəq
TARGET_WINDOW = 60 * 60
TARGET_IP_THRESHOLD = 5  # bir hesab → 5 fərqli IP / 1 saat
SUCCESS_AFTER_FAILURES = 5  # 1 saatda 5+ uğursuz cəhddən sonra uğur
_MAX_SET = 64


def _digest(text: str) -> str:
    return hashlib.sha256((text or "").strip().lower().encode("utf-8")).hexdigest()[:16]


def _add_to_set(key: str, member: str, ttl: int) -> int:
    """Keşdəki kiçik çoxluğa üzv əlavə et; ölçünü qaytar (yarış halında təxmini — heuristikdir)."""
    members = list(cache.get(key) or [])
    if member not in members:
        members.append(member)
        cache.set(key, members[-_MAX_SET:], ttl)
    return len(members)


def _record(**kwargs):
    from ..security import record_security_event

    return record_security_event(**kwargs)


def _client_ip(request):
    from core.utils import get_client_ip

    return blocklist.normalize_ip(get_client_ip(request)) if request is not None else None


@receiver(user_login_failed, dispatch_uid="shield_login_failed")
def on_login_failed(sender, credentials, request=None, **kwargs):
    if not blocklist.enabled():
        return
    try:
        username = ((credentials or {}).get("username") or "").strip()
        ip = _client_ip(request)
        user_key = _digest(username) if username else ""
        if user_key:
            failures_key = f"shield:v1:fails:{user_key}"
            if not cache.add(failures_key, 1, TARGET_WINDOW):
                cache.incr(failures_key)
        if ip and user_key:
            distinct = _add_to_set(f"shield:v1:spray:{ip}", user_key, SPRAY_WINDOW)
            if distinct == SPRAY_THRESHOLD:
                _record(
                    event_type="credential_spray",
                    severity="high",
                    ip_address=ip,
                    request=request,
                    message=f"Bir IP-dən {SPRAY_THRESHOLD}+ fərqli hesaba uğursuz giriş ({SPRAY_WINDOW // 60} dəq)",
                )
                # Adi IP üçün xal yoxdur (WEIGHTS-də yoxdur); data mərkəzi IP-si isə dərhal bloklanır (datacenter.py).
                _strike(ip, "credential_spray", "parol çiləmə", request)
            ips = _add_to_set(f"shield:v1:target:{user_key}", ip, TARGET_WINDOW)
            if ips == TARGET_IP_THRESHOLD:
                _record(
                    event_type="account_targeted",
                    severity="high",
                    username_hint=username,
                    ip_address=ip,
                    request=request,
                    message=f"Bir hesaba {TARGET_IP_THRESHOLD}+ fərqli IP-dən uğursuz giriş ({TARGET_WINDOW // 60} dəq)",
                )
        if username and is_decoy_username(username):
            from core.rls_pooling import rls_worker_atomic

            with rls_worker_atomic():
                exists = get_user_model().objects.filter(username__iexact=username).exists()
            if not exists:
                _record(
                    event_type="decoy_login",
                    severity="medium",
                    username_hint=username,
                    ip_address=ip,
                    request=request,
                    message="Sistemdə olmayan klassik hesab adı ilə giriş (bot imzası)",
                )
                _strike(ip, "decoy_login", f"«{username[:40]}» hesabına bot girişi", request)
    except Exception:  # pragma: no cover - analitika girişi heç vaxt yıxmamalıdır
        logger.exception("shield: login analitikası alınmadı")


def _strike(ip, signal: str, reason: str, request) -> None:
    block = blocklist.add_strike(ip, signal, reason=reason)
    if block is None:
        return
    from ..metrics import record_shield_block

    record_shield_block(signal)
    _record(
        event_type="ip_blocked",
        severity="high",
        ip_address=ip,
        request=request,
        message=f"IP avtomatik bloklandı ({block.level}-ci dəfə). Səbəb: {block.reason}"[:500],
    )


@receiver(user_logged_in, dispatch_uid="shield_login_success")
def on_login_success(sender, user, request=None, **kwargs):
    if not blocklist.enabled():
        return
    try:
        keys = {_digest(value) for value in (user.get_username(), getattr(user, "email", "")) if value}
        failures = 0
        for key in keys:
            failures = max(failures, int(cache.get(f"shield:v1:fails:{key}") or 0))
        if failures >= SUCCESS_AFTER_FAILURES:
            _record(
                event_type="login_after_failures",
                severity="high",
                user=user,
                username_hint=user.get_username(),
                ip_address=_client_ip(request),
                request=request,
                message=f"{failures} uğursuz cəhddən sonra uğurlu giriş — hesab ələ keçirilmiş ola bilər, yoxlayın",
            )
        cache.delete_many([f"shield:v1:fails:{key}" for key in keys])
    except Exception:  # pragma: no cover
        logger.exception("shield: uğurlu giriş analitikası alınmadı")
