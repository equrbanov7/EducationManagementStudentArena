"""
"View as" (istifadəçi profilinə baxış) servisi.

Dünya təcrübəsindəki "impersonation" (məs. django-hijack, GitHub staff view,
Stripe "view as customer") nümunəsinə uyğun:

- Səlahiyyətli rol filterdən istifadəçi seçir → request.user müvəqqəti olaraq
  həmin istifadəçi ilə əvəzlənir (``ViewAsMiddleware``), beləcə bütün mövcud
  view-lar (profil, imtahanlar, nəticələr, kurslar...) heç bir dəyişiklik
  olmadan hədəf istifadəçinin datasını göstərir.
- Rejimlər:
    * FULL      — hədəfin edə bildiyi hər şeyi etmək olar (audit-ə yazılır).
    * READONLY  — yalnız baxış; bütün unsafe (POST/PUT/...) sorğular bloklanır.

Təhlükəsizlik prinsipləri:
- Tenant izolyasiyası pozulmur: swap-dan sonra RLS/org konteksti HƏDƏF
  istifadəçinin üzvlüyü üzərində qurulur — aktor öz icazəsindən artıq heç nə
  görə bilməz (superadmin istisna, o, onsuz da qlobal səlahiyyətlidir).
- Hər sorğuda hədəf yenidən yüklənir; icazə ``PERMISSION_RECHECK_SECONDS``
  intervalı ilə tam yenidən yoxlanılır (rol/üzvlük dəyişsə sessiya dərhal bitir).
- Heç vaxt: superuser hədəf ola bilməz, nested view-as yoxdur, hədəfin
  şifrə dəyişmə / hesab silmə əməliyyatları hər iki rejimdə bloklanır.
- Start/stop və FULL rejimdəki bütün unsafe əməliyyatlar audit jurnalına yazılır.
"""

import logging
from datetime import datetime
from datetime import timezone as dt_timezone

from django.contrib.auth import get_user_model
from django.db.models import F, Max, Q

from core.rls import bypass_rls
from core.search_text import tolerant_q

from ..identity import request_user_login_blocked, user_access_is_login_blocked, user_access_is_staged
from ..models import ProfileRole

# Siyasət datası ayrıca moduldadır (ölçü büdcəsi + oxunaqlıq: siyahılar tez-tez
# dəyişir və servis məntiqini oxumağı çətinləşdirirdi).
# Re-export — mövcud `from .view_as import EXAM_OPERATION_URL_NAMES` işləyir.
from .view_as_policy import (  # noqa: F401
    ADMIN_ALIAS_LEVEL,
    ARCHIVE_VIEWER_ROLE_NAMES,
    EXAM_OPERATION_URL_NAMES,
    IKT_TECHNICAL_URL_NAMES,
    LIMITED_FORBIDDEN_TARGET_ROLES,
    LIMITED_WRITE_ALLOWLIST,
    MUTATING_GET_URL_NAMES,
    ROLE_FILTER_MAP,
)
from .view_as_rim_head import actor_sees_all_levels, is_elevated_target

logger = logging.getLogger(__name__)

User = get_user_model()

VIEW_AS_SESSION_KEY = "view_as_state"

MODE_FULL = "full"
MODE_LIMITED = "limited"
MODE_READONLY = "readonly"

#: FULL rejim — hədəfin adından hər şeyi etmək olar (audit ilə).
FULL_ACCESS_ROLE_NAMES = {ProfileRole.ORG_OWNER, ProfileRole.ORG_ADMIN}
#: READONLY rejim — yalnız baxış (tyutor/dekan/kafedra müdürü/HR).
READONLY_ROLE_NAMES = {"tutor", "program_coordinator", "dean", "vice_dean", "department_head", ProfileRole.HR}
#: Bu rollar üçün hədəflər öz unit alt-ağacı ilə məhdudlaşır. 2026-10-14: `program_coordinator` tyutorla eyni
#: roldur (sahib) — əvvəl siyahıda yox idi və koordinator READONLY rejimdə əhatəsiz (bütün təşkilat) hədəf alırdı.
UNIT_SCOPED_ROLE_NAMES = {"tutor", "program_coordinator", "dean", "vice_dean", "department_head"}

