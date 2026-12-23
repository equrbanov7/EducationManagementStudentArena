"""Təhlükəsizlik hadisələri: yazma API-sı + auth siqnal qəbulediciləri.

Dublikat partlayışının qarşısı: eyni (event_type, ip, username) açarı üçün
qısa pəncərədə mövcud sətrin ``count``/``last_seen_at`` sahələri artırılır —
hər cəhd üçün yeni sətir yaranmır (alert-storm qoruması).
Heç bir parol/token/PIN məzmunu saxlanmır.
"""

from __future__ import annotations

import logging

from django.contrib.auth import get_user_model
from django.contrib.auth.signals import user_logged_in, user_login_failed
from django.core.cache import cache
from django.db.models import F
from django.dispatch import receiver
from django.utils import timezone

logger = logging.getLogger(__name__)

#: Eyni hadisənin aqreqasiya pəncərəsi (saniyə).
DEDUP_WINDOW = 15 * 60
#: Brute-force həddi: pəncərə ərzində bu qədər uğursuz cəhd → HIGH hadisə.
BRUTE_FORCE_THRESHOLD = 10


def _safe_request_info(request) -> dict:
    if request is None:
        return {}
    return {
        "path": (getattr(request, "path", "") or "")[:200],
        "method": getattr(request, "method", ""),
        "user_agent": (request.META.get("HTTP_USER_AGENT", "") or "")[:200],
    }


def _client_ip(request) -> str | None:
    """Vahid ``core.utils.get_client_ip`` helperinə həvalə (2026-09-02 audit, P2-6).

    Başlıq layihədə beş yerdə müstəqil parse olunurdu; ikisi soldan (saxta
    edilə bilən) oxuyurdu.  Artıq TƏK mənbə var: etibarlı proxy semantikası
    (sağdan ``TRUSTED_PROXY_HOPS``).
    """
    if request is None:
        return None
    from core.utils import get_client_ip

    return get_client_ip(request) or None


def record_security_event(
    *,
    event_type: str,
    severity: str = "low",
    user=None,
    username_hint: str = "",
    ip_address: str | None = None,
    request=None,
    message: str = "",
    organization=None,
    count: int = 1,
    dedup_extra: str = "",
):
    """Hadisəni yaz (dedup pəncərəsi ilə); heç vaxt exception atmır.

    ``count`` — bir yazının təmsil etdiyi hadisə sayı; ``dedup_extra`` — ayrıca sətir tələb edən fərq.
    «İcazəli IP-lər»dən gələn hadisənin mətninə icazənin adı əlavə olunur (``shield/allow.py``, 2026-12-23).

    SOC 2026-12-15: hər çağırış Prometheus sayğacını artırır (``ems_security_events_total``); YENİ yaranan
    ``high``/``critical`` hadisə superadminlərə və RİM rəhbərinə bildiriş növbəsinə düşür (``shield/notify.py``, throttled).
    """
    from core.rls_pooling import rls_worker_atomic

    from .metrics import record_shield_event
    from .models import SecurityEvent
    from .shield import allow

    record_shield_event(event_type, severity)
    try:
        dedup_key = f"monitoring:sec:{event_type}:{ip_address or '-'}:{username_hint or getattr(user, 'pk', '-')}"
        if dedup_extra:
            dedup_key += f":{dedup_extra}"
        allowed = allow.match(ip_address)
        if allowed is not None:
            # Ayrı açar: icazədən əvvəlki (işarəsiz) sətrə qarışmasın.
            dedup_key += f":allow{allowed.pk}"
            message = allow.mark(message, allowed)
        existing_id = cache.get(dedup_key)
        with rls_worker_atomic():
            if existing_id:
                updated = SecurityEvent.objects.filter(pk=existing_id).update(
                    count=F("count") + count,
                    last_seen_at=timezone.now(),
                )
                if updated:
                    _after_block_recorded(event_type, ip_address)
                    return None
            event = SecurityEvent.objects.create(
                event_type=event_type,
                severity=severity,
                user=user if getattr(user, "is_authenticated", False) else None,
                username_hint=(username_hint or "")[:150],
                ip_address=ip_address,
                request_info=_safe_request_info(request),
                message=message[:500],
                count=count,
                organization=organization,
            )
            _after_block_recorded(event_type, ip_address)
        cache.set(dedup_key, event.pk, DEDUP_WINDOW)
        if severity in ("high", "critical"):
            from .shield.notify import queue_notification

            queue_notification(event.pk)
        return event
    except Exception:  # pragma: no cover - monitorinq əsas axını yıxmamalıdır
        logger.exception("SecurityEvent yazıla bilmədi")
        return None


