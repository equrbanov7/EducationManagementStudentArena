"""Platforma-səviyyə rol sabitləri və PURE rol helper-ləri (shared kernel).

M2 (2026-07-02): `ProfileRole` və aşağıdakı yan-təsirsiz helper-lər
apps/accounts-dan köçürülüb — accounts↔{exams,organizations,notifications,blog}
dövri asılılıqlarının kökü idi. accounts.models və accounts.policies geriyə-uyğun
re-export saxlayır (AGENTS §1); YENİ kod bu modulu import etməlidir.

QAYDA: bu fayl heç bir app modulunu import edə bilməz (core→apps qadağandır) —
yalnız sabitlər və istifadəçi obyektinin attribute-ları üzərində pure məntiq.
"""

import re

from django.utils.translation import pgettext_lazy


class ProfileRole:
    """Role constants for UserProfile.role field."""

    SUPERADMIN = "superadmin"
    ORG_OWNER = "org_owner"
    ORG_ADMIN = "org_admin"
    MEMBER = "member"
    HR = "hr"
    # İmtahan mərkəzi rolları: rəhbər (zala nəzarətçi təyin edir + tam imtahan
    # idarəsi) və işçi (monitor / PIN / hesabat, amma nəzarətçi təyin ETMİR).
    # Köhnə tək "exam_center" rolu geriyə-uyğunluq üçün saxlanır (rəhbərə bərabər).
    EXAM_CENTER_HEAD = "exam_center_head"
    EXAM_CENTER_STAFF = "exam_center_staff"
    EXAM_CENTER = "exam_center"
    # İKT Rəhbəri — texniki/akademik super-operator: jurnal limitlərini (2 saat,
    # bitmiş semestr), kollokvium keçmiş-kilidini keçir, səhv qeydləri sənədli
    # düzəliş (correction + PDF) ilə düzəldir/silir. Bütün əməlləri audit olunur.
    IKT_REHBER = "ikt_rehber"
    # RİM əməkdaşı (2026-09-06) — mərkəzin RƏHBƏRİ deyil: yalnız oxu səthləri +
    # imtahan/QA əməlləri. Hesab və rol açarları QƏSDƏN yoxdur.
    RIM_STAFF = "rim_staff"
    TEACHER = "teacher"
    ASSISTANT_TEACHER = "assistant_teacher"
    LEAD_STUDENT = "lead_student"
    STUDENT = "student"

    # DİQQƏT: etiketlər `pgettext_lazy` ilə sarınıb — bu adlar profil başlığında,
    # üzv siyahılarında və rol seçicilərində göstərilir. Əvvəllər sabit
    # azərbaycanca sətir idi, yəni EN/RU/TR interfeysdə də «Müəllim»/«Tələbə»
    # çıxırdı (2026-07-31 auditi). `lazy` variantı vacibdir: modul import
    # vaxtında dil hələ seçilməyib.
    CHOICES = [
        (SUPERADMIN, pgettext_lazy("roles.display_name", "superadmin")),
        (ORG_OWNER, pgettext_lazy("roles.display_name", "org_owner")),
        (ORG_ADMIN, pgettext_lazy("roles.display_name", "org_admin")),
        (MEMBER, pgettext_lazy("roles.display_name", "member")),
        (HR, pgettext_lazy("roles.display_name", "hr")),
        (EXAM_CENTER_HEAD, pgettext_lazy("roles.display_name", "exam_center_head")),
        (EXAM_CENTER_STAFF, pgettext_lazy("roles.display_name", "exam_center_staff")),
        (EXAM_CENTER, pgettext_lazy("roles.display_name", "exam_center")),
        (IKT_REHBER, pgettext_lazy("roles.display_name", "ikt_rehber")),
        (RIM_STAFF, pgettext_lazy("roles.display_name", "rim_staff")),
        (TEACHER, pgettext_lazy("roles.display_name", "teacher")),
        (ASSISTANT_TEACHER, pgettext_lazy("roles.display_name", "assistant_teacher")),
        (LEAD_STUDENT, pgettext_lazy("roles.display_name", "lead_student")),
        (STUDENT, pgettext_lazy("roles.display_name", "student")),
    ]

    # Level mapping for hierarchy checks
    LEVELS = {
        SUPERADMIN: 100,
        ORG_OWNER: 90,
        ORG_ADMIN: 80,
        EXAM_CENTER_HEAD: 85,
        EXAM_CENTER: 85,
        IKT_REHBER: 99,
        RIM_STAFF: 60,
        MEMBER: 20,
        HR: 65,
        EXAM_CENTER_STAFF: 60,
        TEACHER: 60,
        ASSISTANT_TEACHER: 55,
        LEAD_STUDENT: 30,
        STUDENT: 10,
    }

    ROLE_NAME_NORMALIZATION = {
        "deputy_director": "vice_director",
        "chair_head": "department_head",
        "section_head": "department_head",
        # İmtahan Mərkəzi = İmtahan Mərkəzi RƏHBƏRİ (sahib qərarı, 2026-09-06):
        # praktikada eyni adamdır və səlahiyyətləri onsuz da eyni idi
        # (`is_exam_center_head` hər ikisini qəbul edirdi, fərq yalnız
        # `people.view_contacts` idi). Rol kataloqundan `exam_center` YIĞIŞDIRILDI;
        # köhnə üzvlük sətirləri miqrasiya ilə köçürülür, bu xəritə isə hələ
        # qalmış sətirlərin (və profil rolu sahəsinin) rəhbər kimi oxunmasını
        # təmin edir — geriyə-uyğunluq.
        EXAM_CENTER: EXAM_CENTER_HEAD,
    }

    MEMBERSHIP_ROLE_ALIASES = {
        MEMBER: {MEMBER},
        STUDENT: {STUDENT},
        LEAD_STUDENT: {LEAD_STUDENT, STUDENT},
        HR: {HR},
        TEACHER: {TEACHER},
        "instructor": {TEACHER, "instructor"},
        "professor": {TEACHER, "professor"},
        "associate_professor": {TEACHER, "associate_professor"},
        ASSISTANT_TEACHER: {ASSISTANT_TEACHER},
        "assistant": {ASSISTANT_TEACHER, "assistant"},
        "lab_assistant": {ASSISTANT_TEACHER, "lab_assistant"},
        # Köhnə tək "exam_center" = rəhbərə bərabər (geriyə-uyğunluq).
        # Rəhbər/işçi AYRI saxlanır ki, nəzarətçi təyini yalnız rəhbərə açıq olsun
        # (is_exam_center hər üçünü ayrıca yoxlayır — bax accounts/roles.py).
        "exam_center": {"exam_center"},
        EXAM_CENTER_HEAD: {EXAM_CENTER_HEAD},
        EXAM_CENTER_STAFF: {EXAM_CENTER_STAFF},
        # İKT Rəhbəri həm imtahan mərkəzi (final/kollokvium/statistika), həm də
        # org-admin (level 88 ≥ 80 → aşağıdakı alias qaydası ilə org_admin) gücünə malikdir.
        IKT_REHBER: {IKT_REHBER, EXAM_CENTER_HEAD},
        # Əməkdaş imtahan mərkəzinin İŞÇİ səthini alır (nəzarətçi təyini rəhbərdədir).
        RIM_STAFF: {RIM_STAFF, EXAM_CENTER_STAFF},
        # Proqram koordinatoru tyutor-ekvivalentdir (eyni akademik kurasiya işi). 2026-10-14 (sahib: «eyni
        # roldur demək olar») — alias İKİ TƏRƏFLİDİR: tyutor da koordinator bayrağını alır (açar dəsti də eynidir).
        "tutor": {"tutor", "program_coordinator"},
        "program_coordinator": {"program_coordinator", "tutor"},
    }

    # Yüksək level-ə baxmayaraq avtomatik org_admin aliası ALMAMALI rollar.
    # Bunların səlahiyyəti rol permission-ları ilə müəyyən olunur (məs. imtahan
    # mərkəzi yalnız imtahan sahəsini idarə edir, üzv/struktur idarəetməsi yox).
    # `teaching_office_head` (level 85 ≥ 80) MƏCBURİ olaraq buradadır: onun
    # səlahiyyəti struktur ağacı + akademik kataloqdur (ekran 01–04). Alias
    # verilsəydi rol bütün tenant idarəetmə səthini — üzv, rol, təşkilat
    # ayarları, superadmin panelləri — səssizcə alardı.
    #
    # `department_head` (= `chair_head` / `section_head`, sahib 2026-11-07): «Təşkilat Admini deyil, Kafedra
    # müdiridir» — kafedra müdiri öz kafedrasını rolunun açarları ilə idarə edir (sillabus/plan təsdiqi, dərs yükü,
    # `journal.view` …); üzv/rol/təşkilat paneli ona aid deyil.
    ADMIN_ALIAS_EXEMPT_ROLE_NAMES = {
        "department_head",
        "exam_center",
        "exam_center_head",
        "exam_center_staff",
        "hr",
        "teaching_office_head",
    }

    ADMIN_EQUIVALENT_ROLE_NAMES = {
        ORG_ADMIN,
        ORG_OWNER,
        "rector",
        "vice_rector",
        "dean",
        "vice_dean",
        "department_head",
        "director",
        "vice_director",
        "manager",
        "senior_instructor",
    }

    @classmethod
    def normalize_membership_role_name(cls, role_name):
        normalized = (role_name or "").strip().lower()
        return cls.ROLE_NAME_NORMALIZATION.get(normalized, normalized)

    @classmethod
    def aliases_for_membership_role(cls, role_name, *, level=0, is_org_owner=False):
        normalized = cls.normalize_membership_role_name(role_name)
        aliases = set()

        if normalized:
            aliases.add(normalized)
            aliases.update(cls.MEMBERSHIP_ROLE_ALIASES.get(normalized, set()))

        if is_org_owner:
            aliases.update({cls.ORG_OWNER, cls.ORG_ADMIN})

        if normalized not in cls.ADMIN_ALIAS_EXEMPT_ROLE_NAMES and (
            normalized in cls.ADMIN_EQUIVALENT_ROLE_NAMES or level >= cls.LEVELS.get(cls.ORG_ADMIN, 80)
        ):
            aliases.add(cls.ORG_ADMIN)

        return aliases