#: Rol → rejim. AÇIQ xəritə; səviyyə-əsaslı geri düşmə QƏSDƏN yoxdur.
#:
#: TƏHLÜKƏSİZLİK TARİXÇƏSİ (2026-07-31 auditi): əvvəllər rejim
#: ``actor_level >= LEVELS[ORG_ADMIN]`` (=80) şərti ilə verilirdi. Rol
#: səviyyələri isə exam_center=85, exam_center_head=85, ikt_rehber=88-dir —
#: yəni bu üç rol SƏSSİZCƏ tam view-as alırdı və org_admin-i (80) impersonasiya
#: edə bilirdi. Səviyyə iyerarxiyası hədəf seçimi üçündür, səlahiyyət
#: qapısı üçün deyil.
#:
#: SAHİBİN QƏRARI (2026-09-21): «əməkdaşlar və adminlər daxil olanda "istifadəçi
#: profilinə bax" boş göstərir» — rektor/prorektor xəritədə yox idi (403 → boş
#: siyahı); «RİM rəhbərinin hər roldakı bütün özəllikləri görmə özəlliyi olsun» —
#: `ikt_rehber` LIMITED-dən FULL-a keçdi (2026-07-31 auditindəki LIMITED qərarı
#: sahib tərəfindən açıq şəkildə ləğv edildi; iyerarxiya filtri qalır — 95-dən
#: yuxarı yalnız rektordur). İnzibati vəzifəlilər (tədris şöbəsi, inzibati şöbə
#: müdiri, tələbə xidmətləri, proqram koordinatoru, RİM əməkdaşı, qəyyum, kafedra
#: müdiri) READONLY alır; imtahan mərkəzi işçisi rəhbər kimi LIMITED-dir.
ROLE_MODE_MAP = {
    ProfileRole.ORG_OWNER: MODE_FULL,
    ProfileRole.ORG_ADMIN: MODE_FULL,
    # Qəyyumlar Şurasının sədri — sahib 2026-10-11: «rektor kimi hər şeyə çıxış»
    # (`default_roles_oversight.BOARD_CHAIR_ROLE`). Rol adı ilə xəritələnir, alias
    # sayılmır — yalnız `board_chair` üzvlüyü olan sədr əvvəl view-as almırdı.
    "board_chair": MODE_FULL,
    "rector": MODE_FULL,
    "vice_rector": MODE_FULL,
    ProfileRole.IKT_REHBER: MODE_FULL,
    ProfileRole.EXAM_CENTER: MODE_LIMITED,
    ProfileRole.EXAM_CENTER_HEAD: MODE_LIMITED,
    ProfileRole.EXAM_CENTER_STAFF: MODE_LIMITED,
    "tutor": MODE_READONLY,
    "dean": MODE_READONLY,
    "vice_dean": MODE_READONLY,
    "department_head": MODE_READONLY,
    "chair_head": MODE_READONLY,
    "teaching_office_head": MODE_READONLY,
    "teaching_office_staff": MODE_READONLY,
    "admin_unit_head": MODE_READONLY,
    "student_services": MODE_READONLY,
    "program_coordinator": MODE_READONLY,
    "trustee": MODE_READONLY,
    # Keyfiyyətə nəzarət şöbəsi (2026-09-25, anonim sorğu) view-as AKTORU DEYİL — təhlükəsizlik
    # yoxlaması L-2: işi yalnız ümumiləşdirilmiş sorğu nəticələridir; org-wide «başqasının gözü ilə
    # bax» onlara hər tələbənin qiymətlərini/şəxsi datasını açırdı. Hədəf kimi (staff süzgəci) qalır.
    ProfileRole.RIM_STAFF: MODE_READONLY,
    ProfileRole.HR: MODE_READONLY,
}

#: Bir neçə rolu olan aktor üçün ən güclü rejim seçilir.
MODE_PRIORITY = {MODE_FULL: 3, MODE_LIMITED: 2, MODE_READONLY: 1}

#: İcazənin tam yenidən yoxlanma intervalı (saniyə). Aralıqda yalnız hədəf yüklənir (perf: 3-4 sorğu az).
PERMISSION_RECHECK_SECONDS = 60

