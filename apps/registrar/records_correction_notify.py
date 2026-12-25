"""«Akademik qeydlər»də bal düzəlişinin bildirişi (sahib 2026-12-25).

Sahib: «bildiriş də gələcək RİM-ə, tələbəyə, prorektorlara, rektora ki, bu tələbənin balı filankəs tərəfindən
dəyişib, səbəb də budur». Commit-dən SONRA gedir; bildiriş xətası düzəlişi geri qaytarmır.
"""

from __future__ import annotations

import logging

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils.translation import pgettext

logger = logging.getLogger(__name__)

_CTX = "registrar.records_correction"

EVENT = "academic_record_score_corrected"
#: RİM + rəhbərlik — ``accounts.services.rim.activation.RIM_ROLE_NAMES`` ilə eyni RİM rolları.
STAFF_ROLES = ("ikt_rehber", "rim_staff", "vice_rector", "rector")
STUDENT_LINK = "/accounts/profile/?section=overall-academic"


def staff_recipients(organization, *, exclude_id=None) -> list:
    """Aktiv RİM əməkdaşları, prorektorlar və rektor (təkrarsız; düzəlişin tələbəsi istisna)."""
    membership = django_apps.get_model("organizations", "Membership")
    ids = membership.objects.filter(
        organization=organization, is_active=True, role__name__in=STAFF_ROLES, user__is_active=True
    ).values("user_id")
    return list(get_user_model().objects.filter(pk__in=ids).exclude(pk=exclude_id))


def notify(*, enrollment, cell_label, old, new, reason, actor, staff_link="") -> None:
    organization, student = enrollment.organization, enrollment.student
    values = {
        "student": student.get_full_name() or student.username,
        "subject": enrollment.offering.subject.name,
        "cell": cell_label,
        "old": old,
        "new": new,
        "actor": actor.get_full_name() or actor.get_username(),
        "reason": reason,
    }
    metadata = {"event": EVENT, "enrollment_id": str(enrollment.pk)}
    staff_title = pgettext(_CTX, "Tələbənin balı dəyişdirildi: %(student)s") % values
    staff_body = (
        pgettext(_CTX, "%(subject)s — %(cell)s: %(old)s → %(new)s. Dəyişdirən: %(actor)s. Səbəb: %(reason)s") % values
    )
    own_title = pgettext(_CTX, "Balınız dəyişdirildi: %(subject)s") % values
    own_body = pgettext(_CTX, "%(cell)s: %(old)s → %(new)s. Dəyişdirən: %(actor)s. Səbəb: %(reason)s") % values

    def _send() -> None:
        try:
            from apps.notifications.models import NotificationType
            from apps.notifications.public import create_notifications

            common = {
                "notification_type": NotificationType.SYSTEM,
                "organization": organization,
                "metadata": metadata,
            }
            staff = [
                {"recipient": user, "title": staff_title, "message": staff_body, "link": staff_link, **common}
                for user in staff_recipients(organization, exclude_id=student.pk)
            ]
            own = {"recipient": student, "title": own_title, "message": own_body, "link": STUDENT_LINK, **common}
            create_notifications([own, *staff])
        except Exception:  # noqa: BLE001 — bildiriş əməli bloklamır
            logger.exception("academic record correction notification failed")

    transaction.on_commit(_send)


__all__ = ["EVENT", "STAFF_ROLES", "notify", "staff_recipients"]
