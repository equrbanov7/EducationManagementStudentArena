"""Aktor konteksti və FAIL-CLOSED əhatə (scope) yoxlaması.

Kafedra müdiri YALNIZ öz kafedrasının sillabuslarını görməli və təsdiqləməlidir.
Əhatə ``Membership.scope_unit`` üzərindən hesablanır — mövcud
:mod:`apps.organizations.scoping` servisi ilə, YENİ scope məntiqi icad edilmir.

⚠️ FAIL-CLOSED qayda (əvvəlki bloker): scope-u OLMAYAN istifadəçiyə bütün
təşkilat AÇILMIR. Ona görə burada həmişə ``permission=...`` ilə çağırılır —
``get_permission_scope`` bu rejimdə struktur əhatəsi tapılmayanda ``False``
qaytarır, «scope yoxdursa hər şey görünsün» geriyə-uyğunluq davranışı yalnız
permission-suz köhnə çağırışlara aiddir.
"""

from __future__ import annotations

from dataclasses import dataclass

from apps.organizations.public import get_permission_scope, user_scope_covers_unit

from ..constants import PERM_APPROVE, PERM_VIEW


@dataclass(frozen=True)
class SyllabusActor:
    """Sillabus əməliyyatını icra edən şəxsin həll olunmuş konteksti."""

    user: object
    organization: object
    permissions: tuple
    is_superadmin: bool = False

    @property
    def user_id(self):
        return getattr(self.user, "pk", None)

    def has(self, permission: str) -> bool:
        from core.permissions import has_permission

        return self.is_superadmin or has_permission(list(self.permissions), permission)

    def covers_unit(self, unit_id, permission: str) -> bool:
        """Aktorun struktur əhatəsi verilmiş kafedranı tuturmu (fail-closed)."""
        if self.is_superadmin:
            return True
        return bool(user_scope_covers_unit(self.user, self.organization, unit_id, permission=permission))

    def covers_chair_unit(self, unit_id, permission: str) -> bool:
        """QƏRAR əhatəsi: bağ KAFEDRA SƏVİYYƏSİNDƏ olmalıdır (sahibin qərarı).

        ``covers_unit`` alt-ağac yoxlamasıdır — dekanın fakültə scope-u
        altındakı bütün kafedraları örtür.  Təsdiq/düzəliş/rədd üçün bu AZ
        DEYİL, ÇOXDUR: qərar kafedra müdirinindir.  Org-wide əhatə (rektor,
        prorektor, RİM, superadmin) override kimi saxlanılır — hər əməl
        onsuz da audit jurnalına düşür.
        """
        if self.is_superadmin:
            return True
        scope = self.scope_for(permission)
        if scope.is_org_wide:
            return True
        if not scope.is_unit_scoped or unit_id is None:
            return False
        from .units import chair_level_scope_covers

        return chair_level_scope_covers(scope.unit_ids, unit_id)

    def scope_for(self, permission: str):
        """Verilmiş icazə üçün ``UnitScope`` (siyahı sorğularını daraltmaq üçün)."""
        if self.is_superadmin:
            from apps.organizations.public import ORG_WIDE_SCOPE

            return ORG_WIDE_SCOPE
        return get_permission_scope(self.user, self.organization, permission)


def resolve_actor(user, organization, *, request=None) -> SyllabusActor:
    """Aktiv üzvlüklərdən aktorun icazə dəstini toplayır.

    ``request`` verilibsə middleware-in hesabladığı ``org_permissions`` işlədilir
    (əlavə sorğu yoxdur); əks halda aktiv üzvlüklərdən yenidən yığılır.
    """
    from core.permissions import is_superadmin_user

    permissions: list = []
    if request is not None and getattr(request, "org_permissions", None):
        permissions = list(request.org_permissions)
    elif user is not None and getattr(user, "is_authenticated", False):
        from apps.organizations.public import get_active_memberships

        for membership in get_active_memberships(user, organization):
            role = membership.role
            if role and role.is_active:
                permissions.extend(role.permissions or [])

    return SyllabusActor(
        user=user,
        organization=organization,
        permissions=tuple(dict.fromkeys(permissions)),
        is_superadmin=is_superadmin_user(user),
    )