SEARCH_PAGE_SIZE = 20


def _is_superadmin(user) -> bool:
    from core.permissions import is_superadmin_user

    return is_superadmin_user(user)


def _exclude_superadmin_targets(queryset):
    """Audit 2026-09-28 SA-04: HƏR İKİ növ superadmin hədəf ola bilməz.

    ``is_superuser`` bayrağı ilə yanaşı profil rolu ``superadmin`` olan hesab
    da (``User.is_superadmin`` / ``core.permissions.is_superadmin_user``) bütün
    tenant-lar üzrə level-999 səlahiyyət daşıyır — onun adından baxış platforma
    səviyyəli eskalasiya olardı.
    """
    return queryset.exclude(Q(is_superuser=True) | Q(profile__role=ProfileRole.SUPERADMIN))


def _active_memberships(user, organization):
    """Aktorun org daxilindəki aktiv üzvlükləri (role ilə birgə).

    ``bypass_rls`` ŞƏRTDİR (2026-09-12, sahib: «1-2 iş görən kimi məni öz
    səhifəmə atır»). Bu funksiya ``ViewAsMiddleware``-dən — yəni
    ``OrganizationMiddleware``-dən ƏVVƏL, tenant konteksti hələ boş ikən —
    çağırılır (60 saniyəlik yenidən yoxlama və LIMITED yazma siyahısı).
    RLS konteksti boşdursa sorğu SIFIR sətir qaytarır, sessiya ``view_as_permission_revoked``
    ilə bitirdi. Sorğu ``user`` + ``organization`` ilə süzülür — bypass sızma yaratmır.
    """
    from apps.organizations.models import Membership

    with bypass_rls():
        # Təhlükəsizlik auditi 2026-12-12 (PLAT-03): deaktiv rol view-as hüququ VERMİR.
        active = {"is_active": True, "role__is_active": True, "role__organization": organization}
        return list(
            Membership.objects.filter(user=user, organization=organization, **active).select_related(
                "role", "scope_unit"
            )
        )


def _normalized_role_names(memberships):
    names = set()
    for membership in memberships:
        raw = getattr(membership.role, "name", "") or ""
        names.add(ProfileRole.normalize_membership_role_name(raw))
    return names


#: Hədəfin ``access_state`` dəyərləri: adi aktor yalnız aktivi, arxiv baxıcısı arxivi də görür.
_ACTIVE_STATES = ("active",)
_ARCHIVE_STATES = ("active", "archived")


def actor_can_view_archived(user, memberships) -> bool:
    """Aktor məzun/xaric (arxiv) hesabın kabinetinə baxa bilərmi (sahib 2026-10-26).

    Superadmin və ``ARCHIVE_VIEWER_ROLE_NAMES`` (RİM rəhbəri / əməkdaşı) — başqa heç kim.
    Baxış həmişə YALNIZ-OXUDUR (``validate_target``), arxiv hesabın öz girişi bağlı qalır.
    """
    if _is_superadmin(user):
        return True
    return bool(_normalized_role_names(memberships or []) & ARCHIVE_VIEWER_ROLE_NAMES)


def resolve_actor_access(user, organization, *, memberships=None):
    """
    Aktorun bu org üçün view-as səlahiyyətini qaytarır:
    ``(mode, actor_level, memberships)`` və ya icazə yoxdursa ``(None, 0, [])``.
    """
    if (
        user is None
        or organization is None
        or not getattr(user, "is_authenticated", False)
        or request_user_login_blocked(user)
    ):
        return None, 0, []

    if _is_superadmin(user):
        return MODE_FULL, 999, []

    if memberships is None:
        memberships = _active_memberships(user, organization)

    is_owner = getattr(organization, "owner_id", None) == user.pk
    role_names = _normalized_role_names(memberships)
    levels = [getattr(m.role, "level", 0) or 0 for m in memberships]
    actor_level = max(levels or [0])
    if is_owner:
        actor_level = max(actor_level, ProfileRole.LEVELS[ProfileRole.ORG_OWNER])

    if is_owner:
        return MODE_FULL, actor_level, memberships

    # AÇIQ rol → rejim xəritəsi. Səviyyə-əsaslı geri düşmə YOXDUR (bax
    # ROLE_MODE_MAP şərhinə): səviyyə hədəf iyerarxiyası üçündür, səlahiyyət
    # qapısı üçün deyil.
    modes = [ROLE_MODE_MAP[name] for name in role_names if name in ROLE_MODE_MAP]
    if not modes:
        return None, 0, []

    mode = max(modes, key=lambda m: MODE_PRIORITY[m])
    return mode, actor_level, memberships


