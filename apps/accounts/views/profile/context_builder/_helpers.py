"""build_profile_response — kiçik köməkçilər."""

from django.utils.translation import gettext as _

from core.constants import OrgUnitType
from core.staff_position import is_placeholder_role_name
from core.tenancy import restore_request_organization_from_profile

from ....models import ProfileRole
from ..._helpers import PROFILE_ROLE_LABELS
from ..constants import PROFILE_SECTIONS_ALLOWING_MULTI_ORG_PROFILE_FALLBACK, PROFILE_SECTIONS_REQUIRING_ORG_CONTEXT


def _build_effective_user_roles(user, profile):
    """Profil başlığında göstəriləcək rol nişanları.

    ⚠️ Doldurucu ``member`` rolu BURAYA DÜŞMÜR — vəzifəsiz istifadəçinin adının
    yanında «Üzv» yazılmır, sahə boş qalır (bax `core.staff_position`).
    """

    role_names = []

    if getattr(user, "is_superuser", False):
        role_names.append(ProfileRole.SUPERADMIN)

    if hasattr(user, "get_all_roles"):
        for role_name in user.get_all_roles():
            normalized_role_name = ProfileRole.normalize_membership_role_name(role_name)
            if normalized_role_name in PROFILE_ROLE_LABELS and normalized_role_name not in role_names:
                role_names.append(normalized_role_name)

    fallback_role_name = ProfileRole.normalize_membership_role_name(getattr(profile, "role", ""))
    if fallback_role_name in PROFILE_ROLE_LABELS and fallback_role_name not in role_names:
        role_names.append(fallback_role_name)

    role_names = [role_name for role_name in role_names if not is_placeholder_role_name(role_name)]
    if ProfileRole.IKT_REHBER in role_names:
        # Sahib 2026-12-24: RİM rəhbərinin yanında başqa rol adı yazılmır (alias və köməkçi rollar) — YALNIZ görünüş,
        # üzvlüklər və səlahiyyətlər dəyişmir.
        shown = [name for name in role_names if name in (ProfileRole.SUPERADMIN, ProfileRole.IKT_REHBER)]
        return [{"name": name, "label": PROFILE_ROLE_LABELS.get(name, name)} for name in shown]
    rows = [
        (ProfileRole.LEVELS.get(role_name, 0), role_name, PROFILE_ROLE_LABELS.get(role_name, role_name))
        for role_name in role_names
    ]
    rows += _unit_role_rows(user, set(role_names))
    rows.sort(key=lambda row: (row[0], row[1]), reverse=True)
    return [{"name": name, "label": label} for _level, name, label in rows]


def _unit_role_rows(user, known):
    """Sabit siyahıda olmayan REAL üzvlük rolları öz adı ilə («Kafedra müdiri», «Dekan» …).

    Sahib 2026-11-07: kafedra müdiri əvvəl səviyyə aliası ilə «Təşkilat Admini» görünürdü; indi rolun özü yazılır.
    Üzvlüklər ``get_all_roles``-un artıq yüklədiyi (memo) siyahıdandır — əlavə sorğu yoxdur.
    """
    from ....roles import _resolve_active_organization_context
    from ....services.role_catalog import role_label

    _organization, memberships = _resolve_active_organization_context(user)
    rows, seen = [], set(known)
    for membership in memberships:
        role = membership.role
        normalized = ProfileRole.normalize_membership_role_name(role.name)
        if role.name in seen or normalized in PROFILE_ROLE_LABELS or is_placeholder_role_name(role.name):
            continue
        seen.add(role.name)
        rows.append((int(role.level or 0), role.name, role_label(role)))
    return rows


