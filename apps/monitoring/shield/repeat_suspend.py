"""Xəbərdarlıqdan sonra təkrar bloklarda hesabın avtomatik dayandırılması (sahib 2026-12-22, 2-ci addım).

Qayda: hesaba avtomatik RİM xəbərdarlığı (``repeat_block``) GEDƏNDƏN SONRA eyni pəncərə ərzində hesabla əlaqəli
daha N avtomatik blok (defolt 2, «Sistem tənzimləmələri → login.repeat_block_suspend_after»; açar
``login.repeat_block_suspend``) olarsa hesab MÖVCUD «Hesabı dayandır» axını ilə bloklanır
(``accounts.block_account`` — ``archive_test_accounts`` ilə eyni servis): səbəb «Təhlükəsizlik», müraciət — RİM,
açıq sessiyalar bağlanır. Hesabı yalnız RİM mövcud «Bloku aç» axını ilə aça bilər.

* Bağlantı qaydası xəbərdarlıqdakı ilə eynidir: tək hesab, universitet şəbəkəsi / ortaq / anonim ünvan sayılmır.
* «Xəbərdarlıqdan sonrakı bloklar» = indiki blok sayı − xəbərdarlıq anındakı say (audit sətrində saxlanılır).
  Pəncərə sürüşəndə köhnə bloklar düşür — say yalnız AZALA bilər (ehtiyatlı tərəf).
* Superadmin, RİM rəhbəri (``ikt_rehber``), rəhbərlik (rol səviyyəsi ≥ 95) və təşkilat sahibi DAYANDIRILMIR —
  superadminlərə və RİM rəhbərlərinə yalnız bildiriş gedir.
* Bir xəbərdarlıqdan sonra ən çox bir dəfə (audit sətri + keş kilidi). FAIL-OPEN: xəta loglanır, blok axını sınmır.
"""

from __future__ import annotations

import logging

from django.core.cache import cache
from django.db import transaction

from core.roles import ProfileRole

logger = logging.getLogger(__name__)

SUSPEND_RESOURCE = "ShieldRepeatBlockSuspension"
SUSPEND_REASON = "Təhlükəsizlik — xəbərdarlıqdan sonra təkrar təhlükəli sorğular (avtomatik)"
REASON_CODE = "security"
CONTACT_CODE = "rim"
LEADERSHIP_LEVEL = 95
_LOCK_TTL = 10 * 60


def _settings():
    from core import runtime_settings_shield as shield_settings

    return shield_settings


def exempt_reason(user) -> str:
    """Avtomatik dayandırılmayan hesabın səbəbi (boş — dayandırıla bilər)."""
    from apps.organizations.models import Membership, Organization

    if user.is_superuser or getattr(user, "is_superadmin", False):
        return "superuser"
    memberships = Membership.objects.filter(user=user, is_active=True, role__is_active=True)
    if memberships.filter(role__name=ProfileRole.IKT_REHBER).exists():
        return "rim_head"
    if memberships.filter(role__level__gte=LEADERSHIP_LEVEL).exists():
        return "leadership"
    if Organization.objects.filter(owner=user).exists():
        return "owner"
    return ""


def _last_warning(user_id: int, since):
    from apps.audit.models import AuditLog

    from .repeat_block import WARNING_RESOURCE

    return (
        AuditLog.objects.filter(resource_type=WARNING_RESOURCE, resource_id=str(user_id), created_at__gte=since)
        .order_by("-created_at")
        .first()
    )


def _already_handled(user_id: int, warned_at) -> bool:
    from apps.audit.models import AuditLog

    return AuditLog.objects.filter(
        resource_type=SUSPEND_RESOURCE, resource_id=str(user_id), created_at__gte=warned_at
    ).exists()


def _suspend(user) -> tuple[bool, str]:
    from apps.accounts.public import block_account, end_user_sessions

    try:
        block_account(user, actor=None, reason=SUSPEND_REASON, reason_code=REASON_CODE, contact_code=CONTACT_CODE)
    except Exception as error:  # AccountDeletionError («son təşkilat admini») — dayandırmırıq, bildiririk
        logger.warning("shield: hesab avtomatik dayandırılmadı (user=%s): %s", user.pk, error)
        return False, "not_allowed"
    try:
        end_user_sessions([user.pk])
    except Exception:  # pragma: no cover - sessiya bağlanmasa da hesab artıq qeyri-aktivdir
        logger.warning("shield: sessiyalar bağlanmadı (user=%s)", user.pk, exc_info=True)
    return True, ""


