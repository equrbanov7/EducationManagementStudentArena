"""«Bildiriş göndər» — struktur və şöbə əhatələri (sahib istəyi, 2026-09-08).

Əvvəl bildiriş yalnız BÜTÖV təşkilata (org admin) və müəllimin öz imtahan
qruplarına gedirdi. İndi hədəf kimi bunlar da seçilir:

* ``unit_<uuid>``       — struktur bölməsi: fakültə / kafedra / akademik qrup.
  Alıcılar = bölməyə (və alt-ağacına) əhatəli AKTİV üzvlüklər (müəllim, müavin,
  koordinator…) + alt-ağacdakı qrupların AKTİV tələbə qeydləri + bölmə
  rəhbərləri (dekan / müdir / kurator).
* ``role_<key>_<orgid>`` — şöbə / heyət qrupu: imtahan mərkəzi, tədris şöbəsi,
  RİM, HR, dekanlar, kafedra müdirləri, bütün müəllimlər, bütün tələbələr
  (``ROLE_TARGETS`` kataloqu).

QAPILAR (fail-closed): superadmin hər şeyi görür; təşkilat üzvü olmayan heç nə;
org admin və ya ``unit.view`` üzrə ORG-WIDE əhatəsi olan (RİM, tədris şöbəsi,
prorektor…) bütün bölmə və şöbə hədəflərini; UNIT əhatəli (dekan / kafedra
müdiri) yalnız öz alt-ağacındakı bölmələri; kurator yalnız rəhbəri olduğu
bölməni. Şöbə və auditoriya hədəfləri (``role_``) yalnız org-wide aktora açıqdır.
"""

from __future__ import annotations

from collections import OrderedDict

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db.models import Q
from django.utils.translation import pgettext_lazy as pgettext

from apps.organizations.models import Membership, Organization, OrgUnit
from apps.organizations.public import KAFEDRA_UNIT_TYPES, TEACHER_ROLE_NAMES, get_permission_scope
from apps.organizations.public import visible_units_queryset as _visible_units_queryset
from core.constants import OrgUnitType, RoleScopeType
from core.roles import ProfileRole

_CTX = "profile.publish_notification"

#: Şöbə / heyət hədəfləri: açar → (etiket, rol adları, ikon).
ROLE_TARGETS = OrderedDict(
    [
        (
            "exam_center",
            (pgettext(_CTX, "İmtahan mərkəzi"), ("exam_center_head", "exam_center_staff"), "fa-clipboard-check"),
        ),
        (
            "teaching_office",
            (pgettext(_CTX, "Tədris şöbəsi"), ("teaching_office_head", "teaching_office_staff"), "fa-book-open"),
        ),
        ("rim", (pgettext(_CTX, "RİM mərkəzi"), ("ikt_rehber", "rim_staff"), "fa-network-wired")),
        ("hr", (pgettext(_CTX, "HR / kadrlar"), ("hr",), "fa-id-badge")),
        ("deans", (pgettext(_CTX, "Dekanlar və müavinlər"), ("dean", "vice_dean"), "fa-user-tie")),
        ("chair_heads", (pgettext(_CTX, "Kafedra müdirləri"), ("chair_head",), "fa-user-graduate")),
    ]
)

#: «Auditoriya» hədəfləri: açar → (etiket, ikon). Rol adları təşkilatın AKTİV
#: üzvlüklərindən ``audience_of`` ilə seçilir (sabit siyahı deyil — yeni rol
#: əlavə olunanda əməkdaş ailəsinə özü düşür).
AUDIENCE_TARGETS = OrderedDict(
    [
        ("students", (pgettext(_CTX, "Bütün tələbələr"), "fa-graduation-cap")),
        ("teachers", (pgettext(_CTX, "Bütün müəllimlər"), "fa-chalkboard-user")),
        ("staff", (pgettext(_CTX, "Bütün əməkdaşlar"), "fa-briefcase")),
    ]
)

