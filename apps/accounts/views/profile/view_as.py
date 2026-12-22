"""
"View as" endpoint-ləri: istifadəçi axtarışı (JSON), başlatma və bitirmə.

Bütün icazə məntiqi ``services.view_as``-dadır; burada yalnız HTTP qatı var.
"""

from django.contrib import messages
from django.contrib.auth.decorators import login_required
from django.core.exceptions import ValidationError
from django.db.models import F
from django.http import JsonResponse
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.translation import pgettext
from django.views.decorators.http import require_GET, require_POST

from core.person_names import person_label
from core.rls import bypass_rls
from core.roles import ORG_ROLE_DISPLAY_LABELS, resolve_seeded_role_label
from core.search_text import tolerant_q

from ...models import ProfileRole
from ...services.view_as import (
    SEARCH_PAGE_SIZE,
    actor_can_view_archived,
    build_target_queryset,
    resolve_actor_access,
    start_view_as,
    stop_view_as,
    validate_target,
)
from .._helpers import PROFILE_ROLE_LABELS


def _is_superadmin(user) -> bool:
    return bool(getattr(user, "is_superuser", False) or getattr(user, "is_superadmin", False))


def _load_active_org_by_pk(raw_pk):
    """UUID pk-nı təhlükəsiz yüklə (yanlış format → None, exception yox)."""
    raw_pk = (raw_pk or "").strip()
    if not raw_pk or len(raw_pk) > 64:
        return None
    from apps.organizations.models import Organization

    try:
        with bypass_rls():
            return Organization.objects.filter(pk=raw_pk, is_active=True, status="active").first()
    except (TypeError, ValueError, ValidationError):
        return None


def _resolve_search_organization(request):
    """Axtarış üçün org: superadmin `org` parametri seçir, qalanlar aktiv org."""
    if _is_superadmin(request.user):
        return _load_active_org_by_pk(request.GET.get("org"))
    return getattr(request, "organization", None)


def _serialize_users(page_users, organization):
    """
    Səhifədəki istifadəçilər üçün rol etiketləri + avatar mövcudluğu —
    cəmi 2 əlavə sorğu (N+1 yox).

    Perf: ``avatar_url`` yalnız avatarı OLAN istifadəçilər üçün göndərilir;
    əks halda frontend inisial dairəsi çəkir və avatar endpoint-inə
    nəticə başına boş HTTP sorğusu (auth + 2 DB hit + 404) getmir.
    """
    from apps.organizations.models import Membership

    from ...models import UserProfile

    user_ids = [user.pk for user in page_users]
    role_map = {}
    users_with_avatar = set()
    if user_ids:
        memberships = (
            Membership.objects.filter(organization=organization, user_id__in=user_ids, is_active=True)
            .select_related("role")
            .order_by("-role__level")
        )
        for membership in memberships:
            normalized = ProfileRole.normalize_membership_role_name(getattr(membership.role, "name", "") or "")
            if normalized == "alumni":
                label = pgettext("accounts.view_as", "Məzun / arxiv")
            else:
                # 2026-12-22: siyahıda olmayan rollar İngiliscə «Dean Office Assistant» kimi çıxırdı → AZ ad.
                raw = getattr(membership.role, "name", "") or ""
                label = (
                    PROFILE_ROLE_LABELS.get(normalized)
                    or ORG_ROLE_DISPLAY_LABELS.get(raw.lower())
                    or resolve_seeded_role_label(raw, getattr(membership.role, "display_name", "") or "")
                    or raw.replace("_", " ").title()
                )
            role_map.setdefault(membership.user_id, [])
            if label not in role_map[membership.user_id]:
                role_map[membership.user_id].append(label)

        users_with_avatar = set(
            UserProfile.objects.filter(user_id__in=user_ids).exclude(avatar="").values_list("user_id", flat=True)
        )

    results = []
    for user in page_users:
        results.append(
            {
                "id": user.pk,
                # Sahib 2026-11-15: «Soyad Ad Ata adı» — eyni adlı hədəflər ata adı ilə ayrılır.
                "name": person_label(user, patronymic=getattr(user, "_ems_patronymic", "") or ""),
                "username": user.username,
                "email": user.email,
                "roles": role_map.get(user.pk, [])[:2],
                # Sahib 2026-10-26: məzun/xaric (arxiv) hədəfi — panel «Arxiv · yalnız baxış» nişanı göstərir.
                "archived": getattr(user, "_ems_access_state", "") == "archived",
                "avatar_url": (
                    reverse("accounts:profile_avatar", args=[user.pk]) if user.pk in users_with_avatar else None
                ),
            }
        )
    return results


