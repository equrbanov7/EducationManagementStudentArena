"""Universitet tipli təşkilatların default rol şablonları (``default_roles``-dan
modul ölçü budcəsinə — SOFT_CAP=600 — görə ayrılıb; məzmun dəyişməyib)."""

from core.constants import RoleScopeType

from .default_roles_accounting import ACCOUNTING_ROLES, apply_accounting_grants
from .default_roles_foreign_office import FOREIGN_LEVEL_ROLES, FOREIGN_STUDENTS_ROLES
from .default_roles_monitoring import MONITORING_ROLES
from .default_roles_oversight import OVERSIGHT_ROLES
from .default_roles_quality import QUALITY_CONTROL_ROLES, apply_quality_control_grants
from .default_roles_rim import PERM_FAQ_VIDEO_MANAGE, RIM_STAFF_ROLES
from .default_roles_role_audit import apply_role_audit_grants
from .default_roles_shared import PEOPLE_DIRECTORY_READ, RIM_ACCOUNT_PERMISSIONS
from .default_roles_stage2 import apply_stage2_grants
from .default_roles_stage4 import apply_stage4_grants
from .default_roles_student_services import STUDENT_SERVICES_ROLES, apply_student_services_grants
from .default_roles_teaching_office import TEACHING_OFFICE_ROLES, apply_teaching_office_grants
from .default_roles_vice_dean import DEAN_OFFICE_ROLES, VICE_DEAN_ROLES
from .permissions_announcements import apply_announcement_grants
from .permissions_appeal_subject import apply_subject_appeal_grants
from .permissions_course_certificate import apply_course_certificate_grants
from .permissions_document_seal import apply_document_seal_grants
from .permissions_exhibition import apply_exhibition_grants
from .permissions_hr import apply_hr_grants
from .permissions_hr_contracts import apply_hr_contract_grants
from .permissions_lab_workload import apply_lab_workload_grants
from .permissions_transcript import apply_transcript_grants
from .permissions_unit_view import apply_unit_view_grants
from .permissions_workload_load import apply_workload_load_grants

#: Akademik kurasiya açarları — `program_coordinator` VƏ `tutor` üçün ORTAQ.
#:
#: SAHİBİN QƏRARI (2026-09-09): «Cədvəl idarəetməsi hissəsi proqram
#: koordinatoru və tyutorda olacaq — onlar 2-si eyni rol özəlliklərinə malik
#: olmalıdır». Əvvəl tyutorda yalnız 5 baxış açarı vardı və `schedule.manage`
#: yox idi, ona görə bölmə ona açılmırdı. FƏRQ indi yalnız `level` (40 / 45) və
#: göstərilən addır; əhatə hər ikisində UNIT (`Membership.scope_unit` alt-ağacı).
#: Bir yerdə saxlanılır ki, dəyişiklik bir blokda edilib digərində unudulmasın
#: (parity testi: `test_unit_scoping.py`). MÖVCUD tenantlar üçün eyni dəsti
#: `0050_tutor_coordinator_parity` migrasiyası əkir. 2026-10-14: sonrakı modulların koordinatora əkdiyi açarlar
#: da tyutora keçir (YEKUN dəst eyni) — `default_roles_role_audit.apply_role_parity`, mövcud: `0064`.
_COORDINATOR_PERMISSIONS = (
    "member.view",
    "course.view",
    "exam.view",
    # Kataloq: öz alt-ağacındakı TƏLƏBƏLƏRİ görür (müəllimləri yox).
    "people.view_students",
    # Öz ixtisasının qrupları arasında tələbə köçürür, akademik statusu qeyd edir.
    "people.manage_academic",
    # SAHİBİN QƏRARI (2026-09-07): YENİ QRUP yaradır və ona tələbə əlavə edir —
    # imtahan kohortu (`group.manage`) + akademik qrup reyestri (`unit.view` +
    # Mərhələ 2 `unit.group_manage`, `student.assign_group`).
    "group.manage",
    "unit.view",
    # Öz ixtisasının jurnallarına alt qrupdan tələbə əlavə/geri (audited, scope-lu).
    "journal.roster",
    # Dərs cədvəlinin ƏSAS sahibi (sahibin qərarı, 2026-09) — slot yazır/silir.
    # Adi MÜƏLLİMDƏ bu açar QƏSDƏN YOXDUR: müəllim öz cədvəlini yalnız GÖRÜR.
    "schedule.view",
    "schedule.manage",
    "analytics.view_unit",
)

