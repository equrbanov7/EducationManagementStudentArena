"""Bildirişlər — commit-dən sonra; uğursuzluq sənəd əməlini geri qaytarmır."""

from __future__ import annotations

import logging

from django.db import transaction
from django.utils.translation import pgettext

from apps.notifications.models import NotificationType
from apps.notifications.public import create_notification
from core.cache import invalidate_profile_badge_counts_cache

from ..constants import Confidentiality

logger = logging.getLogger(__name__)


def _send_after_commit(document, recipient, title):
    # Məxfi sənədin mövzusu bildiriş mətninə düşmür.
    secret = document.confidentiality == Confidentiality.CONFIDENTIAL
    message = pgettext("esd.notification", "Məxfi sənəd") if secret else document.subject
    organization, document_id = document.organization, str(document.pk)

    def _send():
        try:
            create_notification(
                recipient=recipient,
                title=title,
                message=message,
                notification_type=NotificationType.APPROVAL,
                organization=organization,
                metadata={"esd_document_id": document_id},
            )
            invalidate_profile_badge_counts_cache(recipient.pk, organization.pk)
        except Exception:  # noqa: BLE001
            logger.exception("esd: notification failed for document %s", document_id)

    transaction.on_commit(_send)


def step_activated(document, step):
    title = pgettext("esd.notification", "Sənəd sizin növbənizdədir: {action}").format(action=step.get_action_display())
    _send_after_commit(document, step.assignee, title)


def author_informed(document):
    title = pgettext("esd.notification", "Sənədinizin statusu: {status}").format(status=document.get_status_display())
    _send_after_commit(document, document.author, title)


__all__ = ["author_informed", "step_activated"]
