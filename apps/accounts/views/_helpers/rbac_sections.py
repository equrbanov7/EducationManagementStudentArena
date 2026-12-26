"""İCAZƏ-ƏSASLI profil bölmə qapıları (rol adına baxmayan menyu görünürlüyü).

Niyə ayrı modul? ``rbac.py`` modul ölçü büdcəsinə (SOFT_CAP=600) yaxınlaşmışdı və
bu üç qapı eyni naxışı təkrarlayır: «aktorun effektiv icazələrini topla → açar
varsa bölməni ``allowed_sections``-a əlavə et». Bir yerə yığmaqla həm fayl kiçilir,
həm də yeni icazə-qapılı bölmə əlavə etmək bir sətrə düşür.

ORTAQ MÜQAVİLƏ (dəyişdirməzdən əvvəl oxu):

* Bunlar YALNIZ GÖRÜNÜRLÜKDÜR. Faktiki data qapısı hər modulun öz servis
  qatındadır (``services/rim/policy.py``, ``services/people/permissions.py``,
  ``apps/audit/views.py``) və orada FAIL-CLOSED yenidən yoxlanılır.
* Rol ADI ilə qapılmır — açar icazə redaktorundan istənilən rola verilib
  yığışdırıla bilir; kodda rol siyahısı saxlasaydıq hər yeni rol üçün deploy
  lazım olardı (sahibin «tənzimlənən olsun» tələbi).
"""

from __future__ import annotations

from django.conf import settings

#: «Təşkilat paneli»ni açan idarəetmə bölmələri — bunlardan biri varsa panel də var.
ORG_OVERVIEW_SOURCE_SECTIONS = frozenset(
    {"org-members", "org-roles", "org-faculties", "org-kafedras", "org-structure-tree", "audit-log"}
)


def _effective_permissions(user, organization) -> list:
    """Aktorun aktiv təşkilatdakı effektiv icazələri (per-request memoizasiyalı).

    ``rbac`` modulundan LOKAL import olunur: ``rbac`` bu modulu yuxarıda import
    edir, yəni modul səviyyəsində əks-import dövr yaradardı.
    """
    from .rbac import _collect_actor_permissions

    permissions, _grantable = _collect_actor_permissions(user, organization)
    return list(permissions)


def _is_rim_head(user, organization) -> bool:
    """Aktiv təşkilatda AKTİV `ikt_rehber` üzvlüyü varmı (rol adı normallaşdırılır)."""
    if user is None or organization is None or not getattr(user, "is_authenticated", False):
        return False
    from apps.organizations.models import Membership

    from ...models import ProfileRole
    from .rbac_memberships import _bound_active_org_memberships

    # Middleware-in bağladığı üzvlük siyahısı varsa əlavə SELECT getmir
    # (bax test_rbac_permission_cache — kabinet qabığı sorğu büdcəlidir).
    memberships = _bound_active_org_memberships(user, getattr(organization, "pk", None))
    if memberships is None:
        memberships = Membership.objects.filter(user=user, organization=organization, is_active=True).select_related(
            "role"
        )
    return any(
        ProfileRole.normalize_membership_role_name(getattr(m.role, "name", "") or "") == ProfileRole.IKT_REHBER
        for m in memberships
    )


