"""Təkrar avtomatik bloklarda hesaba xəbərdarlıq (sahib 2026-12-22).

Sahib «IP blokları»nda ``nicat.babayev``-in ən çox bloklanan olduğunu gördü və istədi: eyni HESABLA əlaqəli
avtomatik bloklar təkrarlananda — birincidə yox, pəncərə ərzində N-cidə (defolt 3 blok / 7 gün, «Sistem
tənzimləmələri → Giriş və parol cəhdləri») — istifadəçiyə Rəqəmsal İnkişaf Mərkəzi adından xəbərdarlıq getsin.

BLOK HESABA NECƏ BAĞLANIR. Avtomatik blok demək olar ki, həmişə ANONİM sorğudan yaranır (kəşfiyyat yolu, sessiyasız
zərərli yük, sessiyasız 404 seli, «admin» tələsi) — ``ip_blocked`` hadisəsində istifadəçi YOXDUR. Ona görə əlaqə
«IP blokları» → IP izahı modalındakı ilə eyni mənbədəndir: həmin ünvandan UĞURLA daxil olan hesablar
(``AuditLog(action=login, ip_address=…)``). Etibarlılıq üçün:

* pəncərə ərzində ünvandan YALNIZ BİR hesab daxil olubsa blok o hesaba bağlanır; iki və daha çox hesab varsa
  (ortaq şəbəkə, mobil operator NAT-ı) ünvan heç kimə bağlanmır — günahsız adama xəbərdarlıq getməsin;
* universitet şəbəkəsi (``INTERNAL_NETWORKS``), allowlist, özəl ünvanlar (``blocklist.is_exempt``) və «İcazəli
  IP-lər» (``allow.match``) heç vaxt sayılmır; heç bir hesabın daxil olmadığı ünvanın bloku heç kimə bağlanmır;
* hesabın pəncərədəki bütün belə ünvanlarının ``ip_blocked`` hadisələri cəmlənir (``count`` daxil).

XƏBƏRDARLIQDAN SONRA: hesab artıq xəbərdarlıq alıbsa yoxlama ``repeat_suspend.check_user``-ə keçir — daha N
blokda hesab mövcud «Hesabı dayandır» axını ilə avtomatik dayandırılır (rəhbər / RİM hesabları — yalnız bildiriş).

İDEMPOTENTLİK: xəbərdarlıq audit jurnalına (``resource_type=ShieldRepeatBlockWarning``, ``resource_id=<user>``)
yazılır; pəncərə ərzində belə qeyd varsa yenisi göndərilmir (+ yarış üçün qısa keş kilidi).

FAIL-OPEN: yoxlama Celery task-ında, tranzaksiya commit olunandan SONRA gedir; istənilən xəta loglanır və udulur —
blok və sorğu axını heç vaxt bundan asılı deyil.
"""

from __future__ import annotations

import logging
from datetime import timedelta

from django.core.cache import cache
from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from core.rls import bypass_rls

from . import allow, blocklist

logger = logging.getLogger(__name__)

WARNING_RESOURCE = "ShieldRepeatBlockWarning"
WARNING_KIND = "shield_repeat_block_warning"
SENDER_LABEL = "Rəqəmsal İnkişaf Mərkəzi"
_LOCK_TTL = 10 * 60
_MAX_IPS = 50

WARNING_TITLE = "Hesabınızla bağlı xəbərdarlıq"
WARNING_TEXT = (
    "Hörmətli {name}!\n"
    "Son {days} gün ərzində hesabınızın istifadə olunduğu internet bağlantısından sistemə qeyri-adi və təhlükəli "
    "sorğular göndərildiyi üçün həmin bağlantı təhlükəsizlik məqsədilə {count} dəfə avtomatik olaraq müvəqqəti "
    "məhdudlaşdırılıb.\n"
    "Xahiş edirik ki, «WCU E-Universitet» sistemindən yalnız adi qaydada istifadə edəsiniz. Bu hal davam edərsə, "
    "inzibati tədbirlər görüləcək və hesabınız bağlanacaq.\n"
    "Bu sorğular sizin tərəfinizdən göndərilməyibsə, zəhmət olmasa, Rəqəmsal İnkişaf Mərkəzinə müraciət edin.\n"
    "Hörmətlə, Rəqəmsal İnkişaf Mərkəzi"
)