UNIVERSITY_ROLES = [
    {
        "name": "rector",
        "display_name": "Rector",
        "level": 100,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": ["*"],
        "description": "University rector with full administrative access",
    },
    {
        "name": "vice_rector",
        "display_name": "Vice Rector",
        "level": 90,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": [
            "org.edit",
            "unit.*",
            "member.*",
            "course.*",
            "grade.*",
            # Qrup açarları — DAVRANIŞ QORUNMASI: rol əvvəl org_admin-alias
            # (ADMIN_EQUIVALENT ad / level>=80, core/roles.py) ilə qrup yaradırdı.
            "group.view",
            "group.manage",
            "exam.*",
            # Sillabus: prorektor bütün axını görür və qərar verə bilir.
            "syllabus.*",
            # Dərs yükü: yekun təsdiq + ümumi dashboard (spec §6.5).
            "workload.*",
            *RIM_ACCOUNT_PERMISSIONS,
            # Kataloq: prorektor bütün təşkilatı görür və hesab dayandıra bilir
            # (org-scope rol → `get_permission_scope` org-wide qaytarır).
            *PEOPLE_DIRECTORY_READ,
            "people.manage_status",
            "people.manage_teacher_role",
            # Tələbə idarəetməsi (qrup köçürməsi + akademik status) — prorektor
            # org-scope-ludur, yəni bütün fakültələr üzrə səlahiyyətlidir.
            "people.manage_academic",
            # Prorektor digər müəllimlərin jurnallarını öz əhatəsində yalnız oxuyur.
            "journal.view",
            # Fənnin başqa müəllimə TƏHVİLİ (`journal.reassign`) — «müəllim işdən
            # çıxdı, jurnal artıq başqasının olsun». Əhatə struktur scope-una
            # tabedir; müəllimin özündə bu açar YOXDUR (öz jurnalını ata bilməz).
            "journal.reassign",
            "analytics.view_all",
            "audit.view",
            "audit.export",  # bax `ikt_rehber` şərhi (F-06, 2026-09-14)
            "org.settings",
        ],
        "description": "Vice rector with broad administrative permissions",
    },
    {
        # İmtahan Mərkəzi — TƏK rol (sahib qərarı, 2026-09-06). Əvvəl iki sətir vardı: `exam_center` və
        # `exam_center_head`. Praktikada eyni adamdır və səlahiyyətlər onsuz da eyni idi (`is_exam_center_head`
        # hər ikisini qəbul edirdi; yeganə fərq `people.view_contacts` idi). `exam_center` kataloqdan yığışdırıldı,
        # köhnə üzvlüklər miqrasiya 0046 ilə buraya köçürülür, ad isə `ROLE_NAME_NORMALIZATION` ilə rəhbərə
        # oxunur. Zala nəzarətçi təyini və final mərkəzinə giriş bu roldadır.
        "name": "exam_center_head",
        "display_name": "Exam Center Head",
        "level": 85,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": [
            "unit.view",
            "member.view",
            "course.view",
            "exam.*",
            # final_score.entry `exam.*`-a DAXİL DEYİL (ayrıca prefiks) — açıq verilir.
            "final_score.entry",
            "grade.view",
            "journal.view",  # sahib 2026-12-07: İM bütün jurnallara yalnız baxış (yazı açarı yoxdur; org 0096).
            "appeal.respond",
            "appeal.decide",
            "people.view_teachers",
            "people.view_students",
            "people.view_contacts",
            "analytics.view_all",
            "audit.view",
            "audit.export",
        ],
        "description": "Exam center head — assigns invigilators and manages the exam centre",
    },
    {
        # İKT Rəhbəri — texniki/akademik super-operator. Jurnal limitlərini
        # (2 saat pəncərəsi, bitmiş semestr) sənədli DÜZƏLİŞ (journal.correct →
        # PDF + audit) ilə keçir; kollokvium keçmiş-kilidini keçir; imtahan
        # mərkəzinin tam səlahiyyəti + üzv/struktur idarəsi. Bütün əməllər audit.
        "name": "ikt_rehber",
        # Slug QƏSDƏN `ikt_rehber` qalır (kodda 20+ hardcoded istinad var);
        # yalnız görünən ad RİM-ə dəyişib.
        "display_name": "Rəqəmsal İnkişaf Mərkəzi (RİM) rəhbəri",
        # SAHİBİN QƏRARI (2026-09-09): `ORG_WIDE_MIN_LEVEL` (90) keçildiyi üçün RİM ümumi scope resolverindən də
        # ORG-WIDE əhatə alır (əvvəl yalnız `unit.view` açarına görə həll olunurdu).
        # SAHİBİN QƏRARI (2026-12-24): 95 → 120 — rektordan (100) və QŞ sədrindən (110) də yuxarı: «hər şeyə baxa bilən
        # ən üst rol»; onların hesabını da görür və düzəldir. Superadmin və təşkilat sahibi ayrıca qayda ilə qorunur.
        "level": 120,
        "scope_type": RoleScopeType.ORGANIZATION,
        # SAHİBİN QƏRARI (2026-09-14, səhər): «RİM rəhbərinə hər şeyin icazəsini
        # ver» — başqa müəllimin jurnalına baxsın, dərs əlavə etsin, sillabusa
        # baxsın və s. Rektor kimi tam wildcard (`*`); köhnə tək-tək siyahı
        # `organizations/migrations/0053_rim_full_permissions.py`-də (geri alma
        # üçün) saxlanılır. `user.grant_privileged` də daxildir (əvvəl əsasnamə 5.5
        # ilə qəsdən kənarda idi — sahib «hər şey» dedi). Jurnalda birbaşa
        # redaktə `registrar/journal_access.is_direct_editor`-də eyni qərarla açıldı.
        "permissions": ["*", PERM_FAQ_VIDEO_MANAGE, "final_score.entry"],  # bal açarı `*`-da yoxdur (sahib 12-20)
        "description": "ICT manager — documented journal-correction override (bypasses edit-window & closed semesters), full exam-centre + structure access; every action audited",
    },
    {
        # İM İŞÇİSİ — monitor/PIN/hesabat, nəzarətçi təyin etmir; bal + apellyasiya (sahib 2026-11-18, org 0084).
        "name": "exam_center_staff",
        "display_name": "Exam Center Staff",
        "level": 60,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": [
            "unit.view",
            "member.view",
            "course.view",
            "exam.*",
            "final_score.entry",
            "grade.view",
            "journal.view",  # sahib 2026-12-07: İM bütün jurnallara yalnız baxış (yazı açarı yoxdur; org 0096).
            "analytics.view_all",
            "audit.view",
            "audit.export",
        ],
        "description": "Exam center staff — live monitoring, PIN lookup and reports (no invigilator assignment)",
    },
    {
        # HR — müəllim/əməkdaş idarəetməsi, vəzifə və fakültə/kafedra
        # təyinatları. İmtahan/kurs idarəetməsinə girişi yoxdur.
        "name": "hr",
        "display_name": "HR",
        "level": 65,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": [
            "unit.view",
            "member.view",
            "member.invite",
            "member.edit",
            "member.remove",
            "role.view",
            "role.assign",
            # RİM-in yalnız QEYRİ-DAĞIDICI hissəsi (tap + düzəlt).
            "user.search",
            "user.edit",
            # Tələbə idxalı (`user.import`) və tələbə kataloqu (`people.view_students`) 2026-10-13-də
            # Tələbə xidmətlərinə keçdi (rol auditi B6) — HR müəllim/heyət idxalını `user.import_staff`
            # ilə alır (bax `default_roles_role_audit.py`, sonda tətbiq olunur).
            # Kadr kataloqu: HR tam OXU + müəllim statusu təyinatı alır.
            # `people.manage_status` QƏSDƏN YOXDUR — HR-da `user.block` da yoxdur,
            # yəni hesab dayandırma səlahiyyəti bu rolda ümumiyyətlə mövcud deyil.
            *PEOPLE_DIRECTORY_READ,
            "people.manage_teacher_role",
            "analytics.view_unit",
            "audit.view",
            "audit.export",
        ],
        "description": "HR managing staff, positions and faculty/department assignments",
    },
    {
        "name": "dean",
        "display_name": "Dean",
        "level": 80,
        "scope_type": RoleScopeType.UNIT,
        "permissions": [
            "unit.view",
            "unit.edit",
            "member.view",
            "member.invite",
            "member.edit",
            "course.*",
            "grade.*",
            # org_admin-alias davranış qorunması ("dean" ADMIN_EQUIVALENT-də).
            "group.view",
            "group.manage",
            "exam.*",
            # Sillabus: SAHİBİN QƏRARI (2026-09-03) — təsdiq YALNIZ kafedra
            # müdirinindir. Dekan fakültə üzrə BAXIR və şərh yazır, amma qərar
            # açarları (`approve`/`revise`/`reject`) QƏSDƏN YOXDUR; `syllabus.edit`
            # də yoxdur (müəllimin mətnini heç kim onun yerinə yazmır).
            # Override yalnız org-wide rollardadır (rektor/prorektor/RİM) və
            # audit izinə düşür.
            "syllabus.view",
            "syllabus.review",
            # Sual dəsti təsdiqi — dekan YALNIZ FALLBACK təsdiqçidir: kafedra
            # müdiri təyin edilməyibsə göndəriş dekanlığa yönləndirilir
            # (`routed_to_dean`). Kafedra müdiri olan göndərişə dekan qərar
            # VERMİR (apps/exams/services/question_chair_units.py, fail-closed).
            "question.chair_review",
            # Kataloq: dekan YALNIZ öz fakültəsinin alt-ağacını görür və orada
            # hesab dayandıra bilir (UNIT scope → `get_permission_scope`;
            # `scope_unit` təyin edilməyibsə siyahı BOŞ qalır, fail-closed).
            *PEOPLE_DIRECTORY_READ,
            "people.manage_status",
            # Dekanlığın əsas tələbə əməli: öz fakültəsi daxilində qrup
            # köçürməsi və akademik status (məzuniyyət/xaric/məzun).
            "people.manage_academic",
            # Jurnal siyahısı: dekanlıq öz fakültəsinin jurnalına başqa (alt)
            # qrupdan tələbə əlavə edə/geri götürə bilər (audited, scope-lu).
            "journal.roster",
            # Dərs yükü: dekan öz fakültəsinin yükünü GÖRÜR və hesabat çıxarır;
            # bölgü açarı (`workload.distribute`) QƏSDƏN yoxdur — o, kafedranındır.
            "workload.view",
            "workload.report",
            # Fənnin başqa müəllimə TƏHVİLİ (`journal.reassign`) — «müəllim işdən
            # çıxdı, jurnal artıq başqasının olsun». Əhatə struktur scope-una
            # tabedir; müəllimin özündə bu açar YOXDUR (öz jurnalını ata bilməz).
            "journal.reassign",
            # Dərs cədvəli: dekanlıq öz fakültəsinin cədvəlini qura bilər
            # (əhatə `Membership.scope_unit` alt-ağacı ilə məhduddur).
            "schedule.view",
            "schedule.manage",
            "analytics.view_unit",
        ],
        "description": "Faculty dean managing a specific faculty",
    },
    {
        "name": "chair_head",
        "display_name": "Department Chair",
        "level": 70,
        "scope_type": RoleScopeType.UNIT,
        "permissions": [
            "unit.view",
            "member.view",
            "course.*",
            "grade.view",
            "grade.input",
            # org_admin-alias davranış qorunması (chair_head → department_head).
            "group.view",
            "group.manage",
            "exam.*",
            # Sillabus təsdiqinin ƏSAS sahibi — YALNIZ öz kafedrası
            # (Membership.scope_unit → apps.syllabus.services.scoping, fail-closed).
            # `syllabus.edit` QƏSDƏN yoxdur: müdir müəllimin mətnini özü yazmır,
            # düzəliş tələbi ilə geri qaytarır.
            # Sahib 2026-11-07: öz kafedrasının müəllimlərinin jurnallarına BAXIŞ (UNIT əhatəsi → kafedra
            # açılışları, `journal_scope.journal_view_q`). Miqrasiya 0081 mövcud tenantları yeniləyir.
            "journal.view",
            "syllabus.view",
            "syllabus.review",
            "syllabus.approve",
            "syllabus.revise",
            "syllabus.reject",
            # Sual dəsti təsdiqi (2026-09): müəllimin imtahan sualları mərkəzə
            # getməzdən ƏVVƏL kafedra müdirindən keçir (yalnız öz kafedrası).
            "question.chair_review",
            # Fənn təhvili: kafedra müdiri ÖZ KAFEDRASININ fənnini başqa müəllimə
            # verə bilər (UNIT scope → yalnız öz alt-ağacı; `scope_unit` təyin
            # edilməyibsə siyahı BOŞ qalır, fail-closed).
            "journal.reassign",
            # Dərs yükü: kafedra müdiri modulun ƏSAS aktorudur — tapşırığı
            # yaradır/redaktə edir və müəllimlərə bölür (yalnız öz kafedrası).
            # `workload.approve` QƏSDƏN yoxdur: dekanlıq təsdiqi ayrı fazadır.
            "workload.view",
            "workload.manage",
            "workload.distribute",
            "workload.report",
            # Kataloq: kafedra müdiri öz kafedrasının müəllim/tələbəsini GÖRÜR.
            # Əməl açarları QƏSDƏN yoxdur — lazım olsa icazə redaktorundan verilir.
            "people.view_teachers",
            "people.view_students",
            "people.view_contacts",
            # Dərs cədvəli: kafedra müdiri öz kafedrasının cədvəlini qura bilər
            # (dekanlığın müavini kimi — əhatə `scope_unit` alt-ağacıdır).
            "schedule.view",
            "schedule.manage",
            "analytics.view_unit",
        ],
        "description": "Department chair managing courses and faculty",
    },
    {
        "name": "teacher",
        "display_name": "Teacher",
        "level": 50,
        "scope_type": RoleScopeType.COURSE,
        "permissions": [
            "course.view",
            "course.create",
            "course.edit",
            "grade.view",
            "grade.input",
            "exam.view",
            "exam.create",
            "exam.edit",
            "exam.host",
            "exam.delete",
            # Sillabus: müəllim YAZIR və GÖNDƏRİR; təsdiq/rədd açarları YOXDUR.
            "syllabus.view",
            "syllabus.edit",
            "syllabus.submit",
            # Dərs yükü: müəllim YALNIZ ÖZ bölgü sətirlərini görür («Dərs yüküm»);
            # sorğu qatı `teacher=request.user` ilə daraldılıb (fail-closed).
            "workload.view",
            "assignment.delete",
            "project.delete",
            "lab.delete",
            "analytics.view_own",
        ],
        "description": "Teacher with course management and grading permissions",
    },
    {
        "name": "assistant",
        "display_name": "Teaching Assistant",
        "level": 40,
        "scope_type": RoleScopeType.COURSE,
        "permissions": [
            "course.view",
            "grade.view",
            "exam.view",
            "analytics.view_own",
        ],
        "description": "Teaching assistant with limited permissions",
    },
    {
        # Laborant — laboratoriya işlərinə dəstək. Öz kursunun/labının
        # tapşırıqlarını görür və qiymətləndirməyə kömək edir; imtahan
        # yaratmır, üzv idarə etmir. RBAC-də ASSISTANT_TEACHER-ə map olunur
        # (bax core/roles.py MEMBERSHIP_ROLE_ALIASES / map_org_role_to_profile_role).
        #
        # 2026-09-08 (sahib): laborant ÖZ KAFEDRASININ müəllimlərinin dərs izinə
        # («Keçilmiş dərslər») baxa bilsin — `journal.lessons_unit` (oxu-only).
        # Bunun üçün rol UNIT-əhatəlidir: üzvlüyün `scope_unit`-i (kafedra)
        # alt-ağacı görünüş sahəsidir; unit-siz üzvlük struktur əhatəsi VERMİR.
        # Miqrasiya 0048 mövcud tenantların rolunu eyni şəkildə yeniləyir.
        "name": "lab_assistant",
        "display_name": "Lab Assistant",
        "level": 40,
        "scope_type": RoleScopeType.UNIT,
        "permissions": [
            "course.view",
            "grade.view",
            "grade.input",
            "exam.view",
            "analytics.view_own",
            "journal.lessons_unit",
            "journal.view",
        ],
        "description": "Laboratory assistant supporting lab work and grading within their course",
    },
    {
        # Tyutor — tələbə qruplarına akademik dəstək/kurasiya rolu.
        #
        # 2026-09-09-dan açar dəsti koordinatorunkunun EYNİSİDİR
        # (`_COORDINATOR_PERMISSIONS`); fərq yalnız `level` və addadır.
        "name": "tutor",
        "display_name": "Tutor",
        "level": 40,
        "scope_type": RoleScopeType.UNIT,
        "permissions": list(_COORDINATOR_PERMISSIONS),
        "description": "Tutor providing academic guidance to student groups within their unit",
    },
    {
        # Proqram koordinatoru — ixtisas/proqram üzrə akademik kurasiya.
        # İşi əsasən tyutorla eynidir (öz alt-ağacındakı tələbə/kurs/imtahan
        # cədvəli və qrup statistikasını görür); imtahan yaratmır, qiymət
        # vermir, üzv idarə etmir. RBAC-də tyutorla eyni səviyyədə davranır.
        "name": "program_coordinator",
        "display_name": "Program Coordinator",
        "level": 45,
        "scope_type": RoleScopeType.UNIT,
        "permissions": list(_COORDINATOR_PERMISSIONS),
        "description": "Program coordinator curating a specialty/program (tutor-equivalent scope)",
    },
    {
        # Baş tələbə — adi tələbə + öz qrupuna aid məhdud üzv siyahısı
        # və qrup səviyyəli statistika.
        "name": "lead_student",
        "display_name": "Lead Student",
        "level": 30,
        "scope_type": RoleScopeType.UNIT,
        "permissions": [
            "course.view",
            "exam.view",
            "appeal.create",
            "member.view",
            "analytics.view_own",
        ],
        "description": "Lead student with limited group-level visibility",
    },
    {
        "name": "student",
        "display_name": "Student",
        "level": 10,
        "scope_type": RoleScopeType.UNIT,
        "permissions": [
            "course.view",
            "exam.view",
            "appeal.create",
            "analytics.view_own",
        ],
        "description": "Student with view and self-service permissions",
    },
    {
        # ARXİV ROLU — məzun/xaric (legacy ``students.azadedildi=1``) hesablar.
        # İcazə dəsti QƏSDƏN BOŞDUR: rol heç bir hüquq VERMİR, yalnız
        # ``registrar_guard_active_member`` trigger-inin tələb etdiyi AKTİV
        # üzvlüyü təmin edir ki, tarixi jurnal/qiymət sətirləri köçə bilsin.
        # Giriş isə ``UserProfile.access_state='archived'`` ilə bağlanır
        # (bax apps/accounts/services/identity_archive.py).
        "name": "alumni",
        "display_name": "Məzun / arxiv",
        "level": 5,
        "scope_type": RoleScopeType.UNIT,
        "permissions": [],
        "description": "Archived alumni/released student — no access, historical records only",
    },
    {
        "name": "member",
        "display_name": "Member",
        "level": 20,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": [
            "course.view",
            "exam.view",
            "analytics.view_own",
        ],
        "description": "Default onboarding role before specialized assignment",
    },
]