def _after_block_recorded(event_type: str, ip_address) -> None:
    """Sahib 2026-12-22: avtomatik blok yazılanda hesabla əlaqəli blokların sayını yoxla (``shield/repeat_block``).

    Yazı tranzaksiyası commit olunandan SONRA task-da işləyir; xəta blok yazısını heç vaxt yıxmır."""
    if event_type != "ip_blocked" or not ip_address:
        return
    try:
        from .shield.repeat_block import queue_check

        queue_check(ip_address)
    except Exception:  # pragma: no cover
        logger.warning("shield: təkrar blok yoxlaması qurulmadı", exc_info=True)


@receiver(user_login_failed, dispatch_uid="monitoring_login_failed")
def _on_login_failed(sender, credentials, request=None, **kwargs):
    username = (credentials or {}).get("username", "") or ""
    ip = _client_ip(request)
    record_security_event(
        event_type="login_failed",
        severity="low",
        username_hint=username,
        ip_address=ip,
        request=request,
        message="Uğursuz giriş cəhdi",
    )

    # Brute-force nümunəsi: eyni IP-dən pəncərə ərzində çoxlu uğursuz cəhd.
    if ip:
        counter_key = f"monitoring:bf:{ip}"
        try:
            count = cache.get(counter_key, 0) + 1
            cache.set(counter_key, count, DEDUP_WINDOW)
            if count == BRUTE_FORCE_THRESHOLD:
                record_security_event(
                    event_type="login_brute_force",
                    severity="high",
                    ip_address=ip,
                    request=request,
                    message=f"{BRUTE_FORCE_THRESHOLD}+ uğursuz giriş ({DEDUP_WINDOW // 60} dəq pəncərəsi)",
                )
        except Exception:  # pragma: no cover
            logger.exception("Brute-force sayğacı alınmadı")

    # Superadmin hesabına yönəlik uğursuz cəhd ayrıca yüksək önəmlidir.
    if username:
        User = get_user_model()
        try:
            target = User.objects.filter(username=username).only("id", "is_superuser").first()
        except Exception:  # pragma: no cover
            target = None
        if target is not None and (target.is_superuser or getattr(target, "is_superadmin", False)):
            record_security_event(
                event_type="superadmin_login_failed",
                severity="high",
                username_hint=username,
                ip_address=ip,
                request=request,
                message="Superadmin hesabına uğursuz giriş cəhdi",
            )


@receiver(user_logged_in, dispatch_uid="monitoring_superadmin_login")
def _on_login(sender, user, request=None, **kwargs):
    from core.roles import is_superadmin_user

    if is_superadmin_user(user):
        ip = _client_ip(request)
        # No client IP means no real HTTP request: a server-side script/shell
        # (e.g. test Client.force_login). Say so instead of looking like a browser login.
        message = (
            "Superadmin sistemə daxil oldu"
            if ip
            else "Superadmin sessiyası server daxilində açıldı (skript/shell, brauzer girişi deyil)"
        )
        record_security_event(
            event_type="superadmin_login",
            severity="info" if ip else "medium",
            user=user,
            ip_address=ip,
            request=request,
            message=message,
        )