def _build_primary_position_label(profile, user_roles):
    """Profil kartındakı «Vəzifə» sətri.

    Zəncir: ``UserProfile.staff_position`` → ən yüksək real rol → "".
    Doldurucu rol (``member``) `user_roles`-a onsuz da düşmür, ona görə burada
    əlavə süzgəc lazım deyil.  Heç nə yoxdursa BOŞ sətir qayıdır — səthdə
    «Üzv»/«İstifadəçi» kimi doldurucu YAZILMIR.
    """

    # Sahib 2026-12-24: RİM rəhbərinin adının altında köhnə «Müəllim» yazısı yox, öz rolu durur.
    head = next((row for row in user_roles or () if row["name"] == ProfileRole.IKT_REHBER), None)
    if head is not None:
        return str(head["label"])
    staff_position = (getattr(profile, "staff_position", "") or "").strip()
    if staff_position:
        return staff_position
    return str(user_roles[0]["label"]) if user_roles else ""


def _restore_profile_org_context(request, profile, active_section):
    """
    Re-hydrate the active organization for org-bound profile sections when the
    session lost its tenant selection but the profile still points at a valid org.
    """
    if active_section not in PROFILE_SECTIONS_REQUIRING_ORG_CONTEXT:
        return
    restore_request_organization_from_profile(
        request,
        profile=profile,
        allow_multi_org_restore=active_section in PROFILE_SECTIONS_ALLOWING_MULTI_ORG_PROFILE_FALLBACK,
    )


def _get_publish_notification_targets(user, capabilities, organization=None):
    """Return list of target options for notification publishing based on role.

    2026-09-08: hər hədəfdə `category` / `icon` var (şablon kateqoriya başlıqları
    ilə qruplaşdırır); `organization` verilibsə struktur bölmələri (fakültə /
    kafedra / qrup) və şöbə-heyət hədəfləri (imtahan mərkəzi, tədris şöbəsi…)
    əlavə olunur — bax `services.notification_scopes`.
    """
    from apps.accounts.services.notification_scopes import (
        CATEGORY_LABELS,
        can_target_whole_organization,
        organization_targets,
    )
    from apps.exams.models import StudentGroup

    targets = []
    is_superadmin = capabilities["is_superadmin"]
    is_org_admin = capabilities["is_org_admin"]
    is_teacher = capabilities["is_teacher"]

    if is_superadmin:
        # "All users" is exclusive — if selected, ignore specific org selections
        targets.append(
            {
                "value": "all",
                "label": _("target_all_users"),
                "is_exclusive": True,
                "category": "org",
                "category_label": CATEGORY_LABELS["org"],
                "icon": "fa-globe",
            }
        )
        from apps.organizations.models import Organization

        # QEYD: tərcümə çağırışları f-string İÇİNDƏ OLMAMALIDIR — xgettext
        # (makemessages) onları görmür və tərcümələri obsolete edir.
        org_prefix_label = _("target_org_prefix")
        for org in Organization.objects.filter(is_active=True, status="active").order_by("name"):
            targets.append(
                {
                    "value": f"org_{org.pk}",
                    "label": f"{org_prefix_label}: {org.name}",
                    "is_exclusive": False,
                    "category": "org",
                    "category_label": CATEGORY_LABELS["org"],
                    "icon": "fa-building",
                }
            )
        targets.extend(organization_targets(user, capabilities, organization))
        return _order_publish_targets(targets)

    # Non-superadmin targets are cumulative: a user can be both an organization
    # admin (e.g. an owner) and a teacher, in which case they should be able to
    # target the whole organization as well as their own student groups.
    # Audit 2026-09-28 T-01: org admini yalnız AKTİV təşkilatı hədəfləyə bilər
    # (əvvəl istənilən üzvlüyü olan bütün org-lar siyahıda idi — server də
    # yalnız aktiv org-u qəbul edir, bax ``resolve_notification_recipients``).
    if is_org_admin and organization is not None and can_target_whole_organization(user, capabilities, organization):
        org_prefix_label = _("target_org_prefix")
        all_members_label = _("target_org_all_members")
        targets.append(
            {
                "value": f"org_{organization.pk}",
                "label": f"{org_prefix_label}: {organization.name} ({all_members_label})",
                "is_exclusive": False,
                "category": "org",
                "category_label": CATEGORY_LABELS["org"],
                "icon": "fa-building",
            }
        )

    if is_teacher:
        teacher_groups = StudentGroup.objects.filter(teacher=user).order_by("name")
        group_prefix_label = _("target_group_prefix")
        for group in teacher_groups:
            targets.append(
                {
                    "value": f"group_{group.pk}",
                    "label": f"{group_prefix_label}: {group.name}",
                    "is_exclusive": False,
                    "category": "exam_group",
                    "category_label": CATEGORY_LABELS["exam_group"],
                    "icon": "fa-users-rectangle",
                }
            )
    targets.extend(organization_targets(user, capabilities, organization))
    return _order_publish_targets(targets, exclusive_org=True)


