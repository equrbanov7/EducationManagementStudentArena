"""Müraciətin yaradılması: nömrələmə, marşrut, ilk hadisə, sənədlər."""

from __future__ import annotations

import logging
from datetime import datetime, time, timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from django.utils import timezone
from django.utils.translation import pgettext

from apps.organizations.public import members_covering_unit
from core.download_types import content_type_for_name
from core.runtime_settings_applications import daily_limit
from core.upload_security import validate_zip_archive

from ..constants import (
    MAX_ATTACHMENTS_PER_ACTION,
    MAX_BODY_LENGTH,
    MAX_SUBJECT_LENGTH,
    MIN_BODY_LENGTH,
    MIN_SUBJECT_LENGTH,
    PERM_CREATE,
    ApplicationStatus,
    EventKind,
)
from ..models import Application, ApplicationAttachment, ApplicationCounter, ApplicationEvent
from ..sla import add_working_days, calendar_for
from ..state_machine import TransitionDenied
from . import access, notify
from .routing import resolve_scope_unit, route_for, sender_family_for
from .teacher_unit import is_teacher_unit

logger = logging.getLogger(__name__)

#: ``TransitionDenied`` mətnlərinin konteksti (``state_machine._CTX`` ilə eyni).
_CTX = "applications.transition"


def next_number(organization) -> str:
    """``MR-000001`` — təşkilat üzrə ardıcıl, yarışa davamlı.

    Sayğac sətri ``select_for_update`` ilə kilidlənir; ``MAX(number)+1``
    QƏSDƏN İSTİFADƏ EDİLMİR (iki paralel göndəriş eyni nömrəni alardı).
    """
    counter, _created = ApplicationCounter.objects.get_or_create(organization=organization)
    locked = ApplicationCounter.objects.select_for_update().get(pk=counter.pk)
    locked.last_number += 1
    locked.save(update_fields=["last_number", "updated_at"])
    return f"MR-{locked.last_number:06d}"


def validate_text(subject: str, body: str) -> dict:
    """Server tərəfli uzunluq yoxlaması (dizayn §8.4) → sahə-xəta xəritəsi."""
    errors = {}
    subject_len = len((subject or "").strip())
    body_len = len((body or "").strip())
    if subject_len < MIN_SUBJECT_LENGTH:
        errors["subject"] = [f"Mövzu ən azı {MIN_SUBJECT_LENGTH} simvol olmalıdır."]
    elif subject_len > MAX_SUBJECT_LENGTH:
        errors["subject"] = [f"Mövzu ən çox {MAX_SUBJECT_LENGTH} simvol ola bilər."]
    if body_len < MIN_BODY_LENGTH:
        errors["body"] = [f"Müraciətin mətni ən azı {MIN_BODY_LENGTH} simvol olmalıdır."]
    elif body_len > MAX_BODY_LENGTH:
        errors["body"] = [f"Müraciətin mətni ən çox {MAX_BODY_LENGTH} simvol ola bilər."]
    return errors


def attach_files(application, files, *, event=None, uploaded_by=None):
    """Faylları yoxlayıb əlavə edir. Yoxlama ``FileUploadValidator``-dadır.

    ``full_clean`` QƏSDƏN çağırılır: validator model sahəsinə bağlıdır və
    yalnız təmizləmə zamanı işə düşür, ``objects.create`` onu keçir.
    """
    incoming = list(files or [])
    # QA 2026-09-05 (P3-17): hədddən artıq fayl SƏSSİZCƏ atılırdı — istifadəçi
    # sənədinin əlavə olunmadığını görmürdü.
    if len(incoming) > MAX_ATTACHMENTS_PER_ACTION:
        raise ValidationError(
            {"files": [f"Bir əməliyyatda ən çox {MAX_ATTACHMENTS_PER_ACTION} fayl əlavə edilə bilər."]}
        )
    created = []
    for uploaded in incoming:
        # ZIP model validator-undan (uzantı + MIME + ölçü) keçir, amma arxivin
        # İÇİ yoxlanmır — zip-bomba/dərin yuva məhz burada tutulur (eyni qapı
        # `apps.exams.validators`-də də işlədilir).
        if (getattr(uploaded, "name", "") or "").lower().endswith(".zip"):
            validate_zip_archive(uploaded)
        attachment = ApplicationAttachment(
            organization=application.organization,
            application=application,
            event=event,
            file=uploaded,
            original_name=(getattr(uploaded, "name", "") or "sənəd")[:255],
            size=int(getattr(uploaded, "size", 0) or 0),
            content_type=content_type_for_name(getattr(uploaded, "name", "")),
            uploaded_by=uploaded_by,
        )
        attachment.full_clean(exclude=["event"])
        attachment.save()
        created.append(attachment)
    return created


