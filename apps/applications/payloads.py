"""JSON payload qurucuları — API MÜQAVİLƏSİNİN yeganə mənbəyi.

UI agenti bu strukturları oxuyur; view-lar yalnız HTTP qabığıdır. Payload-lar
İCAZƏ-AGAH-dır: `is_internal` qeydlər sahibə göstərilmir, ``allowed_actions``
məhz həmin istifadəçi üçün hesablanır.
"""

from __future__ import annotations

import re

from django.db.models import Prefetch
from django.urls import reverse
from django.utils import timezone

from core.roles import role_key_label
from core.staff_position import is_placeholder_role_name

from .constants import (
    ATTACHMENT_ACCEPT,
    BADGE_PALETTES,
    GRADE_APPEAL_KIND_CODE,
    MAX_ATTACHMENT_MB,
    MAX_ATTACHMENTS_PER_ACTION,
    MAX_CLOSE_REASON_LENGTH,
    MIN_BODY_LENGTH,
    MIN_NOTE_LENGTH,
    MIN_SUBJECT_LENGTH,
    STATUS_PALETTE,
    ApplicationStatus,
    EventKind,
    SenderFamily,
)
from .models import ApplicationContentRevision
from .services import access
from .services.content import can_edit_application, current_reply
from .services.reply_visibility import can_moderate, moderatable_event_ids
from .services.sender_identity import sender_person
from .services.teacher_unit import TEACHER_UNIT_CODE
from .sla import calendar_for, sla_banner
from .state_machine import available_actions


def _palette(code: str) -> dict:
    return BADGE_PALETTES.get(code) or BADGE_PALETTES["neutral"]


def person(user) -> dict:
    if user is None:
        return {"id": None, "name": ""}
    return {
        "id": str(user.pk),
        "name": user.get_full_name() or user.get_username(),
        "username": user.get_username(),
    }


def status_payload(status: str) -> dict:
    palette_code = STATUS_PALETTE.get(status, "neutral")
    return {
        "key": status,
        "label": str(ApplicationStatus(status).label),
        "palette": palette_code,
        **_palette(palette_code),
    }


STATUS_CATALOG = tuple(status_payload(choice.value) for choice in ApplicationStatus)


def unit_payload(unit) -> dict:
    return {
        "id": str(unit.pk),
        "code": unit.code,
        "name": unit.name,
        "note": unit.note,
        "resolve_by": unit.resolve_by,
        "requires_recipient": unit.requires_recipient,
    }


def kind_payload(kind, *, destination=None, sla_days=None) -> dict:
    payload = {
        "id": str(kind.pk),
        "code": kind.code,
        "label": kind.label,
        "note": kind.note,
        "sla_days": int(sla_days if sla_days is not None else kind.sla_days),
        "palette": kind.badge_palette,
        **_palette(kind.badge_palette),
        "families": kind.families,
    }
    if destination is not None:
        payload["destination"] = unit_payload(destination)
        payload["routing_hint"] = (
            f"Bu müraciət «{destination.name}»-nə gedəcək · cavab müddəti {payload['sla_days']} iş günü."
        )
        if destination.code == TEACHER_UNIT_CODE:
            payload["routing_hint"] = (
                f"Müraciət yalnız seçdiyiniz müəllimə gedəcək · cavab müddəti {payload['sla_days']} iş günü."
            )
    if kind.code == GRADE_APPEAL_KIND_CODE:
        payload["external_link"] = _appeals_link()
    return payload


def _appeals_link() -> dict:
    try:
        url = reverse("appeals:my_appeals")
    except Exception:  # noqa: BLE001 — apellyasiya modulu söndürülə bilər
        return {}
    return {"label": "Rəsmi apellyasiya üçün «Apellyasiyalarım» bölməsi", "url": url}


def _visible_attachment_count(application, viewer_is_handler) -> int:
    """Siyahı sətrinin sənəd sayı (SEC-04 qaydası). Siyahı sorğusu sənədləri `_internal_note`
    bayrağı ilə prefetch edir — onda SIFIR əlavə sorğu; prefetch yoxdursa DB-dən sayılır."""
    if application.deleted_at is not None:
        return 0
    cached = getattr(application, "_prefetched_objects_cache", {}).get("attachments")
    if cached is not None:
        items = [item for item in cached if not getattr(item, "_hidden_reply", False)]
        if viewer_is_handler:
            return len(items)
        return sum(1 for item in items if not getattr(item, "_internal_note", False))
    if viewer_is_handler:
        return application.attachments.filter(event__hidden_at__isnull=True).count()
    return application.attachments.filter(event__hidden_at__isnull=True).exclude(event__is_internal=True).count()