def _order_publish_targets(targets, *, exclusive_org=False):
    """Kateqoriya sırası (Auditoriya yuxarıda) + ilkin seçim (sahib, 2026-12-18).

    * Siyahı ``CATEGORY_LABELS`` sırası ilə düzülür (sabit sort — kateqoriya daxili
      sıra qalır); şablon başlıqları ``ifchanged`` ilə qoyur.
    * İlkin seçim əvvəl «siyahının birincisi» idi; Auditoriya yuxarı çıxdığı üçün indi
      Auditoriya OLMAYAN ilk hədəfdir (adətən «Təşkilat … (bütün üzvlər)»).
    * ``exclusive_org`` — qeyri-superadmin üçün «bütün üzvlər» digər hədəflərin hamısını
      əhatə edir: onu seçmək başqalarını, başqasını seçmək onu təmizləyir (JS
      ``pn-target-cb--exclusive``). Əks halda «Bütün tələbələr» seçən istifadəçi ilkin
      seçili qalan «bütün üzvlər» ucbatından bildirişi hamıya göndərərdi.
    """
    from apps.accounts.services.notification_scopes import CATEGORY_LABELS

    order = {key: index for index, key in enumerate(CATEGORY_LABELS)}
    targets = sorted(targets, key=lambda t: order.get(t.get("category"), len(order)))
    for target in targets:
        if exclusive_org and target.get("category") == "org":
            target["is_exclusive"] = True
    default = next((t for t in targets if t.get("category") != "audience"), None)
    if default is not None:
        default["is_default"] = True
    return targets


#: Çipin `title` tooltip-ində göstərilən qrup adlarının tavanı — bir fənn 40+
#: qrupa oxuna bilər, tooltip-i sonsuz uzatmağın mənası yoxdur.
TEACHER_SUBJECT_TOOLTIP_GROUPS = 12


