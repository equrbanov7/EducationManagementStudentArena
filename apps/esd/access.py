"""Kim hansı sənədi və onun HANSI versiyalarını görür, kim qeydiyyata alır (FAIL-CLOSED).

Bütün səthlər (siyahı, səhifə, yükləmə, tarixçə, saylar) eyni üç qaydadan keçir (:func:`_rules`):

* müəllif — hər şey, o cümlədən hələ göndərilməmiş düzəliş;
* son GÖNDƏRİLMİŞ versiyada addımı olan və ya ``esd.view_all`` əhatəsi sənədi örtən — bütün göndərilmiş versiyalar;
* yalnız köhnə versiyada addımı olmuş şəxs — yalnız həmin versiya və o vaxtkı rekvizitlər. Qərar vermədən əvəz olunan
  (:mod:`services.reassign`) sənədi daha görmür.

Müəllif və iştirakçı qaydaları yalnız HAZIRDA əməkdaş olana aiddir (:func:`is_staff_member`): işdən çıxıb tələbə qalan
şəxs öz köhnə sənədini də görmür. Müəllifdən başqa heç kim göndərilməmiş versiyanı və ya düzəlişi görmür: rekvizitlər sənəd sətrindən yox, versiyanın
göndərilən anda saxlanmış surətindən (``submitted_fields``) gəlir (bax :mod:`viewpoint`). Bir dəfə məxfi göndərilmiş
sənəd icmal üçün məxfi qalır (``esd.view_confidential``). «Başqasının adından» rejimi yalnız oxuyur və məxfi sənədləri
heç görmür. Görünməyən sənəd mövcud olmayan kimidir (404).
"""

from __future__ import annotations

from dataclasses import dataclass

from django.db.models import BooleanField, Case, Exists, JSONField, OuterRef, Q, Subquery, Value, When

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
    EventKind,
)
from .models import Document, DocumentEvent, DocumentVersion, RouteStep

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


def staff_memberships(user, organization):
    return get_active_memberships(user, organization).filter(role__level__gte=MIN_STAFF_LEVEL)


def is_staff_member(user, organization) -> bool:
    return _usable(user, organization) and staff_memberships(user, organization).exists()


def can_create(user, organization) -> bool:
    """Açar + heyət üzvlüyü: müəllif sənədini yalnız əməkdaş olduqca görür (:func:`_rules`)."""
    if not is_staff_member(user, organization):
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


def _newer_sent(document_ref, number_ref):
    return DocumentVersion.objects.filter(
        document=OuterRef(document_ref), frozen_at__isnull=False, number__gt=OuterRef(number_ref)
    )


def earned_steps(user):
    """Şəxsə versiyanı açan addımları: göndərilmiş versiyada; köhnəsində — qərar verib və ya əvəz olunmayıb."""
    replaced = DocumentEvent.objects.filter(
        document=OuterRef("document"), kind=EventKind.STEP_REASSIGNED, payload__from__id=str(user.pk)
    )
    return RouteStep.objects.filter(assignee=user, version__frozen_at__isnull=False).filter(
        Q(decided_at__isnull=False) | ~Exists(_newer_sent("document", "version__number")) | ~Exists(replaced)
    )


@dataclass(frozen=True)
class _Rules:
    own: Q
    whole: Q
    part: Q


def _secret() -> Q:
    """Məxfi: indi və ya göndərilmiş versiyalardan hər hansında."""
    sent = DocumentVersion.objects.filter(
        document=OuterRef("pk"), submitted_fields__confidentiality=Confidentiality.CONFIDENTIAL
    )
    return Q(confidentiality=Confidentiality.CONFIDENTIAL) | Q(Exists(sent))


def _rules(user, organization, request) -> _Rules:
    current = RouteStep.objects.filter(document=OuterRef("pk"), assignee=user, version__frozen_at__isnull=False).filter(
        ~Exists(_newer_sent("document", "version__number"))
    )
    nobody, staff = Q(pk__in=[]), is_staff_member(user, organization)
    whole = Q(Exists(current)) if staff else nobody
    overview = _scope_filter(permission_scope(user, organization, PERM_VIEW_ALL, request))
    if overview is not None:
        overview &= Q(Exists(DocumentVersion.objects.filter(document=OuterRef("pk"), frozen_at__isnull=False)))
        secret = _scope_filter(permission_scope(user, organization, PERM_VIEW_CONFIDENTIAL, request))
        whole |= overview & (~_secret() if secret is None else ~_secret() | secret)
    if not staff:
        return _Rules(own=nobody, whole=whole, part=nobody)
    return _Rules(own=Q(author=user), whole=whole, part=Q(Exists(earned_steps(user).filter(document=OuterRef("pk")))))


def visible_documents(user, organization, request=None, *, shown=False):
    """İstifadəçinin görə bildiyi sənədlər (təşkilat süzgəci həmişə açıq yazılır, RLS ikinci qatdır).

    ``shown=True`` — :mod:`viewpoint` üçün annotasiyalar: ``esd_own``, ``esd_whole`` və ``esd_shown`` (müəllifdə
    ``None``, qalanlarda gördüyü son versiyanın göndərilmiş rekvizitləri).
    """
    base = Document.objects.filter(organization=organization)
    if not _usable(user, organization):
        return base.none()
    rules = _rules(user, organization, request)
    documents = base.filter(rules.own | rules.whole | rules.part)
    if is_read_only(request):
        documents = documents.exclude(_secret())
    if not shown:
        return documents
    sent = DocumentVersion.objects.filter(document=OuterRef("pk"), frozen_at__isnull=False).order_by("-number")
    earned = sent.filter(Exists(earned_steps(user).filter(version=OuterRef("pk"))))
    return documents.annotate(
        esd_own=Case(When(rules.own, then=Value(True)), default=Value(False), output_field=BooleanField()),
        esd_whole=Case(
            When(rules.own | rules.whole, then=Value(True)), default=Value(False), output_field=BooleanField()
        ),
        esd_shown=Case(
            When(rules.own, then=Value(None, output_field=JSONField())),
            When(rules.whole, then=Subquery(sent.values("submitted_fields")[:1])),
            default=Subquery(earned.values("submitted_fields")[:1]),
            output_field=JSONField(),
        ),
    )


__all__ = [
    "MIN_STAFF_LEVEL",
    "can_create",
    "can_manage",
    "can_register",
    "earned_steps",
    "is_read_only",
    "is_registrar",
    "is_staff_member",
    "permission_scope",
    "scope_covers",
    "staff_memberships",
    "visible_documents",
]
