"""
Profile page POST-action services (FAZA 8 refactor).

The ``accounts.views.profile.user_profile`` view historically grew to ~1900
lines because every profile-section POST handler lived inline. This module
extracts that logic into small, testable, reusable service functions so the
view stays thin.

Each function returns a plain result object / value and never touches the
HTTP request directly beyond what is passed in — keeping it unit-testable.
"""

from __future__ import annotations

import os
from urllib.parse import urlparse

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.images import get_image_dimensions
from django.core.files.storage import default_storage

from apps.notifications.models import NotificationType
from apps.notifications.public import create_notification_for_users
from core.upload_security import (
    IMAGE_ALLOWED_EXTENSIONS,
    randomize_uploaded_filename,
    validate_uploaded_file,
)

from .avatar_image import avatar_pixels_error

# Profile-avatar upload limits. Defined here (a service module) rather than
# imported from views._helpers so the service layer never depends on the view
# layer — that would risk a circular import and inverts the dependency
# direction. views._helpers re-exports these names for backward compatibility.
MAX_PROFILE_AVATAR_SIZE_BYTES = 10 * 1024 * 1024
PROFILE_AVATAR_ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp"}


def validate_profile_avatar_upload(uploaded_avatar) -> str:
    """Validate a profile-avatar upload.

    Returns an empty string when the file is valid, otherwise a human-readable
    Azerbaijani error message. Extracted verbatim from the former
    ``_validate_avatar_upload`` closure inside ``user_profile``.
    """
    if uploaded_avatar is None:
        return "Profil şəkli seçilməyib."

    if getattr(uploaded_avatar, "size", 0) > MAX_PROFILE_AVATAR_SIZE_BYTES:
        max_size_mb = MAX_PROFILE_AVATAR_SIZE_BYTES // (1024 * 1024)
        return f"Profil şəkli maksimum {max_size_mb} MB ola bilər."

    try:
        validate_uploaded_file(
            uploaded_avatar,
            allowed_extensions=PROFILE_AVATAR_ALLOWED_EXTENSIONS,
            max_size_mb=MAX_PROFILE_AVATAR_SIZE_BYTES // (1024 * 1024),
            allowed_mime_types=set(),
            allowed_mime_prefixes=("image/",),
        )
    except ValidationError as exc:
        return exc.messages[0]

    try:
        width, height = get_image_dimensions(uploaded_avatar)
        if not width or not height:
            return "Yüklənən fayl şəkil kimi oxunmadı."
        # PERF-2 H5 review: kiçik faylda nəhəng ölçü (dekompressiya «bombası») — yalnız
        # başlıqdan oxunan ölçü ilə, dekoddan ƏVVƏL rədd edilir (avatar_image.AVATAR_MAX_PIXELS).
        pixels_error = avatar_pixels_error(width, height)
        if pixels_error:
            return pixels_error
    except Exception:
        return "Yüklənən fayl şəkil formatında deyil və ya zədəlidir."
    finally:
        try:
            uploaded_avatar.seek(0)
        except Exception:
            pass
    return ""


# ── publish-notification action ────────────────────────────────────────────