def limited_write_url_names(role_names) -> frozenset:
    """LIMITED aktorun yaza bildiyi marşrut adlarının birləşməsi."""
    allowed: set[str] = set()
    for name in role_names:
        allowed |= LIMITED_WRITE_ALLOWLIST.get(name, frozenset())
    return frozenset(allowed)


def actor_limited_write_url_names(user, organization) -> frozenset:
    """Aktorun bu org üçün LIMITED yazma icazəsi (middleware üçün)."""
    memberships = _active_memberships(user, organization)
    return limited_write_url_names(_normalized_role_names(memberships))


def actor_can_use_view_as(user, organization) -> bool:
    """Panelin görünürlüyü üçün ucuz yoxlama (superadmin org-suz da görür)."""
    if user is None or not getattr(user, "is_authenticated", False) or request_user_login_blocked(user):
        return False
    if _is_superadmin(user):
        return True
    if organization is None:
        return False
    mode, _level, _m = resolve_actor_access(user, organization)
    return mode is not None


def _unit_scope_user_ids(user, organization, memberships):
    """Unit-scoped rollar üçün icazəli hədəf user id-ləri (yoxdursa None).

    Əhatə `member.view` açarını DAŞIYAN üzvlükdən çıxır (P1-11, 2026-09-12):
    tyutor / dekan / dekan müavini / kafedra müdiri kataloqda məhz bu açarla
    UNIT rolundadır → öz alt-ağacındakı üzvlər; ORGANIZATION daşıyıcısı (HR,
    prorektor) → məhdudiyyət yoxdur (`None`); `scope_unit`-siz unit-rolu →
    `EMPTY_SCOPE` → `scope_memberships_by_unit` boş qaytarır (fail-closed).
    Köhnə `get_unit_scope` HƏR üzvlüyün unitini toplayırdı — dekanın əlaqəsiz
    müəllim təyinatı başqa kafedranın tələbələrini «view-as» hədəfi edirdi.
    """
    role_names = _normalized_role_names(memberships)
    if not (role_names & UNIT_SCOPED_ROLE_NAMES):
        return None

    from apps.organizations.models import Membership
    from apps.organizations.public import get_permission_scope, scope_memberships_by_unit

    scope = get_permission_scope(user, organization, "member.view")
    if scope.is_org_wide:
        return None
    scoped = scope_memberships_by_unit(
        Membership.objects.filter(organization=organization, is_active=True),
        scope,
        organization,
    )
    return scoped.values("user_id")


def _admin_equivalent_user_ids(organization):
    """Bu təşkilatda faktiki olaraq org-admin oxu səthinə sahib istifadəçilər.

    `ProfileRole.aliases_for_membership_role` qaydasının DƏQİQ güzgüsüdür:
    rol adı admin-ekvivalent siyahıdadırsa, VƏ ya səviyyəsi həddi keçirsə və rol
    alias-muaf deyilsə — həmin istifadəçi `org_admin` aliasını alır. HR ayrıca
    əlavə olunur: alias almasa da şəxsi/kadr məlumatı məhz onda toplanır.

    Muaf rollar (imtahan mərkəzi) qəsdən istisnadan KƏNARDADIR — onlar org_admin
    səthini almır, yəni İKT onları müşahidə edə bilər.
    """
    from apps.organizations.models import Membership

    exempt = {ProfileRole.normalize_membership_role_name(n) for n in ProfileRole.ADMIN_ALIAS_EXEMPT_ROLE_NAMES}
    by_name = _expand_role_aliases(LIMITED_FORBIDDEN_TARGET_ROLES)
    by_level = Q(role__level__gte=ADMIN_ALIAS_LEVEL) & ~Q(role__name__in=exempt)

    return (
        Membership.objects.filter(organization=organization, is_active=True)
        .filter(Q(role__name__in=by_name) | by_level)
        .values("user_id")
    )


