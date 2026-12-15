"""Yüksək önəmli təhlükəsizlik hadisəsi → superadminlərə dərhal bildiriş (in-app + push), SOC 2026-12-15.

Alert-storm qoruması: eyni (hadisə tipi, IP/hesab) üçün 30 dəqiqədə bir bildiriş, ümumilikdə saatda 20.
Göndərmə Celery task-ındadır — giriş/sorğu axını bildiriş yazısını gözləmir; broker düşübsə səssiz keçir
(hadisə onsuz da cədvəldə və Prometheus sayğacındadır, ``SecurityHighEvent`` alerti ayrıca yanır).
"""

from __future__ import annotations

import logging

from django.core.cache import cache
from django.db import transaction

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


def deliver(event_id: int) -> int:
    """Bildirişi göndər; neçə superadminə çatdığını qaytar (0 — throttled və ya hadisə yoxdur)."""
    from apps.notifications.public import create_notification

    from ..incidents import _monitoring_link, _superadmins
    from ..models import SecurityEvent

    event = SecurityEvent.objects.filter(pk=event_id).first()
    if event is None or not _allowed(event):
        return 0
    who = event.username_hint or getattr(event.user, "username", "") or ""
    parts = [event.message or event.get_event_type_display()]
    if event.ip_address:
        parts.append(f"IP: {event.ip_address}")
    if who:
        parts.append(f"Hesab: {who}")
    parts.append("Ətraflı: Sistem Monitorinqi → Təhlükəsizlik; bloklamaq üçün: Sistem idarəetməsi → IP blokları.")
    delivered = 0
    for admin in _superadmins():
        try:
            create_notification(
                recipient=admin,
                title=f"TƏHLÜKƏSİZLİK: {event.get_event_type_display()}"[:255],
                message="\n".join(parts),
                link=_monitoring_link(),
                notification_type="system",
                metadata={"security_event_id": event.pk, "severity": event.severity},
                organization=None,
            )
            delivered += 1
        except Exception:  # pragma: no cover
            logger.exception("Təhlükəsizlik bildirişi göndərilmədi (user=%s)", admin.pk)
    return delivered