#: Ailə qaydası — ``apps/announcements/services/audience.py`` və
#: ``apps/surveys/services/audience.py`` ilə eyni (+ struktur reyestrinin müəllim
#: rolları, əvvəlki «Bütün müəllimlər» hədəfi kimi — heç kim itirilmir).
_STUDENT_ROLE_NAMES = frozenset({"student", "lead_student"})
_TEACHER_ROLE_NAMES = frozenset(
    {
        "teacher",
        "assistant_teacher",
        "instructor",
        "professor",
        "associate_professor",
        "senior_instructor",
        "assistant",
        "lab_assistant",
        *TEACHER_ROLE_NAMES,
    }
)
_NEUTRAL_ROLE_NAMES = frozenset({"alumni", "parent", "trustee", "collaborator", "owner", ""})

#: Hədəf kimi seçilə bilən bölmə tipləri — kataloq sırası ilə.
UNIT_TARGET_TYPES = (OrgUnitType.FACULTY, *KAFEDRA_UNIT_TYPES, OrgUnitType.GROUP)

CATEGORY_LABELS = OrderedDict(
    [
        ("audience", pgettext(_CTX, "Auditoriya")),
        ("org", pgettext(_CTX, "Təşkilat")),
        ("roles", pgettext(_CTX, "Şöbələr və heyət")),
        ("faculty", pgettext(_CTX, "Fakültələr")),
        ("chair", pgettext(_CTX, "Kafedralar")),
        ("group", pgettext(_CTX, "Qruplar")),
        ("exam_group", pgettext(_CTX, "İmtahan qrupları")),
    ]
)

_UNIT_CATEGORY = {
    OrgUnitType.FACULTY: ("faculty", "fa-building-columns"),
    OrgUnitType.CHAIR: ("chair", "fa-landmark"),
    OrgUnitType.DEPARTMENT: ("chair", "fa-landmark"),
    OrgUnitType.GROUP: ("group", "fa-users"),
}


class _Access:
    __slots__ = ("is_member", "org_wide", "scope")

    def __init__(self, is_member, org_wide, scope=None):
        self.is_member = is_member
        self.org_wide = org_wide
        self.scope = scope


def _access(user, capabilities, organization) -> _Access:
    if capabilities.get("is_superadmin"):
        return _Access(True, True, None)
    is_member = Membership.objects.filter(user=user, organization=organization, is_active=True).exists()
    if not is_member:
        return _Access(False, False, None)
    scope = get_permission_scope(user, organization, "unit.view")
    # Rol auditi 2026-10-13: `is_org_admin` ALİASDIR (səviyyə ≥ 80 / admin-ekvivalent ad) və UNIT
    # əhatəli dekana, dekan müavininə, kafedra müdirinə də gəlir — əvvəl onlar bununla org-wide
    # olurdu və yuxarıdakı «dekan / kafedra müdiri yalnız öz alt-ağacı» qaydası pozulurdu. İndi
    # alias yalnız ORGANIZATION əhatəli üzvlükdən gəlirsə org-wide sayılır.
    org_wide = scope.is_org_wide or (
        bool(capabilities.get("is_org_admin")) and _has_org_level_admin_membership(user, organization)
    )
    return _Access(True, org_wide, scope)


def _has_org_level_admin_membership(user, organization) -> bool:
    """Aktorun `org_admin` aliası verən ORGANIZATION əhatəli aktiv üzvlüyü varmı."""
    memberships = Membership.objects.filter(
        user=user, organization=organization, is_active=True, role__scope_type=RoleScopeType.ORGANIZATION
    ).select_related("role")
    return any(
        ProfileRole.ORG_ADMIN
        in ProfileRole.aliases_for_membership_role(m.role.name, level=getattr(m.role, "level", 0) or 0)
        for m in memberships
    )


def can_target_whole_organization(user, capabilities, organization) -> bool:
    """«Bütün təşkilat (bütün üzvlər)» hədəfi: org admini VƏ org-wide `unit.view` əhatəsi.

    Dekan (`org_admin` aliası, UNIT əhatə) bütün universitetə göndərmir; HR / imtahan mərkəzi
    kimi alias-dan muaf rollar əvvəlki kimi bu hədəfi almır (yalnız daralır, genişlənmir).
    """
    if capabilities.get("is_superadmin"):
        return True
    if organization is None:
        return False
    # Sahibin üzvlük sətri olmaya bilər (`_access` onu «üzv deyil» sayardı) — əvvəlki kimi açıq.
    if getattr(organization, "owner_id", None) == getattr(user, "pk", None):
        return True
    if not capabilities.get("is_org_admin"):
        return False
    return _access(user, capabilities, organization).org_wide