def resolve_notification_recipients(user, capabilities, target: str, *, organization=None):
    """Resolve a notification *target* string to a queryset of recipient users.

    Returns a queryset/list of users, or ``None`` when the target is invalid
    or *user* is not authorised for it. Extracted verbatim from the former
    ``_get_notification_recipients`` helper in ``views.profile``.

    *organization* — sorğunun AKTİV təşkilatı (``org_<id>`` hədəfi üçün
    qeyri-superadmin yalnız onu və yalnız org admini kimi seçə bilər).
    """
    from apps.exams.models import StudentGroup
    from apps.organizations.models import Membership, Organization

    is_superadmin = capabilities["is_superadmin"]
    User = get_user_model()

    if target == "all":
        if not is_superadmin:
            return None
        return User.objects.filter(is_active=True)

    if target.startswith("org_"):
        org_id = (target[4:] or "").strip()
        if not org_id:
            return None
        try:
            org = Organization.objects.get(pk=org_id, is_active=True, status="active")
        except (ValidationError, Organization.DoesNotExist):
            return None
        # Superadmin can target any org; org admin only their own.
        # Audit 2026-09-28 T-01: əvvəl hədəf org-da İSTƏNİLƏN üzvlük kifayət
        # edirdi — adi müəllim bütün universitetə, başqa org-da tələbə üzvlüyü
        # olan admin isə o org-a bildiriş göndərə bilirdi. İndi: hədəf AKTİV
        # təşkilat olmalı VƏ aktor orada org admini olmalıdır.
        if not is_superadmin:
            if organization is None or str(org.pk) != str(getattr(organization, "pk", "")):
                return None
            from .notification_scopes import can_target_whole_organization

            # Rol auditi 2026-10-13: UNIT əhatəli admin (dekan) bütün təşkilata göndərmir.
            if not can_target_whole_organization(user, capabilities, organization):
                return None
        member_user_ids = Membership.objects.filter(organization=org, is_active=True).values_list("user_id", flat=True)
        return User.objects.filter(pk__in=member_user_ids, is_active=True)

    if target.startswith("unit_"):
        from .notification_scopes import resolve_unit_target

        return resolve_unit_target(user, capabilities, target, active_organization=organization)

    if target.startswith("role_"):
        from .notification_scopes import resolve_role_target

        return resolve_role_target(user, capabilities, target, active_organization=organization)

    if target.startswith("group_"):
        try:
            grp_id = int(target[6:])
        except (ValueError, IndexError):
            return None
        try:
            group = StudentGroup.objects.get(pk=grp_id)
        except StudentGroup.DoesNotExist:
            return None
        # Only the teacher who owns the group (or superadmin) may target it.
        if not is_superadmin and group.teacher_id != user.pk:
            return None
        return group.students.filter(is_active=True)

    return None


def count_notification_recipients(request, capabilities, targets) -> int:
    """Seçilən hədəflərin birləşməsində NEÇƏ unikal istifadəçi var (sahib 2026-12-19: «neçə nəfərə bildiriş
    gedəcəyini göstər»). Göndərişlə EYNİ həll yolu (`resolve_notification_recipients`) — icazəsiz hədəf 0 sayılır."""
    from core.tenancy import get_request_organization

    organization = get_request_organization(request)
    user_ids: set = set()
    for target in targets[:50]:
        recipients = resolve_notification_recipients(request.user, capabilities, target, organization=organization)
        if recipients is not None:
            user_ids.update(recipients.values_list("pk", flat=True))
    return len(user_ids)


# Result message keys returned by publish_system_notification. The view maps
# these to translated, user-facing strings via gettext.
PUBLISH_NOTIFICATION_TITLE_REQUIRED = "notif_title_required"
PUBLISH_NOTIFICATION_LINK_INVALID = "notif_link_invalid"
PUBLISH_NOTIFICATION_IMAGE_TOO_LARGE = "notif_image_too_large"
PUBLISH_NOTIFICATION_IMAGE_INVALID = "notif_image_invalid"
PUBLISH_NOTIFICATION_SENT = "notif_sent_success"
PUBLISH_NOTIFICATION_NO_RECIPIENTS = "notif_no_recipients"
# Əlavə fayllar (2026-09-08) — açar mətnin özüdür (tərcümə cədvəlində yoxdur).
PUBLISH_NOTIFICATION_FILE_TOO_LARGE = "Əlavə edilən faylın ölçüsü 10 MB limitini keçir."
PUBLISH_NOTIFICATION_FILE_INVALID = (
    "Əlavə edilən fayl tipi dəstəklənmir (PDF, Word, Excel, PowerPoint, mətn, ZIP və şəkil olar)."
)
PUBLISH_NOTIFICATION_TOO_MANY_FILES = "Bir bildirişə ən çox 5 fayl əlavə etmək olar."
# Bir nəfərə göndəriş (sahib 2026-12-22).
PUBLISH_NOTIFICATION_NEED_PERSON = "Bildirişin göndəriləcəyi şəxsi seçin."
PUBLISH_NOTIFICATION_PERSON_DENIED = "Seçilmiş şəxsə bildiriş göndərmək mümkün deyil."

_NOTIFICATION_IMAGE_MAX_MB = 5
_NOTIFICATION_FILE_MAX_MB = 10
_NOTIFICATION_FILES_MAX = 5
NOTIFICATION_FILE_ALLOWED_EXTENSIONS = {
    ".pdf",
    ".doc",
    ".docx",
    ".xls",
    ".xlsx",
    ".ppt",
    ".pptx",
    ".txt",
    ".csv",
    ".zip",
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".webp",
}