def build_target_queryset(
    actor, organization, *, mode, actor_level, memberships, q="", role_filter="", include_archived=False
):
    """
    Aktorun baxa biləcəyi hədəf istifadəçilərin queryset-i.

    Qaydalar:
    - yalnız org-un aktiv üzvləri, aktiv hesablar;
    - superuser / profil-rolu superadmin hədəf OLA BİLMƏZ (SA-04), aktor özü
      siyahıda yoxdur;
    - ilk-girişini tamamlamamış hesab (``password_change_required``) hədəf OLA
      BİLƏR: parol-təyini axını (set_initial_password + OTP) view-as altında
      ViewAsMiddleware tərəfindən bloklanır, FirstLoginPasswordMiddleware isə
      view-as sorğularını yönləndirmir — ələ-keçirmə vektoru bağlıdır (legacy
      idxal hesablarının hamısı məhz bu vəziyyətdədir);
    - qeyri-superadmin üçün ciddi iyerarxiya: hədəfin maksimum rol səviyyəsi
      aktorunkundan AŞAĞI olmalıdır (RİM rəhbəri istisna — ``view_as_rim_head``, sahib 2026-12-22);
    - unit-scoped rollar (tyutor/dekan/kafedra müdürü) yalnız öz alt-ağacını görür;
    - ``include_archived`` (YALNIZ ``actor_can_view_archived`` aktoru) — məzun/xaric
      (``access_state='archived'``) hesablar da siyahıdadır (sahib 2026-10-26).
    """
    is_superadmin = actor_level >= 999

    users = (
        _exclude_superadmin_targets(
            User.objects.filter(
                is_active=True,
                profile__access_state__in=_ARCHIVE_STATES if include_archived else _ACTIVE_STATES,
                memberships__organization=organization,
                memberships__is_active=True,
            )
        )
        .exclude(pk=getattr(actor, "pk", None))
        .annotate(_max_org_level=Max("memberships__role__level", filter=Q(memberships__organization=organization)))
        .distinct()
    )

    if not is_superadmin:
        # Org sahibi hədəf ola bilməz (sahibin özü/superadmin idarə edir). RİM rəhbəri hər səviyyəni və sahibi
        # də görür — onlar `validate_target`-də YALNIZ-OXU açılır (bax `view_as_rim_head`).
        owner_id = getattr(organization, "owner_id", None)
        if not actor_sees_all_levels(actor, memberships):
            users = users.filter(_max_org_level__lt=actor_level)
            users = users.exclude(pk=owner_id) if owner_id else users

        scoped_ids = _unit_scope_user_ids(actor, organization, memberships)
        if scoped_ids is not None:
            users = users.filter(pk__in=scoped_ids)

    # LIMITED aktor (imtahan mərkəzi) idarəçi və HR hesablarını hədəf seçə bilməz: qayda «bütün məxfi akademik,
    # HR və şəxsi məlumatlara məhdudiyyətsiz giriş» verməməyi tələb edir, o məlumat məhz bu hesablardadır.
    # Səviyyə filtri tək başına kifayət deyil — iyerarxiya 85-i 80-ə buraxardı.
    if mode == MODE_LIMITED:
        users = users.exclude(pk__in=_admin_equivalent_user_ids(organization))

    # Tokenləşmiş + az/ing dözümlü («Ad Soyad», «Aliyev»→«Əliyev»); qrup nömrəsi
    # kod rejimində («234king» → «234 K ing»); bax `core/search_text.py`.
    q = (q or "").strip()[:120]
    search = tolerant_q(
        q,
        ("username", "first_name", "last_name", "profile__patronymic", "email"),
        compact_fields=("profile__student_group_number",),
    )
    if search is not None:
        users = users.filter(search)

    role_filter = (role_filter or "").strip()
    role_names = ROLE_FILTER_MAP.get(role_filter)
    if role_names:
        users = users.filter(
            memberships__organization=organization,
            memberships__is_active=True,
            memberships__role__name__in=_expand_role_aliases(role_names),
            **({"memberships__role__is_active": True} if role_filter == "staff" else {}),
        )

    # Perf: yalnız lazım olan sütunlar (serializer başqasına toxunmur → deferred-field sorğusu yoxdur).
    # Sıra seçicinin «Soyad Ad Ata adı» etiketi ilə uyğun (sahib 2026-11-15).
    return users.only("id", "username", "first_name", "last_name", "email").order_by(
        "last_name", "first_name", "username", "id"
    )