#: İkiqat göndəriş pəncərəsi (P3-18) — eyni mətnli təkrar bu müddət ərzində rədd olunur.
DUPLICATE_WINDOW = timedelta(minutes=2)


def _exempt_from_daily_limit(user, organization) -> bool:
    """Gündəlik limitdən azad olanlar — YALNIZ mövcud, aydın anlayışlar.

    Superuser/superadmin və RİM şöbəsinin emalçısı (``access.is_universal_responder`` — təşkilatın hər
    müraciətinə cavab verən; texniki problemləri özü də qeydə alır). Başqa heç bir rol azad deyil.
    """
    if getattr(user, "is_superuser", False) or getattr(user, "is_superadmin", False):
        return True
    return access.is_universal_responder(user, organization)


def submitted_today(organization, user) -> int:
    """İstifadəçinin BU GÜN (``TIME_ZONE`` — Bakı — üzrə 00:00–24:00) göndərdiyi, silinməmiş müraciət sayı."""
    today = timezone.localdate()
    start = timezone.make_aware(datetime.combine(today, time.min))
    end = timezone.make_aware(datetime.combine(today + timedelta(days=1), time.min))
    return Application.objects.filter(
        organization=organization,
        created_by=user,
        created_at__gte=start,
        created_at__lt=end,
        deleted_at__isnull=True,
    ).count()


def enforce_daily_limit(organization, user) -> None:
    """Sahib 2026-11-04: bir istifadəçi gündə ən çox N müraciət (``applications.daily_limit``, defolt 10).

    Çağıran sayğac sətrini (``next_number``) ARTIQ kilidləyib — eyni təşkilatın paralel göndərişləri
    burada növbəyə düzülür, ona görə iki eyni anlı sorğu limiti birlikdə keçə bilmir.
    """
    if _exempt_from_daily_limit(user, organization):
        return
    limit = daily_limit()
    if submitted_today(organization, user) >= limit:
        raise TransitionDenied(
            "limit.daily",
            pgettext(
                _CTX,
                "Bir gündə ən çox {limit} müraciət göndərmək olar — bugünkü limitiniz dolub. "
                "Yeni müraciəti sabah göndərin; artıq göndərdiyiniz müraciətlərə cavab yaza bilərsiniz.",
            ).format(limit=limit),
            {"limit": limit},
        )


def reject_recent_duplicate(organization, user, kind, subject: str, body: str) -> None:
    """QA 2026-09-05 (P3-18): ikiqat klik / şəbəkə təkrarı eyni mətnlə İKİ müraciət yaradırdı — qısa pəncərədə eyni
    göndərən + növ + mövzu + mətn → rədd.

    Audit 2026-12-09: yoxlama sayğac kilidindən (``next_number``) SONRA gedir — əvvəl kilidsiz idi və iki eyni anlı
    klik hər ikisi «dublikat yoxdur» görüb iki müraciət yaradırdı. İndi ikinci sorğu kilidi gözləyir, birincinin
    commit olunmuş müraciətini görür və rədd olunur (tranzaksiya geri qayıdır, nömrə sərf olunmur)."""
    duplicate = Application.objects.filter(
        organization=organization,
        created_by=user,
        kind=kind,
        subject=subject.strip()[:255],
        body=body.strip(),
        created_at__gte=timezone.now() - DUPLICATE_WINDOW,
        deleted_at__isnull=True,
    ).first()
    if duplicate is not None:
        raise TransitionDenied(
            "duplicate.recent",
            pgettext(_CTX, "Eyni müraciət az əvvəl göndərilib — siyahıdan onun statusuna baxın."),
            {"number": duplicate.number},
        )


def _sent_to(unit, recipient) -> str:
    if is_teacher_unit(unit) and recipient is not None:
        return f"{recipient.get_full_name() or recipient.get_username()} adlı müəllimə"
    return f"«{unit.name}» şöbəsinə"