def is_superadmin_user(user):
    """Return whether the user has superadmin privileges."""
    return bool(
        user
        and getattr(user, "is_authenticated", False)
        and (user.is_superuser or getattr(user, "is_superadmin", False))
    )


def get_user_role_level(user):
    """Return the user's effective role level."""
    if not user or not getattr(user, "is_authenticated", False):
        return 0
    if is_superadmin_user(user):
        return 999
    if hasattr(user, "_highest_role_level"):
        return int(user._highest_role_level())

    return 0


def user_has_any_role(user, role_names):
    """Return whether the user has any role from the provided set."""
    if not user or not getattr(user, "is_authenticated", False):
        return False

    normalized = set(role_names or [])
    if not normalized:
        return False
    if hasattr(user, "has_role"):
        return any(user.has_role(role_name) for role_name in normalized)

    return False


def get_profile_role_label(role):
    """Return the display label for a profile role."""
    return dict(ProfileRole.CHOICES).get(role, role)


def map_signup_role_to_profile_role(initial_role):
    """Normalize signup roles to profile roles."""
    role_mapping = {
        ProfileRole.STUDENT: ProfileRole.STUDENT,
        ProfileRole.LEAD_STUDENT: ProfileRole.LEAD_STUDENT,
        ProfileRole.TEACHER: ProfileRole.TEACHER,
        ProfileRole.ASSISTANT_TEACHER: ProfileRole.ASSISTANT_TEACHER,
        ProfileRole.HR: ProfileRole.HR,
        ProfileRole.MEMBER: ProfileRole.MEMBER,
        ProfileRole.ORG_ADMIN: ProfileRole.ORG_ADMIN,
        ProfileRole.ORG_OWNER: ProfileRole.ORG_OWNER,
    }
    return role_mapping.get(initial_role, ProfileRole.MEMBER)