def _expand_role_aliases(normalized_names):
    """Normalizasiya xəritəsinin tərsi: DB-dəki xam rol adlarını da əhatə et."""
    expanded = set(normalized_names)
    for raw, normalized in ProfileRole.ROLE_NAME_NORMALIZATION.items():
        if normalized in normalized_names:
            expanded.add(raw)
    return expanded


def validate_target(actor, organization, target_user_id):
    """
    Hədəfi yoxlayıb ``(target_user, mode)`` qaytarır, icazə yoxdursa ``(None, None)``.
    """
    mode, actor_level, memberships = resolve_actor_access(actor, organization)
    if mode is None:
        return None, None

    if target_user_id in (None, "") or str(target_user_id) == str(getattr(actor, "pk", None)):
        return None, None

    include_archived = actor_can_view_archived(actor, memberships)
    try:
        # Hədəf sorğusu `organization` ilə açıq süzülür (üzvlük, səviyyə, unit-scope, admin-ekvivalent) — RLS
        # bypass-ı kirayəçi sızması vermir. Bypass MÜTLƏQDİR: yenidən yoxlama tenant kontekstsiz işləyir.
        with bypass_rls():
            qs = build_target_queryset(
                actor,
                organization,
                mode=mode,
                actor_level=actor_level,
                memberships=memberships,
                include_archived=include_archived,
            ).filter(pk=target_user_id)
            target = qs.annotate(_ems_access_state=F("profile__access_state")).first()
    except (TypeError, ValueError):
        # Yanlış formatlı pk (məs. int pk üçün qeyri-rəqəm) → icazə yoxdur.
        return None, None

    if target is None:
        return None, None
    # Arxiv hədəfi (məzun/xaric) və RİM rəhbərinin öz səviyyəsində/yuxarıdakı hədəfi (rektor …, sahib 2026-12-22)
    # — aktorun rejimindən ASILI OLMAYARAQ yalnız baxış.
    if getattr(target, "_ems_access_state", "") == "archived" or (
        actor_sees_all_levels(actor, memberships)
        and is_elevated_target(target, actor_level=actor_level, organization=organization)
    ):
        return target, MODE_READONLY
    return target, mode


# ---------------------------------------------------------------------------
# Sessiya idarəetməsi
# ---------------------------------------------------------------------------


def get_view_as_state(request):
    state = request.session.get(VIEW_AS_SESSION_KEY)
    return state if isinstance(state, dict) else None


def start_view_as(request, target_user, organization, mode):
    """View-as sessiyasını başladır; aktiv org-u hədəfin org-una keçirir."""
    from apps.audit.public import log_action
    from core.constants import AuditAction

    if user_access_is_login_blocked(request.user) or user_access_is_staged(target_user):
        raise PermissionError("view_as_staged_account_denied")
    # Arxiv (məzun/xaric) hədəfi yalnız READONLY ilə (``validate_target`` onu məhz belə qaytarır).
    archived = user_access_is_login_blocked(target_user)
    if archived and mode != MODE_READONLY:
        raise PermissionError("view_as_archived_requires_readonly")

    # QEYD: pk-lar str kimi saxlanılır — Organization UUID pk istifadə edir və
    # sessiya JSON serializer-i UUID obyektini qəbul etmir.
    now_iso = datetime.now(dt_timezone.utc).isoformat()
    request.session[VIEW_AS_SESSION_KEY] = {
        "target_id": str(target_user.pk),
        "org_id": str(organization.pk),
        "org_slug": organization.slug,
        "mode": mode,
        "real_id": str(request.user.pk),
        "prev_org_slug": request.session.get("active_organization") or "",
        "started_at": now_iso,
        "checked_at": now_iso,
        "archived": bool(archived),
    }
    request.session["active_organization"] = organization.slug

    log_action(
        action=AuditAction.VIEW,
        user=request.user,
        organization=organization,
        obj=target_user,
        reason="view_as_start",
        changes={"mode": mode, "target_username": target_user.username, "archived": bool(archived)},
        request=request,
    )
    logger.info(
        "view_as start: actor=%s target=%s org=%s mode=%s",
        request.user.pk,
        target_user.pk,
        organization.pk,
        mode,
    )