def is_author(actor: SyllabusActor, syllabus) -> bool:
    """Aktor bu sillabusun müəllifidir(mi) — müəllif və ya açılışın müəllimi.

    ⚠️ Qərar qaydasında (``forbid_author``) bu kafedranın öz qərarvericisi istisnadır — sahib 2026-12-19, bax
    ``workflow._author_flag``.
    """
    user_id = actor.user_id
    if user_id is None:
        return False
    if syllabus.author_id == user_id:
        return True
    offering = getattr(syllabus, "offering", None)
    return bool(offering and offering.instructor_id == user_id)


#: Sahib 2026-11-15 («müəllim redaktə edə bilmir»): jurnalın HƏQİQİ cari müəllimi (açılışın müəllimi, bölünmüş
#: jurnalın pay sahibi, dərs yükü bölgüsü olan müəllim) dosyenin bağlı olduğu açılışın sillabusunu redaktə edir.
#: ``apps.syllabus`` registrar-ı İDXAL ETMİR — açılış tərəfi resolver-i ``AppConfig.ready``-də qeyd edir
#: (``registrar.syllabus_journal_teacher``); resolver yoxdursa yalnız ``offering.instructor`` sayılır.
_JOURNAL_TEACHER_RESOLVERS: list = []
_JOURNAL_TEACHER_MEMO = "_syllabus_journal_teacher_memo"


def register_journal_teacher_resolver(resolver) -> None:
    """``resolver(user, offering) -> bool`` — təkrar qeyd edilmir."""
    if resolver not in _JOURNAL_TEACHER_RESOLVERS:
        _JOURNAL_TEACHER_RESOLVERS.append(resolver)


def is_journal_teacher(actor: SyllabusActor, offering) -> bool:
    """Aktor bu açılışın (jurnalın) cari müəllimidirmi — nəticə açılış obyektində istifadəçi üzrə memo-lanır."""
    user_id = actor.user_id
    if offering is None or user_id is None:
        return False
    if offering.instructor_id == user_id:
        return True
    memo = getattr(offering, _JOURNAL_TEACHER_MEMO, None)
    if memo is None:
        memo = {}
        setattr(offering, _JOURNAL_TEACHER_MEMO, memo)
    if user_id not in memo:
        memo[user_id] = any(resolver(actor.user, offering) for resolver in _JOURNAL_TEACHER_RESOLVERS)
    return memo[user_id]


def is_editor(actor: SyllabusActor, syllabus) -> bool:
    """Məzmun redaktoru: müəllif VƏ YA dosyenin BAĞLI olduğu açılışın cari müəllimi (pay / yük bölgüsü daxil).

    ⚠️ Qərar qaydası (``forbid_author``) buna BAXMIR — orada yalnız :func:`is_author` işləyir. Başqa qrupdan
    paylaşılan / semestr dosyesi bu jurnalın müəllimi üçün redaktə olunmur (bütün qruplar üçün ortaqdır) — orada
    redaktor «öz sillabusunu yarat» təklif edir.
    """
    if is_author(actor, syllabus):
        return True
    return bool(syllabus.offering_id and is_journal_teacher(actor, syllabus.offering))


def has_escalated_decision_scope(actor: SyllabusActor, permission: str = PERM_APPROVE) -> bool:
    """Köhnə «növbəti pillə» (dekan) qərar əhatəsi — sahib 2026-12-19 (QA H/B9) ilə LƏĞV EDİLİB.

    Əvvəl (audit 2026-09-28 SYL-1) kafedra müdirinin öz sillabusu dekana eskalasiya olunurdu.  İndi müdir
    öz sillabusunu ÖZÜ təsdiqləyir, fakültə səviyyəli aktor heç bir sillabus üzrə qərar vermir — funksiya
    köhnə çağıranlar (FAQ əlçatanlığı) üçün saxlanılır və həmişə ``False`` qaytarır.
    """
    return False