def _notify(user, *, suspended: bool, blocks: int, ips: list[str]) -> None:
    from django.urls import reverse

    from apps.notifications.public import create_notification

    from ..incidents import _superadmins
    from .notify import _rim_heads

    name = user.get_full_name() or user.get_username()
    if suspended:
        title = "TƏHLÜKƏSİZLİK: hesab avtomatik dayandırıldı"
        tail = "Hesabı yalnız Rəqəmsal İnkişaf Mərkəzi aça bilər (RİM mərkəzi → hesab kartı → «Bloku aç»)."
    else:
        title = "TƏHLÜKƏSİZLİK: xəbərdarlıqdan sonra təkrar bloklar — hesab dayandırılmadı"
        tail = "Bu hesab rəhbər / xüsusi hesabdır, avtomatik dayandırılmır — zəhmət olmasa yoxlayın."
    message = "\n".join(
        [
            f"{name} ({user.get_username()})",
            f"Xəbərdarlıqdan sonra da hesabla əlaqəli bağlantı bloklanıb. Bloklar: {blocks}.",
            f"IP: {', '.join(ips[:10])}" if ips else "",
            tail,
        ]
    ).strip()
    recipients = {person.pk: person for person in [*_superadmins(), *_rim_heads(None)]}
    for recipient in recipients.values():
        try:
            create_notification(
                recipient=recipient,
                title=title,
                message=message,
                link=f"{reverse('accounts:profile')}?section=ip-blocks",
                notification_type="system",
                metadata={"kind": "shield_repeat_block_suspension", "severity": "warning", "suspended": suspended},
                organization=None,
            )
        except Exception:  # pragma: no cover
            logger.exception("shield: dayandırma bildirişi göndərilmədi (recipient=%s)", recipient.pk)


def _audit(user, *, suspended: bool, exempt: str, blocks: int, extra: int, ips: list[str]) -> None:
    from core.audit import log_action
    from core.constants import AuditAction

    log_action(
        action=AuditAction.UPDATE if suspended else AuditAction.CREATE,
        user=None,
        resource_type=SUSPEND_RESOURCE,
        resource_id=str(user.pk),
        resource_repr=f"Təkrar bloklar → {user.get_username()}"[:500],
        new_values={
            "suspended": suspended,
            "exempt": exempt,
            "blocks": blocks,
            "after_warning": extra,
            "ips": ips,
        },
        reason=SUSPEND_REASON if suspended else "Xəbərdarlıqdan sonra təkrar bloklar — xüsusi hesab, yalnız bildiriş",
    )


def check_user(user, *, since) -> str | None:
    """Xəbərdarlıq almış hesab üçün: həddə çatıbsa dayandır (``"suspended"``) və ya yalnız bildir (``"notified"``).

    ``repeat_block.check_ip`` daxilindən çağırılır (``bypass_rls`` artıq aktivdir). Heç vaxt exception atmır.
    """
    try:
        settings_mod = _settings()
        if not settings_mod.suspend_enabled():
            return None
        warning = _last_warning(user.pk, since)
        if warning is None or _already_handled(user.pk, warning.created_at):
            return None
        from .repeat_block import linked_blocks

        blocks, ips = linked_blocks(user.pk, since)
        at_warning = int((warning.new_values or {}).get("blocks") or 0)
        extra = blocks - at_warning
        if extra < settings_mod.suspend_after():
            return None
        lock = f"shield:v1:repeatsuspend:{user.pk}"
        if not cache.add(lock, 1, _LOCK_TTL):
            return None
        try:
            if _already_handled(user.pk, warning.created_at):
                return None
            return _handle(user, blocks=blocks, extra=extra, ips=ips)
        finally:
            cache.delete(lock)
    except Exception:  # pragma: no cover - dayandırma heç vaxt blok axınını yıxmamalıdır
        logger.exception("shield: təkrar blok dayandırması alınmadı (user=%s)", getattr(user, "pk", None))
        return None


def _handle(user, *, blocks: int, extra: int, ips: list[str]) -> str:
    exempt = exempt_reason(user)
    suspended = False
    with transaction.atomic():
        if not exempt:
            suspended, exempt = _suspend(user)
        _audit(user, suspended=suspended, exempt=exempt, blocks=blocks, extra=extra, ips=ips)
    _notify(user, suspended=suspended, blocks=blocks, ips=ips)
    return "suspended" if suspended else "notified"


def suspended_users(user_ids) -> dict[int, str]:
    """«Riskli hesablar» üçün: hazırda AVTOMATİK dayandırılmış hesablar → dayandırma vaxtı (RİM açıbsa düşür)."""
    from django.contrib.auth import get_user_model

    ids = [int(user_id) for user_id in user_ids]
    if not ids:
        return {}
    rows = get_user_model().objects.filter(pk__in=ids, is_active=False, profile__block_reason=SUSPEND_REASON)
    return {
        pk: (blocked_at.isoformat() if blocked_at else "")
        for pk, blocked_at in rows.values_list("pk", "profile__blocked_at")
    }


__all__ = ["SUSPEND_REASON", "SUSPEND_RESOURCE", "check_user", "exempt_reason", "suspended_users"]
