"""RİM rəhbəri (``ikt_rehber``) view-as ilə BÜTÜN istifadəçilərə baxır — sahib 2026-12-22.

Sahib: «hər rolun kabinetində düzgün şeylərin göründüyünü yoxlaya bilim» — rektor (100),
prorektor, Şura sədri, qəyyum, İmtahan Mərkəzi rəhbəri və s. daxil. Rolun qlobal səviyyəsi
və icazələri DƏYİŞMİR (səviyyə başqa qapılara da düşür); dəyişən yalnız view-as siyasətidir:

* hədəf siyahısında səviyyə iyerarxiyası və «org sahibi hədəf ola bilməz» qaydası RİM rəhbəri
  üçün tətbiq olunmur; superadmin, aktorun özü, deaktiv və (arxiv hüququ xaricində) arxiv
  hesabları əvvəlki kimi kənardadır;
* əvvəl də çatılan hədəflər (səviyyəsi aşağı, sahib deyil) mövcud rejimdə (FULL) açılır;
  əvvəl çatılmayanlar (səviyyəsi ≥ aktorunku və ya org sahibi) YALNIZ-OXU (READONLY) açılır —
  rektorun adından heç bir əməliyyat edilə bilməz (ViewAsMiddleware READONLY-də hər yazmanı
  bloklayır və audit edir).
"""

from ..models import ProfileRole

#: Rolun səviyyəsi 2026-12-24-də 120-yə qalxdı (rektor/Şura sədri hesablarını düzəltmək üçün), amma onların ADINDAN
#: baxış yenə yalnız-oxudur — hədd əvvəlki kimi qalır.
READONLY_FROM_LEVEL = 95


def actor_sees_all_levels(user, memberships) -> bool:
    """Aktor aktiv ``ikt_rehber`` üzvlüyünə sahibdirmi (rol açarı normallaşdırılır).

    Superadmin üçün ``False`` — o, onsuz da hər hədəfi FULL görür (davranışı dəyişmir).
    ``memberships`` — ``view_as._active_memberships`` nəticəsi (yalnız aktiv üzvlük + aktiv rol).
    """
    from core.permissions import is_superadmin_user

    if user is None or is_superadmin_user(user):
        return False
    return any(
        ProfileRole.normalize_membership_role_name(getattr(m.role, "name", "") or "") == ProfileRole.IKT_REHBER
        for m in memberships or []
    )


def is_elevated_target(target, *, actor_level, organization) -> bool:
    """Hədəf adi iyerarxiyada çatılmazdımı (səviyyə ≥ aktorunku və ya org sahibi).

    ``target._max_org_level`` — ``build_target_queryset`` annotasiyası. Annotasiya yoxdursa
    fail-closed: hədəf yüksək sayılır (READONLY).
    """
    level = getattr(target, "_max_org_level", None)
    if level is None or level >= min(actor_level, READONLY_FROM_LEVEL):
        return True
    owner_id = getattr(organization, "owner_id", None)
    return bool(owner_id) and str(owner_id) == str(getattr(target, "pk", None))