#: Akademik QRUP vahidinin tipi (``core.constants.OrgUnitType.GROUP``).
GROUP_UNIT_TYPE = "group"


def group_scope_units(actor: SyllabusActor, scope, permission: str = PERM_VIEW) -> tuple:
    """``permission`` əhatəsinin QRUP tipli kökləri (sorğusuz — memoizasiya olunmuş üzvlük sətirləri).

    Sahib 2026-12-22: əhatəsi qrup olan aktorun (əcnəbi tələbələr şöbəsi — üzvlük hər əcnəbi qrupuna) «Sillabuslar»
    siyahısı boş idi — dosye ``chair_unit`` ilə süzülür, qrup alt-ağacında kafedra yoxdur. Qayda ROL ADINA deyil,
    əhatə kökünün TİPİNƏ baxır; kafedra / fakültə / org-wide əhatəli aktorda boşdur (onların filtri dəyişmir).
    """
    if actor.is_superadmin or actor.user is None or not scope.is_unit_scoped:
        return ()
    from apps.organizations.public import permission_scope_units

    root_ids = frozenset(scope.unit_ids)
    return tuple(
        unit
        for unit in permission_scope_units(actor.user, actor.organization, permission)
        if unit.unit_type == GROUP_UNIT_TYPE and unit.pk in root_ids
    )


def can_view(actor: SyllabusActor, syllabus) -> bool:
    """Baxış hüququ: müəllif / jurnalın cari müəllimi HƏMİŞƏ, digərləri icazə + kafedra əhatəsi ilə.

    Qrup əhatəli aktor (sahib 2026-12-22) əlavə olaraq öz qruplarına tədris olunan fənlərin dosyelərini görür —
    siyahı ilə EYNİ qayda (``queries.group_taught_q``); yalnız kafedra yoxlaması keçməyəndə, qrup kökü varsa.
    """
    if is_editor(actor, syllabus):
        return True
    if not actor.has(PERM_VIEW):
        return False
    if actor.covers_unit(syllabus.chair_unit_id, PERM_VIEW):
        return True
    units = group_scope_units(actor, actor.scope_for(PERM_VIEW))
    if not units:
        return False
    from .queries import group_taught_q

    model = type(syllabus)
    single = model.objects.filter(pk=syllabus.pk, organization_id=syllabus.organization_id)
    return single.filter(group_taught_q(actor.organization, units)).exists()


def has_decision_scope(actor: SyllabusActor, permission: str = PERM_APPROVE) -> bool:
    """Aktorun ÜMUMİYYƏTLƏ qərar əhatəsi varmı — UI düymələri üçün.

    Sətir-sətir ``covers_chair_unit`` per-sillabus cavab verir; növbə ekranı isə
    düymələri BİR DƏFƏ göstərib-gizlətməlidir.  Burada yalnız «bu aktorun
    kafedra səviyyəli (və ya org-wide) əhatəsi varmı» sualına baxılır.
    """
    if actor.is_superadmin:
        return True
    if not actor.has(permission):
        return False
    scope = actor.scope_for(permission)
    if scope.is_org_wide:
        return True
    if not scope.is_unit_scoped:
        return False
    from .units import has_chair_level_unit

    return has_chair_level_unit(actor.organization, scope.unit_ids)


__all__ = [
    "SyllabusActor",
    "can_view",
    "group_scope_units",
    "has_decision_scope",
    "has_escalated_decision_scope",
    "is_author",
    "is_editor",
    "is_journal_teacher",
    "register_journal_teacher_resolver",
    "resolve_actor",
]
