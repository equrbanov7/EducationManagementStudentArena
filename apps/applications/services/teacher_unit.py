"""«Müəllimə müraciət» — əməkdaş konkret müəllimə birbaşa müraciət yazır (sahib 2026-12-26).

Ünvan prorektor şöbəsi kimi ``requires_recipient``-dir: müraciəti YALNIZ seçilən müəllim (və RİM, göndərən) görür,
bildiriş yalnız ona gedir, cavabı da o yazır. Kim yaza bilər: hansısa şöbənin emalçısı (RİM, dekanlıq, kafedra,
imtahan mərkəzi, monitorinq…) və ya təşkilat üzrə nəzarətçi. Tələbə və sıravi müəllim yaza bilmir — ailə
(``sender_family``) meyar deyil, çünki RİM rəhbəri dərs deyirsə ailəsi «teacher»-dir.

Müəllimlər kütləvi emalçı SAYILMIR: şöbə yalnız özünə müraciət gələn müəllimin kabinetində görünür
(:func:`has_mail`), qalanlarının ekranı dəyişmir.
"""

from __future__ import annotations

from django.urls import reverse
from django.utils.translation import pgettext

from core.membership_state import membership_epoch

from ..constants import ResolveBy
from ..state_machine import TransitionDenied

_CTX = "applications.transition"

TEACHER_UNIT_CODE = "muellim"
TEACHER_KIND_CODE = "muellime"

UNIT_SEED = {
    "code": TEACHER_UNIT_CODE,
    "name": "Müəllim",
    "note": "konkret müəllimə — yalnız seçdiyiniz müəllim görür",
    "handler_role_names": [
        "teacher",
        "instructor",
        "professor",
        "associate_professor",
        "assistant",
        "assistant_teacher",
        "chair_head",
    ],
    "resolve_by": ResolveBy.ORGANIZATION.value,
    "default_sla_days": 3,
    "accepts_students": False,
    "requires_recipient": True,
    "requires_scope": False,
}
KIND_SEED = {
    "code": TEACHER_KIND_CODE,
    "label": "Müəllimə müraciət",
    "note": "Konkret müəllimi seçin — müraciəti yalnız o görür və cavablandırır",
    "allowed_sender_families": ["teacher", "staff"],
    "unit_code": TEACHER_UNIT_CODE,
    "sla_days": 3,
    "badge_palette": "primary",
}


def is_teacher_unit(unit) -> bool:
    return unit is not None and unit.code == TEACHER_UNIT_CODE


def can_write(user, organization) -> bool:
    """Müəllimə müraciət yaza bilənlər: başqa şöbənin emalçısı və ya nəzarətçi."""
    from . import access

    if access.can_oversee(user, organization):
        return True
    teacher_ids = {unit.pk for unit in access.active_units(organization) if is_teacher_unit(unit)}
    return bool(access.handled_unit_ids(user, organization) - teacher_ids)


def ensure_can_write(user, organization) -> None:
    if not can_write(user, organization):
        raise TransitionDenied(
            "teacher.not_allowed", pgettext(_CTX, "Müəllimə müraciəti yalnız əməkdaşlar yaza bilər.")
        )


def has_mail(user, unit) -> bool:
    """Bu müəllimə ünvanlanmış müraciət varmı (request daxilində istifadəçi obyektində keşlənir)."""
    from ..models import Application

    key = (unit.pk, membership_epoch())
    cached = getattr(user, "_applications_teacher_mail", None)
    if cached is not None and cached[0] == key:
        return cached[1]
    found = Application.objects.filter(current_unit=unit, assigned_to=user, deleted_at__isnull=True).exists()
    try:
        user._applications_teacher_mail = (key, found)
    except Exception:  # noqa: BLE001 — dəyişməz obyektlər üçün (nadir)
        pass
    return found


def is_only_teacher_handler(user, organization) -> bool:
    """İstifadəçi yalnız özünə yazılan müraciətlərə görə emalçıdır (heç bir şöbəni idarə etmir)."""
    from . import access

    handled = access.handled_unit_ids(user, organization)
    units = [unit for unit in access.active_units(organization) if unit.pk in handled]
    return bool(units) and all(is_teacher_unit(unit) for unit in units)


def decorate(payload: dict, unit) -> dict:
    """Kataloq sətri: yüzlərlə müəllim siyahıya qoyulmur, dialoq onu ``recipients_url``-dən gətirir."""
    if is_teacher_unit(unit):
        payload["recipients_url"] = reverse("applications:teachers")
    return payload


def teacher_choices(user, organization) -> list[dict]:
    """Seçici: «Soyad Ad Ata adı», alt sətirdə kafedra (adaşları ayırmaq üçün)."""
    from apps.organizations.models import Membership
    from core.person_names import PATRONYMIC_LOOKUP, person_label

    from . import access

    unit = next((item for item in access.active_units(organization) if is_teacher_unit(item)), None)
    if unit is None or not can_write(user, organization):
        return []
    rows = (
        Membership.objects.filter(
            organization=organization,
            is_active=True,
            user__is_active=True,
            role__is_active=True,
            role__name__in=unit.role_names,
        )
        .exclude(user_id=user.pk)
        .select_related("user", "scope_unit")
        .annotate(patronymic_text=_patronymic(PATRONYMIC_LOOKUP))
        .order_by("user__last_name", "user__first_name", "user_id", "-is_primary")
    )
    people: dict = {}
    for membership in rows:
        item = people.get(membership.user_id)
        chair = membership.scope_unit.name if membership.scope_unit_id else ""
        if item is None:
            people[membership.user_id] = {
                "id": str(membership.user_id),
                "name": person_label(membership.user, patronymic=membership.patronymic_text or ""),
                "title": chair,
            }
        elif chair and not item["title"]:
            item["title"] = chair
    return sorted(people.values(), key=lambda item: item["name"].casefold())


def _patronymic(lookup):
    from django.db.models import F

    return F(f"user__{lookup}")


__all__ = [
    "KIND_SEED",
    "TEACHER_KIND_CODE",
    "TEACHER_UNIT_CODE",
    "UNIT_SEED",
    "can_write",
    "decorate",
    "ensure_can_write",
    "has_mail",
    "is_only_teacher_handler",
    "is_teacher_unit",
    "teacher_choices",
]