def build_teacher_subject_rows(user, organization):
    """«Tədris etdiyi fənlər» — FƏNN üzrə TƏKRARSIZ siyahı.

    PROBLEM (2026-08 sahib bildirişi: «eyni fənlər təkrarda düşüb»): siyahı
    ``CourseOffering`` sətirlərindən qurulurdu və dedup açarı
    ``(subject_id, group_id)`` idi. Bir fənn neçə qrupa/semestrə oxunursa, o
    qədər çip çıxırdı — istifadəçi üçün bu, eyni fənnin təkrar düşməsidir.

    ÖLÇÜ (rehearsal bazası; 8 515 instruktorlu offering, 543 müəllim×org):
      * köhnə açarla render olunan çip:  8 341
      * fənn (subject_id) üzrə təkrarsız: 4 082  → 4 259 ARTIQ çip (51%)
      * müəllimlərin 383/543-ü (70%) təsirlənirdi
      * ən pis hal: 152 çip → cəmi 5 fənn

    HƏLL: qruplaşdırma açarı ``subject_id``-dir. AD üzrə birləşdirmək qəsdən
    SEÇİLMƏYİB — ölçü göstərdi ki, eyni adı fərqli ``subject_id`` ilə daşıyan
    yalnız 2 müəllim×org var (4 082 → 4 080): qazanc yox dərəcədə azdır, risk
    isə real (fərqli kataloq fənlərini birləşdirmək).

    MƏLUMAT İTMİR: qrup/semestr sayı çipin özündə, qrup adları isə ``title``
    tooltip-ində qalır; tək qrup halında ad olduğu kimi göstərilir.

    Əlavə fayda: ``values_list`` ilə yalnız lazım olan sütunlar çəkilir —
    əvvəlki ``select_related`` ilə tam ORM obyektləri (ən pis halda 160 ədəd)
    yüklənirdi.
    """
    rows = {}
    offerings = user.taught_offerings.filter(organization=organization).values_list(
        "subject_id", "subject__name", "subject__code", "group_id", "group__name", "period_id"
    )
    for subject_id, subject_name, subject_code, group_id, group_name, period_id in offerings:
        row = rows.get(subject_id)
        if row is None:
            row = rows[subject_id] = {
                "name": (subject_name or subject_code or "").strip(),
                "code": (subject_code or "").strip(),
                "groups": {},
                "periods": set(),
            }
        if group_id is not None and group_id not in row["groups"]:
            row["groups"][group_id] = (group_name or "").strip()
        if period_id is not None:
            row["periods"].add(period_id)

    result = []
    for row in sorted(rows.values(), key=lambda r: (r["name"].casefold(), r["code"])):
        group_names = sorted(name for name in row["groups"].values() if name)
        tooltip = ", ".join(group_names[:TEACHER_SUBJECT_TOOLTIP_GROUPS])
        if len(group_names) > TEACHER_SUBJECT_TOOLTIP_GROUPS:
            tooltip = f"{tooltip}…"
        result.append(
            {
                "name": row["name"],
                "code": row["code"],
                "group_count": len(row["groups"]),
                "period_count": len(row["periods"]),
                # Tək qrupda köhnə görünüş qorunur: «Fənn · QRUP-101».
                "single_group_name": group_names[0] if len(group_names) == 1 else "",
                "groups_tooltip": tooltip,
            }
        )
    return result


#: Səviyyə (unit_type) → kart ikonu. Fakültə/kafedra ikonları teacher-tərəfli
#: kartlarla (yuxarıdakı ``academic_units`` loop, template) eyni saxlanılıb ki,
#: eyni "Akademik məlumatlar" grid-i daxilində rol fərqi ilə ikon uyğunsuzluğu
#: olmasın.
_STRUCTURE_LEVEL_ICON_DEFAULT = "fa-layer-group"
_STRUCTURE_LEVEL_ICONS = {
    OrgUnitType.RECTORATE: "fa-landmark",
    OrgUnitType.VICE_RECTORATE: "fa-landmark",
    OrgUnitType.FACULTY: "fa-building-columns",
    OrgUnitType.DEANERY: "fa-building-columns",
    OrgUnitType.INSTITUTE: "fa-building-columns",
    OrgUnitType.DIRECTORATE: "fa-building-columns",
    OrgUnitType.CHAIR: "fa-sitemap",
    OrgUnitType.DEPARTMENT: "fa-sitemap",
    OrgUnitType.SECTION: "fa-sitemap",
    OrgUnitType.DIVISION: "fa-sitemap",
    OrgUnitType.SPECIALTY: "fa-user-graduate",
    OrgUnitType.GROUP: "fa-people-group",
    OrgUnitType.PARALLEL: "fa-people-group",
    OrgUnitType.CLASS: "fa-people-group",
    OrgUnitType.GRADE_LEVEL: "fa-people-group",
    OrgUnitType.LAB: "fa-flask",
    OrgUnitType.CENTER: "fa-building",
    OrgUnitType.BRANCH: "fa-building",
    OrgUnitType.CLASSROOM: "fa-door-open",
    OrgUnitType.UNIT: "fa-layer-group",
}

#: ``OrgUnitType.ALL_CHOICES``-in lookup forması — ``get_unit_type_display()``
#: ilə EYNİ pgettext_lazy tərcümələrini yenidən istifadə edir (yeni mətn YOX).
_UNIT_TYPE_LABELS = dict(OrgUnitType.ALL_CHOICES)


