"""Bildirişlər — commit-dən sonra; uğursuzluq sənəd əməlini geri qaytarmır."""

from __future__ import annotations

import logging

from django.db import transaction
from django.utils.translation import pgettext

from apps.notifications.models import NotificationType
from apps.notifications.public import create_notification
from core.cache import invalidate_profile_badge_counts_cache

from ..cabinet import links
from ..constants import Confidentiality, StepStatus

logger = logging.getLogger(__name__)


def _send_after_commit(document, recipient, title):
    # Məxfi sənədin mövzusu bildiriş mətninə düşmür.
    secret = document.confidentiality == Confidentiality.CONFIDENTIAL
    message = pgettext("esd.notification", "Məxfi sənəd") if secret else document.subject
    organization, document_id = document.organization, str(document.pk)
    link = links.document_url(document.pk)

    def _send():
        try:
            create_notification(
                recipient=recipient,
                title=title,
                message=message,
                notification_type=NotificationType.APPROVAL,
                organization=organization,
                link=link,
                metadata={"esd_document_id": document_id},
            )
            invalidate_profile_badge_counts_cache(recipient.pk, organization.pk)
        except Exception:  # noqa: BLE001
            logger.exception("esd: notification failed for document %s", document_id)

    transaction.on_commit(_send)


def step_activated(document, step):
    title = pgettext("esd.notification", "Sənəd sizin növbənizdədir: {action}").format(action=step.get_action_display())
    _send_after_commit(document, step.assignee, title)


def step_handed_over(document, step, *, previous_id, inform_author):
    """Yeni şəxsə (növbəsi çatmayıbsa da) və başqası əvəz edibsə müəllifə; köhnə şəxsin yalnız sayğacı yenilənir."""
    if step.status == StepStatus.ACTIVE:
        step_activated(document, step)
    else:
        title = pgettext("esd.notification", "Marşrut addımı sizə keçirildi: {action}")
        _send_after_commit(document, step.assignee, title.format(action=step.get_action_display()))
    if inform_author:
        title = pgettext("esd.notification", "Sənədinizin marşrutunda şəxs dəyişdirildi: {name}")
        _send_after_commit(document, document.author, title.format(name=step.assignee_name))
    refresh_counter(document, previous_id)


def refresh_counter(document, user_id):
    organization_id = document.organization_id
    transaction.on_commit(lambda: invalidate_profile_badge_counts_cache(user_id, organization_id))


def author_informed(document):
    title = pgettext("esd.notification", "Sənədinizin statusu: {status}").format(status=document.get_status_display())
    _send_after_commit(document, document.author, title)


__all__ = ["author_informed", "refresh_counter", "step_activated", "step_handed_over"]
