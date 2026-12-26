"""Rol auditi 2026-10-13 — «hər rol öz norması qədər» (sahib: «tövsiyə olunan variantlarla et»).

Hesabat: ``docs/audits/2026-10-13-claude/ROL_AUDITI.md`` (B bəndləri). Rol YARATMIR — mövcud rollara
açar verir / alır. Mövcud tenantlar: miqrasiya ``organizations/0061`` (eyni xəritə, sətir-sətir köçürülüb).

Yeni açarlar (kataloq: ``permissions_role_audit.py``):

* ``exam_center.decide`` — imtahan mərkəzinin QƏRAR əməlləri (ikinci şans, kollokvium pəncərəsi, sual
  göndərişinin qəbulu/rəddi). Prefiks QƏSDƏN ``exam.`` deyil: ``exam.*`` imtahan mərkəzi işçisində, dekanda,
  kafedra müdirində də var — qərar onlara avtomatik keçməməlidir (B1: işçi «görür və köməklik edir»).
* ``student.records_view`` — «Akademik qeydlər» (GPA/transkript) bölməsi + data əhatəsi (B2). Əvvəl rol ADI
  ilə qapılı idi və mərkəzi rollara açarsız org-wide verilirdi. ``grade.view`` seçilmədi: o, kurs/vahid
  əhatəli laborant və müəllimdə də var — GPA reyestri onlara açılardı.
* ``user.import_staff`` — «Müəllim idxalı» (toplu heyət hesabı) (B3). Əvvəl tələbə qəbulu ilə eyni
  ``user.import`` açarında idi və Tələbə xidmətləri müəllim hesabı yarada bilirdi.
* ``notification.publish`` — «Bildiriş göndər» (B14). Əvvəl rol BAYRAQLARI ilə açılırdı (org_admin aliası, müəllim,
  imtahan mərkəzi, HR); bu gün bölməni görən HƏR rol açarı alır (görünüş dəyişmir, indi redaktordan idarə olunur).
  Qeyri-universitet şablonları ``default_roles.py``-dadır; mövcud tenantlar — miqrasiya ``organizations/0062``.
"""

from .default_roles_dean_office import apply_dean_office_grants
from .default_roles_tutor_movement import apply_tutor_movement_grants
from .permissions_chair_desk import apply_chair_desk_grants
from .permissions_esd import apply_esd_grants
from .permissions_faculty_workload import apply_faculty_workload_grants
from .permissions_tutor_circle import apply_tutor_circle_grants

#: Rol adı → VERİLƏN açarlar. Açar, onun ``<prefiks>.*`` wildcard-ı və ya ``*`` artıq varsa atlanır.
ROLE_AUDIT_GRANTS: dict[str, tuple[str, ...]] = {
    # B1 — qərar yalnız rəhbərdə; işçi və RİM əməkdaşı görür.
    "exam_center_head": ("exam_center.decide", "student.records_view", "notification.publish"),
    "exam_center": ("exam_center.decide", "student.records_view", "notification.publish"),
    # B20 — kataloq kontaktsız (`people.view_contacts` verilmir); B2 — akademik qeydlər əvvəlki kimi.
    "exam_center_staff": (
        "people.view_students",
        "people.view_teachers",
        "student.records_view",
        "notification.publish",
    ),
    # B3 — müəllim idxalı HR-dadır.
    "hr": ("user.import_staff", "notification.publish"),
    # B4 — «assistent» QKU-da elmi-pedaqoji vəzifədir: fənnin müəllimi ola bilsin (`grade.input`
    # olmadan yük sinxronu onu `instructor_blocked` sayırdı), sillabus yazsın, imtahan yaratsın.
    "assistant": (
        "grade.input",
        "syllabus.view",
        "syllabus.edit",
        "syllabus.submit",
        "exam.create",
        "exam.edit",
        "exam.host",
        "notification.publish",
    ),
    # B14 — bölməni bu gün müəllim bayrağı ilə görən digər tədris rolları.
    "teacher": ("notification.publish",),
    "lab_assistant": ("notification.publish",),
    # B5 — Tədris şöbəsi: jurnal/qeyd/cədvəl OXUSU; rəhbər tələbə reyestrini də görür (xaric axını).
    "teaching_office_head": (
        "student.records_view",
        "journal.view",
        "journal.lessons_unit",
        "schedule.view",
        "student.registry_view",
    ),
    "teaching_office_staff": ("student.records_view", "journal.view", "journal.lessons_unit", "schedule.view"),
    # B11 — prorektor cədvəli YALNIZ-OXU görür; B2 — akademik qeydlər əvvəlki kimi.
    "vice_rector": ("schedule.view", "student.records_view", "notification.publish"),
    # B2 — bu gün «Akademik qeydlər»i görən rollar açarı alır (görünüş dəyişmir, indi redaktordan idarə olunur).
    "dean": ("student.records_view", "notification.publish"),
    "vice_dean": ("student.records_view", "notification.publish"),
    "chair_head": ("student.records_view", "notification.publish"),
    # 2026-10-13 axşam (sahib: «başqa tövsiyə olunan nə varsa et»): RİM əməkdaşı şablonu «bütün akademik
    # səthlərin OXUSU (… dərs yükü)» vəd edir, amma `workload.view` yalnız şəxsi «Dərs yüküm»ü açırdı;
    # qəyyum «ümumi mənzərə»ni görməlidir. Hamısı YALNIZ-OXU: icmal / plan / semestr hazırlığı (miqrasiya 0063).
    "rim_staff": ("student.records_view", "notification.publish", "workload.report", "plan.view", "semester.view"),
    "trustee": ("workload.report",),
}