@transaction.atomic
def submit_application(
    *,
    organization,
    user,
    kind,
    subject: str,
    body: str,
    files=None,
    request=None,
    unit_override=None,
    recipient_id=None,
    scope_id=None,
) -> Application:
    """Yeni müraciət yaradır və aidiyyəti şöbəyə göndərir.

    Fail-closed yoxlamalar: ``application.create`` icazəsi, aktiv üzvlük
    (ailə), növün həmin ailəyə açıq olması, mətn uzunluqları.
    ``unit_override`` (Elanlar, 2026-10-06): elanın müəllifinin seçdiyi şöbə — yalnız
    bu təşkilatın AKTİV şöbəsi qəbul olunur; aidiyyət bölməsi yenə göndərənə görə həll olunur.
    """
    if not access.has_app_permission(user, organization, PERM_CREATE):
        raise TransitionDenied("permission.denied", pgettext(_CTX, "Müraciət yaratmaq səlahiyyətiniz yoxdur."))

    family = sender_family_for(user, organization)
    if family is None:
        raise TransitionDenied(
            "sender.no_membership", pgettext(_CTX, "Aktiv üzvlüyünüz olmadan müraciət göndərilə bilməz.")
        )
    if not kind.is_active or not kind.allows(family):
        raise TransitionDenied(
            "kind.not_allowed", pgettext(_CTX, "Bu müraciət növü sizin üçün açıq deyil."), {"kind": kind.code}
        )

    errors = validate_text(subject, body)
    if errors:
        raise ValidationError(errors)

    unit, scope_unit, family, sender_unit = route_for(kind, user, organization=organization, family=family)
    if unit_override is not None:
        if unit_override.organization_id != organization.pk or not unit_override.is_active:
            raise TransitionDenied("unit.invalid", pgettext(_CTX, "Seçilmiş şöbə bu təşkilatda aktiv deyil."))
        unit, scope_unit = unit_override, resolve_scope_unit(unit_override, sender_unit)
    from .academic_scope import creation_scope
    from .recipients import validate_destination

    # Sahib 2026-11-17: aidiyyəti tapılmayan göndərən dekanlığı (məktəbi) özü seçir.
    scope_unit = creation_scope(organization, family, scope_unit, unit, scope_id)
    recipient = validate_destination(unit, user, organization, family, recipient_id)
    # QA 2026-09-05 APPLICATIONS-01: aidiyyət bölməsini ÖRTƏN emalçı yoxdursa (məs. ixtisasın
    # koordinatoru təyin edilməyib) müraciət heç kimin inbox-una düşmür və bildiriş getmirdi.
    # Belə halda əhatə açılır — şöbənin rolunu daşıyan HƏR KƏS görür (fail-open görünüş,
    # əməl yenə rol qapısındadır) — və audit izində qeyd olunur.
    coverage_fallback = False
    if (
        scope_unit is not None
        and not unit.requires_scope
        and not members_covering_unit(organization, scope_unit, role_names=unit.role_names).exists()
    ):
        logger.warning(
            "applications: no handler covers %s for unit %s — falling back to org-wide scope",
            getattr(scope_unit, "pk", None),
            unit.code,
        )
        scope_unit = None
        coverage_fallback = True
    # Sayğac kilidi gündəlik limit yoxlamasından ƏVVƏL alınır (yarışa davamlı say); limit rədd edərsə
    # tranzaksiya geri qayıdır və nömrə də sərf olunmur.
    number = next_number(organization)
    reject_recent_duplicate(organization, user, kind, subject, body)
    enforce_daily_limit(organization, user)
    now = timezone.now()
    application = Application.objects.create(
        organization=organization,
        number=number,
        kind=kind,
        subject=subject.strip()[:255],
        body=body.strip(),
        created_by=user,
        sender_family=family,
        sender_scope_unit=sender_unit,
        status=ApplicationStatus.SUBMITTED,
        current_unit=unit,
        assigned_to=recipient,
        recipient_restricted=unit.requires_recipient,
        current_scope_unit=scope_unit,
        submitted_at=now,
        last_activity_at=now,
        sla_due_on=add_working_days(timezone.localdate(), kind.sla_days, calendar_for(organization)),
    )

    event = ApplicationEvent.objects.create(
        organization=organization,
        application=application,
        kind=EventKind.SUBMITTED,
        actor=user,
        actor_name=(user.get_full_name() or user.get_username())[:200],
        actor_role_name=family,
        to_unit=unit,
        new_status=ApplicationStatus.SUBMITTED,
        text=application.subject,
    )
    attach_files(application, files, event=event, uploaded_by=user)

    notify.audit(
        application,
        action=notify.AUDIT_CREATE,
        actor=user,
        event_kind=EventKind.SUBMITTED,
        changes={
            "kind": kind.code,
            "unit": unit.code,
            "number": application.number,
            **({"coverage": "fallback_unscoped"} if coverage_fallback else {}),
        },
        request=request,
    )
    notify.notify_current_unit(
        application,
        title=f"Yeni müraciət: {application.number}",
        message=f"{unit.name} — «{application.subject}»",
    )
    notify.notify_sender(
        application,
        title=f"Müraciətiniz göndərildi: {application.number}",
        message=f"{_sent_to(unit, recipient)} göndərildi · cavab müddəti {kind.sla_days} iş günü.",
    )
    return application


__all__ = [
    "attach_files",
    "enforce_daily_limit",
    "next_number",
    "reject_recent_duplicate",
    "submit_application",
    "submitted_today",
    "validate_text",
]