# ────────────────────────────────────────────────────────────────────────────
# Müraciətlər (apps.applications) — default icazə paylanması.
#
# Niyə DÖVRƏ ilə, yuxarıdakı literal siyahılara əl ilə yazmaqla deyil? Üç açar
# 15+ rola paylanır və qayda MƏTNLƏ ifadə oluna bilir («məzun və onboarding
# rolundan başqa hamı müraciət göndərə bilər»). Dövrə həmin qaydanı KOD kimi
# saxlayır — yeni rol əlavə olunanda avtomatik doğru davranır, 15 yerə əl ilə
# açar yazmaq unudulmur.
# ────────────────────────────────────────────────────────────────────────────

#: Müraciət GÖNDƏRƏ bilməyən rollar: `alumni` (arxiv — heç bir hüququ yoxdur),
#: `rector` (`*` ilə onsuz da əhatə olunur — açarı təkrar yazmaq kataloqu şişirdir).
#: `member` 2026-10-13-də ÇIXDI (rol auditi B7): o, «onboarding» yox, vəzifəsi xəritələnməmiş
#: ofis işçisidir (mühasib, kitabxanaçı… — `staff_roster.py`) və arayış/ərizə göndərməlidir.
_APPLICATION_CREATE_EXEMPT = {"alumni", "rector"}