#: Rol adı → ALINAN açarlar (B6: HR-ın tələbə tərəfi Tələbə xidmətlərinə keçib).
ROLE_AUDIT_REVOKES: dict[str, tuple[str, ...]] = {
    "hr": ("user.import", "people.view_students"),
}

#: Eyni AÇAR DƏSTİNİ daşımalı rol qrupları (2026-10-14, sahib: «tyutor və proqram koordinatoru eyni roldur
#: demək olar, hər 2-si eyni şeyləri edə bilsin»). Qrupun hər üzvü digərlərinin açarlarının BİRLƏŞMƏSİNİ alır —
#: əvvəl yalnız baza dəsti (`_COORDINATOR_PERMISSIONS`) ortaq idi, sonrakı modullar (stage2/stage4/TXM/tədris
#: şöbəsi/müraciət) açarları yalnız koordinatora əkirdi: `plan.view`, `semester.view`, `unit.group_manage`,
#: `student.assign_group`, `student.registry_view`, `catalog.view`, `workload.view`, `workload.review`,
#: `application.handle`. Hamısı UNIT əhatəlidir (`Membership.scope_unit` alt-ağacı) — koordinatorda artıq belə
#: işləyirdi. `level` / ad / göstərilən ad DƏYİŞMİR. Mövcud tenantlar: miqrasiya ``organizations/0064``.
ROLE_PARITY_GROUPS: tuple[tuple[str, ...], ...] = (("tutor", "program_coordinator"),)

#: PARİTETDƏN SONRA alınan açarlar — qrupun birləşməsi onları geri gətirməsin deyə ayrıca addım.
#: 2026-10-14 axşam (sahib, tyutor kimi baxış): «Semestr açılışını yığışdır buradan — ancaq dekan və kafedra
#: müdiri görə bilsin». Akademik UNIT rollarından `semester.view` yalnız dekan + kafedra müdirində qalır; açılışı
#: aparan org-wide operatorlar (Tədris şöbəsi, prorektor, RİM, RİM əməkdaşı) toxunulmur. Qrupun iki üzvündən
#: EYNİ açar alındığı üçün dəstlər yenə bərabərdir. Mövcud tenantlar: miqrasiya ``organizations/0065``.
ROLE_POST_PARITY_REVOKES: dict[str, tuple[str, ...]] = {
    "tutor": ("semester.view",),
    "program_coordinator": ("semester.view",),
}

