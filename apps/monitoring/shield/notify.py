"""Yüksək önəmli təhlükəsizlik hadisəsi → superadminlərə və RİM rəhbərinə dərhal bildiriş (in-app + push).

SOC 2026-12-15; RİM rəhbəri sahibin qərarı ilə 2026-12-16-da əlavə olunub. O, yalnız öz təşkilatının və
təşkilatsız (platforma) hadisələrin bildirişini alır — monitorinqdə gördüyü əhatə ilə eyni.

Alert-storm qoruması: eyni (hadisə tipi, IP/hesab) üçün 30 dəqiqədə bir bildiriş, ümumilikdə saatda 20.
Göndərmə Celery task-ındadır — giriş/sorğu axını bildiriş yazısını gözləmir; broker düşübsə səssiz keçir
(hadisə onsuz da cədvəldə və Prometheus sayğacındadır, ``SecurityHighEvent`` alerti ayrıca yanır).
"""

from __future__ import annotations

import logging

from django.core.cache import cache
from django.db import transaction

from core.rls import bypass_rls
from core.roles import ProfileRole

logger = logging.getLogger(__name__)

PER_SUBJECT_WINDOW = 30 * 60
GLOBAL_HOURLY_CAP = 20


def queue_notification(event_id: int) -> None:
    def _send():
        try:
            from ..tasks import notify_security_event_task

            notify_security_event_task.delay(event_id)
        except Exception:  # pragma: no cover - broker əlçatmazdır
            logger.warning("Təhlükəsizlik bildirişi növbəyə düşmədi (event=%s)", event_id, exc_info=True)

    try:
        transaction.on_commit(_send)
    except Exception:  # pragma: no cover
        _send()


def _allowed(event) -> bool:
    subject = event.ip_address or event.username_hint or getattr(event, "user_id", None) or "-"
    if not cache.add(f"shield:v1:notify:{event.event_type}:{subject}", 1, PER_SUBJECT_WINDOW):
        return False
    key = "shield:v1:notify:global"
    if cache.add(key, 1, 3600):
        return True
    try:
        return cache.incr(key) <= GLOBAL_HOURLY_CAP
    except ValueError:  # pragma: no cover
        return True


def _rim_heads(organization_id) -> list:
    """Aktiv RİM rəhbərləri (``ikt_rehber``). Hadisə təşkilata bağlıdırsa yalnız həmin təşkilatınkılar."""
    from apps.organizations.models import Membership

    memberships = Membership.objects.filter(
        is_active=True,
        organization__is_active=True,
        role__is_active=True,
        role__name=ProfileRole.IKT_REHBER,
        user__is_active=True,
    )
    if organization_id:
        memberships = memberships.filter(organization_id=organization_id)
    return [membership.user for membership in memberships.select_related("user")]


def _recipients(event) -> list:
    """Superadminlər + RİM rəhbərləri; iki yolla düşən hesab bir bildiriş alır."""
    from ..incidents import _superadmins

    return list({user.pk: user for user in [*_superadmins(), *_rim_heads(event.organization_id)]}.values())


def deliver(event_id: int) -> int:
    """Bildirişi göndər; neçə nəfərə çatdığını qaytar (0 — throttled və ya hadisə yoxdur)."""
    from apps.notifications.public import create_notification

    from ..incidents import _monitoring_link
    from ..models import SecurityEvent

    # Celery worker-də aktiv təşkilat yoxdur: bypass olmasa RLS üzvlük sətirlərini gizlədir.
    with bypass_rls():
        event = SecurityEvent.objects.select_related("user").filter(pk=event_id).first()
        if event is None or not _allowed(event):
            return 0
        recipients = _recipients(event)
    who = event.username_hint or getattr(event.user, "username", "") or ""
    parts = [event.message or event.get_event_type_display()]
    if event.ip_address:
        parts.append(f"IP: {event.ip_address}")
    if who:
        parts.append(f"Hesab: {who}")
    parts.append("Ətraflı: Sistem Monitorinqi → Təhlükəsizlik; bloklamaq üçün: Sistem idarəetməsi → IP blokları.")
    delivered = 0
    for recipient in recipients:
        try:
            create_notification(
                recipient=recipient,
                title=f"TƏHLÜKƏSİZLİK: {event.get_event_type_display()}"[:255],
                message="\n".join(parts),
                link=_monitoring_link(),
                notification_type="system",
                metadata={"security_event_id": event.pk, "severity": event.severity},
                organization=None,
            )
            delivered += 1
        except Exception:  # pragma: no cover
            logger.exception("Təhlükəsizlik bildirişi göndərilmədi (user=%s)", recipient.pk)
    return delivered