#: GƏLƏN müraciətə qərar verən rollar (şöbə emalçıları). Açar səthi açır;
#: konkret müraciətə əməl həm də şöbənin `handler_role_names`-inə düşməkdən
#: asılıdır (apps/applications/services/access.py).
_APPLICATION_HANDLER_ROLES = {
    "dean",
    "vice_dean",
    "chair_head",
    "program_coordinator",
    "hr",
    "vice_rector",
    "exam_center",
    "exam_center_head",
    "exam_center_staff",
    "ikt_rehber",
    # «Tələbə Xidmətləri Mərkəzi» şöbəsinin (`telebe`) emalçısı — transkript /
    # arayış / tələbə hərəkəti sorğuları məhz ona düşür.
    "student_services",
    # Sahib 2026-11-17: kafedra müraciətlərini laborant da görür və cavablandırır (organizations/0083).
    "lab_assistant",
}

#: Kataloq konfiqurasiyası + bütün müraciətlərə oxu (rektor `*` ilə əhatəlidir).
_APPLICATION_MANAGER_ROLES = {"ikt_rehber", "vice_rector"}


def _grant_application_permissions(roles):
    for role in roles:
        name = role.get("name")
        permissions = role.setdefault("permissions", [])
        if "*" in permissions:
            continue
        wanted = []
        if name not in _APPLICATION_CREATE_EXEMPT:
            wanted.append("application.create")
        if name in _APPLICATION_HANDLER_ROLES:
            wanted.append("application.handle")
        if name in _APPLICATION_MANAGER_ROLES:
            wanted.append("application.manage")
        for permission in wanted:
            if permission not in permissions:
                permissions.append(permission)
    return roles