def attachment_payload(attachment) -> dict:
    return {
        "id": str(attachment.pk),
        "name": attachment.original_name,
        "size": attachment.size,
        "content_type": attachment.content_type,
        "download_url": reverse(
            "applications:attachment_download",
            kwargs={"application_id": attachment.application_id, "attachment_id": attachment.pk},
        ),
    }


#: Avtomatik hadisələr (``maintenance``): ad artıq «Sistem»-dir — rol sətri təkrar yazılmır.
_HIDDEN_ACTOR_ROLES = frozenset({"system"})
#: Rol açarı / ailə kodu formatı (``student``, ``exam_center_staff``); qalanı insan mətnidir.
_ROLE_KEY_CHARS = re.compile(r"^[a-z0-9_]+$")


def actor_role_label(value, display_name="") -> str:
    """Hadisənin ``actor_role_name`` snapshot-u → AZ rol etiketi (2026-12-22).

    Saxlanan dəyər rol açarıdır (``workflow._write_event`` → ``handler_role_for``: ``exam_center_staff``,
    ``monitoring_head``…), göndərənin ailəsidir (``submit``: ``student``/``teacher``/``staff``) və ya ``system``.
    Göstərmə anında tərcümə olunur — köhnə hadisələr də düzgün görünür. Xam snake_case açar HEÇ VAXT qaytarılmır:
    tanınmayan açar boş sətir verir (UI rol sətrini gizlədir). Artıq insan mətnidirsə toxunulmur.
    """
    raw = str(value or "").strip()
    if not raw or raw in _HIDDEN_ACTOR_ROLES or is_placeholder_role_name(raw):
        return ""
    if not _ROLE_KEY_CHARS.match(raw):
        return raw
    label = role_key_label(raw, display_name)
    if label:
        return str(label)
    if raw in SenderFamily.values:
        return str(SenderFamily(raw).label)
    return ""


def actor_role_labels(organization_id, values) -> dict:
    """``{saxlanan dəyər: AZ etiket}`` — təşkilatın ``Role.display_name``-i ilə, BİR sorğu."""
    from apps.organizations.models import Role

    keys = {str(value or "").strip() for value in values} - {""}
    displays = {}
    if keys and organization_id:
        displays = dict(
            Role.objects.filter(organization_id=organization_id, name__in=keys).values_list("name", "display_name")
        )
    return {key: actor_role_label(key, displays.get(key, "")) for key in keys}


#: RİM rəhbərinin köhnə cavablarında yazılmış aşağı rollar (2026-12-25-dək ən aşağı rol saxlanırdı).
_RIM_HEAD_ROLE = "ikt_rehber"
_BELOW_RIM_HEAD = frozenset({"rim_staff", "teacher"})


def shown_actor_roles(organization_id, events, sender_id=None) -> dict:
    """``{hadisə id: rol açarı}`` — cavab yazılanda RİM rəhbəri olan şəxs rəhbər kimi göstərilir.

    Saxlanan snapshot DƏYİŞMİR. Üzvlük hadisədən sonra başlayıbsa (sonradan rəhbər olub) köhnə rol qalır; müraciət
    sahibinin öz sözünə toxunulmur.
    """
    from apps.organizations.models import Membership

    roles = {event.pk: str(event.actor_role_name or "").strip() for event in events}
    low = [e for e in events if roles[e.pk] in _BELOW_RIM_HEAD and e.actor_id and e.actor_id != sender_id]
    if not low or not organization_id:
        return roles
    since: dict = {}
    for user_id, joined in Membership.objects.filter(
        organization_id=organization_id,
        user_id__in={event.actor_id for event in low},
        is_active=True,
        role__name=_RIM_HEAD_ROLE,
        role__is_active=True,
    ).values_list("user_id", "created_at"):
        since[user_id] = min(joined, since.get(user_id, joined))
    for event in low:
        if event.actor_id in since and since[event.actor_id] <= event.created_at:
            roles[event.pk] = _RIM_HEAD_ROLE
    return roles


