"""Celery tapşırıqları — ləğv siyahısının həftəlik yenilənməsi, möhürün və şəxsi imzaların bitmə xatırlatması.

Beat cədvəli: ``config/settings/components/celery_cache.py`` (``CELERY_TIMEZONE`` = Asia/Baku). İmza mərkəzi
qurulmamış təşkilat siyahıya düşmür — heç bir mərkəz yoxdursa tapşırıqlar heç nə etmir. Bir təşkilatın xətası
o birilərini dayandırmır; xəta loga və tapşırığın nəticəsinə yazılır.
"""

from __future__ import annotations

import datetime as dt
import logging

from django.utils import timezone
from django.utils.translation import pgettext

from celery import shared_task

logger = logging.getLogger(__name__)

SEAL_WARNING_DAYS = 30
PERSON_WARNING_DAYS = 30
REMINDER_EVENT = "esd_seal_expiry"


def _organizations() -> list:
    """Buraxan mərkəzinin açarı serverdə olan təşkilatlar (RLS konteksti yoxdur — bütün tenantlar)."""
    from apps.organizations.models import Organization
    from core.rls import bypass_rls
    from core.rls_pooling import rls_worker_atomic

    from .models import AuthorityKind, CertificateAuthority

    with rls_worker_atomic(), bypass_rls():
        ids = CertificateAuthority.objects.filter(kind=AuthorityKind.ISSUING, key_wrap="server").values("organization")
        return list(Organization.objects.filter(pk__in=ids).order_by("pk"))


def _for_each(name: str, action) -> dict:
    """``action(organization) -> int`` hər təşkilat üçün ayrıca; nəticə: işlənən say, yekun, xətalı slug-lar."""
    organizations, total, failed = _organizations(), 0, []
    for organization in organizations:
        try:
            total += action(organization)
        except Exception:  # noqa: BLE001 — bir tenantın xətası qalanları saxlamasın
            logger.exception("%s: təşkilat %s üçün alınmadı", name, organization.slug)
            failed.append(organization.slug)
    return {"organizations": len(organizations), "done": total, "failed": failed}


@shared_task(name="digital_signatures.refresh_revocation_lists")
def refresh_revocation_lists():
    """Hər siyahı 30 gün qüvvədədir; həftəlik yeniləmə üç ardıcıl uğursuz cəhdə qədər ehtiyat verir."""
    return _for_each("CRL", _refresh)


def _refresh(organization) -> int:
    """Hər mərkəz öz transaction-ında: əvəz olunmuş mərkəzin itmiş açarı işlək mərkəzin siyahısını saxlamasın."""
    from .models import AuthorityKind, AuthorityStatus, CertificateAuthority
    from .services.crl import issue_crl
    from .services.errors import KeyProtectionError
    from .services.tenant import organization_context

    rows = CertificateAuthority.objects.filter(
        organization=organization, kind=AuthorityKind.ISSUING, key_wrap="server"
    ).order_by("pk")
    with organization_context(organization):
        authorities = list(rows.values_list("pk", "status"))
    issued, error = 0, None
    for pk, status in authorities:
        try:
            with organization_context(organization):
                issue_crl(rows.select_for_update(of=("self",)).select_related("organization").get(pk=pk))
            issued += 1
        except KeyProtectionError as exc:
            logger.warning("CRL: %s təşkilatının %s mərkəzinin açarı açılmadı (%s)", organization.slug, pk, exc)
            if status == AuthorityStatus.ACTIVE:
                error = exc
    if error is not None:
        raise error
    return issued


@shared_task(name="digital_signatures.remind_seal_expiry")
def remind_seal_expiry():
    return _for_each("Möhür xatırlatması", _remind)


def _remind(organization) -> int:
    from .models import AuthorityKind, AuthorityStatus, CertificateAuthority, CertificateKind, SigningCertificate
    from .services.tenant import organization_context

    now = timezone.now()
    with organization_context(organization):
        seal = SigningCertificate.objects.filter(
            organization=organization,
            kind=CertificateKind.ORGANIZATION_SEAL,
            key_wrap="server",
            revoked_at__isnull=True,
            not_after__lte=now + dt.timedelta(days=SEAL_WARNING_DAYS),
        ).first()
        if seal is None:
            return 0
        issuing = CertificateAuthority.objects.filter(
            organization=organization, kind=AuthorityKind.ISSUING, status=AuthorityStatus.ACTIVE
        ).first()
        recipients = _administrators(organization)
    # Möhür buraxan mərkəzdən uzun yaşaya bilmir: mərkəzin özü bitirsə, adi yeniləmə kömək etmir.
    needs_root = issuing is None or issuing.not_after <= seal.not_after
    return _notify(organization, seal, recipients, needs_root=needs_root, today=timezone.localdate(now), now=now)