def _structure_level(*, unit_type, label, value, code=""):
    return {
        "unit_type": unit_type,
        "icon": _STRUCTURE_LEVEL_ICONS.get(unit_type, _STRUCTURE_LEVEL_ICON_DEFAULT),
        "label": label,
        "value": value,
        "code": code,
    }


def build_student_structure_levels(record):
    """Tələbənin akademik struktur kartları — Fakültə/Kafedra/İxtisas/Qrup
    (və ya tenant-a görə mövcud olan digər səviyyələr), hər biri AYRICA kart
    kimi göstərilmək üçün sıralı siyahı.

    SAHİB ŞİKAYƏTİ (2026-08): əvvəllər bu, ``OrgUnit.get_full_path()`` ilə tək
    sətir "Fakültə > Kafedra > İxtisas > Qrup" breadcrumb-ı idi — çirkin
    görünürdü. İndi hər səviyyə öz kartındadır.

    İXTİSAS AYRICA ``record.program``-dan qurulur (ad + ``official_code_pair``
    — HƏR İKİ nəslin RƏSMİ dövlət şifri: cari NK 503 şifri VƏ köhnə 050/060
    şifri, hansı varsa; daxili ``Program.code`` köçürmənin ``MYEDU-*``
    açarıdır və istifadəçiyə HEÇ VAXT göstərilmir),
    ``record.group``-un əcdad zəncirindəki specialty node-a ETİBAR EDİLMİR:
    ``Program.specialty_unit`` hər tenant-da təyin olunmaya bilər və bəzi
    tenant-larda qrup birbaşa kafedra altında ola bilər (bax
    [[project_group_sector_variability]] — akademik struktur tenant-a görə
    dəyişir, sərt 4-səviyyəli fərziyyə YOXDUR). Zəncirdə specialty node
    rast gəlinsə, təkrarlanmasın deyə İXTİSAS kartı ilə əvəz olunur (adı və
    şifri proqramdan gəlir), YOX YERİNƏ isə Qrup-dan əvvəl əlavə olunur.

    Mövcud olmayan səviyyə üçün BOŞ KART göstərilmir (gizlədilir) — çünki bu
    səviyyə THIS tələbənin strukturunda sadəcə YOXDUR (unset deyil, mövcud
    deyil); "—" ilə göstərmək "səviyyə var amma dəyəri boşdur" mənasını verib
    yanlış təsəvvür yaradardı. Şifr yoxdursa (hər iki sütun hələ
    doldurulmayıbsa) yalnız şifr nişanı gizlədilir, kart özü qalır.
    """
    chain = []
    if record.group_id:
        chain = [*reversed(record.group.get_ancestors()), record.group]

    levels = []
    specialty_shown = False
    for node in chain:
        if node.unit_type == OrgUnitType.SPECIALTY:
            specialty_shown = True
            levels.append(
                _structure_level(
                    unit_type=OrgUnitType.SPECIALTY,
                    label=_UNIT_TYPE_LABELS.get(OrgUnitType.SPECIALTY),
                    value=record.program.name,
                    code=record.program.official_code_pair,
                )
            )
            continue
        levels.append(
            _structure_level(
                unit_type=node.unit_type,
                label=node.get_unit_type_display(),
                value=node.name,
            )
        )

    if record.program_id and not specialty_shown:
        # Zəncirdə specialty node yoxdur (tenant-a görə) — İxtisas kartı
        # Qrup-dan (siyahının sonuncu üzvü) əvvəl əlavə olunur; qrup da
        # yoxdursa (``chain`` boşdur) təkcə İxtisas kartı qalır.
        insert_at = max(len(levels) - 1, 0)
        levels.insert(
            insert_at,
            _structure_level(
                unit_type=OrgUnitType.SPECIALTY,
                label=_UNIT_TYPE_LABELS.get(OrgUnitType.SPECIALTY),
                value=record.program.name,
                code=record.program.official_code_pair,
            ),
        )

    return levels