_grant_application_permissions(UNIVERSITY_ROLES)


# Tədris şöbəsi (Mərhələ 1) — iki yeni rol + `structure.*`/`catalog.*` açarları.
# Ayrı modulda (fayl ölçüsü); siyahı burada BİRLƏŞİR — seed/migration/test tək mənbə.
UNIVERSITY_ROLES.extend(TEACHING_OFFICE_ROLES)
apply_teaching_office_grants(UNIVERSITY_ROLES)
_grant_application_permissions(UNIVERSITY_ROLES)

# Tələbə Xidmətləri Mərkəzi (Mərhələ 3) — bir yeni rol + `student.*` açarları.
UNIVERSITY_ROLES.extend(STUDENT_SERVICES_ROLES)
# Əlavələr (izah öz modulunda): 09-06 rim/vice_dean/oversight; 09-25 quality; 11-19 monitoring; 11-25 əcnəbi; 11-27 dekanlıq.
UNIVERSITY_ROLES.extend(RIM_STAFF_ROLES + VICE_DEAN_ROLES + OVERSIGHT_ROLES + QUALITY_CONTROL_ROLES + DEAN_OFFICE_ROLES)
UNIVERSITY_ROLES.extend(MONITORING_ROLES + FOREIGN_STUDENTS_ROLES + FOREIGN_LEVEL_ROLES)
apply_student_services_grants(UNIVERSITY_ROLES)
_grant_application_permissions(UNIVERSITY_ROLES)