def _administrators(organization) -> list:
    """Superadminlər + bütün təşkilat əhatəsində ``esd.manage`` daşıyan aktiv üzvlər (``*`` daxil)."""
    from django.contrib.auth import get_user_model

    from apps.organizations.models import Membership
    from core.constants import RoleScopeType
    from core.permissions import has_permission

    users = {user.pk: user for user in get_user_model().objects.filter(is_superuser=True, is_active=True)}
    memberships = Membership.objects.select_related("user", "role").filter(
        organization=organization,
        is_active=True,
        user__is_active=True,
        role__is_active=True,
        role__scope_type=RoleScopeType.ORGANIZATION,
    )
    for membership in memberships:
        if has_permission(membership.role.permissions or [], "esd.manage"):
            users.setdefault(membership.user_id, membership.user)
    return list(users.values())


def _notify(organization, seal, recipients, *, needs_root: bool, today: dt.date, now) -> int:
    from apps.notifications.public import create_notification_for_users, notified_metadata_values

    match = {"event": REMINDER_EVENT, "serial": seal.serial}
    already = notified_metadata_values(recipient_ids=[user.pk for user in recipients], key="days", match=match)
    recipients = [user for user in recipients if today.isoformat() not in already.get(user.pk, set())]
    if not recipients:
        return 0
    date = f"{timezone.localtime(seal.not_after):%d.%m.%Y}"
    if seal.not_after <= now:
        title = pgettext("digital_signatures.reminder", "Universitetin elektron möhürünün müddəti bitib")
        lead = pgettext(
            "digital_signatures.reminder", "Möhür {date} tarixində bitib. Yeni sənədlərə elektron möhür vurulmur."
        ).format(date=date)
    else:
        title = pgettext("digital_signatures.reminder", "Universitetin elektron möhürünün müddəti bitir")
        lead = pgettext(
            "digital_signatures.reminder", "Möhür {date} tarixinədək etibarlıdır ({days} gün qalıb)."
        ).format(date=date, days=(seal.not_after - now).days)
    if needs_root:
        step = pgettext(
            "digital_signatures.reminder",
            "İmza mərkəzinin öz müddəti də bitir: yeniləmək üçün seyfdəki kök açar lazımdır.",
        )
    else:
        step = pgettext("digital_signatures.reminder", "RİM rəhbəri möhürü serverdə yeniləməlidir.")
    create_notification_for_users(
        recipients=recipients,
        title=title,
        message=f"{lead} {step}",
        notification_type="system",
        metadata={**match, "days": [today.isoformat()]},
        organization=organization,
    )
    return len(recipients)


@shared_task(name="digital_signatures.remind_personal_expiry")
def remind_personal_expiry():
    """Şəxsi imzası 30 gün ərzində bitən işçiyə — hər sertifikat üçün bir dəfə."""
    return _for_each("Şəxsi imza xatırlatması", _remind_people)


def _remind_people(organization) -> int:
    from .models import OPEN_STATUSES, CertificateKind, CertificateStatus, PersonalSignatureRequest, SigningCertificate
    from .services import access, notify
    from .services.tenant import organization_context

    now = timezone.now()
    with organization_context(organization):
        # Yenisi üçün artıq müraciət edənə xatırlatmaq lazım deyil.
        waiting = PersonalSignatureRequest.objects.filter(
            organization=organization, status__in=OPEN_STATUSES, applicant__isnull=False
        )
        rows = list(
            SigningCertificate.objects.select_related("owner", "organization")
            .filter(
                organization=organization,
                kind=CertificateKind.PERSON,
                status=CertificateStatus.ACTIVE,
                owner__is_active=True,
                not_after__gt=now,
                not_after__lte=now + dt.timedelta(days=PERSON_WARNING_DAYS),
            )
            .exclude(owner__in=waiting.values("applicant"))
            .order_by("not_after", "pk")
        )
        rows = [row for row in rows if access.is_staff_member(row.owner, organization)]
    return sum(notify.signature_expiring(row) for row in rows)