def audience_of(role_name) -> str | None:
    """Rol adı → ``students`` / ``teachers`` / ``staff`` və ya ``None`` (neytral)."""
    name = ProfileRole.normalize_membership_role_name(role_name or "")
    if name in _STUDENT_ROLE_NAMES:
        return "students"
    if name in _TEACHER_ROLE_NAMES:
        return "teachers"
    if name in _NEUTRAL_ROLE_NAMES:
        return None
    return "staff"


def _audience_role_names(organization, audience) -> list:
    """Təşkilatda aktiv üzvlüyü olan rol adlarından ``audience`` ailəsinə düşənlər."""
    names = (
        Membership.objects.filter(organization=organization, is_active=True, role__is_active=True)
        .order_by()
        .values_list("role__name", flat=True)
        .distinct()
    )
    return [name for name in names if audience_of(name) == audience]


def _in_scope(unit, scope) -> bool:
    if scope is None or not scope.is_unit_scoped:
        return False
    return any(unit.path == path or unit.path.startswith(f"{path}/") for path in scope.unit_paths)


def _unit_label(unit) -> str:
    parent = unit.parent if unit.parent_id else None
    if unit.unit_type == OrgUnitType.FACULTY:
        return unit.name
    if parent is not None and parent.name:
        return f"{unit.name} · {parent.name}"
    return unit.name


# ─── Hədəf siyahısı ─────────────────────────────────────────────────────────


def organization_targets(user, capabilities, organization) -> list:
    """Aktiv təşkilat üçün bölmə + şöbə hədəfləri (kateqoriyalı, sıralı)."""
    if organization is None:
        return []
    access = _access(user, capabilities, organization)
    if not access.is_member:
        return []

    targets = []
    if access.org_wide:
        for key, (label, icon) in AUDIENCE_TARGETS.items():
            targets.append(
                {
                    "value": f"role_{key}_{organization.pk}",
                    "label": label,
                    "category": "audience",
                    "category_label": CATEGORY_LABELS["audience"],
                    "icon": icon,
                    "is_exclusive": False,
                }
            )
        for key, (label, _roles, icon) in ROLE_TARGETS.items():
            targets.append(
                {
                    "value": f"role_{key}_{organization.pk}",
                    "label": label,
                    "category": "roles",
                    "category_label": CATEGORY_LABELS["roles"],
                    "icon": icon,
                    "is_exclusive": False,
                }
            )

    base = OrgUnit.objects.filter(organization=organization, is_active=True)
    if access.org_wide:
        units = base.filter(unit_type__in=UNIT_TARGET_TYPES)
    elif access.scope is not None and access.scope.has_structure_access:
        units = _visible_units_queryset(organization, access.scope).filter(unit_type__in=UNIT_TARGET_TYPES)
    else:
        units = base.none()
    # Kurator / rəhbər öz bölməsini həmişə görür (əhatə olmasa da).
    units = units | base.filter(head=user, unit_type__in=UNIT_TARGET_TYPES)
    order = {code: index for index, code in enumerate(UNIT_TARGET_TYPES)}
    unit_rows = sorted(
        units.select_related("parent").distinct(),
        key=lambda u: (order.get(u.unit_type, 99), u.name.lower()),
    )
    for unit in unit_rows:
        category, icon = _UNIT_CATEGORY.get(unit.unit_type, ("group", "fa-users"))
        targets.append(
            {
                "value": f"unit_{unit.pk}",
                "label": _unit_label(unit),
                "category": category,
                "category_label": CATEGORY_LABELS[category],
                "icon": icon,
                "is_exclusive": False,
            }
        )
    return targets


# ─── Alıcıların həlli ───────────────────────────────────────────────────────


def _active_org(org_id):
    try:
        return Organization.objects.get(pk=org_id, is_active=True, status="active")
    except (ValidationError, ValueError, Organization.DoesNotExist):
        return None