# Mərhələ 2 (ekran 05/06/07): yeni rol YOX — mövcud rollara `plan.*`,
# `semester.*`, `unit.group_manage`. Xəritə ayrı moduldadır ki, Mərhələ 1
# migrasiyasının geri dönüşü Mərhələ 2 açarlarını silməsin.
apply_stage2_grants(UNIVERSITY_ROLES)

# Mərhələ 4: mövcud rollara `workload.*` zəncirinin qalan halqaları (ayrı xəritə).
apply_stage4_grants(UNIVERSITY_ROLES)

# Anonim sorğu (2026-09-25): mövcud rollara `survey.results.view` (kafedra müdiri,
# tədris şöbəsi, prorektor). Mövcud tenantlar: miqrasiya 0054.
apply_quality_control_grants(UNIVERSITY_ROLES)

# «Elanlar» (2026-10-06): `announcement.manage` — dekanlıq, kafedra, tədris şöbəsi, TXM. Mövcud: announcements/0003.
apply_announcement_grants(UNIVERSITY_ROLES)

apply_hr_grants(UNIVERSITY_ROLES)  # 2026-10-11 «Kadr analitikası»: `hr`. Mövcud: organizations/0058.

# «Mühasibatlıq» + 25% təkrar imtahan (sahib 2026-10-18): yeni `accountant` rolu + `accounting.view` /
# `retake.manage` verilişləri. Mövcud tenantlar: organizations/0067.
UNIVERSITY_ROLES.extend(ACCOUNTING_ROLES)
apply_accounting_grants(UNIVERSITY_ROLES)
_grant_application_permissions(UNIVERSITY_ROLES)

