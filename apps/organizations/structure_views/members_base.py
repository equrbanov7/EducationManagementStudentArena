"""«Struktur üzvləri» bölməsi — sabitlər, etiketlər, giriş/əhatə və vahid xəritəsi.

``members.py``-dan ayrılıb (modul-ölçü qapısı, 2026-09-21): rol dəstləri,
``head_label`` / ``role_text``, ``MembersAccess`` + ``resolve_members_access``
(fail-closed əhatə) və ``UnitIndex`` (TƏK sorğu). Bölmə qurucusu
``members.py``-da qalır və bu adları yenidən ixrac edir.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass

from django.db.models import Q
from django.utils import timezone
from django.utils.translation import pgettext

from core.constants import OrgUnitType
from core.staff_position import visible_role_label

from ..models import Membership, OrgUnit
from ..permissions import has_permission
from ..scoping import get_permission_scope, scope_memberships_by_unit
from ..services import get_user_org_role_level
from ..student_privacy import request_holds_student_key, student_only_q
from ..views import _can_manage_organization, _visible_units_queryset
from ..views.org_admin.context import _has_org_wide_membership
from ..views.shared._helpers import _user_holds_org_permission
from .constants import TEACHER_ROLE_NAMES
from .registry import ROLE_LABELS, unit_type_label

_CTX = "organizations.members"

PAGE_SIZE = 25
#: Cədvəl sətrində göstərilən rəhbərlik sətri sayı (qalanı «+N»).
HEAD_PREVIEW = 2
#: Bu səviyyədən (org_admin həddi) yuxarı hər rol rəhbər heyət sayılır.
LEADERSHIP_MIN_LEVEL = 80
#: `member.view` daşıyan, bölməyə bağlı OLMAYAN aktor üçün minimum rol səviyyəsi.
MEMBER_VIEW_MIN_LEVEL = 65

#: Adına görə rəhbər heyət sayılan rollar (seed kataloqu + köhnə adlar).
LEADERSHIP_ROLE_NAMES = frozenset(
    {
        "board_chair",
        "rector",
        "vice_rector",
        "dean",
        "vice_dean",
        "chair_head",
        "department_head",
        "section_head",
        "program_coordinator",
        # Tyutor = proqram koordinatoru (sahib 2026-10-14).
        "tutor",
        "teaching_office_head",
        "exam_center_head",
        "ikt_rehber",
        "director",
        "deputy_director",
        "vice_director",
        "admin_unit_head",
        "monitoring_head",
        "foreign_students_head",
        "org_admin",
        "owner",
        "manager",
        "branch_manager",
    }
)
STUDENT_ROLE_NAMES = frozenset({"student", "lead_student"})
#: «Heyət» KPI-sindən çıxarılan rollar — tələbə, məzun, valideyn və doldurucu «member».
NON_STAFF_ROLE_NAMES = frozenset({"student", "lead_student", "alumni", "parent", "member"})
TEACHING_ROLE_NAMES = frozenset(TEACHER_ROLE_NAMES) | frozenset(
    {"lab_assistant", "professor", "associate_professor", "senior_instructor"}
)

#: `om_kind` filtrinin dəyərləri (KPI kartları da bunları göndərir).
KINDS = ("leaders", "staff", "teachers", "students", "unscoped")
#: `om_status` filtri — istifadəçi HESABININ vəziyyəti (`User.is_active`), 2026-10-01.
STATUSES = ("active", "inactive")

SORTS = {
    "role": ("-role__level", "user__first_name", "user__last_name", "user__username"),
    "name": ("user__first_name", "user__last_name", "user__username"),
    "-name": ("-user__first_name", "-user__last_name", "-user__username"),
    "newest": ("-created_at", "user__username"),
    "oldest": ("created_at", "user__username"),
}

#: Rəhbərlik sətirlərinin sırası — əvvəl böyük vahidlər.
_HEAD_ORDER = (
    OrgUnitType.RECTORATE,
    OrgUnitType.VICE_RECTORATE,
    OrgUnitType.INSTITUTE,
    OrgUnitType.FACULTY,
    OrgUnitType.DEANERY,
    OrgUnitType.CHAIR,
    OrgUnitType.DEPARTMENT,
    OrgUnitType.CENTER,
    OrgUnitType.LAB,
    OrgUnitType.SPECIALTY,
    OrgUnitType.GROUP,
)


# ─── Etiketlər ──────────────────────────────────────────────────────────────


def head_label(unit_type: str) -> str:
    """`OrgUnit.head` üçün vəzifə etiketi — vahidin tipinə görə."""
    labels = {
        OrgUnitType.FACULTY: pgettext(_CTX, "Dekan"),
        OrgUnitType.CHAIR: pgettext(_CTX, "Kafedra müdiri"),
        OrgUnitType.DEPARTMENT: pgettext(_CTX, "Kafedra müdiri"),
        OrgUnitType.GROUP: pgettext(_CTX, "Kurator"),
        OrgUnitType.RECTORATE: pgettext(_CTX, "Rektor"),
        OrgUnitType.VICE_RECTORATE: pgettext(_CTX, "Prorektor"),
        OrgUnitType.DEANERY: pgettext(_CTX, "Dekanlıq rəhbəri"),
        OrgUnitType.SPECIALTY: pgettext(_CTX, "İxtisas rəhbəri"),
        OrgUnitType.CENTER: pgettext(_CTX, "Mərkəz rəhbəri"),
        OrgUnitType.INSTITUTE: pgettext(_CTX, "İnstitut direktoru"),
        OrgUnitType.LAB: pgettext(_CTX, "Laboratoriya müdiri"),
    }
    return labels.get(unit_type) or pgettext(_CTX, "Rəhbər")


def role_text(role_name: str, display_name: str = "") -> str:
    """Rol etiketi — reyestr etiketləri → seed/admin etiketi → «Üzv»."""
    return ROLE_LABELS.get(role_name) or visible_role_label(role_name, display_name) or pgettext(_CTX, "Üzv")


def role_label(role) -> str:
    return role_text(role.name, role.display_name)


def is_leader_role(role) -> bool:
    return role.name in LEADERSHIP_ROLE_NAMES or int(role.level or 0) >= LEADERSHIP_MIN_LEVEL


def format_date(value) -> str:
    if not value:
        return ""
    if timezone.is_aware(value):
        value = timezone.localtime(value)
    return value.strftime("%d.%m.%Y")


def _leader_q(head_user_ids) -> Q:
    return (
        Q(role__name__in=LEADERSHIP_ROLE_NAMES)
        | Q(role__level__gte=LEADERSHIP_MIN_LEVEL)
        | Q(user_id__in=list(head_user_ids))
    )


# ─── Giriş + əhatə ──────────────────────────────────────────────────────────


@dataclass(frozen=True)
class MembersAccess:
    """Aktorun üzv reyestrinə girişi və görə bildiyi üzvlük/vahid sorğuları."""

    has_access: bool
    is_org_wide: bool
    #: Unit-rolu var, amma `scope_unit` təyin edilməyib — heç nə görmür (fail-closed).
    scope_unset: bool
    memberships: object
    units: object


def members_access_granted(user, organization, permissions, *, scope=None, request=None) -> bool:
    """Üzv reyestrinin GİRİŞ qapısı — ``resolve_members_access`` və kabinet menyusu («Struktur üzvləri») TƏK yerdən.

    ``permissions`` — aktorun aktiv təşkilatdakı effektiv açarları (səhifədə ``request.org_permissions``, menyuda
    ``_collect_actor_permissions``). Qayda: idarəetmə rolu VƏ YA ``member.view`` + (bölmə əhatəsi və ya rol
    səviyyəsi ≥ ``MEMBER_VIEW_MIN_LEVEL``). Sahib 2026-12-22: menyu bu qapını keçməyənə linki göstərmir (əvvəl
    imtahan mərkəzi işçisi — səviyyə 60, org-scoped — linki görüb «icazə yoxdur» alırdı).
    """
    if _can_manage_organization(user, organization):
        return True
    if not has_permission(list(permissions or []), "member.view"):
        return False
    if scope is None:
        scope = get_permission_scope(user, organization, "member.view", request=request)
    return bool(scope.is_unit_scoped or get_user_org_role_level(user, organization) >= MEMBER_VIEW_MIN_LEVEL)


def resolve_members_access(request, organization) -> MembersAccess:
    """Köhnə `build_organization_members_context` ilə EYNİ qapı + əhatə (fail-closed)."""
    scope = get_permission_scope(request.user, organization, "member.view", request=request)
    has_access = members_access_granted(
        request.user, organization, getattr(request, "org_permissions", None), scope=scope, request=request
    )
    # Sahib 2026-10-11: platforma superadmini (`is_superuser`) təşkilatın heyəti DEYİL — bazada rol üzvlüyü
    # (məs. «Rektor») olsa belə üzv reyestrində, KPI-lərdə, ixracda və ümumi baxışda göstərilmir. Girişi
    # rol üzvlüyündən deyil, superadmin bayrağından gəlir; üzvlük sətrinə TOXUNULMUR (Kadr analitikası ilə eyni).
    memberships = Membership.objects.filter(organization=organization, is_active=True).exclude(user__is_superuser=True)
    # QA-2 F-03 (2026-10-17): tələbə tərəfi açarı olmayan aktor (HR: `member.view` / `member.edit` heyət üçündür)
    # YALNIZ-tələbə hesablarını görmür — reyestr, üzv kartı, CSV ixracı, ümumi baxış eyni sorğudan keçir.
    if not request_holds_student_key(request):
        memberships = memberships.exclude(student_only_q(organization, user_ref="user_id"))
    if scope.is_unit_scoped:
        return MembersAccess(
            has_access=has_access,
            is_org_wide=False,
            scope_unset=False,
            memberships=scope_memberships_by_unit(memberships, scope, organization),
            units=_visible_units_queryset(organization, scope),
        )
    if scope.is_org_wide or _has_org_wide_membership(request.user, organization):
        return MembersAccess(
            has_access=has_access,
            is_org_wide=True,
            scope_unset=False,
            memberships=memberships,
            units=OrgUnit.objects.filter(organization=organization, is_active=True),
        )
    # QA B-2: `scope_unit`-i təyin edilməmiş unit-rolu (dekan, müdir) əvvəllər
    # filtrsiz keçib bütün təşkilatı görürdü — sahəsi müəyyən olmayan rol heç nə görmür.
    return MembersAccess(
        has_access=has_access,
        is_org_wide=False,
        scope_unset=True,
        memberships=memberships.none(),
        units=OrgUnit.objects.none(),
    )


def can_export_members(request, organization) -> bool:
    """CSV ixracı (2026-10-01) — üzv reyestrinə baxış + İDARƏETMƏ hüququ.

    Ayrıca `member.export` açarı yoxdur (miqrasiya/rol toxumu tələb edərdi); ixrac
    kütləvi şəxsi məlumat (e-poçt) çıxarışı olduğu üçün baxış açarı (`member.view`)
    KİFAYƏT DEYİL: superadmin · sahib · idarəetmə rolu (`_can_manage_organization`)
    və ya `member.edit` daşıyan (HR). Əhatə reyestrlə eynidir (dekan öz alt-ağacı).
    URL-dəki təşkilat AKTİV təşkilat olmalıdır — `_has_org_permission` aktiv
    təşkilatın icazələrini oxuyur (audit `access` F-07 dərsi).

    2026-10-13 (rol auditi B15): «idarəetmə rolu» `org_admin` ALİASI idi — `member.edit`-siz dekan müavini /
    kafedra müdiri də kütləvi e-poçt çıxarışı alırdı. İndi YALNIZ superadmin · sahib · REAL `member.edit`
    (rektor/sədr `*`, prorektor `member.*`, dekan, HR); əhatə yenə reyestrlə eynidir (alt-ağac).
    """
    active = getattr(request, "organization", None)
    if active is None or getattr(active, "pk", None) != getattr(organization, "pk", None):
        return False
    user = request.user
    if getattr(user, "is_superuser", False) or getattr(user, "is_superadmin", False):
        return True
    if getattr(organization, "owner_id", None) == getattr(user, "id", None):
        return True
    return _user_holds_org_permission(user, organization, "member.edit")


# ─── Vahid xəritəsi (TƏK sorğu) ─────────────────────────────────────────────


class UnitIndex:
    """Aktiv vahidlərin (ad · tip · valideyn) və rəhbərlərinin yaddaş xəritəsi.

    Bölmə zənciri («Kafedra · Fakültə») və rəhbərlik sətirləri («Dekan · X»)
    buradan qurulur — səhifədəki sətir sayı ilə artan sorğu YOXDUR.
    ``visible_ids`` verilibsə rəhbərlik yalnız həmin (əhatədəki) vahidlər üzrə
    yığılır; adlar/zəncir üçün bütün aktiv vahidlər saxlanılır (əcdad adları).
    """

    def __init__(self, organization, visible_ids=None):
        self.units: dict = {}
        self.heads: dict = defaultdict(list)
        rows = (
            OrgUnit.objects.filter(organization=organization, is_active=True)
            .order_by()
            .values_list("id", "name", "unit_type", "parent_id", "head_id")
        )
        for unit_id, name, unit_type, parent_id, head_id in rows:
            self.units[unit_id] = (name, unit_type, parent_id)
            if head_id and (visible_ids is None or unit_id in visible_ids):
                self.heads[head_id].append(unit_id)

    def trail(self, unit_id, limit: int = 3) -> list:
        """Vahidin əcdad adları — yaxından uzağa (valideyn, baba, …)."""
        names, seen = [], set()
        current = self.units.get(unit_id)
        while current is not None and current[2] is not None and len(names) < limit:
            parent_id = current[2]
            if parent_id in seen:
                break
            seen.add(parent_id)
            parent = self.units.get(parent_id)
            if parent is None:
                break
            names.append(parent[0])
            current = parent
        return names

    def head_lines(self, user_id) -> list:
        """Şəxsin rəhbərlik etdiyi vahidlər — `[{label, unit, unit_id, type_label}]`."""
        lines = []
        for unit_id in self.heads.get(user_id, ()):
            name, unit_type, _parent_id = self.units[unit_id]
            lines.append(
                {
                    "unit_id": str(unit_id),
                    "label": head_label(unit_type),
                    "unit": name,
                    "unit_type": unit_type,
                    "type_label": unit_type_label(unit_type),
                }
            )
        rank = {code: index for index, code in enumerate(_HEAD_ORDER)}
        lines.sort(key=lambda item: (rank.get(item["unit_type"], len(rank)), item["unit"].lower()))
        return lines