#: Heç nəyi qapılamayan açarlar (B13) — kataloqdan və bütün rollardan çıxarılır.
#: 2026-10-13 axşam: `org.view` də (sahib «lazım deyilsə çıxar»; miqrasiya 0063).
DEAD_PERMISSION_KEYS: tuple[str, ...] = ("grade.publish", "assignment.edit", "org.view")


def _covered(permissions, key) -> bool:
    prefix_wildcard = f"{key.split('.', 1)[0]}.*"
    return key in permissions or prefix_wildcard in permissions or "*" in permissions


def apply_role_audit_grants(roles):
    """Xəritələri rol şablonları siyahısına idempotent tətbiq edir (yerində)."""
    for role in roles:
        name = role.get("name")
        permissions = role.setdefault("permissions", [])
        permissions[:] = [key for key in permissions if key not in DEAD_PERMISSION_KEYS]
        for key in ROLE_AUDIT_REVOKES.get(name, ()):
            while key in permissions:
                permissions.remove(key)
        for key in ROLE_AUDIT_GRANTS.get(name, ()):
            if not _covered(permissions, key):
                permissions.append(key)
    # Tyutorun «qrup dövrəsi» (sahib 2026-11-19) — `default_roles_university.py` 600 sətir sərhədindədir.
    apply_tutor_circle_grants(roles)
    # Dekanlıq tələbə hərəkəti (sahib 2026-11-27) — dekan / müavin; mövcud tenantlar: organizations/0091.
    apply_dean_office_grants(roles)
    # Tyutor / koordinator tələbə hərəkəti (sahib 2026-11-29) — mövcud tenantlar: organizations/0093.
    apply_tutor_movement_grants(roles)
    # Tyutor / koordinator + dekanlıq «Yük bölgüsü» (sahib 2026-12-08) — mövcud tenantlar: organizations/0097.
    apply_faculty_workload_grants(roles)
    # Laborant: cədvəl + fənn təhvili; dekanlıq: fənn təhvili (sahib 2026-12-20) — mövcud tenantlar: organizations/0103.
    apply_chair_desk_grants(roles)
    # «Elektron sənəd dövriyyəsi» (2026-12-26) — mövcud tenantlar: esd/0003.
    apply_esd_grants(roles)
    apply_role_parity(roles)
    return apply_post_parity_revokes(roles)


def apply_post_parity_revokes(roles):
    """``ROLE_POST_PARITY_REVOKES`` — paritetdən sonra açarları götürür (yerində, idempotent).

    Yalnız DƏQİQ açar silinir: ``<prefiks>.*`` / ``*`` daşıyan rol (tenantın öz qərarı) toxunulmur.
    """
    for role in roles:
        for key in ROLE_POST_PARITY_REVOKES.get(role.get("name"), ()):
            permissions = role.get("permissions") or []
            while key in permissions:
                permissions.remove(key)
    return roles


def apply_role_parity(roles):
    """``ROLE_PARITY_GROUPS`` — qrupdakı rollara açarlarının birləşməsini yazır (yerində, idempotent).

    Sıra qorunur: hər rolun öz açarları əvvəl, digərindən gələnlər ardınca. ``*`` daşıyan rol toxunulmur;
    açar wildcard-la (``<prefiks>.*``) artıq əhatəlidirsə təkrar yazılmır.
    """
    by_name = {role.get("name"): role for role in roles}
    for group in ROLE_PARITY_GROUPS:
        members = [by_name[name] for name in group if name in by_name]
        union: list[str] = []
        for role in members:
            for key in role.get("permissions") or []:
                if key not in union:
                    union.append(key)
        for role in members:
            permissions = role.setdefault("permissions", [])
            if "*" in permissions:
                continue
            for key in union:
                if not _covered(permissions, key):
                    permissions.append(key)
    return roles


__all__ = [
    "DEAD_PERMISSION_KEYS",
    "ROLE_AUDIT_GRANTS",
    "ROLE_AUDIT_REVOKES",
    "ROLE_PARITY_GROUPS",
    "ROLE_POST_PARITY_REVOKES",
    "apply_post_parity_revokes",
    "apply_role_audit_grants",
    "apply_role_parity",
]
