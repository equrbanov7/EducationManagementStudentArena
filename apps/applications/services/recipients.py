"""Kataloq əsasında konkret ünvan və tələbə göndərişi yoxlaması."""

from core.person_names import person_label

from ..state_machine import TransitionDenied
from . import teacher_unit


def selectable_units(units, family):
    return [unit for unit in units if family != "student" or unit.accepts_students]


def recipient_users(unit):
    from django.contrib.auth import get_user_model

    return (
        get_user_model()
        .objects.filter(
            is_active=True,
            memberships__organization_id=unit.organization_id,
            memberships__is_active=True,
            memberships__role__is_active=True,
            memberships__role__organization_id=unit.organization_id,
            memberships__role__name__in=unit.role_names,
        )
        .distinct()
        .order_by("last_name", "first_name", "pk")
    )


def _recipient_titles(unit, user_ids):
    """Hər alıcının vəzifəsi: üzvlük ``title``-ı, yoxdursa profilin ``staff_position``-ı.

    2026-11-10 (sahib): «prorektorun adı-soyadı yanında NƏ prorektoru olduğu da yazılsın» —
    məs. «Tədris işləri üzrə prorektor». Hər iki mənbə bir sorğu ilə oxunur (N+1 yox).
    """
    from django.contrib.auth import get_user_model

    from apps.organizations.models import Membership

    titles = {}
    memberships = Membership.objects.filter(
        organization_id=unit.organization_id,
        user_id__in=user_ids,
        is_active=True,
        role__name__in=unit.role_names,
    ).exclude(title="")
    for user_id, title in memberships.values_list("user_id", "title"):
        titles.setdefault(user_id, title.strip())
    missing = [pk for pk in user_ids if not titles.get(pk)]
    if missing:
        rows = get_user_model().objects.filter(pk__in=missing).values_list("pk", "profile__staff_position")
        for user_id, position in rows:
            if (position or "").strip():
                titles[user_id] = position.strip()
    return titles


def destination_payload(unit):
    if not unit.requires_recipient or teacher_unit.is_teacher_unit(unit):
        return []
    users = list(recipient_users(unit).select_related("profile"))
    titles = _recipient_titles(unit, [user.pk for user in users])
    if "vice_rector" in unit.role_names:
        # Heyət siyahısında vəzifə bölmə başlığı ilə yazılıb («Elmi işlər üzrə») — «… üzrə prorektor» oxunsun.
        titles = {
            pk: title if "prorektor" in title.casefold() else f"{title} prorektor" for pk, title in titles.items()
        }
    return [
        # Seçici: «Soyad Ad Ata adı» (sahib 2026-11-15).
        {"id": str(user.pk), "name": person_label(user), "title": titles.get(user.pk, "")}
        for user in users
    ]


def validate_destination(unit, user, organization, family, recipient_id):
    if unit.organization_id != organization.pk or not unit.is_active:
        raise TransitionDenied("unit.invalid", "Seçilmiş şöbə aktiv deyil.")
    if family == "student" and not unit.accepts_students:
        raise TransitionDenied("unit.student_denied", "Tələbələr bu şöbəyə müraciət göndərə bilməzlər.")
    if not unit.requires_recipient:
        return None
    to_teacher = teacher_unit.is_teacher_unit(unit)
    if to_teacher:
        teacher_unit.ensure_can_write(user, organization)
    try:
        recipient = recipient_users(unit).filter(pk=int(recipient_id)).first()
    except (TypeError, ValueError):
        recipient = None
    if to_teacher and (recipient is None or recipient.pk == user.pk):
        raise TransitionDenied("recipient.required", "Müraciətin ünvanlandığı müəllimi seçin.")
    if recipient is None:
        raise TransitionDenied("recipient.required", "Müraciətin ünvanlandığı prorektoru seçin.")
    return recipient


def personal_candidates(unit, organization, scope_unit):
    """«Konkret şəxsə göndər» seçicisi (sahib 2026-12-12): şöbəni həmin bölmədə əhatə edən AKTİV emalçılar.

    Prorektor şöbəsinin öz (məcburi) seçicisi var — burada boşdur.
    """
    if unit.requires_recipient:
        return []
    from .notify import unit_handler_users

    users = [user for user in unit_handler_users(organization, unit, scope_unit) if user.is_active]
    return sorted(users, key=lambda user: (user.last_name.casefold(), user.first_name.casefold(), user.pk))


def personal_payload(unit, organization, scope_unit):
    from django.contrib.auth import get_user_model

    from core.person_names import PATRONYMIC_LOOKUP

    users = personal_candidates(unit, organization, scope_unit)
    titles = _recipient_titles(unit, [user.pk for user in users])
    patronymics = dict(
        get_user_model().objects.filter(pk__in=[user.pk for user in users]).values_list("pk", PATRONYMIC_LOOKUP)
    )
    return [
        {
            "id": str(user.pk),
            "name": person_label(user, patronymic=patronymics.get(user.pk) or ""),
            "title": titles.get(user.pk, ""),
        }
        for user in users
    ]


def validate_personal(unit, organization, scope_unit, recipient_id):
    """Seçilmiş şəxs hədəf şöbəni HƏMİN bölmədə emal edən aktiv əməkdaş olmalıdır (fail-closed)."""
    from django.contrib.auth import get_user_model

    from .access import handles_unit

    try:
        person = get_user_model().objects.filter(pk=int(recipient_id), is_active=True).first()
    except (TypeError, ValueError):
        person = None
    if person is None or unit.requires_recipient or not handles_unit(person, organization, unit, scope_unit):
        raise TransitionDenied("recipient.not_handler", "Seçilən şəxs bu şöbənin əməkdaşı deyil.")
    return person


def apply_forward_destination(application, target_unit, user, recipient_id, *, source_addressed):
    """Yönləndirmənin ünvanı: ``assigned_to`` + ``personal`` + ``recipient_restricted`` (saxlamır).

    ``current_scope_unit`` artıq hədəfə görə qurulub. Sahib 2026-12-12: istənilən şöbədə «konkret şəxsə» —
    o şöbədə müraciəti YALNIZ həmin şəxs görür. Prorektor şöbəsində şəxs onsuz da məcburidir.
    """
    organization = application.organization
    application.personal = bool(recipient_id) and not target_unit.requires_recipient
    if application.personal:
        person = validate_personal(target_unit, organization, application.current_scope_unit, recipient_id)
    else:
        person = validate_destination(target_unit, user, organization, "staff", recipient_id)
    application.assigned_to = person
    application.recipient_restricted = application.recipient_restricted or source_addressed or application.addressed