def _outside_active_org(capabilities, organization, active_organization) -> bool:
    """Təhlükəsizlik auditi 2026-10-07 SEC-03 — hədəf AKTİV təşkilatda olmalıdır.

    ``capabilities`` (``is_org_admin``) aktiv təşkilat üçün hesablanır; hədəfin öz
    təşkilatı fərqlidirsə o bayraq orada heç nə demir. Əvvəl A-nın admini B-də
    istənilən üzvlüyü ilə B-nin bölməsinə / şöbəsinə bildiriş göndərirdi (T-01-in
    ``org_`` hədəfi üçün bağlanan boşluğun qardaşı). Superadmin istisnadır.
    """
    if capabilities.get("is_superadmin"):
        return False
    active_pk = getattr(active_organization, "pk", None)
    return active_pk is None or str(active_pk) != str(organization.pk)


def resolve_unit_target(user, capabilities, target: str, *, active_organization=None):
    """``unit_<uuid>`` → alıcı istifadəçilər (queryset) və ya ``None`` (icazə/yoxluq)."""
    from apps.registrar.models import StudentAcademicRecord

    unit_id = target[5:].strip()
    try:
        unit = OrgUnit.objects.select_related("organization").get(pk=unit_id, is_active=True)
    except (ValidationError, ValueError, OrgUnit.DoesNotExist):
        return None
    organization = unit.organization
    if not organization.is_active:
        return None
    if _outside_active_org(capabilities, organization, active_organization):
        return None
    access = _access(user, capabilities, organization)
    if not access.is_member:
        return None
    if not (access.org_wide or _in_scope(unit, access.scope) or unit.head_id == user.pk):
        return None

    subtree_members = Q(scope_unit_id=unit.id) | Q(scope_unit__path__startswith=f"{unit.path}/")
    subtree_groups = Q(group_id=unit.id) | Q(group__path__startswith=f"{unit.path}/")
    subtree_units = Q(pk=unit.id) | Q(path__startswith=f"{unit.path}/")
    member_ids = (
        Membership.objects.filter(organization=organization, is_active=True).filter(subtree_members).values("user_id")
    )
    student_ids = (
        StudentAcademicRecord.objects.filter(organization=organization, is_active=True)
        .filter(subtree_groups)
        .values("student_id")
    )
    head_ids = (
        OrgUnit.objects.filter(organization=organization, is_active=True, head_id__isnull=False)
        .filter(subtree_units)
        .values("head_id")
    )
    User = get_user_model()
    return User.objects.filter(is_active=True).filter(Q(pk__in=member_ids) | Q(pk__in=student_ids) | Q(pk__in=head_ids))


def resolve_role_target(user, capabilities, target: str, *, active_organization=None):
    """``role_<key>_<orgid>`` (şöbə və ya auditoriya) → alıcı istifadəçilər və ya ``None``."""
    from apps.registrar.models import StudentAcademicRecord

    key, _sep, org_id = target[5:].rpartition("_")
    if (key not in ROLE_TARGETS and key not in AUDIENCE_TARGETS) or not org_id:
        return None
    organization = _active_org(org_id)
    if organization is None:
        return None
    if _outside_active_org(capabilities, organization, active_organization):
        return None
    access = _access(user, capabilities, organization)
    if not access.is_member or not access.org_wide:
        return None
    if key in AUDIENCE_TARGETS:
        role_names = _audience_role_names(organization, key)
    else:
        _label, role_names, _icon = ROLE_TARGETS[key]
    user_filter = Q(
        pk__in=Membership.objects.filter(
            organization=organization, is_active=True, role__is_active=True, role__name__in=role_names
        ).values("user_id")
    )
    if key == "students":
        user_filter |= Q(
            pk__in=StudentAcademicRecord.objects.filter(organization=organization, is_active=True).values("student_id")
        )
    User = get_user_model()
    return User.objects.filter(is_active=True).filter(user_filter)


__all__ = [
    "AUDIENCE_TARGETS",
    "ROLE_TARGETS",
    "CATEGORY_LABELS",
    "UNIT_TARGET_TYPES",
    "audience_of",
    "organization_targets",
    "resolve_unit_target",
    "resolve_role_target",
]