def event_payload(event, *, sender_id=None, viewer=None, moderatable_ids=None, role_labels=None, role=None) -> dict:
    """Zaman xəttinin bir sətri.

    ``sender_id`` verilirsə hadisə YAZIŞMA tərəfi ilə işarələnir
    (``actor_is_sender``): UI müraciət sahibinin sözünü şöbənin cavabından
    vizual olaraq ayırır. Ad müqayisəsi kifayət deyil (adaşlar) — id verilir.
    """
    text, revision = current_reply(event)
    deleted = event.application.deleted_at is not None
    stored_role = role if role is not None else shown_actor_roles(event.organization_id, [event], sender_id)[event.pk]
    if role_labels is None or stored_role not in role_labels:
        role_labels = actor_role_labels(event.organization_id, [stored_role])
    return {
        "id": str(event.pk),
        "kind": event.kind,
        "kind_label": str(EventKind(event.kind).label),
        "actor": event.actor_name or person(event.actor)["name"],
        "actor_role": role_labels.get(stored_role, ""),
        "actor_is_sender": bool(sender_id is not None and event.actor_id and event.actor_id == sender_id),
        "from_unit": event.from_unit.name if event.from_unit_id else "",
        "to_unit": event.to_unit.name if event.to_unit_id else "",
        "old_status": event.old_status,
        "new_status": event.new_status,
        "text": "Cavab silinib." if event.hidden_at else text,
        "revision": str(revision.pk) if revision else "",
        "edited_at": revision.created_at.isoformat() if revision else None,
        "is_hidden": bool(event.hidden_at),
        "can_moderate": bool(
            not deleted
            and viewer
            and (
                event.pk in moderatable_ids
                if moderatable_ids is not None
                else can_moderate(viewer, event.application, event)
            )
        ),
        "is_internal": event.is_internal,
        "created_at": event.created_at.isoformat(),
        "attachments": (
            [] if event.hidden_at or deleted else [attachment_payload(item) for item in event.attachments.all()]
        ),
    }


def row_payload(application, *, viewer_is_handler: bool) -> dict:
    """Siyahı sətri (dizayn §4.6)."""
    return {
        "id": str(application.pk),
        "number": application.number,
        "subject": application.subject,
        "kind": {
            "code": application.kind.code,
            "label": application.kind.label,
            "palette": application.kind.badge_palette,
            **_palette(application.kind.badge_palette),
        },
        "status": status_payload(application.status),
        "current_unit": unit_payload(application.current_unit),
        "requester": sender_person(application),
        "requester_scope": (
            application.sender_scope_unit.name
            if application.sender_scope_unit_id
            and application.sender_scope_unit.organization_id == application.organization_id
            else ""
        ),
        "submitted_at": application.submitted_at.isoformat(),
        "last_activity_at": application.last_activity_at.isoformat(),
        "sla_due_on": application.sla_due_on.isoformat() if application.sla_due_on else None,
        "is_open": application.is_open,
        "is_overdue": application.is_overdue,
        # SEC-04 (2026-10-07): daxili qeydin sənədi emalçı olmayana sayılmır (detal dəqiq sayı yazır).
        "attachment_count": _visible_attachment_count(application, viewer_is_handler),
        "owner_label": ("sizdədir" if viewer_is_handler else f"{application.current_unit.name}-də"),
    }


def _action_status(application, is_handler: bool) -> str:
    """Düymələrin hesablandığı status: «Yeni» müraciətdə emalçıya «Baxılır» düymələri.

    Cari şöbənin emalçısı üçün detalın açılışı onsuz da «Baxılır»a keçirir; RİM başqa
    şöbənin «Yeni» müraciətini açanda keçid QƏSDƏN olmur, amma cavab verə bilməlidir —
    ilk qərar ``workflow._take_into_review`` ilə «Baxılır» hadisəsini özü yazır.
    """
    if is_handler and application.status == ApplicationStatus.SUBMITTED.value:
        return ApplicationStatus.IN_REVIEW.value
    return application.status


