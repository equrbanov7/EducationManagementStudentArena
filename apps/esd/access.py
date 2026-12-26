"""Kim hansı sənədi görür və kim qeydiyyata alır (FAIL-CLOSED).

* Müəllif — həmişə; marşrut iştirakçısı — sənəd qaralama olmayanda (heç göndərilməmiş qaralama yalnız müəllifindir).
  İştirakçı: cari versiyada addımı olan və ya istənilən versiyada qərar vermiş şəxs. Qərar vermədən əvəz olunan
  (:mod:`services.reassign`) sənədi daha görmür — köhnə versiyadakı «keçilib» sətri giriş vermir.
* ``esd.view_all`` — əhatəsi sənədin ``scope_path``-ını örtürsə; məxfi sənəd üçün əlavə olaraq ``esd.view_confidential``.
* «Başqasının adından» (view-as) rejimi yalnız oxuyur və məxfi sənədləri heç görmür.
* Görünməyən sənəd mövcud olmayan kimidir (404).
"""

from __future__ import annotations

from django.db.models import Exists, OuterRef, Q

from apps.organizations.public import (
    EMPTY_SCOPE,
    get_active_memberships,
    get_permission_scope,
    has_active_membership_permission,
)

from .constants import (
    PERM_CREATE,
    PERM_MANAGE,
    PERM_REGISTER,
    PERM_VIEW_ALL,
    PERM_VIEW_CONFIDENTIAL,
    Confidentiality,
    DocumentStatus,
)
from .models import Document, RouteStep

#: Marşruta yalnız heyət üzvü salınır: tələbə, məzun və qonaq rollarının səviyyəsi bundan aşağıdır.
MIN_STAFF_LEVEL = 40


def is_read_only(request) -> bool:
    return bool(getattr(request, "is_view_as", False))


def _usable(user, organization) -> bool:
    return bool(
        organization is not None
        and user is not None
        and getattr(user, "is_authenticated", False)
        and getattr(user, "is_active", False)
    )


def permission_scope(user, organization, key, request=None):
    if not _usable(user, organization):
        return EMPTY_SCOPE
    return get_permission_scope(user, organization, key, request=request)


def scope_covers(scope, path: str) -> bool:
    if scope.is_org_wide:
        return True
    if not scope.is_unit_scoped or not path:
        return False
    return any(root and (path == root or path.startswith(f"{root}/")) for root in scope.unit_paths)


def _scope_filter(scope) -> Q | None:
    """Əhatənin sorğu şərti; ``None`` — heç nə görünmür."""
    if scope.is_org_wide:
        return Q(pk__isnull=False)  # boş ``Q()`` «VƏ YA» birləşməsində itir
    if not scope.is_unit_scoped:
        return None
    condition = None
    for root in scope.unit_paths:
        if root:
            part = Q(scope_path=root) | Q(scope_path__startswith=f"{root}/")
            condition = part if condition is None else condition | part
    return condition


def is_staff_member(user, organization) -> bool:
    if not _usable(user, organization):
        return False
    return get_active_memberships(user, organization).filter(role__level__gte=MIN_STAFF_LEVEL).exists()


def can_create(user, organization) -> bool:
    if not _usable(user, organization):
        return False
    return (
        has_active_membership_permission(user, organization, PERM_CREATE)
        or permission_scope(user, organization, PERM_CREATE).is_org_wide
    )


def is_registrar(user, organization) -> bool:
    """Hər hansı əhatədə qeydiyyat icazəsi (konkret sənəd üçün :func:`can_register`)."""
    scope = permission_scope(user, organization, PERM_REGISTER)
    return bool(scope.is_org_wide or (scope.is_unit_scoped and any(scope.unit_paths)))


def can_register(user, document) -> bool:
    return scope_covers(permission_scope(user, document.organization, PERM_REGISTER), document.scope_path)


def can_manage(user, organization, request=None) -> bool:
    return permission_scope(user, organization, PERM_MANAGE, request).is_org_wide


def visible_documents(user, organization, request=None):
    """İstifadəçinin görə bildiyi sənədlər (təşkilat süzgəci həmişə açıq yazılır, RLS ikinci qatdır)."""
    base = Document.objects.filter(organization=organization)
    if not _usable(user, organization):
        return base.none()
    participant = RouteStep.objects.filter(document=OuterRef("pk"), assignee=user).filter(
        Q(version=OuterRef("current_version")) | Q(decided_at__isnull=False)
    )
    condition = Q(author=user) | (Q(Exists(participant)) & ~Q(status=DocumentStatus.DRAFT))
    overview = _scope_filter(permission_scope(user, organization, PERM_VIEW_ALL, request))
    if overview is not None:
        overview &= ~Q(status=DocumentStatus.DRAFT)
        open_documents = ~Q(confidentiality=Confidentiality.CONFIDENTIAL)
        secret = _scope_filter(permission_scope(user, organization, PERM_VIEW_CONFIDENTIAL, request))
        condition |= overview & (open_documents if secret is None else open_documents | secret)
    documents = base.filter(condition)
    if is_read_only(request):
        documents = documents.exclude(confidentiality=Confidentiality.CONFIDENTIAL)
    return documents


__all__ = [
    "MIN_STAFF_LEVEL",
    "can_create",
    "can_manage",
    "can_register",
    "is_read_only",
    "is_registrar",
    "is_staff_member",
    "permission_scope",
    "scope_covers",
    "visible_documents",
]
