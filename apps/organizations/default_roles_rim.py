"""RİM (Rəqəmsal İnkişaf Mərkəzi) əməkdaşı rolu — 2026-09-06 sahib tələbi.

`ikt_rehber` (səviyyə 88) MƏRKƏZİN RƏHBƏRİDİR: akademik və hesab əməllərinin
demək olar hamısı ondadır. Mərkəzin ƏMƏKDAŞLARI üçün ayrıca, MƏHDUD rol lazım
idi — bu modul onu verir. ``default_roles_student_services`` ilə eyni naxış
(ayrı fayl, `UNIVERSITY_ROLES`-a əlavə olunur; seed / migrasiya / test üçün fərq
yoxdur).

⚠️ SƏVİYYƏ 60 QƏSDƏNDİR (80-dən AŞAĞI): ``core.roles.ProfileRole`` `level >= 80`
olan rollara implicit ``org_admin`` aliası verir — əməkdaş tenant idarəetmə
səthini (üzv/rol/təşkilat ayarları) ALMAMALIDIR.

Səlahiyyət ayrılığı (sahib qərarı, 2026-09-06 — «dəstək operatoru» dəsti):

* **VAR** — bütün akademik səthlərin OXUSU (struktur, kataloq, fənn, qiymət,
  cədvəl, sillabus, dərs yükü), imtahan əməlləri (`exam.*`), analitika və audit
  izi (ixrac daxil), şəxs kataloqunun oxu dəsti (əlaqə daxil). Köhnə `qa.*`
  dəsti 2026-09-14-də kataloqdan çıxarıldı (audit F-06: keyfiyyət modulu yoxdur).
* **YOXDUR** — `role.*` (rol vermə), `user.soft_delete`, `user.import`,
  `journal.correct` / `journal.close`, `member.*` əməlləri, `unit.tree_manage`,
  `people.manage_*`.
* **2026-11-12 (sahib «gündəlik lazım olan hamısı»)** — RİM mərkəzi + parol
  sıfırlama, yük bölgüsü, fənn təhvili, qruplar / alt qrup, jurnal siyahısı və
  birbaşa redaktə, cədvəl redaktoru: ``permissions_rim_staff.RIM_STAFF_DAILY_PERMISSIONS``.

Əlavə səlahiyyət lazım olarsa hər universitet onu permission-editordan verir —
rol şablonu YALNIZ təhlükəsiz başlanğıc dəstidir.
"""

from core.constants import RoleScopeType

from .default_roles_shared import PEOPLE_DIRECTORY_READ
from .permissions_rim_staff import PERM_FAQ_VIDEO_MANAGE, RIM_STAFF_DAILY_PERMISSIONS

#: RİM əməkdaşının səthi — «görür və köməklik edir», «dəyişdirmir».
_RIM_STAFF_PERMISSIONS = [
    # Struktur və kataloq — yalnız oxu (fakültə/kafedra/qrup/fənn adları lazımdır).
    "unit.view",
    "catalog.view",
    "member.view",
    "course.view",
    "grade.view",
    "schedule.view",
    "syllabus.view",
    "workload.view",
    # İmtahan mərkəzi ilə birgə iş: sessiya, otaq, bilet, canlı nəzarət.
    # `final_score.entry` (imtahan balının daxil edilməsi) QƏSDƏN YOXDUR — sahib 2026-12-19: «RİM əməkdaşı imtahan
    # balı daxil edə bilməsin» (yalnız İM rəhbəri / işçisi və RİM rəhbəri). `exam.*` açarı onu əhatə etmir
    # (ayrıca prefiks). Mövcud tenantlar: `organizations 0101`.
    "exam.view",
    "exam.create",
    "exam.edit",
    "exam.manage",
    "exam.host",
    # Hesabatlar + audit izi (CSV ixracı `audit.export` ilə — bax F-06 şərhi,
    # `default_roles_university.ikt_rehber`).
    "analytics.view_all",
    "audit.view",
    "audit.export",
    # Şəxs kataloqu — YALNIZ OXU (əməl açarları `people.manage_*` qəsdən yoxdur).
    *PEOPLE_DIRECTORY_READ,
    # «Müraciətlərim → Bütün müraciətlər» (sahib 2026-10-24: RİM sistemə gələn BÜTÜN
    # müraciətləri görməlidir). Mövcud tenantlar: `applications 0006`.
    "application.view_all",
    # 2026-10-26 (sahib): «RİM hər müraciəti cavablandıra bilsin» — əməkdaş RİM şöbəsinin
    # emalçısıdır (`ApplicationUnit.handler_role_names`) və şöbənin ümumi cavab hüququ ilə
    # HƏR açıq müraciətə cavab verir (`applications.services.access.is_universal_responder`).
    # Kataloq açarı (`application.manage`) VERİLMİR. Mövcud tenantlar: `applications 0007`.
    "application.handle",
    # 2026-11-12 (sahib): GÜNDƏLİK iş — RİM mərkəzi + parol sıfırlama, yük bölgüsü, fənn təhvili, qruplar / alt qrup,
    # jurnalda dərs günü əlavə et / sil, cədvəl redaktoru. Siyahı və QƏSDƏN verilməyənlər: ``permissions_rim_staff``.
    *RIM_STAFF_DAILY_PERMISSIONS,
    PERM_FAQ_VIDEO_MANAGE,
    # 2026-12-05 (sahib): «RİM də bütün sorğuların nəticələrini, hər şeyini görə bilsin, redaktə də edə bilsin» —
    # sorğu qurucusu + nəticələr; ümumi sorğuda tam baxıcı: `surveys.services.survey_access.is_rim`.
    # Mövcud tenantlar: `organizations 0095`.
    "survey.manage",
    "survey.results.view",
]

RIM_STAFF_ROLES = [
    {
        "name": "rim_staff",
        "display_name": "Rəqəmsal İnkişaf Mərkəzi (RİM) əməkdaşı",
        "level": 60,
        "scope_type": RoleScopeType.ORGANIZATION,
        "permissions": list(_RIM_STAFF_PERMISSIONS),
        "description": "RİM staff — daily operations (accounts, workload, handover, groups, journals); no role actions",
    },
]