def stop_view_as(request, *, reason="view_as_stop"):
    """View-as sessiyasını bitirir və əvvəlki org kontekstini bərpa edir."""
    state = request.session.pop(VIEW_AS_SESSION_KEY, None)
    if not isinstance(state, dict):
        return None

    prev_org_slug = state.get("prev_org_slug") or ""
    if prev_org_slug:
        request.session["active_organization"] = prev_org_slug
    else:
        request.session.pop("active_organization", None)

    try:
        from apps.audit.public import log_action
        from apps.organizations.models import Organization
        from core.constants import AuditAction

        with bypass_rls():
            organization = Organization.objects.filter(pk=state.get("org_id")).first()
        real_user = getattr(request, "real_user", None) or request.user
        log_action(
            action=AuditAction.VIEW,
            user=real_user if getattr(real_user, "is_authenticated", False) else None,
            organization=organization,
            reason=reason,
            changes={"mode": state.get("mode"), "target_id": state.get("target_id")},
            request=request,
        )
    except Exception:  # noqa: BLE001 — audit xətası çıxışı bloklamamalıdır
        logger.exception("view_as stop audit log failed")
    return state


def resolve_view_as_request(request):
    """
    Middleware üçün: aktiv view-as sessiyasını yoxlayıb
    ``(target_user, mode)`` qaytarır; etibarsızdırsa sessiyanı bitirib
    ``(None, None)`` qaytarır.
    """
    state = get_view_as_state(request)
    if not state:
        return None, None

    real_user = request.user
    if user_access_is_login_blocked(real_user):
        stop_view_as(request, reason="view_as_staged_real_user")
        return None, None
    # Sessiya başqa istifadəçiyə keçibsə (qorunma) və ya org konteksti dəyişibsə → bitir.
    if str(state.get("real_id")) != str(getattr(real_user, "pk", None)):
        stop_view_as(request, reason="view_as_invalid_real_user")
        return None, None
    if (request.session.get("active_organization") or "") != (state.get("org_slug") or ""):
        stop_view_as(request, reason="view_as_org_context_changed")
        return None, None

    mode = state.get("mode")
    if mode not in {MODE_FULL, MODE_LIMITED, MODE_READONLY}:
        stop_view_as(request, reason="view_as_invalid_mode")
        return None, None

    needs_full_check = True
    checked_at = state.get("checked_at")
    if checked_at:
        try:
            parsed = datetime.fromisoformat(checked_at)
            needs_full_check = (datetime.now(dt_timezone.utc) - parsed).total_seconds() >= PERMISSION_RECHECK_SECONDS
        except ValueError:
            needs_full_check = True

    from apps.organizations.models import Organization

    with bypass_rls():
        organization = Organization.objects.filter(pk=state.get("org_id"), is_active=True, status="active").first()
    if organization is None:
        stop_view_as(request, reason="view_as_org_unavailable")
        return None, None

    if needs_full_check:
        target, fresh_mode = validate_target(real_user, organization, state.get("target_id"))
        if target is None or fresh_mode != mode:
            stop_view_as(request, reason="view_as_permission_revoked")
            return None, None
        state["checked_at"] = datetime.now(dt_timezone.utc).isoformat()
        request.session[VIEW_AS_SESSION_KEY] = state
    else:
        with bypass_rls():
            target = _exclude_superadmin_targets(
                User.objects.filter(
                    pk=state.get("target_id"),
                    is_active=True,
                    # Arxiv hədəfi yalnız READONLY sessiyada (tam yoxlama 60 san-dən bir təkrarlanır).
                    profile__access_state__in=(
                        _ARCHIVE_STATES if state.get("archived") and mode == MODE_READONLY else _ACTIVE_STATES
                    ),
                )
            ).first()
        if target is None:
            stop_view_as(request, reason="view_as_target_unavailable")
            return None, None

    return target, mode