def _store_notification_files(files) -> tuple[list, str]:
    """Əlavə faylları yoxlayıb saxlayır → (`attachments`, xəta açarı)."""
    if len(files) > _NOTIFICATION_FILES_MAX:
        return [], PUBLISH_NOTIFICATION_TOO_MANY_FILES
    attachments = []
    for uploaded in files:
        if getattr(uploaded, "size", 0) > _NOTIFICATION_FILE_MAX_MB * 1024 * 1024:
            return [], PUBLISH_NOTIFICATION_FILE_TOO_LARGE
        try:
            validate_uploaded_file(
                uploaded,
                allowed_extensions=NOTIFICATION_FILE_ALLOWED_EXTENSIONS,
                max_size_mb=_NOTIFICATION_FILE_MAX_MB,
                allowed_mime_types=set(),
                allowed_mime_prefixes=("image/", "text/", "application/"),
            )
        except ValidationError:
            return [], PUBLISH_NOTIFICATION_FILE_INVALID
        original_name = os.path.basename(getattr(uploaded, "name", "") or "fayl")[:120]
        randomize_uploaded_filename(uploaded)
        saved_path = default_storage.save(os.path.join("notifications", "files", uploaded.name), uploaded)
        attachments.append(
            {"name": original_name, "url": default_storage.url(saved_path), "size": int(getattr(uploaded, "size", 0))}
        )
    return attachments, ""


def publish_system_notification(*, request, capabilities) -> tuple[bool, str]:
    """Handle the profile page's "publish-notification" POST action.

    Reads the notification fields from ``request.POST`` / ``request.FILES``,
    validates them, fans out to the resolved recipients, and returns
    ``(ok, message_key)`` where *message_key* is one of the
    ``PUBLISH_NOTIFICATION_*`` constants above. The caller is responsible for
    turning the key into a translated flash message.
    """
    notif_title = (request.POST.get("notif_title") or "").strip()
    notif_message = (request.POST.get("notif_message") or "").strip()

    # Accept multiple targets submitted as a checkbox list.
    notif_targets = [t.strip() for t in request.POST.getlist("notif_targets") if t.strip()]
    # Fall back to the old single-value field for backward compatibility.
    if not notif_targets:
        single = (request.POST.get("notif_target") or "").strip()
        if single:
            notif_targets = [single]
    if not notif_targets:
        notif_targets = ["all"]

    notif_link = (request.POST.get("notif_link") or "").strip()
    notif_image_file = request.FILES.get("notif_image")

    if not notif_title:
        return False, PUBLISH_NOTIFICATION_TITLE_REQUIRED

    from core.tenancy import get_request_organization

    from .notification_person import SEVERITY_WARNING, resolve_person

    active_organization = get_request_organization(request)
    # Sahib 2026-12-22: «Bir nəfərə» rejimi — qrup hədəfləri nəzərə alınmır, yalnız seçilmiş şəxs.
    person = None
    if (request.POST.get("notif_mode") or "").strip() == "person":
        raw_person = (request.POST.get("notif_person") or "").strip()
        if not raw_person:
            return False, PUBLISH_NOTIFICATION_NEED_PERSON
        person = resolve_person(request.user, capabilities, active_organization, raw_person)
        if person is None:
            return False, PUBLISH_NOTIFICATION_PERSON_DENIED

    # Validate the optional link — require an explicit http/https scheme.
    if notif_link:
        try:
            parsed_link = urlparse(notif_link)
            if parsed_link.scheme not in ("http", "https"):
                raise ValueError("invalid scheme")
        except Exception:
            return False, PUBLISH_NOTIFICATION_LINK_INVALID

    # Validate + persist the optional image.
    notif_image_url = ""
    if notif_image_file:
        max_bytes = _NOTIFICATION_IMAGE_MAX_MB * 1024 * 1024
        if getattr(notif_image_file, "size", 0) > max_bytes:
            return False, PUBLISH_NOTIFICATION_IMAGE_TOO_LARGE
        try:
            validate_uploaded_file(
                notif_image_file,
                allowed_extensions=IMAGE_ALLOWED_EXTENSIONS,
                max_size_mb=_NOTIFICATION_IMAGE_MAX_MB,
                allowed_mime_types=set(),
                allowed_mime_prefixes=("image/",),
            )
        except ValidationError:
            return False, PUBLISH_NOTIFICATION_IMAGE_INVALID
        randomize_uploaded_filename(notif_image_file)
        saved_path = default_storage.save(
            os.path.join("notifications", "images", notif_image_file.name),
            notif_image_file,
        )
        notif_image_url = default_storage.url(saved_path)

    metadata = {"image_url": notif_image_url} if notif_image_url else {}
    if (request.POST.get("notif_warning") or "").strip() == "1":
        metadata["severity"] = SEVERITY_WARNING

    # Əlavə fayllar (sahib, 2026-09-08): `notif_files` (çoxlu). Metadata-da
    # `attachments: [{name, url, size}]` — bildiriş siyahısı və modal göstərir.
    notif_files = [f for f in request.FILES.getlist("notif_files") if f]
    if notif_files:
        attachments, error_key = _store_notification_files(notif_files)
        if error_key:
            return False, error_key
        metadata["attachments"] = attachments

    if person is not None:
        send_to_person(
            request,
            active_organization,
            person,
            title=notif_title,
            message=notif_message,
            link=notif_link,
            metadata=metadata,
        )
        return True, PUBLISH_NOTIFICATION_SENT

    # Resolve each selected target and collect unique recipients.
    User = get_user_model()
    sent_to_user_ids: set = set()
    for notif_target in notif_targets:
        recipients = resolve_notification_recipients(
            request.user, capabilities, notif_target, organization=active_organization
        )
        if recipients is None:
            continue
        qs_ids = list(recipients.values_list("pk", flat=True).exclude(pk__in=sent_to_user_ids))
        if not qs_ids:
            continue
        target_recipients = User.objects.filter(pk__in=qs_ids)
        create_notification_for_users(
            recipients=target_recipients,
            title=notif_title,
            message=notif_message,
            link=notif_link,
            notification_type=NotificationType.SYSTEM,
            metadata=metadata or None,
        )
        sent_to_user_ids.update(qs_ids)

    if sent_to_user_ids:
        _audit_publish(
            request,
            active_organization,
            title=notif_title,
            metadata=metadata,
            targets=notif_targets,
            recipients=len(sent_to_user_ids),
        )
        return True, PUBLISH_NOTIFICATION_SENT
    return False, PUBLISH_NOTIFICATION_NO_RECIPIENTS


