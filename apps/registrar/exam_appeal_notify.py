"""Təkrar imtahanın apellyasiya düzəlişi → kafedra laborantına / müdirinə in-app bildiriş (sahib 2026-12-13, 8-ci tələb).

4-cü tələbdəki apellyasiya modalında düzəlişi edən müəllim seçilib bal yadda saxlananda, həmin fənnin KAFEDRASININ
laborantına (``lab_assistant``) və müdirinə (``chair_head``) sistem bildirişi gedir: «Müəllim X, «[fənn]» imtahanında
tələbə Y-nin apellyasiyasında balı köhnə → yeni dəyişdi (artırıb/azaldıb)». Yalnız in-app — e-poçt yoxdur.

Asılılıq: registrar → organizations (``members_covering_unit`` / ``resolve_ancestor`` public fasaddan) + registrar →
notifications (``subgroup_notifications`` ilə eyni istiqamət). Bildiriş commit-dən SONRA (``transaction.on_commit``);
xətası apellyasiya yazısını (append-only sətir) POZMUR — bildiriş ikinci dərəcəlidir.
"""

from __future__ import annotations

import logging

from decimal import Decimal

from django.db import transaction
from django.urls import reverse
from django.utils.translation import pgettext

from core.constants import OrgUnitType

_CTX = "registrar.exam_appeal_notify"
_LOG = logging.getLogger(__name__)

#: Kafedra müdiri + laborant — apellyasiya düzəlişindən xəbərdar olanlar.
CHAIR_ROLE_NAMES = ("chair_head", "lab_assistant")


def _score_text(value) -> str:
    """Decimal balı tam / onluq olaraq qısa göstər (50 / 48.5)."""
    if value is None:
        return "—"
    dec = Decimal(str(value))
    return str(int(dec)) if dec == dec.to_integral_value() else str(dec.normalize())


def _recipients(organization, chair):
    from apps.organizations.public import members_covering_unit

    seen: dict = {}
    for membership in members_covering_unit(organization, chair, role_names=list(CHAIR_ROLE_NAMES)):
        user = membership.user
        if user is not None and user.pk not in seen:
            seen[user.pk] = user
    return list(seen.values())


def _deliver(*, application, teacher_name, old_score, new_score):
    from apps.notifications.public import create_notification_for_users
    from apps.organizations.public import resolve_ancestor

    offering = application.enrollment.offering
    subject_name = getattr(getattr(offering, "subject", None), "name", "") or "—"
    chair = resolve_ancestor(getattr(offering, "group", None), OrgUnitType.CHAIR)
    recipients = _recipients(application.organization, chair)
    if not recipients:
        return 0
    student = application.student
    student_name = (student.get_full_name() or "").strip() or student.username
    teacher = (teacher_name or "").strip() or pgettext(_CTX, "Müəllim")
    direction = (
        pgettext(_CTX, "artırıb") if (new_score or 0) >= (old_score or 0) else pgettext(_CTX, "azaldıb")
    )
    title = pgettext(_CTX, "Təkrar imtahan apellyasiyası — %(subject)s") % {"subject": subject_name}
    message = pgettext(
        _CTX,
        "Müəllim %(teacher)s, «%(subject)s» imtahanında tələbə %(student)s-nin apellyasiyasında balı "
        "%(old)s → %(new)s %(direction)s.",
    ) % {
        "teacher": teacher,
        "subject": subject_name,
        "student": student_name,
        "old": _score_text(old_score),
        "new": _score_text(new_score),
        "direction": direction,
    }
    metadata = {
        "event": "retake_appeal_recorded",
        "application_id": str(application.pk),
        "offering_id": str(offering.pk),
        "teacher_name": teacher,
    }
    link = reverse("registrar:journal_detail", args=[offering.pk]) if offering.pk else ""
    create_notification_for_users(
        recipients=recipients,
        title=title,
        message=message,
        link=link,
        organization=application.organization,
        metadata=metadata,
    )
    return len(recipients)


def notify_chair_of_appeal(*, application, teacher_name, old_score, new_score) -> None:
    """Apellyasiya balı yazıldıqdan sonra (commit-dən sonra) kafedra müdiri + laborantına bildiriş.

    Yalnız 4-cü tələbin modalından müəllim seçiləndə çağırılır (``record_appeal`` ``appeal_teacher_id`` ilə). Xəta
    udulur — bildiriş apellyasiya yazısını pozmamalıdır.
    """

    def _run():
        try:
            _deliver(
                application=application,
                teacher_name=teacher_name,
                old_score=old_score,
                new_score=new_score,
            )
        except Exception:  # noqa: BLE001 — bildiriş xətası append-only apellyasiya sətrini geri qaytarmamalıdır
            _LOG.warning("retake appeal chair notification failed", exc_info=True)

    transaction.on_commit(_run)


__all__ = ["notify_chair_of_appeal"]