def map_org_role_to_profile_role(role):
    """Map an organization membership role to a profile role."""
    role_name = ProfileRole.normalize_membership_role_name(getattr(role, "name", ""))
    if role_name == ProfileRole.MEMBER:
        return ProfileRole.MEMBER
    if role_name == ProfileRole.LEAD_STUDENT:
        return ProfileRole.LEAD_STUDENT
    if role_name == ProfileRole.STUDENT:
        return ProfileRole.STUDENT
    if role_name == ProfileRole.HR:
        return ProfileRole.HR
    if role_name in {ProfileRole.ASSISTANT_TEACHER, "assistant", "lab_assistant"}:
        return ProfileRole.ASSISTANT_TEACHER
    if role_name in {ProfileRole.TEACHER, "instructor", "professor", "associate_professor"}:
        return ProfileRole.TEACHER
    if getattr(role, "level", 0) >= ProfileRole.LEVELS.get(ProfileRole.ORG_ADMIN, 80):
        return ProfileRole.ORG_ADMIN
    return ProfileRole.MEMBER


# ── Seed edilmiş organizations.Role adları üçün AZ etiket xəritəsi ─────────
#
# `apps/organizations/default_roles_university.py` (və `default_roles.py`)
# bir çox rolu İNGİLİSCƏ `display_name` ilə seed edir (məs. "Teacher",
# "Department Chair") — bu, kabinetdə İngiliscə rol adları kimi sızır
# (2026-09-03 auditi, PHASE21 U-2). `Role.display_name` sərbəst mətn
# sahəsidir və admin onu istənilən vaxt fərqli bir şeyə dəyişə bilər, ona
# görə bura KÖR şəkildə tətbiq olunmur: `resolve_seeded_role_label` yalnız
# `raw_display_name` HƏLƏ DƏ dəyişməmiş default seed dəyəridirsə (və ya
# boşdursa) əvəzləyir. Admin fərqli bir ad yazıbsa TOXUNULMUR.
ORG_ROLE_DISPLAY_LABELS = {
    "board_chair": pgettext_lazy("roles.org_display_name", "Qəyyumlar Şurasının sədri"),
    "rector": pgettext_lazy("roles.org_display_name", "Rektor"),
    "vice_rector": pgettext_lazy("roles.org_display_name", "Prorektor"),
    "dean": pgettext_lazy("roles.org_display_name", "Dekan"),
    "chair_head": pgettext_lazy("roles.org_display_name", "Kafedra müdiri"),
    "exam_center": pgettext_lazy("roles.org_display_name", "İmtahan mərkəzi"),
    "exam_center_head": pgettext_lazy("roles.org_display_name", "İmtahan mərkəzi rəhbəri"),
    "exam_center_staff": pgettext_lazy("roles.org_display_name", "İmtahan mərkəzi işçisi"),
    "hr": pgettext_lazy("roles.org_display_name", "İnsan resursları"),
    "teacher": pgettext_lazy("roles.org_display_name", "Müəllim"),
    "assistant": pgettext_lazy("roles.org_display_name", "Assistent"),
    "lab_assistant": pgettext_lazy("roles.org_display_name", "Laborant"),
    "tutor": pgettext_lazy("roles.org_display_name", "Tyutor"),
    "program_coordinator": pgettext_lazy("roles.org_display_name", "Proqram koordinatoru"),
    "lead_student": pgettext_lazy("roles.org_display_name", "Baş tələbə"),
    "student": pgettext_lazy("roles.org_display_name", "Tələbə"),
    "member": pgettext_lazy("roles.org_display_name", "Üzv"),
}