def detail_payload(application, *, user) -> dict:
    """Detal paneli (dizayn §4.7) — icazəyə görə süzülmüş zaman xətti."""
    from .services.academic_scope import forward_school_options, forward_scope_options

    is_handler = access.can_act(user, application)
    is_sender = access.is_sender(user, application)
    sees_internal = is_handler or access.can_see_internal(user, application)
    events = application.events.select_related("actor", "from_unit", "to_unit").prefetch_related(
        "attachments",
        Prefetch(
            "content_revisions",
            queryset=ApplicationContentRevision.objects.only("id", "event_id", "new_text", "created_at"),
        ),
    )
    if not sees_internal:
        events = events.filter(is_internal=False)
    event_list = list(events)
    moderatable = set() if application.deleted_at else moderatable_event_ids(user, application, event_list)
    for event in event_list:
        event.application = application
    roles = shown_actor_roles(application.organization_id, event_list, application.created_by_id)
    role_labels = actor_role_labels(application.organization_id, roles.values())
    timeline = [
        event_payload(
            event,
            sender_id=application.created_by_id,
            viewer=user,
            moderatable_ids=moderatable,
            role_labels=role_labels,
            role=roles[event.pk],
        )
        for event in event_list
    ]
    # SEC-04 (2026-10-07): daxili qeydə qoşulan sənəd də daxili qeyd kimi gizlidir — əvvəl
    # ümumi siyahıya düşürdü və sahib onun adını görüb endirə bilirdi.
    attachments = application.attachments.filter(event__hidden_at__isnull=True).order_by("created_at")
    if not sees_internal:
        attachments = attachments.exclude(event__is_internal=True)
    attachments = [] if application.deleted_at else [attachment_payload(item) for item in attachments]
    edited_at = (
        application.content_revisions.filter(event__isnull=True)
        .order_by("-created_at", "-id")
        .values_list("created_at", flat=True)
        .first()
    )
    return {
        **row_payload(application, viewer_is_handler=is_handler),
        "attachment_count": len(attachments),
        "body": application.body,
        "updated_at": application.updated_at.isoformat(),
        "deleted_at": application.deleted_at.isoformat() if application.deleted_at else None,
        "edited_at": edited_at.isoformat() if edited_at else None,
        "content_actions": {
            "can_edit": can_edit_application(user, application),
            "can_delete": access.can_manage_application(user, application) and not application.deleted_at,
            "can_restore": access.can_manage_application(user, application) and bool(application.deleted_at),
        },
        "assigned_to": person(application.assigned_to) if application.assigned_to_id else None,
        # Sahib 2026-12-12: «konkret şəxsə» göndərilib — cari şöbədə yalnız ``assigned_to`` görür.
        "personal": bool(application.personal),
        "current_scope_unit": (application.current_scope_unit.name if application.current_scope_unit_id else ""),
        "forward_scopes": forward_scope_options(application, user) if is_handler else [],
        "forward_schools": forward_school_options(application, user) if is_handler else [],
        "sla": sla_banner(
            due_on=application.sla_due_on,
            sla_days=application.kind.sla_days,
            today=timezone.localdate(),
            is_open=application.is_open,
            waiting_for_sender=application.status == ApplicationStatus.WAITING_INFO,
            status_label=application.status_label,
            holidays=calendar_for(application.organization_id),
        ),
        # BÜTÜN sənədlər — dizayn §4.7-nin «Əlavə olunan sənədlər» bölməsi tam
        # siyahıdır; hadisəyə bağlı olanlar əlavə olaraq zaman xəttində də görünür.
        "attachments": attachments,
        "events": timeline,
        "viewer": {
            "is_handler": is_handler,
            "is_sender": is_sender,
            "is_watcher": (not is_handler) and (not is_sender),
        },
        "allowed_actions": (
            []
            if application.deleted_at
            else list(
                available_actions(
                    status=_action_status(application, is_handler), is_handler=is_handler, is_sender=is_sender
                )
            )
        ),
    }


def rules_payload() -> dict:
    """Klient tərəfli yoxlamanın SERVER qaydası ilə eyni olması üçün.

    Yükləmə hədləri də buradadır: fayl seçicisi (`accept`, ölçü, say) qaydanı
    TƏKRAR YAZMIR — server nə qəbul edirsə, UI onu göstərir.
    """
    return {
        "min_subject_length": MIN_SUBJECT_LENGTH,
        "min_body_length": MIN_BODY_LENGTH,
        "min_note_length": MIN_NOTE_LENGTH,
        "max_close_reason_length": MAX_CLOSE_REASON_LENGTH,
        "max_files": MAX_ATTACHMENTS_PER_ACTION,
        "max_file_mb": MAX_ATTACHMENT_MB,
        "allowed_extensions": list(ATTACHMENT_ACCEPT),
    }


__all__ = [
    "STATUS_CATALOG",
    "attachment_payload",
    "detail_payload",
    "event_payload",
    "kind_payload",
    "person",
    "row_payload",
    "rules_payload",
    "status_payload",
    "unit_payload",
]
