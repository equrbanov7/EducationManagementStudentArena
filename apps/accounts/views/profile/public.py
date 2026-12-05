"""
Public user profile view.

Renders a user's public profile: only published posts and non-confidential
profile information are exposed.

URL auditi B1 (2026-10-10): anonim baxış YOXDUR — giriş tələb olunur və baxan
hədəflə aktiv üzvlüyü olan ortaq təşkilatda olmalıdır (və ya özü / superadmin,
``core.people_visibility``). Əks halda 404 (``ad.soyad`` adları ilə orakul olmasın).

M2 (2026-07-02): post siyahısı/filtr məntiqi blog-a köçüb —
profile_hooks.public_posts_context (apps/blog/profile_sections.py).
"""

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.http import Http404
from django.shortcuts import redirect, render
from django.views.decorators.http import require_safe

from core.people_visibility import can_view_person
from core.permissions import is_superadmin_user
from core.staff_position import resolve_position_label
from core.tenancy import get_request_organization

from ... import profile_hooks
from ...models import UserProfile

User = get_user_model()

#: Təşkilat Role şkalasında (seed: student=10, teacher=50, dean=80, owner=100)
#: «əməkdaş» hesab olunan minimum səviyyə — müəllim və yuxarı. DİQQƏT: bu,
#: core.constants.ROLE_LEVEL_TEACHER (60, ProfileRole şkalası) İLƏ EYNİ DEYİL.
_STAFF_ROLE_MIN_LEVEL = 50


def _admin_membership_for_viewer(request, profile_user):
    """
    Rol/email/qoşulma tarixi kartını yalnız haçansa göstər: baxan istifadəçi
    öz aktiv təşkilatında bu şəxsin üzvlərini görmək icazəsinə malikdirsə
    (Struktur üzvləri / Audit jurnalı üzərindən gələn admin baxışı üçün).
    """
    if not request.user.is_authenticated:
        return None

    viewer_org = get_request_organization(request)
    if viewer_org is None:
        return None

    from apps.organizations.public import can_manage_organization as _can_manage_organization
    from apps.organizations.public import has_org_permission as _has_org_permission

    can_view_members = (
        is_superadmin_user(request.user)
        or _can_manage_organization(request.user, viewer_org)
        or _has_org_permission(request, "member.view")
    )
    if not can_view_members:
        return None

    return (
        profile_user.memberships.filter(organization=viewer_org, is_active=True)
        .select_related("role", "scope_unit")
        .order_by("-role__level")
        .first()
    )


def _viewer_can_see_contact(request, profile_user):
    """Telefon nömrələri yalnız EYNİ təşkilatın əməkdaş səviyyəli üzvünə görünür.

    Tələbə və anonim baxanlara HEÇ VAXT göstərilmir; sahibi öz önizləməsində
    görür ki, nəyin dərc olunduğunu bilsin. Tenant-scoped: baxanın profil
    sahibinin aktiv üzv olduğu təşkilatlardan birində müəllim+ (level ≥ 60)
    AKTİV üzvlüyü olmalıdır — kənar təşkilatın müəllimi və şəxsi (INDIVIDUAL)
    workspace sahibi görmür (2026-08-15 review tapıntısı).
    """
    if not request.user.is_authenticated:
        return False
    if request.user == profile_user:
        return True
    if is_superadmin_user(request.user):
        return True

    from apps.organizations.models import Membership

    profile_org_ids = Membership.objects.filter(user=profile_user, is_active=True).values_list(
        "organization_id", flat=True
    )
    return Membership.objects.filter(
        user=request.user,
        is_active=True,
        organization_id__in=profile_org_ids,
        role__level__gte=_STAFF_ROLE_MIN_LEVEL,
    ).exists()


#: 2026-12-05 (sahib): «Akademik fəaliyyət» qrupları açıq profildə mənaya görə ayrı kartlara düşür — sertifikatlar
#: kurs sertifikatları ilə bir yerdə, məqalə / kitab «Məqalələr və nəşrlər»-də, qalanı «Akademik fəaliyyət»-də.
_CERTIFICATE_KINDS = frozenset({"certificate"})
_PUBLICATION_KINDS = frozenset({"publication", "book"})


def _split_academic_groups(groups):
    certificates, publications, other = [], [], []
    for group in groups:
        kind = group["kind"]
        if kind in _CERTIFICATE_KINDS:
            certificates.append(group)
        elif kind in _PUBLICATION_KINDS:
            publications.append(group)
        else:
            other.append(group)
    return certificates, publications, other


#: Tələbə ailəsi — yalnız bu rollarda aktiv üzvlüyü olan hədəf «tələbə» sayılır
#: (``core.people_visibility._STUDENT_ROLE_NAMES`` ilə eyni dəst).
_STUDENT_ROLE_NAMES = frozenset({"student", "lead_student", "alumni"})


