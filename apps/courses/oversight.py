"""Kurslara YALNIZ-OXU nəzarət görünüşü — iyerarxiya üzrə (sahib 2026-12-01).

Sahibin sözü: «Yayımlanmış kursları RİM və səlahiyyətli şəxslər bütün universitet üzrə görsün; kafedra müdiri və ya
laborant öz kafedrasının, dekanlıq öz məktəbinin kurslarını görsün — hər səviyyə özündən aşağını görür».

Yeni əhatə məntiqi İCAD EDİLMİR: açar ``course.oversee`` (``organizations.permissions_course_oversee``) üçün mövcud
``get_permission_scope`` (üzvlüyün ``scope_unit`` alt-ağacı, ORGANIZATION rolu → bütün təşkilat, fail-closed).
Yeganə əlavə: ``deanery`` tipli kökə bağlı dekanlıq laborantı öz FAKÜLTƏSİNİ görür (``widen_chair_scope_to_faculty``
yalnız dekanlıq kökləri üçün işlədilir — kafedra müdiri genişlənmir).

Kurs iyerarxiyada belə yerləşir:
* ``Course.unit`` (yaradılanda fənnin kafedrası, ``Subject.chair_unit``; köhnə kurslara miqrasiya 0004);
* ``unit`` boşdursa — kurs sahibinin həmin təşkilatdakı AKTİV üzvlüyünün ``scope_unit``-i (müəllimin kafedrası).
"""

from __future__ import annotations

from dataclasses import replace

from django.db.models import Q

PERM_COURSE_OVERSEE = "course.oversee"
_DEANERY = "deanery"


def _organization_of(request):
    from core.tenancy import get_request_organization

    return get_request_organization(request)


def _widen_deanery_roots(organization, scope, request):
    """Dekanlıq (``deanery``) kökünü fakültəyə genişləndirir; digər köklər olduğu kimi qalır."""
    if not scope.is_unit_scoped or not scope.unit_ids:
        return scope
    from apps.organizations.models import OrgUnit
    from apps.organizations.public import UnitScope, widen_chair_scope_to_faculty

    deanery_ids = set(
        OrgUnit.objects.filter(organization=organization, pk__in=list(scope.unit_ids), unit_type=_DEANERY).values_list(
            "pk", flat=True
        )
    )
    if not deanery_ids:
        return scope
    rows = dict(OrgUnit.objects.filter(pk__in=list(deanery_ids)).values_list("pk", "path"))
    sub = UnitScope(
        scope_type="unit",
        unit_ids=frozenset(deanery_ids),
        unit_paths=tuple(path for path in rows.values() if path),
    )
    widened = widen_chair_scope_to_faculty(organization, sub, request=request)
    return replace(
        scope,
        unit_ids=frozenset(scope.unit_ids | widened.unit_ids),
        unit_paths=tuple(dict.fromkeys((*scope.unit_paths, *widened.unit_paths))),
    )


def oversight_scope(request, organization=None):
    """Aktorun ``course.oversee`` əhatəsi (``UnitScope``) — request-də yaddaşda saxlanılır."""
    from apps.organizations.public import EMPTY_SCOPE, get_permission_scope

    organization = organization or _organization_of(request)
    user = getattr(request, "user", None)
    if organization is None or user is None or not getattr(user, "is_authenticated", False):
        return EMPTY_SCOPE
    cached = getattr(request, "_course_oversight_scope", None)
    if cached is not None and cached[0] == organization.pk:
        return cached[1]
    scope = get_permission_scope(user, organization, PERM_COURSE_OVERSEE, request=request)
    scope = _widen_deanery_roots(organization, scope, request)
    try:
        request._course_oversight_scope = (organization.pk, scope)
    except AttributeError:  # pragma: no cover — sadə obyekt
        pass
    return scope


def scope_courses_q(scope, organization) -> Q:
    """Əhatədəki kurslar (statusdan asılı deyil) — ``Course`` queryset-i üçün ``Q``."""
    if scope.is_org_wide:
        return Q()
    if not scope.is_unit_scoped:
        return Q(pk__in=[])
    from apps.organizations.models import Membership

    placed = Q(unit__isnull=False) & scope.unit_subtree_q(path_field="unit__path", id_field="unit_id")
    owners = (
        Membership.objects.filter(organization=organization, is_active=True, scope_unit__isnull=False)
        .filter(scope.unit_subtree_q(path_field="scope_unit__path", id_field="scope_unit_id"))
        .values("user_id")
    )
    return placed | Q(unit__isnull=True, owner_id__in=owners)


def has_oversight(request, organization=None) -> bool:
    return oversight_scope(request, organization).has_structure_access


def can_oversee_course(request, course) -> bool:
    """Bu kurs aktorun nəzarət əhatəsindədirmi (yalnız YAYIMLANMIŞ kurslar — qaralama sahibinindir)."""
    if course is None or course.status != "published":
        return False
    scope = oversight_scope(request, course.organization)
    if scope.is_org_wide:
        return True
    if not scope.is_unit_scoped:
        return False
    from apps.courses.models import Course

    return Course.objects.filter(pk=course.pk).filter(scope_courses_q(scope, course.organization)).exists()


def catalog_visible_q(request, organization) -> Q:
    """Kataloqda görünən kurslar: YAYIMLANMIŞ və (bütün universitetə açıq ∨ nəzarət əhatəsində ∨ öz kursum)."""
    from apps.courses.models import Course

    user_id = getattr(getattr(request, "user", None), "pk", None)
    scope = oversight_scope(request, organization)
    if scope.is_org_wide:
        # Diqqət: `Q(...) | Q()` boş Q-nu ATIR (Django) — bütün təşkilat əhatəsi ayrıca qaytarılır.
        return Q(status="published")
    visible = Q(visibility=Course.VISIBILITY_UNIVERSITY) | Q(owner_id=user_id)
    if scope.has_structure_access:
        visible |= scope_courses_q(scope, organization)
    return Q(status="published") & visible


__all__ = [
    "PERM_COURSE_OVERSEE",
    "can_oversee_course",
    "catalog_visible_q",
    "has_oversight",
    "oversight_scope",
    "scope_courses_q",
]