#: Seed zamanı yazılan İNGİLİSCƏ default `display_name` dəyərləri (hərfi).
#: `resolve_seeded_role_label` yalnız `raw_display_name` bunlardan biridirsə
#: (və ya boşdursa) yuxarıdakı xəritəni tətbiq edir — admin-in fərqli yazdığı
#: sərbəst etiketlər toxunulmadan qalır.
_SEEDED_ENGLISH_ROLE_DISPLAY_NAMES = frozenset(
    {
        "Rector",
        "Vice Rector",
        "Exam Center",
        "Exam Center Head",
        "Exam Center Staff",
        "HR",
        "Dean",
        "Department Chair",
        "Teacher",
        "Teaching Assistant",
        "Lab Assistant",
        "Tutor",
        "Program Coordinator",
        "Lead Student",
        "Student",
        "Member",
    }
)


def resolve_seeded_role_label(role_name, raw_display_name=""):
    """AZ etiket — seed zamanı İngiliscə qalmış ``Role.display_name`` üçün.

    ``raw_display_name`` HƏRFİ olaraq dəyişməmiş default seed dəyəridirsə
    xəritədəki AZ etiketlə əvəzlənir; boşdursa və ya admin fərqli bir mətnə
    dəyişibsə (``resolve_position_label``/``visible_role_label``-in "heç nə
    uydurulmur" prinsipinə uyğun) ``raw_display_name`` TOXUNULMADAN qaytarılır.
    """

    stripped = str(raw_display_name or "").strip()
    if stripped not in _SEEDED_ENGLISH_ROLE_DISPLAY_NAMES:
        return raw_display_name
    key = str(role_name or "").strip().lower()
    return ORG_ROLE_DISPLAY_LABELS.get(key, raw_display_name)