def apply_permission_section_gates(
    user,
    organization,
    allowed_sections: set,
    *,
    is_superadmin: bool,
    is_owner: bool,
) -> dict:
    """İcazə-qapılı bölmələri ``allowed_sections``-a əlavə edir və bayraqları qaytarır.

    Qaytarılan bayraqlar ``_role_capabilities`` cavabına düşür (şablonlar və
    testlər onlara söykənir): ``can_view_audit``, ``can_use_rim_center``,
    ``can_view_people_teachers``, ``can_view_people_students``, ``can_view_syllabus``,
    ``can_edit_syllabus``, ``can_review_syllabus``, ``can_reassign_teaching``,
    ``can_manage_schedule``, ``can_import_students``, ``can_use_applications``,
    ``can_review_legacy_grades``, ``can_watch_legacy_grades``.
    ``can_review_legacy_grades``, ``can_watch_legacy_grades``, ``can_view_workload``,
    ``can_manage_workload``, ``can_distribute_workload``, ``can_view_structure_tree``,
    ``can_view_catalog``, ``can_manage_catalog``.
    """
    from apps.accounts.profile_hooks import documents_section_visible
    from apps.accounts.services.people.permissions import PERM_VIEW_STUDENTS, PERM_VIEW_TEACHERS
    from apps.accounts.services.rim.policy import RIM_PERMISSIONS

    # RİM rəhbəri (`ikt_rehber`) — SAHİBİN QƏRARI (2026-09-14 «hər şeyin icazəsi»,
    # 2026-09-21 «hər roldakı bütün özəllikləri görsün»): bölmə görünürlüyü üçün
    # sahib/superadmin kimi privileged sayılır. Rolun DB icazə siyahısı
    # tenantda əl ilə daralsa belə («Qruplar» bölməsi itmişdi) menyu itmir;
    # faktiki əməllər hər modulun öz servis qatında yenidən yoxlanılır.
    from apps.organizations.public import has_journal_watch_access
    from core.permissions import has_permission

    from .rbac_my_group import my_group_sections
    from .rbac_scope_sections import faculties_section_visible, scope_gated_sections, teaches_workload

    is_rim_head = _is_rim_head(user, organization)
    privileged = bool(is_superadmin or is_owner or is_rim_head)

    # Təşkilat konteksti yoxdursa icazə həll oluna bilmir — yalnız superadmin/sahib.
    permissions: list = []
    if organization is not None and not privileged:
        permissions = _effective_permissions(user, organization)

    # Audit jurnalı: `audit.view` (rektor/prorektor "*", imtahan mərkəzi, HR).
    can_view_audit = privileged or has_permission(permissions, "audit.view")

    # «RİM mərkəzi»: `user.*` açarlarından HƏR HANSI BİRİ bölməni açır; konkret
    # düymələr (parol/blok/silmə/redaktə) öz icazəsi ilə AYRICA qapılıdır. Yəni
    # yalnız `user.search` daşıyan operator bölməni görür, dağıdıcı düyməsi olmur.
    # Bölmə superadmin-only DEYİL: köhnə sistemdən idxal olunmuş 8000+ hesabın
    # parol bərpası cutover-da gündəlik əməliyyatdır.
    can_use_rim_center = privileged or any(has_permission(permissions, perm) for perm in RIM_PERMISSIONS)

    # «Müəllimlər» / «Tələbələr» kataloqu — iki AYRI açar: «yalnız tələbələri
    # görən» tyutor kimi rollar qurula bilsin.
    can_view_people_teachers = privileged or has_permission(permissions, PERM_VIEW_TEACHERS)
    can_view_people_students = privileged or has_permission(permissions, PERM_VIEW_STUDENTS)

    # «Sillabuslar» + «Sillabus redaktoru» — iki AYRI açar: `syllabus.view` yalnız
    # oxu (kafedra müdiri, dekan), `syllabus.edit` isə redaktə (müəllim). Redaktor
    # AYRICA tam səhifə DEYİL — profil shell-inin içində açılır (sol sidebar qalır),
    # ona görə eyni qapıdan keçir. Konkret sillabusun görünməsi/redaktəsi
    # `apps/syllabus/services/scoping.py`-da fail-closed yenidən yoxlanılır.
    can_edit_syllabus = privileged or has_permission(permissions, "syllabus.edit")
    can_view_syllabus = can_edit_syllabus or has_permission(permissions, "syllabus.view")

    # «Sillabus təsdiqi» AYRICA açardır: `syllabus.review`. Müəllim (`edit`) bu
    # bölməni GÖRMÜR — qərar səthi ilə redaktə səthi bir-birinə açılmır. Menyu
    # görünürlüyü icazə açarına baxır, KONKRET sillabusun görünməsi isə
    # `apps/syllabus/services/coverage.py`-da struktur əhatəsi ilə fail-closed
    # yenidən süzülür (əhatəsiz istifadəçi boş vəziyyət görür).
    can_review_syllabus = privileged or has_permission(permissions, "syllabus.review")

    # «Sual təsdiqi» — `question.chair_review`. Müəllimin İmtahan Mərkəzinə
    # göndərdiyi sual dəsti ƏVVƏLCƏ kafedra müdirindən keçir. Açar QƏSDƏN
    # `exam.*` ailəsindən KƏNARDADIR: `exam.*` daşıyan dekan/mərkəz/müəllim
    # bu səlahiyyəti avtomatik almamalıdır. Menyu görünürlüyü yalnız açara
    # baxır; KONKRET göndərişin qərarı `apps/exams/services/
    # question_chair_units.py`-da struktur əhatəsi ilə fail-closed yoxlanılır
    # (əhatəsiz aktor boş növbə görür).
    can_review_question_chair = privileged or has_permission(permissions, "question.chair_review")

    # «Fənn təhvili» — `journal.reassign`. Menyu görünürlüyü YALNIZ açara baxır;
    # KONKRET fənnin təhvil oluna bilməsi (öz fakültəsindədirmi, jurnal bağlıdırmı,
    # semestr keçmişdirmi) `apps/registrar/handover.py`-da fail-closed yenidən
    # yoxlanılır. Açarı olan, amma `scope_unit`-i təyin edilməmiş UNIT rolu
    # bölməni görür və BOŞ siyahı alır — səssiz 403 əvəzinə anlaşılan boşluq.
    can_reassign_teaching = privileged or has_permission(permissions, "journal.reassign")

    # «Cədvəl idarəetməsi» — `schedule.manage` (proqram koordinatoru, RİM, dekan,
    # kafedra müdiri). Qapı ROL ADINA baxmır: açar permission-editordan istənilən
    # rola verilə bilər. ADİ MÜƏLLİMDƏ açar QƏSDƏN YOXDUR — o, «Dərs cədvəli»
    # bölməsində öz həftəsini yalnız GÖRÜR. Konkret qrupun/açılışın idarə oluna
    # bilməsi `apps/registrar/schedule_manage.py`-da struktur əhatəsi ilə
    # fail-closed yenidən yoxlanılır (əhatəsiz aktor boş siyahı görür).
    can_manage_schedule = privileged or has_permission(permissions, "schedule.manage")
    # 2026-10-13 (rol auditi B11): `schedule.view` əvvəl heç nəyi açmırdı (prorektor, Tədris şöbəsi, RİM
    # əməkdaşı, qəyyum, inzibati bölmə). İndi eyni bölmə YALNIZ-OXU açılır — redaktə/yaratma/köçürmə
    # idarələri render olunmur, yazı endpoint-ləri isə `schedule.manage`-i serverdə yenidən tələb edir.
    can_view_schedule = can_manage_schedule or has_permission(permissions, "schedule.view")

    # «Tələbə idxalı» — `user.import`. QƏSDƏN RİM mərkəzinin (`user.search` və s.)
    # açarlarından AYRIDIR: mövcud hesabı idarə etmək hüququ heç bir rola
    # avtomatik olaraq «minlərlə yeni hesab yarat» səlahiyyəti verməməlidir
    # (əsasnamə 5.5). Menyu görünürlüyü yalnız açara baxır; faktiki əməl
    # `apps/accounts/services/intake/policy.py`-da fail-closed yenidən yoxlanılır.
    can_import_students = privileged or has_permission(permissions, "user.import")

    # «Müraciətlərim» — DÖRD açardan hər hansı biri bölməni açır: göndərən
    # (`application.create`), emalçı (`application.handle`) və ya nəzarətçi
    # (`application.manage` / yalnız-oxu `application.view_all` — «Bütün müraciətlər»).
    # Praktikada bu, AKTİV ÜZVLÜYÜ olan hər rol deməkdir
    # (`alumni` / `member` istisna) — panelin özü ailəyə/emalçı bayrağına görə
    # daxildən budaqlanır, ona görə bölmə açarı BİRDİR. Aktiv üzvlüyü olmayan
    # istifadəçidə `permissions` boşdur → bölmə görünmür (fail-closed).
    can_use_applications = privileged or any(
        has_permission(permissions, key)
        for key in ("application.create", "application.handle", "application.manage", "application.view_all")
    )

    # «Köçürülmüş nəticələrin dəqiqləşdirilməsi» — SAHİBİN QƏRARI (2026-09-26):
    # YALNIZ RİM rəhbəri (`ikt_rehber` üzvlüyü) və superadmin. Əvvəlki açar qapısı
    # (`final_score.entry` → qərar, `journal.correct` → oxu) İmtahan Mərkəzini,
    # `*` daşıyan rektor/sahibi də içəri buraxırdı — indi menyu onlarda görünmür.
    # Aktor qapısı eyni qaydanı `views/legacy_review/policy.py`-da təkrarlayır
    # (hər oxu/yazı endpoint-i), model qatı isə `final_score.entry`-ni üçüncü dəfə yoxlayır.
    can_review_legacy_grades = bool(is_superadmin or is_rim_head)
    can_watch_legacy_grades = can_review_legacy_grades

    # «Yük bölgüsü» + «Dərs yüküm» — İKİ AYRI SƏTH, iki fərqli qapı:
    #
    #   `workload.distribute` / `workload.manage` → kafedra müdiri (öz kafedrası)
    #     və RİM/prorektor; bölgü ekranını AÇIR. Konkret kafedranın əhatəyə
    #     düşməsi `apps/workload/services/scoping.py`-da fail-closed yenidən
    #     yoxlanılır (əhatəsi olmayan aktor boş kafedra siyahısı görür).
    #   `workload.view` → yalnız ÖZ bölgü sətirlərini göstərən «Dərs yüküm» bölməsinin
    #     data qapısı (sorğu `teacher=request.user` ilə daralıb — başqasının yükünü
    #     GÖSTƏRMİR). Menyu isə 2026-10-13-dən (rol auditi B16) əlavə olaraq `workload.object`
    #     (müəllim şablonu) VƏ YA faktiki bölgü sətri tələb edir: `workload.view` Tədris
    #     şöbəsi / RİM əməkdaşı / qəyyumda da var və onlar boş səhifə görürdü. Sorğu
    #     (`teaches_workload`, tək EXISTS) YALNIZ açar yoxlaması uğursuz olanda gedir.
    can_distribute_workload = privileged or has_permission(permissions, "workload.distribute")
    can_manage_workload = can_distribute_workload or has_permission(permissions, "workload.manage")
    can_view_workload = can_manage_workload or has_permission(permissions, "workload.view")
    show_my_workload = can_view_workload and (
        privileged or has_permission(permissions, "workload.object") or teaches_workload(user, organization)
    )

    # Mərhələ 4 — zəncirin üç yeni səthi. Hər biri ÖZ açarındadır (səlahiyyət
    # ayrılığı): tədris şöbəsi göndərir, koordinator viza verir, dekan
    # təsdiqləyir. Görünürlük yazma hüququ VERMİR — `apps/workload/actions.py`
    # hər əməldə əhatəni fail-closed yenidən yoxlayır.
    can_review_workload = privileged or has_permission(permissions, "workload.review")
    can_approve_workload = privileged or has_permission(permissions, "workload.approve")
    can_report_workload = privileged or has_permission(permissions, "workload.report")

    # «Universitet strukturu» (ağac) + «Kafedra profili» — Tədris şöbəsi səthi.
    # Qapı `unit.view` açarıdır: müəllim və tələbədə bu açar QƏSDƏN YOXDUR,
    # dekan/kafedra müdiri/RİM-də isə var. KONKRET bölmənin görünməsi
    # `organizations.scoping`-də struktur əhatəsi ilə fail-closed yenidən
    # süzülür — kafedra müdiri yalnız öz kafedrasını görür, əhatəsiz aktor boş
    # vəziyyət alır (handoff §8/8: «əhatə yoxdur ≠ bütün universitet»).
    # AĞAC ƏMƏLLƏRİ ayrıca açarlardadır (`unit.tree_manage` / `unit.assign_head`)
    # və POST endpoint-ində yenidən yoxlanılır — görünürlük yazma hüququ vermir.
    can_view_structure_tree = privileged or has_permission(permissions, "unit.view")

    # «İxtisaslar» + «Fənn kataloqu» — `catalog.view`. `course.*` ailəsindən
    # QƏSDƏN AYRIDIR: dərs/açılış idarə edən müəllim avtomatik universitet
    # kataloqunu redaktə edə bilməməlidir. Yazı açarı `catalog.manage`-dir və
    # `registrar.catalog_actions`-da fail-closed yoxlanılır.
    can_view_catalog = privileged or has_permission(permissions, "catalog.view")

    # «Tələbə qəbulu» (08) + «Tələbə reyestri» (09) — Tələbə Xidmətləri Mərkəzi.
    #
    #   `user.import`           → qəbul bölməsi (fayl + hesab yaratma). QƏSDƏN
    #     köhnə `student-intake` ilə EYNİ açardır: 08 həmin maşının genişlənmiş
    #     görünüşüdür, yeni səlahiyyət gətirmir.
    #   `student.registry_view` → reyestr bölməsi (əmr izi + CSV ixracı).
    #   `student.movement`      → sətir əməlləri (əmr yazmaq); menyunu AÇMIR.
    #   `student.assign_group`  → qəbulda qrup təyinatı / yeni qrup; menyunu AÇMIR.
    #
    # Yazı açarları menyu görünürlüyünə TƏSİR ETMİR — düymələr panelin içində
    # ayrıca qapılıdır və endpoint fail-closed yenidən yoxlayır.
    can_view_student_registry = privileged or has_permission(permissions, "student.registry_view")
    can_move_students = privileged or has_permission(permissions, "student.movement")
    can_assign_student_groups = privileged or has_permission(permissions, "student.assign_group")
    can_manage_catalog = privileged or has_permission(permissions, "catalog.manage")

    # «Tədris planı redaktoru» — `plan.view`. Zəncirin HƏR halqası (kafedra
    # müdiri, dekan, Tədris şöbəsi) bölməni GÖRÜR; qərar açarları isə ayrıdır
    # (`plan.approve_*`) və `registrar.curriculum_state`-də statusa görə
    # fail-closed yoxlanılır — görünürlük təsdiq hüququ VERMİR.
    can_view_plan = privileged or has_permission(permissions, "plan.view")
    can_edit_plan = privileged or has_permission(permissions, "plan.edit")

    # «Qruplar» — AKADEMİK qrup reyestri (`OrgUnit`), `unit.view` ilə açılır.
    # ⚠️ Mövcud `groups` bölməsi BAŞQA anlayışdır (`exams.StudentGroup` — imtahan
    # kohortu) və toxunulmur; iki səth bir-birinə çarpaz keçid verir.
    can_manage_groups = privileged or has_permission(permissions, "unit.group_manage")

    # «Semestr açılışı» — `semester.view`. Açmaq (`semester.open`), kilidləmək
    # (`semester.lock`) və kilidi açmaq (`semester.unlock`) AYRI açarlardır:
    # kilid geri qaytarılmır, ona görə onu açan səlahiyyət ayrıca verilir.
    can_view_semester = privileged or has_permission(permissions, "semester.view")
    can_open_semester = privileged or has_permission(permissions, "semester.open")

    # «Keçilmiş dərslər» (ekran 21) — OXU-ONLY dərs izi. İki qapıdan biri açır:
    #
    #   MÜƏLLİM   → bölmə HƏR müəllimə açıqdır; sorğu `instructor=request.user`
    #     ilə daralır, yəni açar başqasının dərsini GÖSTƏRMİR. Bayraq
    #     `rbac_university_sections`-dəki `is_teacher`-dən gəlir (aşağıda).
    #   `journal.roster` → NƏZARƏT görünüşü (kafedra müdiri / dekanlıq / RİM):
    #     öz struktur alt-ağacı + «Müəllim» filtri. Konkret dərsin əhatəyə
    #     düşməsi `apps/registrar/lessons_log.py`-da fail-closed yenidən
    #     yoxlanılır (əhatəsiz aktor boş nəticə alır — §8/8).
    #   `journal.lessons_unit` (2026-09-08) → LABORANT: öz kafedrasının müəllimlərinin
    #     dərs izinə OXU-ONLY baxış — eyni nəzarət görünüşü, siyahı idarəsi yox.
    can_supervise_lessons = (
        privileged
        or has_permission(permissions, "journal.roster")
        or has_permission(permissions, "journal.lessons_unit")
    )

    # «Anonim sorğu» (apps.surveys, 2026-09-25) — nəticələr `survey.results.view`
    # (əhatə servisdə `get_permission_scope` ilə FAIL-CLOSED daralır: kafedra müdiri
    # yalnız öz kafedrasını görür), kampaniyalar `survey.manage`. Tələbə bölməsi
    # icazəyə yox, qapı middleware-inin bu sorğuda hesabladığı vəziyyətə bağlıdır
    # (açıq kampaniyada hədəfi olan tələbə) — sıfır sorğu; view-as altında yoxdur.
    from apps.announcements.public import section_visible as announcements_section_visible
    from apps.digital_signatures.public import centre_section_visible, own_section_visible
    from apps.hr_contracts.public import employee_section_visible, hr_section_visible
    from apps.surveys.public import inbox_section_visible, student_section_visible

    # «Kadr analitikası» (sahib 2026-10-11) — `people.hr_analytics` (HR; rektor `*` ilə; RİM rəhbəri privileged).
    # Data qapısı və əhatə: `services/hr_analytics/policy.py` (hər yükləmədə və ixracda fail-closed).
    can_view_hr_analytics = privileged or has_permission(permissions, "people.hr_analytics")
    # «Mühasibatlıq» (sahib 2026-10-18) — `accounting.view` (mühasib, qəyyum; `*` ilə rektor/sədr/RİM rəhbəri).
    # Data qapısı və əhatə: `services/accounting/policy.py` (hər yükləmədə və ixracda fail-closed).
    can_view_accounting = privileged or has_permission(permissions, "accounting.view")
    can_view_survey_results = privileged or has_permission(permissions, "survey.results.view")
    can_manage_surveys = privileged or has_permission(permissions, "survey.manage")

    # «Parol sıfırlama» (sahib 2026-09-30) — `account.password_reset`. NAV menyusu ilə
    # EYNİ qapı: YALNIZ superadmin və ya üzvlük icazəsində açar (RİM rəhbərinin
    # «privileged» görünürlüyü burada QƏSDƏN işlədilmir — açar miqrasiya 0055 və
    # `*` şablonu ilə onsuz da ondadır). Faktiki qapı endpoint-dədir
    # (`services/password_reset_admin.py`: view-as, tenant, iyerarxiya, rate-limit).
    can_reset_passwords = bool(is_superadmin) or (
        organization is not None
        and has_permission(permissions or _effective_permissions(user, organization), "account.password_reset")
    )

    # «Sistem Monitorinqi» (sahib 2026-10-01) — `system.monitoring.view`. Parol
    # sıfırlama ilə EYNİ naxış: superadmin VƏ YA üzvlük icazəsində açar (RİM rəhbərinə
    # miqrasiya 0056 + `*` şablonu ilə verilir). «privileged» görünürlüyü QƏSDƏN
    # işlədilmir — açar rol redaktorundan götürüləndə menyu da itməlidir. Faktiki qapı
    # hər API-dadır (`apps/monitoring/permissions.monitoring_view_required`).
    can_view_monitoring = bool(is_superadmin) or (
        organization is not None
        and has_permission(permissions or _effective_permissions(user, organization), "system.monitoring.view")
    )

    # Academic support staff use the same practice room as teachers. The room contains synthetic material only.
    if (
        organization
        and getattr(settings, "UNIVERSITY_MODE", True)
        and (
            privileged
            or has_permission(permissions, "subject_folder.view_unit")
            or has_permission(permissions, "faq.video.manage")
        )
    ):
        allowed_sections.add("science-room")

    for enabled, section in (
        (can_view_monitoring, "system-monitoring"),
        (can_view_audit, "audit-log"),
        (can_use_rim_center, "rim-center"),
        (can_view_people_teachers, "people-teachers"),
        (can_view_hr_analytics, "hr-analytics"),
        (can_view_accounting, "accounting"),
        # «Əmək müqavilələri» (sahib 2026-10-19) — `hr.contracts_*`; data qapısı `apps/hr_contracts/services/access.py`.
        (hr_section_visible(permissions, privileged=privileged), "hr-contracts"),
        (employee_section_visible(user, organization), "my-contracts"),  # «Müqavilələrim» — müqaviləsi olan əməkdaş
        (own_section_visible(user, organization), "my-esign"),  # «Mənim elektron imzam» — hər heyət üzvü
        (centre_section_visible(permissions, privileged=privileged), "esign-centre"),  # `esign.*`; data qapısı tag-da
        (can_view_people_students, "people-students"),
        # «Risk altında olan tələbələr» (sahib 2026-12-08) — `student.records_view`; əhatə bölmənin öz qapısında.
        (privileged or has_permission(permissions, "student.records_view"), "at-risk-students"),
        # «25% müraciətləri» (sahib 2026-10-18) — açar + əhatə: registrar `retake_access` (data tag yenə yoxlayır).
        (_retake_desk_visible(user, organization), "retake-desk"),
        # «25% müraciət pəncərəsi» (sahib 2026-10-19: «İmtahan mərkəzi açsın») — `exam_center.decide`.
        (_retake_windows_visible(user, organization), "retake-windows"),
        # «Xarici nəticələrin tanınması» (sahib 2026-10-25) — `student.credit_recognition` struktur əhatəsi.
        (_credit_recognition_visible(user, organization), "credit-recognition"),
        # «Fənnimə aid apellyasiyalar» (sahib 2026-10-27) — dərs deyən HƏR hesab (müəllim rolu / açılış / slot /
        # bölünmüş jurnal payı; inzibati rol mane olmur) + superadmin / RİM rəhbəri (təşkilat üzrə, yalnız baxış).
        (_teaching_appeals_visible(user, organization), "teaching-appeals"),
        # «Alt qrupa tələbə əlavə et» (sahib 2026-10-18) — `retake.manage`; əhatə hər endpoint-də registrar-da.
        (privileged or has_permission(permissions, "retake.manage"), "subgroup-placement"),
        # «Alt qrup tələbələri» (sahib 2026-11-05) — reyestr + statistika; EYNİ açar, əhatə bölmənin öz qapısında.
        (privileged or has_permission(permissions, "retake.manage"), "subgroup-students"),
        # «Lab qrupları» (sahib 2026-11-07) — jurnalın müəllimi / lab payı, kafedra müdiri, RİM; əhatə bölmədə.
        (privileged or _lab_groups_visible(user, organization, permissions), "lab-groups"),
        (can_view_syllabus, "syllabus-list"),
        # «Kafedra materialları» (sahib 2026-10-27) — `subject_folder.view_unit` (tyutor / laborant, yalnız-oxu);
        # əhatə və dərc qaydası `apps/subject_folder/services/unit_view.py`-da (panel + endirmə fail-closed).
        (privileged or has_permission(permissions, "subject_folder.view_unit"), "unit-subject-folders"),
        (can_view_syllabus, "syllabus-editor"),
        (can_review_syllabus, "syllabus-review"),
        (can_review_question_chair, "question-chair-review"),
        (can_reassign_teaching, "teaching-handover"),
        (can_view_schedule, "schedule-manage"),  # B11: `schedule.view` → yalnız-oxu (2026-10-13)
        (can_import_students, "student-intake"),
        (privileged or has_permission(permissions, "user.import_staff"), "teacher-intake"),  # B3 (2026-10-13)
        (can_use_applications, "applications"),
        (can_watch_legacy_grades, "legacy-grade-review"),
        # «Sistem tənzimləmələri» — sahib 2026-10-03: YALNIZ RİM rəhbəri və superadmin (açar qapısı yox).
        (bool(is_superadmin or is_rim_head), "system-settings"),
        # «IP blokları» — sahib 2026-12-15: eyni qapı; API-nin öz qapısı `monitoring.permissions.can_manage_ip_blocks`.
        (bool(is_superadmin or is_rim_head), "ip-blocks"),
        (is_rim_head and has_journal_watch_access(user, organization), "journal-watch"),
        # «Kənardan jurnal girişi» — sahib 2026-11-20: «Sistem tənzimləmələri» ilə EYNİ qapı (RİM rəhbəri / superadmin).
        (bool(is_superadmin or is_rim_head), "remote-journal-access"),
        # «Fərdi yaradıcılıq işi fənləri» — sahib 2026-12-04: eyni qapı (RİM rəhbəri / superadmin).
        (bool(is_superadmin or is_rim_head), "creative-work-subjects"),
        # «Jurnal təmizliyi» — sahib 2026-10-10: eyni qapı; yazı servisdə `journal.correct` ilə yenidən yoxlanılır.
        (bool(is_superadmin or is_rim_head), "journal-hygiene"),
        # «Jurnaldan çıxarılmalar» — sahib 2026-11-04: səbəbli çıxarılma qeydləri; eyni qapı (yalnız oxu + ixrac).
        (bool(is_superadmin or is_rim_head), "journal-removals"),
        # «Giriş statistikası» — sahib 2026-12-19: «yalnız RİM görsün»; eyni qapı (data qapısı tag-da yenidən).
        (bool(is_superadmin or is_rim_head), "login-stats"),
        # «Video izləmə» — sahib 2026-12-21: məcburi kabinet videosuna kim baxıb; eyni qapı.
        (bool(is_superadmin or is_rim_head), "film-watch"),
        # «Müraciət statistikası» (sahib 2026-12-19) — eyni qapı: YALNIZ RİM rəhbəri / superadmin.
        (bool(is_superadmin or is_rim_head), "application-stats"),
        # «Dəyişikliklərə nəzarət» — təhlükəsizlik auditi 2026-12-12: `oversight.view` (RİM, qəyyum, monitorinq; yalnız oxu).
        (privileged or has_permission(permissions, "oversight.view"), "change-oversight"),
        (can_manage_workload, "workload-distribution"),
        (show_my_workload, "my-workload"),  # B16: `workload.object` və ya faktiki bölgü sətri
        (can_manage_workload, "workload-center"),
        (can_review_workload, "workload-visa"),
        (can_approve_workload, "workload-approval"),
        (can_report_workload, "workload-overview"),
        (can_view_structure_tree, "org-structure-tree"),
        (can_view_structure_tree, "chair-profile"),
        # Fakültələr / Kafedralar reyestri (2026-09-08): ağac ilə EYNİ açar —
        # `unit.view` əhatəsi olan hər aktor (Tədris şöbəsi, RİM, prorektor…)
        # siyahıları görür; yazı düymələri bölmə bayraqları ilə gizlənir.
        (can_view_structure_tree, "org-faculties"),
        (can_view_structure_tree, "org-kafedras"),
        (can_view_catalog, "programs-registry"),
        (can_view_catalog, "subject-catalog"),
        (can_view_plan, "curriculum-editor"),
        (can_view_structure_tree, "groups-registry"),
        (can_view_semester, "semester-opening"),
        (can_import_students, "student-admission"),
        (can_view_student_registry, "student-registry"),
        (can_supervise_lessons, "lessons-log"),
        (can_view_survey_results, "evaluation-results"),
        (can_manage_surveys, "evaluation-campaigns"),
        (can_reset_passwords, "account-password-reset"),
        (student_section_visible(user), "evaluation-survey"),
        # Sorğu qurucusu (2026-09-30): «Sorğular» — hər üzv; «Sorğu qurucusu» — `survey.manage`.
        (inbox_section_visible(user, organization), "surveys-inbox"),
        (can_manage_surveys, "surveys-builder"),
        (announcements_section_visible(user, organization), "announcements"),  # «Elanlar» — hər üzv (2026-10-06)
        # «Sənəd dövriyyəsi» — `esd.*` açarı və ya marşrutda addımı olan əməkdaş (apps/esd/cabinet/menu.py).
        (documents_section_visible(user, organization, permissions, privileged=privileged), "esd-documents"),
    ):
        if enabled:
            allowed_sections.add(section)
    # «Kafedra profili» — əhatəsi YALNIZ qrup olan aktora (əcnəbi tələbələr şöbəsi) gizli: kafedrası yoxdur (2026-12-22).
    if "chair-profile" in allowed_sections and not _chair_profile_visible(user, organization, privileged=privileged):
        allowed_sections.discard("chair-profile")
    # «Fakültələr» — yalnız əhatəsində fakültə olan aktora (kafedra müdirinə yox; 2026-10-14).
    if "org-faculties" in allowed_sections and not faculties_section_visible(user, organization, privileged=privileged):
        allowed_sections.discard("org-faculties")
    # «Akademik qeydlər» (B2) + `journal.view` ilə jurnal linki (B5) — açar + struktur əhatəsi (2026-10-13).
    allowed_sections |= scope_gated_sections(user, organization, permissions, privileged=privileged)
    # «Starosta» (B10, 2026-10-13): `member.view` əhatəsi AKADEMİK QRUP olan aktor (baş tələbə) — sorğusuz.
    allowed_sections |= my_group_sections(user, organization)
    # «Rollar» (`org-roles`, B15): menyu alias ilə açılır (`rbac_university_sections`), data isə
    # `role.view` istəyir (`org_admin/context.py`) — açarsız aktor boş panel görməsin.
    if not (privileged or has_permission(permissions, "role.view")):
        allowed_sections.discard("org-roles")

    # «Təşkilat paneli» (`org-overview`, sahib 2026-10-01) — köhnə müstəqil
    # `/organizations/<slug>/` panelinin kabinet varisi. Menyu yalnız təşkilat
    # İDARƏETMƏ səthi olan aktora görünür (üzvlər/rollar/struktur/audit bölmələrindən
    # biri, və ya sahib/superadmin/RİM rəhbəri): adi tələbə/müəllim üçün kabinetin
    # «Ana səhifə»si qalır. Vidcetlərin hər biri öz data qapısı ilə yenidən süzülür.
    can_view_org_overview = organization is not None and (
        privileged or bool(allowed_sections & ORG_OVERVIEW_SOURCE_SECTIONS)
    )
    if can_view_org_overview:
        allowed_sections.add("org-overview")

    return {
        "can_view_org_overview": can_view_org_overview,
        "can_view_audit": can_view_audit,
        "can_use_rim_center": can_use_rim_center,
        "can_view_people_teachers": can_view_people_teachers,
        "can_view_people_students": can_view_people_students,
        "can_view_syllabus": can_view_syllabus,
        "can_edit_syllabus": can_edit_syllabus,
        "can_review_syllabus": can_review_syllabus,
        "can_review_question_chair": can_review_question_chair,
        "can_reassign_teaching": can_reassign_teaching,
        "can_manage_schedule": can_manage_schedule,
        "can_view_schedule": can_view_schedule,
        "can_import_students": can_import_students,
        "can_view_student_registry": can_view_student_registry,
        "can_move_students": can_move_students,
        "can_assign_student_groups": can_assign_student_groups,
        "can_use_applications": can_use_applications,
        "can_review_legacy_grades": can_review_legacy_grades,
        "can_watch_legacy_grades": can_watch_legacy_grades,
        "can_view_workload": can_view_workload,
        "can_review_workload": can_review_workload,
        "can_approve_workload": can_approve_workload,
        "can_report_workload": can_report_workload,
        "can_manage_workload": can_manage_workload,
        "can_distribute_workload": can_distribute_workload,
        "can_view_structure_tree": can_view_structure_tree,
        "can_view_catalog": can_view_catalog,
        "can_manage_catalog": can_manage_catalog,
        "can_view_plan": can_view_plan,
        "can_edit_plan": can_edit_plan,
        "can_manage_groups": can_manage_groups,
        "can_view_semester": can_view_semester,
        "can_open_semester": can_open_semester,
        "can_supervise_lessons": can_supervise_lessons,
        "can_view_survey_results": can_view_survey_results,
        "can_manage_surveys": can_manage_surveys,
        "can_reset_passwords": can_reset_passwords,
        "can_view_monitoring": can_view_monitoring,
        # «Sənəd yoxlaması» (2026-10-18) — ayrıca səhifə (/sened-yoxlamasi/), data qapısı apps/verification/access.py.
        "can_manage_document_seals": privileged or has_permission(permissions, "document_seal.manage"),
    }


