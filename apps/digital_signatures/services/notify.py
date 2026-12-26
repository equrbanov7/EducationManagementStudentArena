"""Şəxsi imzanın bildirişləri — commit-dən sonra; uğursuzluq imza əməlini geri qaytarmır.

Hər hadisə bir dəfə baş verir, ona görə bildiriş də bir dəfə gedir. Mətnə yalnız ad, tarix və səbəb düşür: seriya
nömrəsi, müqayisə kodu və açar barədə heç nə yazılmır.
"""

from __future__ import annotations

import logging
from urllib.parse import urlencode

from django.db import transaction
from django.urls import reverse
from django.utils import timezone

from apps.notifications.models import NotificationType
from apps.notifications.public import (
    LText,
    create_notification_for_users,
    ltext_of,
    notified_metadata_values,
)
from apps.organizations.models import Membership
from core.cache import invalidate_profile_badge_counts_cache
from core.constants import RoleScopeType
from core.permissions import has_permission

from . import access
from .labels import cause_label
from .tenant import organization_context

logger = logging.getLogger(__name__)

EXPIRY_EVENT = "esign_expiry"
_CTX = "esign.notification"


def holders(organization, permission: str, *, exclude=()) -> list:
    """Bütün təşkilat üzrə ``permission`` daşıyan aktiv üzvlər.

    Rolunda icazə adı ilə yazılmış (``esign.issue`` / ``esign.*``) biri varsa, yalnız adla yazılanlar qayıdır;
    ``*`` daşıyanlar (məs. rektor) yalnız belə adam qalmayanda. Tenant konteksti çağırandadır.
    """
    named, everything = {}, {}
    memberships = Membership.objects.select_related("user", "role").filter(
        organization=organization,
        is_active=True,
        user__is_active=True,
        role__is_active=True,
        role__scope_type=RoleScopeType.ORGANIZATION,
    )
    for membership in memberships.exclude(user_id__in=[pk for pk in exclude if pk]).order_by("pk"):
        granted = list(membership.role.permissions or [])
        if has_permission([key for key in granted if key != "*"], permission):
            named[membership.user_id] = membership.user
        elif has_permission(granted, permission):
            everything[membership.user_id] = membership.user
    return list((named or everything).values())


def _link(section: str, **query) -> str:
    return f"{reverse('accounts:profile')}?{urlencode({'section': section, **query})}"


def _deliver(organization, recipients, title, message, link, metadata):
    create_notification_for_users(
        recipients=recipients,
        title=title,
        message=message,
        link=link,
        notification_type=NotificationType.APPROVAL,
        metadata=metadata,
        organization=organization,
    )
    for user in recipients:
        invalidate_profile_badge_counts_cache(user.pk, organization.pk)


def _after_commit(organization, event, find_recipients, title, message, link):
    def _send():
        try:
            with organization_context(organization):
                recipients = [user for user in find_recipients() if user is not None]
            if recipients:
                _deliver(organization, recipients, title, message, link, {"event": event})
        except Exception:  # noqa: BLE001 — bildiriş alınmasa da əməl artıq yazılıb
            logger.exception("esign: %s bildirişi göndərilmədi (%s)", event, organization.pk)

    transaction.on_commit(_send)


def _date(moment) -> str:
    return f"{timezone.localtime(moment):%d.%m.%Y}"


# ── Mərkəzə ─────────────────────────────────────────────────────────────────


def request_submitted(row):
    _after_commit(
        row.organization,
        "esign_request",
        lambda: holders(row.organization, access.PERM_ISSUE, exclude=[row.applicant_id]),
        LText("Elektron imza üçün yeni müraciət", _CTX),
        LText(
            "%(name)s şəxsi elektron imza istəyir. Şəxsiyyət vəsiqəsinə üzbəüz baxmaq lazımdır.",
            _CTX,
            name=row.full_name,
        ),
        _link("esign-centre", esign_tab="waiting"),
    )


def identity_checked(row):
    _after_commit(
        row.organization,
        "esign_identity_checked",
        lambda: holders(row.organization, access.PERM_APPROVE, exclude=[row.applicant_id, row.id_checked_by_id]),
        LText("Elektron imza müraciəti sizin təsdiqinizi gözləyir", _CTX),
        LText("%(name)s: şəxsiyyəti yoxlanılıb, indi vəzifəsi təsdiqlənməlidir.", _CTX, name=row.full_name),
        _link("esign-centre", esign_tab="waiting"),
    )


def suspended_by_owner(certificate):
    _after_commit(
        certificate.organization,
        "esign_suspended",
        lambda: holders(certificate.organization, access.PERM_REVOKE, exclude=[certificate.owner_id]),
        LText("İşçi öz elektron imzasını dayandırıb", _CTX),
        LText(
            "%(name)s. Səbəb: %(cause)s. İmzanın ləğvi barədə qərar verin.",
            _CTX,
            name=access.display_name(certificate.owner),
            cause=ltext_of(str(cause_label(certificate.suspension_cause))),
        ),
        _link("esign-centre", esign_tab="suspended"),
    )


# ── Şəxsin özünə ────────────────────────────────────────────────────────────


def signature_issued(row):
    _after_commit(
        row.organization,
        "esign_issued",
        lambda: [row.applicant],
        LText("Elektron imzanız hazırdır", _CTX),
        LText(
            "İmza %(date)s tarixinədək universitetin daxilində qüvvədədir. İmza parolunu heç kimə verməyin.",
            _CTX,
            date=_date(row.certificate.not_after),
        ),
        _link("my-esign"),
    )


def request_refused(row):
    _after_commit(
        row.organization,
        "esign_refused",
        lambda: [row.applicant],
        LText("Elektron imza müraciətinizə imtina edilib", _CTX),
        LText("Səbəb: %(reason)s", _CTX, reason=row.refuse_reason),
        _link("my-esign"),
    )


def signature_revoked(certificate):
    cause = str(cause_label(certificate.revocation_cause))
    if cause:
        message = LText(
            "Səbəb: %(cause)s. Bu imza ilə artıq sənəd imzalamaq olmaz.",
            _CTX,
            cause=ltext_of(cause),
        )
    else:
        message = LText("Bu imza ilə artıq sənəd imzalamaq olmaz.", _CTX)
    _after_commit(
        certificate.organization,
        "esign_revoked",
        lambda: [certificate.owner],
        LText("Elektron imzanız ləğv edilib", _CTX),
        message,
        _link("my-esign"),
    )


def signature_expiring(certificate) -> bool:
    """Hər sertifikat üçün bir dəfə (gündəlik tapşırıqdan çağırılır). Göndərilibsə ``True``."""
    key = str(certificate.pk)
    match = {"event": EXPIRY_EVENT}
    already = notified_metadata_values(recipient_ids=[certificate.owner_id], key="certificates", match=match)
    if key in already.get(certificate.owner_id, set()):
        return False
    _deliver(
        certificate.organization,
        [certificate.owner],
        LText("Elektron imzanızın müddəti bitir", _CTX),
        LText(
            "İmza %(date)s tarixinədək qüvvədədir. İmzalamağa davam etmək üçün yeni müraciət göndərin.",
            _CTX,
            date=_date(certificate.not_after),
        ),
        _link("my-esign"),
        {**match, "certificates": [key]},
    )
    return True


__all__ = [
    "EXPIRY_EVENT",
    "holders",
    "identity_checked",
    "request_refused",
    "request_submitted",
    "signature_expiring",
    "signature_issued",
    "signature_revoked",
    "suspended_by_owner",
]