@login_required
@require_GET
def view_as_search(request):
    """
    JSON axtarış endpoint-i.

    ``type=orgs`` (yalnız superadmin) → təşkilat siyahısı.
    ``type=users`` (default) → seçilmiş org daxilində icazəli hədəflər.
    """
    # Aktiv view-as sessiyası içində panel yoxdur → nested keçid qadağandır.
    if getattr(request, "is_view_as", False):
        return JsonResponse({"detail": "forbidden"}, status=403)

    search_type = (request.GET.get("type") or "users").strip()
    q = (request.GET.get("q") or "").strip()[:120]

    if search_type == "orgs":
        if not _is_superadmin(request.user):
            return JsonResponse({"detail": "forbidden"}, status=403)
        from apps.organizations.models import Organization

        with bypass_rls():
            org_qs = Organization.objects.filter(is_active=True, status="active")
            org_q = tolerant_q(q, ("name",), compact_fields=("slug",))
            if org_q is not None:
                org_qs = org_qs.filter(org_q)
            orgs = list(org_qs.order_by("name").values("id", "name", "org_type")[:30])
        return JsonResponse({"results": orgs})

    organization = _resolve_search_organization(request)
    if organization is None:
        return JsonResponse({"results": [], "has_more": False, "detail": "no_organization"}, status=400)

    mode, actor_level, memberships = resolve_actor_access(request.user, organization)
    if mode is None:
        return JsonResponse({"detail": "forbidden"}, status=403)

    page = request.GET.get("page") or "1"
    page = int(page) if page.isdigit() and 0 < int(page) <= 500 else 1
    offset = (page - 1) * SEARCH_PAGE_SIZE

    users_qs = build_target_queryset(
        request.user,
        organization,
        mode=mode,
        actor_level=actor_level,
        memberships=memberships,
        q=q,
        role_filter=request.GET.get("role") or "",
        include_archived=actor_can_view_archived(request.user, memberships),
    ).annotate(_ems_access_state=F("profile__access_state"), _ems_patronymic=F("profile__patronymic"))

    def _fetch():
        # +1 → has_more üçün; COUNT(*) sorğusuna ehtiyac qalmır.
        chunk = list(users_qs[offset : offset + SEARCH_PAGE_SIZE + 1])
        has_more = len(chunk) > SEARCH_PAGE_SIZE
        return chunk[:SEARCH_PAGE_SIZE], has_more

    if actor_level >= 999:
        with bypass_rls():
            page_users, has_more = _fetch()
            results = _serialize_users(page_users, organization)
    else:
        page_users, has_more = _fetch()
        results = _serialize_users(page_users, organization)

    return JsonResponse({"results": results, "has_more": has_more, "mode": mode, "page": page})


@login_required
@require_POST
def view_as_start(request):
    """Seçilmiş istifadəçinin profilinə keçid (view-as sessiyası başladır)."""
    if getattr(request, "is_view_as", False):
        messages.warning(request, pgettext("accounts.view_as", "not_allowed"))
        return redirect("accounts:profile")

    if _is_superadmin(request.user):
        organization = _load_active_org_by_pk(request.POST.get("org"))
    else:
        organization = getattr(request, "organization", None)

    target, mode = (None, None)
    if organization is not None:
        target, mode = validate_target(request.user, organization, request.POST.get("user_id"))

    if target is None:
        messages.error(request, pgettext("accounts.view_as", "not_allowed"))
        return redirect(f"{reverse('accounts:profile')}?section=profile-info")

    start_view_as(request, target, organization, mode)

    display_name = (f"{target.first_name} {target.last_name}").strip() or target.username
    if mode == "readonly":
        message_template = pgettext("accounts.view_as", "started_readonly")
    else:
        message_template = pgettext("accounts.view_as", "started_full")
    try:
        messages.info(request, message_template % {"name": display_name})
    except (KeyError, TypeError, ValueError):
        messages.info(request, message_template)

    return redirect(f"{reverse('accounts:profile')}?section=profile-info")


@login_required
@require_POST
def view_as_stop(request):
    """View-as sessiyasını bitirib öz profilə qayıdır."""
    stop_view_as(request)
    messages.success(request, pgettext("accounts.view_as", "stopped"))
    return redirect(f"{reverse('accounts:profile')}?section=profile-info")