def _settings():
    from core import runtime_settings_shield as shield_settings

    return shield_settings


def queue_check(ip) -> None:
    """``ip_blocked`` yazılandan sonra yoxlamanı növbəyə qoy (commit-dən sonra; broker yoxdursa səssiz keçir)."""
    normalized = blocklist.normalize_ip(ip)
    if normalized is None or blocklist.is_exempt(normalized) or allow.match(normalized) is not None:
        return

    def _send():
        try:
            from ..tasks import repeat_block_warning_task

            repeat_block_warning_task.delay(normalized)
        except Exception:  # pragma: no cover - broker əlçatmazdır
            logger.warning("shield: təkrar blok yoxlaması növbəyə düşmədi (ip=%s)", normalized, exc_info=True)

    try:
        transaction.on_commit(_send)
    except Exception:  # pragma: no cover
        _send()


def _login_user_ids(ip: str, since) -> list[int]:
    """Ünvandan pəncərədə UĞURLA daxil olan hesablar (ən çox 2 — «tək hesab» yoxlaması üçün kifayətdir)."""
    from apps.audit.models import AuditLog
    from core.constants import AuditAction

    return list(
        AuditLog.objects.filter(action=AuditAction.LOGIN, ip_address=ip, created_at__gte=since, user_id__isnull=False)
        .order_by()
        .values_list("user_id", flat=True)
        .distinct()[:2]
    )


def linked_user_id(ip: str, since) -> int | None:
    """Ünvan tək bir hesaba bağlıdırsa onun id-si, əks halda ``None`` (anonim / ortaq / daxili şəbəkə)."""
    normalized = blocklist.normalize_ip(ip)
    if normalized is None or blocklist.is_exempt(normalized) or allow.match(normalized) is not None:
        return None
    ids = _login_user_ids(normalized, since)
    return ids[0] if len(ids) == 1 else None


def linked_blocks(user_id: int, since) -> tuple[int, list[str]]:
    """Hesabla əlaqəli avtomatik blokların sayı və ünvanları (pəncərə ərzində)."""
    from apps.audit.models import AuditLog
    from core.constants import AuditAction

    from ..models import SecurityEvent

    ips = list(
        AuditLog.objects.filter(
            action=AuditAction.LOGIN, user_id=user_id, created_at__gte=since, ip_address__isnull=False
        )
        .order_by()
        .values_list("ip_address", flat=True)
        .distinct()[:_MAX_IPS]
    )
    owned = sorted(ip for ip in ips if linked_user_id(ip, since) == user_id)
    if not owned:
        return 0, []
    total = (
        SecurityEvent.objects.filter(event_type="ip_blocked", ip_address__in=owned, last_seen_at__gte=since)
        .order_by()
        .aggregate(total=Sum("count"))["total"]
    )
    return int(total or 0), owned


def _already_warned(user_id: int, since) -> bool:
    from apps.audit.models import AuditLog

    return AuditLog.objects.filter(
        resource_type=WARNING_RESOURCE, resource_id=str(user_id), created_at__gte=since
    ).exists()