# «Sənəd yoxlaması» (2026-10-18): `document_seal.manage`. Mövcud: verification/0002.
apply_document_seal_grants(UNIVERSITY_ROLES)
# «Dərs yükü faylı» (2026-10-23): `workload.load_import`. Mövcud: workload miqrasiyası.
apply_workload_load_grants(UNIVERSITY_ROLES)
apply_hr_contract_grants(UNIVERSITY_ROLES)  # 2026-10-19 `hr.contracts_*`: hr, ikt_rehber; qəyyum oxu. Mövcud: org/0069.
# «Transkript və arayış vermək» (2026-10-19): `transcript.issue`. Mövcud: verification/0004.
apply_transcript_grants(UNIVERSITY_ROLES)
# Tyutor + laborant (2026-10-27): kafedranın sillabus / dərs materialına OXU. Mövcud: organizations/0074.
apply_unit_view_grants(UNIVERSITY_ROLES)
apply_lab_workload_grants(UNIVERSITY_ROLES)  # 2026-10-29 laborant «Yük bölgüsü». Mövcud: organizations/0077.
apply_subject_appeal_grants(UNIVERSITY_ROLES)
apply_course_certificate_grants(UNIVERSITY_ROLES)  # 2026-12-03 sertifikatlı kurs (RİM). Mövcud: courses/0007.
apply_exhibition_grants(UNIVERSITY_ROLES)  # 2026-12-25 virtual sərgi zalı. Mövcud: labs/0009.

# Rol auditi (2026-10-13, sahib «tövsiyə olunan variantlarla»): açar verilişi/alınması + ölü açarlar.
# Mövcud tenantlar: organizations/0061. SONUNCU olmalıdır — əvvəlki addımların əlavələrini də süzür.
apply_role_audit_grants(UNIVERSITY_ROLES)