def send_to_person(request, organization, person, *, title, message, link="", metadata=None) -> None:
    """«Bir nəfərə» göndərişin özü — profil forması və «IP blokları → Riskli hesablar» eyni yolu işlədir:
    göndərən adı aktorun adıdır, göndəriş audit jurnalına düşür."""
    from .notification_person import person_label

    metadata = dict(metadata or {})
    metadata["sender_label"] = request.user.get_full_name() or request.user.get_username()
    create_notification_for_users(
        recipients=[person],
        title=title,
        message=message,
        link=link,
        notification_type=NotificationType.SYSTEM,
        metadata=metadata,
    )
    _audit_publish(request, organization, title=title, metadata=metadata, person=person, label=person_label(person))


def _audit_publish(request, organization, *, title, metadata, person=None, label="", targets=None, recipients=1):
    """«Bildiriş göndər» audit jurnalına (kim, kimə/hansı hədəflərə, başlıq, xəbərdarlıqdırmı). Yazı alınmasa
    göndəriş geri qaytarılmır — bildiriş artıq çatıb."""
    import logging

    from core.audit import log_action
    from core.constants import AuditAction

    try:
        log_action(
            action=AuditAction.CREATE,
            user=request.user,
            organization=organization,
            request=request,
            resource_type="InAppNotification",
            resource_id=str(person.pk) if person is not None else "",
            resource_repr=(f"Bildiriş → {label}" if person is not None else f"Bildiriş → {recipients} nəfər")[:500],
            new_values={
                "title": title[:255],
                "mode": "person" if person is not None else "targets",
                "targets": list(targets or [])[:50],
                "recipients": recipients,
                "warning": metadata.get("severity") == "warning",
            },
            reason="Bildiriş göndərildi",
        )
    except Exception:  # pragma: no cover - audit yazısı göndərişi yıxmamalıdır
        logging.getLogger(__name__).exception("Bildiriş göndərişi audit jurnalına yazılmadı")