def _target_is_student_only(profile_user) -> bool:
    from apps.organizations.models import Membership

    names = set(Membership.objects.filter(user=profile_user, is_active=True).values_list("role__name", flat=True))
    return bool(names) and names <= _STUDENT_ROLE_NAMES


def _viewer_may_see_student_pii(request, profile_user) -> bool:
    """QA-2 F-04 (2026-10-17): TƏLƏBƏNİN əlaqə/şəxsi məlumatı (e-poçt, telefon, vəzifə kartı).

    Qayda reyestr/«İnsanlar» kartı ilə EYNİDİR (``people.assert_in_catalog_scope``):
    baxan tələbəni öz kataloq əhatəsində görməlidir — əks halda həmin kart 404 verir,
    ümumi profil isə yalnız minimal kartı göstərir. Rol adı yox, icazə açarı + əhatə.
    Heyət hədəfləri üçün bu qapı tətbiq olunmur (əməkdaş əlaqəsi əvvəlki qayda ilə).
    """
    if request.user == profile_user or is_superadmin_user(request.user):
        return True
    if not _target_is_student_only(profile_user):
        return True

    from apps.accounts.services import people
    from apps.accounts.services.people.actions import assert_in_catalog_scope
    from apps.accounts.services.rim.policy import RimAccessError

    actor = people.resolve_actor(request)
    try:
        assert_in_catalog_scope(actor, profile_user, request=request)
    except RimAccessError:
        return False
    return True


@login_required
@require_safe
def public_user_profile(request, username):
    """
    Public user profile showing only published posts and non-confidential
    profile information.

    ``?preview=1`` — sahibin öz profilinin kənardan necə göründüyünə baxışı
    (redaktə səhifəsindəki «Önizləmə» düyməsi); yalnız öz profilində keçərlidir.
    """
    profile_user = User.objects.filter(username=username).first()
    if profile_user is None or not can_view_person(request.user, profile_user.pk):
        raise Http404("Profil tapılmadı.")

    is_self = request.user == profile_user
    is_self_preview = is_self and request.GET.get("preview") == "1"
    if is_self and not is_self_preview:
        return redirect("accounts:profile")

    # B1: GET heç nə YAZMIR — profili olmayan hesab üçün yaddaşda boş nüsxə.
    profile = UserProfile.objects.filter(user=profile_user).first() or UserProfile(user=profile_user)

    posts_result = profile_hooks.public_posts_context(request, profile_user)
    if posts_result["response"] is not None:
        return posts_result["response"]

    display_name = (f"{profile_user.first_name} {profile_user.last_name}").strip() or profile_user.username

    from ...services import academic_profile

    pii_allowed = _viewer_may_see_student_pii(request, profile_user)
    contact_phones = []
    if pii_allowed and _viewer_can_see_contact(request, profile_user):
        contact_phones = [phone for phone in (profile.phone, profile.phone_secondary) if (phone or "").strip()]

    admin_membership = _admin_membership_for_viewer(request, profile_user) if pii_allowed else None
    # ⚠️ Vəzifə zənciri: Membership.title → UserProfile.staff_position → real rol.
    # Doldurucu «Üzv» rolu YAZILMIR — sətir tamamilə gizlənir.
    admin_position_label = resolve_position_label(
        title=getattr(admin_membership, "title", "") or "",
        staff_position=(profile.staff_position or ""),
        role_name=getattr(getattr(admin_membership, "role", None), "name", "") or "",
        role_label=getattr(getattr(admin_membership, "role", None), "display_name", "") or "",
    )

    certificate_groups, publication_groups, other_groups = _split_academic_groups(
        academic_profile.display_groups_for(profile_user)
    )
    from apps.courses.public import public_showcase_context

    showcase = public_showcase_context(request, profile_user)
    has_any_content = bool(
        (profile.bio or "").strip()
        or showcase["courses"]
        or showcase["certificates"]
        or certificate_groups
        or publication_groups
        or other_groups
        or posts_result["context"].get("published_posts_count")
    )

    context = {
        "profile_user": profile_user,
        "profile": profile,
        "display_name": display_name,
        "profile_bio": (profile.bio or "").strip(),
        "profile_location": (profile.location or "").strip(),
        "admin_membership": admin_membership,
        "admin_position_label": admin_position_label,
        "academic_display_groups": other_groups,
        "certificate_groups": certificate_groups,
        "publication_groups": publication_groups,
        "showcase": showcase,
        "has_any_content": has_any_content,
        "contact_phones": contact_phones,
        "is_self_preview": is_self_preview,
        **posts_result["context"],
    }
    return render(request, "accounts/public_profile.html", context)