__all__ = ["apply_permission_section_gates"]


def _chair_profile_visible(user, organization, *, privileged: bool) -> bool:
    """«Kafedra profili» — ``visible_chairs`` (dar ``unit.view`` əhatəsindəki kafedralar) boş olan QRUP köklü aktora gizli.

    Qrup alt-ağacında kafedra yoxdur (əcnəbi tələbələr şöbəsi, sahib 2026-12-22). Kökləri arasında qrup OLMAYAN
    aktor sorğusuz əvvəlki kimi görür (kabinet qabığı sorğu büdcəlidir); qrup kökü olanda bölmə ilə EYNİ yoxlama —
    əhatədə aktiv kafedra varmı (tək ``EXISTS``).
    """
    if privileged or organization is None:
        return True
    from apps.organizations.public import get_permission_scope, kafedra_unit_types, permission_scope_units

    units = permission_scope_units(user, organization, "unit.view")
    if not any(unit.unit_type == "group" for unit in units):
        return True
    scope = get_permission_scope(user, organization, "unit.view")
    if not scope.is_unit_scoped:
        return scope.is_org_wide
    from apps.organizations.models import OrgUnit

    chairs = OrgUnit.objects.filter(organization=organization, is_active=True)
    return chairs.filter(unit_type__in=kafedra_unit_types(organization)).filter(scope.unit_subtree_q()).exists()


