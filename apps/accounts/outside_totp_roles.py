"""Kənardan iki addımlı təsdiq — kimə tələb olunur (sahib 2026-12-22: «bal dəyişə bilən rollar»).

Əvvəl (2026-12-19) yalnız superadmin və RİM rəhbəri (``ikt_rehber``). Sahib 2026-12-22: «dekanlıq, imtahan mərkəzi,
kafedra müdiri kimi bal dəyişə bilən rollar» da kənardan Authenticator kodu ilə girsin; müəllim və tələbə üçün heç nə
dəyişmir; universitet daxilində heç nə dəyişmir.

Siyahı RBAC-dan çıxarılıb (``apps.organizations.default_roles*`` + ``registrar.journal_access``):

* ``final_score.entry`` (imtahan balını daxil etmək) — ``exam_center_head``, ``exam_center_staff``;
* ``exam_center.decide`` / ``appeal.decide`` (25 % şans, apellyasiya qərarı) — ``exam_center_head``, ``exam_center``;
* ``journal.direct_edit`` (başqa müəllimin jurnalında birbaşa redaktə) — ``rim_staff``;
* ``journal.correct`` / ``journal.excused.manage`` (sənədli düzəliş, q/b → üzrlü) — defolt şablonda yalnız RİM rəhbəri,
  bazada isə istənilən rola verilə bilər (aşağıdakı «digər rollar» qaydası tutur);
* sahibin adını çəkdiyi rollar: dekanlıq (``dean``, ``vice_dean``, ``dean_office_assistant``), ``chair_head``,
  tədris şöbəsi (``teaching_office_head``, ``teaching_office_staff``).

``grade.input`` QƏSDƏN sayılmır — o, müəllimin öz jurnalını yazma açarıdır (yazma qapısı ``journal_access`` təyin
olunmuş müəllimə baxır); dekanın ``grade.*`` şablonu da başqasının jurnalında yazmağa icazə vermir.

Rol siyahısı «Sistem tənzimləmələri»ndədir (``core.runtime_settings_login_guard``): hər rol ayrıca yandırılır; «bal
dəyişmə səlahiyyəti olan digər rollar» açarı siyahıda adı olmayan, amma yuxarıdakı DƏQİQ açarlardan birini daşıyan
rolları da tutur (wildcard ``*`` sayılmır — rektor / QŞ sədri e-poçt kodu qapısında qalır; müəllim və tələbə rolları
heç vaxt tutulmur). RİM rəhbəri həmişə tələb olunur (siyahıdan asılı deyil).

Sorğu: bir ``EXISTS`` (``Membership`` üzrə ``user_id`` indeksi) — giriş qapısı nəticəni sessiyada saxlayır
(``outside_totp.RECHECK_SECONDS``).
"""

from __future__ import annotations

from django.db.models import Q

#: Həmişə tələb olunan rol (2026-12-19) — tənzimləmədən asılı deyil.
FIXED_ROLE_NAMES = ("ikt_rehber",)

#: Balı dəyişməyə imkan verən DƏQİQ açarlar («digər rollar» qaydası üçün).
SCORE_PERMISSION_KEYS = (
    "final_score.entry",
    "exam_center.decide",
    "appeal.decide",
    "journal.correct",
    "journal.excused.manage",
    "journal.direct_edit",
)


def _excluded_role_names() -> frozenset:
    """Müəllim / tələbə rolları — heç vaxt tələb olunmur (sahib: «müəllimlər olduğu kimi qalsın»)."""
    from .network_zone import STUDENT_ROLE_NAMES, TEACHER_ROLE_NAMES

    return frozenset(STUDENT_ROLE_NAMES | TEACHER_ROLE_NAMES)


def required_role_names() -> tuple:
    """Adına görə tələb olunan rollar: RİM rəhbəri + «Sistem tənzimləmələri»ndə yandırılmış bal rolları."""
    from core import runtime_settings_login_guard as guard

    return FIXED_ROLE_NAMES + guard.enabled_score_roles()


def membership_condition() -> Q:
    """``Membership`` üzərində «iki addımlı təsdiq tələb edən rol» şərti."""
    from core import runtime_settings_login_guard as guard

    condition = Q(role__name__in=required_role_names())
    if guard.score_permission_roles_enabled():
        keys = Q()
        for key in SCORE_PERMISSION_KEYS:
            keys |= Q(role__permissions__contains=[key])
        # Siyahıda adı olan rollar öz açarına tabedir (söndürülmüş rol «digər» qaydası ilə geri qayıtmasın).
        governed = _excluded_role_names() | frozenset(guard.ROLE_NAMES)
        condition |= keys & ~Q(role__name__in=governed)
    return condition


def holds_required_role(user) -> bool:
    """Aktiv üzvlükdə tələb olunan rol (RLS-dən asılı olmadan — giriş qapısı tenant kontekstindən əvvəldir)."""
    if user is None or not getattr(user, "pk", None):
        return False
    from apps.organizations.models import Membership
    from core.rls import bypass_rls

    with bypass_rls():
        return (
            Membership.objects.filter(user_id=user.pk, is_active=True, role__is_active=True)
            .filter(membership_condition())
            .exists()
        )


__all__ = [
    "FIXED_ROLE_NAMES",
    "SCORE_PERMISSION_KEYS",
    "holds_required_role",
    "membership_condition",
    "required_role_names",
]