_RAW_ROLE_KEY_RE = re.compile(r"^[a-z0-9]+(?:_[a-z0-9]+)+$")


def looks_like_role_key(value) -> bool:
    """``exam_center_staff`` kimi xam snake_case rol açarıdırmı (istifadəçiyə göstərilməməlidir)."""

    return bool(_RAW_ROLE_KEY_RE.match(str(value or "").strip()))


def role_key_label(role_name, raw_display_name="", default=""):
    """Rol açarı (+ ``Role.display_name``) → istifadəçiyə göstərilən AZ etiket (2026-12-22).

    Zəncir: seed/admin etiketi (``resolve_seeded_role_label``) → ``ORG_ROLE_DISPLAY_LABELS`` →
    kabinet filmi rol kataloqu (``core.runtime_settings_cabinet_film.ROLE_LABELS``) → ``default``.
    Nəticə heç vaxt xam açar deyil: etiket açarın özüdürsə və ya snake_case-dirsə növbəti mənbəyə keçilir.
    """

    key = str(role_name or "").strip().lower()
    # Açardan avtomatik düzəlmiş ad («monitoring_head» → «Monitoring Head») admin etiketi deyil — keçilir.
    generated = key.replace("_", " ").casefold()
    for candidate in (resolve_seeded_role_label(key, raw_display_name), ORG_ROLE_DISPLAY_LABELS.get(key)):
        text = str(candidate or "").strip()
        if text and text.casefold() not in {key, generated} and not looks_like_role_key(text):
            return text
    from core.runtime_settings_cabinet_film import ROLE_LABELS as _FILM_ROLE_LABELS

    text = str(_FILM_ROLE_LABELS.get(key) or "").strip()
    return text or default


def role_value_label(value, raw_display_name="") -> str:
    """Saxlanmış rol dəyəri → AZ etiket: açar tərcümə olunur, tanınmayan açar ``""``, insan mətni toxunulmur."""

    text = str(value or "").strip()
    if not text:
        return ""
    label = str(role_key_label(text, raw_display_name) or "")
    if label:
        return label
    return "" if re.fullmatch(r"[a-z0-9_]+", text) else text
