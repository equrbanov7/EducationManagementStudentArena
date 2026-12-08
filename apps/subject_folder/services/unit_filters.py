"""«Fənn qovluqları» (``unit-subject-folders``) siyahısının struktur süzgəcləri — sahib 2026-12-08.

Sahib: «fənn qovluqlarında pagination yoxdu … filterlər olsun orda fakültəyə görə, müəllimə görə».

Qovluğun kafedrası iki yoldan gəlir (``unit_view.folders_q`` əhatə qaydasının güzgüsü):

* fənnin aparıcı kafedrası (``Subject.chair_unit``), VƏ YA
* qovluq sahibinin (müəllimin) aktiv üzvlüyünün bölməsi (``Membership.scope_unit``).

Fakültə = kafedranın valideyni (kafedralar fakültənin altındadır); fakültə səviyyəsində üzvlük də sayılır.
Hər süzgəc bir ``Q`` qaytarır; seçim siyahıları görünən qovluqlardan qurulur (sabit sorğu sayı).
"""

from __future__ import annotations

from django.db.models import Q

from core.constants import OrgUnitType

from . import lookups


def _members_of(organization, unit_ids):
    return (
        lookups.membership_model()
        .objects.filter(organization=organization, is_active=True, role__is_active=True, scope_unit_id__in=unit_ids)
        .values("user_id")
    )


def units_q(organization, unit_ids) -> Q:
    """Fənni bu bölmələrdən birinə aid olan və ya sahibi bu bölmələrin üzvü olan qovluqlar."""
    return Q(subject__chair_unit_id__in=unit_ids) | Q(owner_id__in=_members_of(organization, unit_ids))


def chair_q(organization, chair_id) -> Q:
    return units_q(organization, [chair_id])


def faculty_q(organization, faculty_id) -> Q:
    """Fakültənin özü + onun bilavasitə alt bölmələri (kafedralar)."""
    children = lookups.org_unit_model().objects.filter(organization=organization, parent_id=faculty_id).values("pk")
    units = (
        lookups.org_unit_model().objects.filter(organization=organization).filter(Q(pk=faculty_id) | Q(pk__in=children))
    )
    return units_q(organization, units.values("pk"))


def _chair_ids_of(organization, folders):
    """Görünən qovluqlara bağlı bölmələr (fənnin kafedrası + sahiblərin üzvlük bölməsi) — Q-subquery."""
    owners = folders.order_by().values("owner_id")
    member_units = (
        lookups.membership_model()
        .objects.filter(organization=organization, is_active=True, role__is_active=True, user_id__in=owners)
        .exclude(scope_unit=None)
        .values("scope_unit_id")
    )
    subject_units = folders.order_by().exclude(subject__chair_unit=None).values("subject__chair_unit_id")
    return Q(pk__in=member_units) | Q(pk__in=subject_units)


def chair_options(organization, folders, *, faculty_id=None) -> list[dict]:
    """Kafedra seçimləri — görünən qovluqlara bağlı kafedralar (fakültə seçilibsə, yalnız onun altındakılar)."""
    rows = lookups.org_unit_model().objects.filter(organization=organization, unit_type=OrgUnitType.CHAIR)
    rows = rows.filter(_chair_ids_of(organization, folders))
    if faculty_id is not None:
        rows = rows.filter(parent_id=faculty_id)
    return [{"value": str(unit.pk), "label": unit.name} for unit in rows.only("pk", "name").order_by("name")]


def faculty_options(organization, folders) -> list[dict]:
    """Fakültə seçimləri — görünən qovluqların kafedralarının valideynləri (+ fakültə səviyyəsində üzvlük)."""
    model = lookups.org_unit_model()
    linked = model.objects.filter(organization=organization).filter(_chair_ids_of(organization, folders))
    rows = model.objects.filter(organization=organization, unit_type=OrgUnitType.FACULTY).filter(
        Q(pk__in=linked.values("parent_id")) | Q(pk__in=linked.values("pk"))
    )
    return [{"value": str(unit.pk), "label": unit.name} for unit in rows.only("pk", "name").order_by("name")]


def teacher_options(folders) -> list[dict]:
    """Müəllim seçimləri — süzülmüş qovluqların sahibləri (soyad, ad sırası ilə)."""
    from django.contrib.auth import get_user_model

    users = (
        get_user_model()
        .objects.filter(pk__in=folders.order_by().values("owner_id"))
        .only("pk", "first_name", "last_name", "username")
        .order_by("last_name", "first_name", "username")
    )
    options = []
    for user in users:
        full = f"{user.last_name} {user.first_name}".strip()
        options.append({"value": str(user.pk), "label": full or user.username})
    return options


__all__ = ["chair_options", "chair_q", "faculty_options", "faculty_q", "teacher_options", "units_q"]