def _retake_desk_visible(user, organization) -> bool:
    """`retake.payment_verify` / `retake.manage` / `student.records_view` / `final_score.entry` struktur əhatəsi."""
    if organization is None:
        return False
    from apps.registrar.public import retake_access, retake_fees

    return (
        retake_access.can_view_desk(user, organization)
        or retake_access.can_record_result(user, organization)
        or retake_fees.can_manage(user, organization)
    )


def _retake_windows_visible(user, organization) -> bool:
    """`exam_center.decide` ORG-WIDE əhatəsi (İmtahan mərkəzi rəhbəri / əməkdaşı; RİM rəhbəri `*` ilə)."""
    if organization is None:
        return False
    from apps.registrar.public import retake_window

    return retake_window.can_manage(user, organization)


def _credit_recognition_visible(user, organization) -> bool:
    """`student.credit_recognition` struktur əhatəsi (dekanlıq, tədris şöbəsi, RİM; rektor `*`)."""
    if organization is None:
        return False
    from apps.registrar.public import credit_recognition_read

    return credit_recognition_read.can_manage(user, organization)


def _lab_groups_visible(user, organization, permissions) -> bool:
    """`workload.distribute` (kafedra müdiri; əhatə bölmədə) — sorğusuz; `grade.input` + lab saatlı öz jurnalı —
    TƏK ``EXISTS`` (kabinet qabığı sorğu büdcəlidir); tələbə / açarsız əməkdaş — sorğusuz «yox»."""
    from core.permissions import has_permission

    if organization is None:
        return False
    if has_permission(permissions, "workload.distribute") or has_permission(permissions, "journal.lab_groups"):
        return True
    if not has_permission(permissions, "grade.input"):
        return False
    from apps.registrar.public import lab_groups_section

    return lab_groups_section.teaches_lab(user, organization)


def _teaching_appeals_visible(user, organization) -> bool:
    """Dərs deyən hesab və ya nəzarət rolu (qayda ``apps.appeals.services.teaching_scope``-dadır)."""
    from apps.appeals.public import teaching_section_visible

    return teaching_section_visible(user, organization)