def _send_warning(user, *, blocks: int, ips: list[str], days: int, threshold: int) -> None:
    from apps.notifications.public import create_notification
    from core.audit import log_action
    from core.constants import AuditAction

    name = user.get_full_name() or user.get_username()
    create_notification(
        recipient=user,
        title=WARNING_TITLE,
        message=WARNING_TEXT.format(name=name, days=days, count=blocks),
        notification_type="system",
        metadata={"kind": WARNING_KIND, "severity": "warning", "sender_label": SENDER_LABEL},
        organization=None,
    )
    log_action(
        action=AuditAction.CREATE,
        user=None,
        resource_type=WARNING_RESOURCE,
        resource_id=str(user.pk),
        resource_repr=f"Təkrar bloklara görə xəbərdarlıq → {user.get_username()}"[:500],
        new_values={"ips": ips, "blocks": blocks, "window_days": days, "threshold": threshold},
        reason="Hesabla əlaqəli avtomatik bloklar həddə çatdı — RİM adından avtomatik xəbərdarlıq",
    )


def check_ip(ip, *, now=None) -> int | None:
    """Yeni blokdan sonra: ünvan tək hesaba bağlıdırsa və hesabın blokları həddə çatıbsa — xəbərdarlıq.

    Göndərilibsə istifadəçinin id-sini, əks halda ``None`` qaytarır. Heç vaxt exception atmır.
    """
    try:
        settings_mod = _settings()
        if not settings_mod.enabled():
            return None
        days, threshold = settings_mod.window_days(), settings_mod.threshold()
        since = (now or timezone.now()) - timedelta(days=days)
        with bypass_rls():
            return _check(ip, since=since, days=days, threshold=threshold)
    except Exception:  # pragma: no cover - xəbərdarlıq heç vaxt blok axınını yıxmamalıdır
        logger.exception("shield: təkrar blok xəbərdarlığı alınmadı (ip=%s)", ip)
        return None


def _check(ip, *, since, days: int, threshold: int) -> int | None:
    from django.contrib.auth import get_user_model

    user_id = linked_user_id(ip, since)
    if user_id is None:
        return None
    user = get_user_model().objects.filter(pk=user_id, is_active=True, is_superuser=False).first()
    if user is None:
        return None
    if _already_warned(user_id, since):
        # Sahib 2026-12-22 (2-ci addım): xəbərdarlıqdan sonra da bloklar davam edirsə — avtomatik dayandırma.
        from .repeat_suspend import check_user

        check_user(user, since=since)
        return None
    blocks, ips = linked_blocks(user_id, since)
    if blocks < threshold:
        return None
    lock = f"shield:v1:repeatwarn:{user_id}"
    if not cache.add(lock, 1, _LOCK_TTL):
        return None
    try:
        if _already_warned(user_id, since):
            return None
        with transaction.atomic():
            _send_warning(user, blocks=blocks, ips=ips, days=days, threshold=threshold)
    finally:
        cache.delete(lock)
    return user_id


def warned_users_by_ip(since) -> dict[str, list[str]]:
    """«IP blokları» tarixçəsi üçün: ünvan → avtomatik xəbərdarlıq almış hesab adları (``since``-dən bəri)."""
    from django.contrib.auth import get_user_model

    from apps.audit.models import AuditLog

    rows = list(
        AuditLog.objects.filter(resource_type=WARNING_RESOURCE, created_at__gte=since).values_list(
            "resource_id", "new_values"
        )[:500]
    )
    ids = {int(rid) for rid, _values in rows if str(rid).isdigit()}
    names = dict(get_user_model().objects.filter(pk__in=ids).values_list("pk", "username")) if ids else {}
    result: dict[str, list[str]] = {}
    for rid, values in rows:
        username = names.get(int(rid)) if str(rid).isdigit() else None
        if not username:
            continue
        for ip in (values or {}).get("ips", []) or []:
            bucket = result.setdefault(str(ip), [])
            if username not in bucket:
                bucket.append(username)
    return result


__all__ = [
    "SENDER_LABEL",
    "WARNING_KIND",
    "WARNING_RESOURCE",
    "check_ip",
    "linked_blocks",
    "linked_user_id",
    "queue_check",
    "warned_users_by_ip",
]
