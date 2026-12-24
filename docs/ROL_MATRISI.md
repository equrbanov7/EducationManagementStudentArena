# Rol matrisi — hansı rol hansı profil bölməsini görür

**Ölçmə tarixi:** 2026-10-13 (əvvəlki: 2026-09-03) · **Baza:** QA klonu `emsarena_rehearsal_a0d170000901`
(`:55433`, bax `docs/audits/2026-09-02/`) — **HEÇ VAXT** lokal `emsarena_db`-yə
(qorunan, köçürülmüş real data) qarşı işlədilməyib.
**Mənbə:** `scripts/role_open_all.py` — bu cədvəl ƏLLƏ yazılmayıb, skriptin
`--markdown` çıxışıdır.  Kod dəyişəndə cədvəli yenidən yaratmaq lazımdır —
YALNIZ QA klonuna qarşı (skript `force_login()` işlədir və bir profil bayrağını
müvəqqəti söndürür, ona görə qorunan bazaya qarşı ASLA işlədilməməlidir):

```bash
EMS_STAGING_INSPECT=1 \
DATABASE_URL="${QA_CLONE_DATABASE_URL:?QA_CLONE_DATABASE_URL təyin edilməyib — klon DSN-i .claude/staging.env-dən (parol repoya yazılmır, audit 2026-09-13 F-03)}" \
EMS_STAGING_DB_NAME=emsarena_rehearsal_a0d170000901 \
EMS_STAGING_DB_PORT=55433 \
EMS_DB_ROLE_ENFORCE=off DEBUG=True USE_REDIS=False ENABLE_NGROK=False \
ALLOWED_HOSTS="localhost,127.0.0.1" \
.venv/bin/python scripts/role_open_all.py --settings config.settings.staging_inspect --markdown
```

`--settings` skriptin dəstəklədiyi mövcud arqumentdir (default
`config.settings.local`) — heç nə yamaqlamağa ehtiyac yoxdur, sadəcə QA
klonuna işarə edən `config.settings.staging_inspect`-i ötürün.

## Nə ölçülür

Skript aktiv üzvlüyü olan HƏR rol üçün bir istifadəçi seçir, profil qabığını
yükləyir, sol menyudakı bölmə açarlarını HTML-dən çıxarır və hər birini AJAX
fraqment ucundan (`accounts:profile_section_fragment`) açır.  Yəni cədvəl
«kodda nə yazılıb» yox, **istifadəçinin həqiqətən gördüyü** siyahıdır.

Niyə vacibdir: bölmə görünürlüyü **dörd ayrı siyahıda** qeyd olunur —
`SECTION_PARTIALS` · `AJAX_SAFE_SECTIONS` · şablondakı `data-ajax-sections` ·
`apps/accounts/views/_helpers/rbac_sections.py`.  Biri unudulanda bölmə ya
menyuda görünmür, ya da açılanda 500 verir.  Süpürgə həmin fərqi bir keçidə
üzə çıxarır.

## Nəticə — 2026-10-13 (QA klonu, rol auditi A+B tətbiq olunub: `organizations 0063` / `registrar 0088`)

Nümunə hesab seçimi 2026-10-13-dən **tək-rolludur**: əvvəl «teacher» sütununa müəllim + kafedra müdiri olan
hesab düşə bilirdi (49 bölmə, rolların birləşməsi). İndi `_pick_users()` əvvəlcə YALNIZ bir aktiv üzvlüyü olan
hesabı götürür; tapılmasa çoxrollu hesaba düşür və bu, «əlavə rollar» sütununda göstərilir
(`board_chair` klonda yalnız rektorla birlikdə mövcuddur).

⚠️ Klon DSN-i **cədvəl sahibi** (`emsarena_staging`) olmalıdır: `emsarena_app` RLS altında tenant konteksti
olmadan `Membership` sətirlərini görmür (skript indi bu halda exit 2 ilə dayanır).

Menyu YALNIZ `<aside class="profile-sidebar">` blokundan oxunur (dashboard vidcetlərindəki
`data-section` sayılmır), müəllim/admin üçün `/jurnal/` yeni-tab linki `my-journal` kimi sayılır.

| rol | səviyyə | görünən bölmə | 500 | əlavə rollar (çoxrollu nümunə) |
|---|---:|---:|---:|---|
| `ikt_rehber` | 95 | 75 | 0 | — |
| `board_chair` | 110 | 64 | 0 | `rector` |
| `rector` | 100 | 64 | 0 | — |
| `vice_rector` | 90 | 50 | 0 | — |
| `chair_head` | 70 | 45 | 0 | — |
| `dean` | 80 | 44 | 0 | — |
| `rim_staff` | 60 | 40 | 0 | — |
| `vice_dean` | 75 | 36 | 0 | — |
| `exam_center_head` | 85 | 34 | 0 | — |
| `exam_center_staff` | 60 | 33 | 0 | — |
| `teaching_office_head` | 85 | 33 | 0 | — |
| `teaching_office_staff` | 60 | 30 | 0 | — |
| `program_coordinator` | 45 | 29 | 0 | — |
| `hr` | 65 | 28 | 0 | — |
| `assistant` | 40 | 24 | 0 | — |
| `teacher` | 50 | 24 | 0 | — |
| `lab_assistant` | 40 | 23 | 0 | — |
| `admin_unit_head` | 65 | 22 | 0 | — |
| `student_services` | 60 | 22 | 0 | — |
| `lead_student` | 30 | 21 | 0 | — |
| `student` | 10 | 20 | 0 | — |
| `tutor` | 40 | 15 | 0 | — |
| `member` | 20 | 11 | 0 | — |
| `alumni` | 5 | 0 | 0 | — |

| bölmə | `ikt_rehber` | `board_chair` | `rector` | `vice_rector` | `chair_head` | `dean` | `rim_staff` | `vice_dean` | `exam_center_head` | `exam_center_staff` | `teaching_office_head` | `teaching_office_staff` | `program_coordinator` | `hr` | `assistant` | `teacher` | `lab_assistant` | `admin_unit_head` | `student_services` | `lead_student` | `student` | `tutor` | `member` | `alumni` |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `academic-calendar` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `academic-records` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · |
| `account-password-reset` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `analytics` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | ✅ | · | · |
| `announcements` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `appeal-stats` | ✅ | · | · | · | · | · | ✅ | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `applications` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `assigned-courses` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `assigned-exams` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `audit-log` | ✅ | ✅ | ✅ | ✅ | · | · | ✅ | · | ✅ | ✅ | ✅ | · | · | ✅ | · | · | · | · | · | · | · | · | · | · |
| `chair-profile` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | · | · | · | · | · |
| `change-password` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `curriculum-editor` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · |
| `dashboard` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `edit-profile` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `evaluation-campaigns` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `evaluation-results` | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · |
| `exam-center-pins` | ✅ | · | · | · | · | · | ✅ | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `exam-center-stats` | ✅ | · | · | · | · | · | ✅ | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `exam-chance` | ✅ | · | · | · | · | · | ✅ | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `exam-score-entry` | ✅ | ✅ | ✅ | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `groups-registry` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | · | · | · | · | · |
| `hr-analytics` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · |
| `journal-close` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `journal-hygiene` | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `kollokvium-windows` | ✅ | · | · | · | · | · | ✅ | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `legacy-grade-review` | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `lessons-log` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | ✅ | ✅ | ✅ | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `manage-appeals` | ✅ | · | · | · | · | · | ✅ | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `manage-roles` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · |
| `my-appeals` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `my-courses` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `my-exams` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `my-group` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | · | · | · | · |
| `my-journal` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | ✅ | ✅ | ✅ | · | ✅ | ✅ | ✅ | · | · | ✅ | ✅ | · | · | · |
| `my-results` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `my-schedule` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `my-subject-folders` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `my-subjects` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `my-workload` | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `notifications` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `org-faculties` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | · | · | · | · | · |
| `org-kafedras` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | · | · | · | · | · |
| `org-members` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | ✅ | ✅ | · | · | · | · | · | · | · | ✅ | · | · |
| `org-overview` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | · | · | ✅ | · | · |
| `org-roles` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `org-structure-tree` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | · | · | · | · | · |
| `overall-academic` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `pending-answers` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | · | · | · |
| `pending-review` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `people-students` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | ✅ | · | · | · | · | ✅ | ✅ | · | · | ✅ | · | · |
| `people-teachers` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | ✅ | · | · | · | · | · | · |
| `permission-editor` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `profile-info` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `programs-registry` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | ✅ | ✅ | · | · | · | · | · |
| `publish-notification` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `question-bank` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `question-chair-review` | ✅ | ✅ | ✅ | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `question-submissions` | ✅ | · | · | · | · | · | ✅ | · | ✅ | ✅ | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `registrar-catalog` | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `review-results` | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `rim-center` | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · |
| `role-assignment` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · |
| `schedule-manage` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | ✅ | ✅ | ✅ | · | · | · | · | ✅ | · | · | · | · | · | · |
| `semester-opening` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · |
| `statistics` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `student-admission` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | ✅ | · | · | · | · | · |
| `student-organization-management` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · |
| `student-registry` | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | · | ✅ | · | ✅ | · | · | · | · | · | ✅ | · | · | · | · | · |
| `subject-catalog` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | ✅ | ✅ | · | · | · | · | · |
| `subject-folder-review` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `subject-folders` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | · | · | · | ✅ | ✅ | ✅ | · | · | · | · | · | · | · |
| `superadmin-exam-rooms` | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `surveys-builder` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `surveys-inbox` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · |
| `syllabus-list` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | ✅ | ✅ | · | · | · | · | · | · | · | · |
| `syllabus-review` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `system-monitoring` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `system-settings` | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `teacher-intake` | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · |
| `teaching-handover` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `unit-exams` | · | · | · | · | ✅ | ✅ | · | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `workload-approval` | ✅ | ✅ | ✅ | ✅ | · | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `workload-center` | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · |
| `workload-distribution` | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | ✅ | ✅ | · | · | · | · | · | · | · | · | · | · | · | · |
| `workload-overview` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | · | · | ✅ | · | · | · | · | · | · | · | · | · | · | · | · | · |
| `workload-visa` | ✅ | ✅ | ✅ | ✅ | · | · | · | · | · | · | · | · | ✅ | · | · | · | · | · | · | · | · | · | · | · |

Cəmi 787 bölmə açılışı.

**500 / istisna: yoxdur.**


`ui-gallery` (superadmin-only) bu cədvəldə **görünmür** — süpürgə YALNIZ aktiv
`Membership`-i olan rolları gəzir (`_pick_users()`), superadmin isə QA
klonunda `is_superuser=True` bayraqlı ayrıca hesabdır (`staging_admin`),
heç bir rol üzvlüyünə bağlı deyil. Bu, gözlənilən haldır — nasazlıq deyil.

## Oxunuş qeydləri

* **`alumni` — 0 bölmə.  Bu QƏSDƏNDİR, defekt DEYİL — DÜZƏLTMƏYİN.**

  Rol `apps/organizations/default_roles_university.py:434`-dədir və
  `permissions = []` **qəsdən boşdur**: rol heç bir hüquq VERMİR, yalnız
  `registrar_guard_active_member` trigger-inin tələb etdiyi **aktiv üzvlüyü**
  təmin edir ki, tarixi jurnal/qiymət sətirləri köçə bilsin.

  Giriş isə ayrıca qatda bağlanır — `UserProfile.access_state='archived'`
  (`login_blocked_access_states()` = `STAGED, ARCHIVED`, bax
  `apps/accounts/identity.py:75`).  Qapı **15 nöqtədə** tətbiq olunur
  (auth backend, login formaları, OTP, middleware, view-as, hesab silmə).
  Yəni **bu 2,490 hesab ümumiyyətlə giriş edə bilmir**; «0 bölmə» qapının
  İŞLƏMƏSİDİR.

  ⚠️ Yuxarıdakı cədvəldəki `alumni` sətri **ölçmə artefaktıdır**: süpürgə
  `force_login()` işlədir və sessiya qapını yan keçir, sonra middleware ilk
  request-də onu söndürür.  Real brauzerdə 14 URL-in hamısı `302 → login`.

  ⚠️ Bu 2,490 hesab **«məzun» deyil — «məzun ∪ XARİC EDİLMİŞ»dir** və legacy
  `students.azadedildi` bayrağı onları AYIRMIR.  Portalı onlara açmaq xaric
  edilmiş tələbələrə də giriş verərdi.

  Sahibin qərarı: `docs/migration/STATUS.md:261` — «hesab girişə bağlı qalsın,
  akademik qeydləri köçsün».  Müqaviləni `apps/accounts/tests/test_account_archive.py`
  (16 test) kilidləyir.
* **Dayandırılmış (`suspended`) təşkilat → sərt çıxış; `pending` → yalnız
  bayraq.**  Aktiv üzvlüyü olan təşkilat `status='active'` deyilsə
  `OrganizationMiddleware` onu `request.blocked_organization` kimi verir
  (sessiyadakı seçilmiş org VƏ — 2026-09-13 access auditi F-11-dən sonra —
  yeganə/bütün təşkilatları dayandırılmış istifadəçi üçün də); sonra
  `SuspendedOrganizationMiddleware` `suspended` (və hər digər qeyri-`pending`)
  statusda sessiyanı bağlayıb login-ə yönləndirir («Təşkilatınız
  dayandırılıb»), `pending` statusda isə yalnız `request.org_pending_approval`
  bayrağını qaldırır.  Bu bayraq **heç bir view-da yazı qapısı deyil** — yalnız
  kabinet xəbərdarlığı (`accounts/profile/_messages.html`) onu oxuyur; yazı
  onsuz da mümkün deyil, çünki `pending` təşkilat heç vaxt
  `request.organization` (aktiv tenant konteksti) olmur.
* **2026-09-14 (sahibin qərarı): `ikt_rehber` şablonu tam wildcard `["*"]`-dır**
  (rektor kimi; səviyyə 95 qalır) və jurnalda BİRBAŞA redaktordur (başqa müəllimin
  jurnalına dərs əlavə edir, bal yazır — `registrar/journal_access.is_direct_editor`).
  Miqrasiya `organizations 0053` mövcud tenantların `ikt_rehber` rolunu `*`-a keçirir.
  Klonda ölçmə: RİM kabineti 63 bölmə, hamısı 200. Aşağıdakı 2026-09-03 cədvəli
  (46 bölmə) bu qərardan ƏVVƏLKİ vəziyyətdir — yenidən ölçmə lazımdır.
* **`ikt_rehber` (46) rektordan (40) çox bölmə görür.**  Bu qəsdəndir: rol
  full-override texniki rəhbərdir (bax `project_ikt_rehber_role`), `rector` isə
  təsdiq/idarəetmə səthlərinə baxır — `superadmin-exam-rooms`,
  `exam-center-*`, `kollokvium-windows`, `appeal-stats` ona verilməyib.
* **`dean` (33) və `chair_head` (34) demək olar eyni bölmə dəstini görür** —
  fərq (`unit-exams` hər ikisində, `question-chair-review` hər ikisində) bölmə
  siyahısında deyil, bölmə İÇİNDƏKİ əhatə dairəsindədir (fakültə vs kafedra) —
  o qapı servis qatındadır, menyuda görünmür.
* **`teacher` (20) və `student` (17) demək olar eyni sayda bölmə görür**, amma
  kəsişmə azdır: müəllimdə `my-courses`/`syllabus-list`/`review-results`,
  tələbədə `my-journal`/`my-results`/`my-appeals`.
* **`program_coordinator` (14)** ən dar staff rollarından biridir — yalnız
  analitika + insanlar kataloqu + ortaq bölmələr.
* **`assistant` / `exam_center_staff` / `hr` / `member` (19/24/22/14) —
  2026-08-31 ölçümündə YOX idi.**  Bu 2026-09-03 QA klonunda seçilmiş nümunə
  istifadəçilərin arasında bu rollara aktiv üzvlük olduğuna görədir (əvvəlki
  ölçmə lokal `emsarena_db`-də bu rollar üçün fərqli/az nümunə tapmışdı); rol
  təyinatının özü dəyişməyib — süpürgə sadəcə bazadakı MÖVCUD üzvlükdən
  nümunə seçir (`_pick_users()`), rol siyahısı əvvəlcədən sabit deyil.
* **`question-chair-review` yalnız `rector`/`chair_head`/`dean`-ə görünür.**
  Bu, 2026-09-02 audit fazasında əlavə olunan «Sual təsdiqi» bölməsidir (bax
  `docs/audits/2026-09-02/PHASE_QUESTION_CHAIR_APPROVAL.md`) — kafedra müdiri
  (və ya müdir yoxdursa dekan) müəllimin imtahan sual dəstini İmtahan
  Mərkəzinə göndərilmədən əvvəl təsdiqləyir; `rector` isə RİM kimi
  full-override deyil, amma təşkilat səviyyəsində eyni əhatəyə malikdir.
* **`dashboard` / `applications` / `schedule-manage` / `student-intake` /
  `workload-distribution` / `my-workload`** — bu ölçmədə bütün müvafiq
  rollarda gözlənilən şəkildə görünür (bax cədvəl); bunlar sabit, öncədən
  mövcud bölmələrdir.

## Açar-qapı dəyişiklikləri — 2026-09-14 (audit 2026-09-13 `access` F-06)

Cədvəl bölmə GÖRÜNÜRLÜYÜNÜ ölçür; aşağıdakı dəyişikliklər bölmə siyahısını
dəyişmir, bölmənin İÇİNDƏKİ əməlləri açarla qapıya bağlayır (əvvəl bu açarlar
icazə redaktorunda «yalançı düymə» idi — verib/almaq heç nəyi dəyişmirdi):

* **`permission-editor`** (`ikt_rehber`, `rector`, `chair_head`, `dean` görür) —
  rolun icazə dəstini DƏYİŞMƏK (POST) üçün artıq `role.edit` lazımdır (`role.*`
  və `*` əhatə edir); baxış `role.assign`-da qalır. `hr` bölməni onsuz da
  görmürdü; URL ilə POST-u indi rədd olunur.
* **`audit-log`** — «CSV ixrac» düyməsi və `audit:export` üçün `audit.export`
  lazımdır; `audit.view` daşıyan bütün şablonlara (prorektor, imtahan mərkəzi
  rəhbəri/işçisi, RİM rəhbəri/əməkdaşı, HR, Tədris şöbəsi rəhbəri, qəyyum) cüt
  verilib, mövcud rollara miqrasiya 0051 əkir.
* **Təşkilat ayarları** (`organizations:settings`, kabinet bölməsi deyil) —
  səviyyə (≥90) + `org.settings`; POST üçün əlavə `org.edit`.
* **`my-journal` / jurnal detalı** — `journal.view` daşıyan rol əhatəsindəki
  jurnalları YALNIZ-OXU açır və siyahıda görür (heç bir şablona default verilmir).
* **`statistics`** — müəllim/tələbə şəxsi profili `analytics.view_own` tələb edir
  (bütün şablonlarda var); alınarsa `restricted` boş vəziyyət.
* Kataloqdan ÇIXARILDI (funksiya yoxdur): `org.delete`, `role.create`,
  `role.delete`, `grade.override` (= `journal.correct`), `qa.view/review/flag`.
  RİM əməkdaşı, imtahan mərkəzi rəhbəri/işçisi və RİM rəhbəri şablonlarından
  `qa.*` silindi — bu rolların gördüyü bölmələr dəyişmir (QA bölməsi yox idi).

## Monitorinq şöbəsi rolları — 2026-11-19 (cədvəldə hələ ölçülməyib)

Sahib: «Monitorinq şöbəsinə jurnallara, sillabuslara, fənn qovluqlarına, dərs cədvəlinə, cədvəl idarəetməsinə,
keçilmiş dərslərə baxmaq icazəsi olsun». İki yeni rol (`apps/organizations/default_roles_monitoring.py`, mövcud
tenantlar: miqrasiya `organizations 0085` — «Monitorinq şöbəsi»ndəki `admin_unit_head` → `monitoring_head`,
`member` → `monitoring_staff`; üzvlükdə şöbə qalır, əhatəni daraltmır):

| rol | səviyyə | əhatə | dəst |
|---|---:|---|---|
| `monitoring_head` | 70 | organization | yalnız oxu (aşağıda) + `application.create` |
| `monitoring_staff` | 60 | organization | eyni dəst |

Açarlar (bir dənə də yazma açarı yoxdur): `journal.view`, `journal.lessons_unit`, `grade.view`, `syllabus.view`,
`subject_folder.view_unit`, `schedule.view`, `people.view_teachers`, `people.view_students`, `unit.view`,
`member.view`, `catalog.view`, `course.view`, `group.view`, `plan.view`, `semester.view`, `workload.view`,
`workload.report`, `analytics.view_all`, `analytics.view_unit`, `student.records_view`, `student.registry_view`.

Görünən bölmələr (test: `apps/accounts/tests/test_monitoring_readonly_2026_11_19.py`): `my-journal` (bütün
təşkilat, yalnız oxu + xlsx), `lessons-log`, `syllabus-list`, `unit-subject-folders`, `schedule-manage`
(yalnız oxu), `people-teachers`, `people-students`, `groups-registry`, `org-structure-tree`, `chair-profile`,
`programs-registry`, `subject-catalog`, `curriculum-editor`, `semester-opening`, `workload-overview`,
`analytics`, `academic-records`, `student-registry`. GÖRÜNMÜR: yük bölgüsü, fənn təhvili, sillabus təsdiqi,
RİM mərkəzi, audit, rollar, mühasibatlıq, kadr analitikası, sorğu nəticələri. View-as aktoru deyil.

## Tyutorun «qrup dövrəsi» (2026-11-19, əl ilə qeyd — cədvəl hələ yenidən ölçülməyib)

Sahib: «tyutora özəllik olaraq rol ver ki qrupa tələbə əlavə etmək, qruplardan tələbə köçürmək, qrup yaratmaq …
bütün bu circle-i edə bilsin». `tutor` və `program_coordinator` (paritet — dəstlər eynidir) üçün, əhatə
`Membership.scope_unit` alt-ağacı (prod-da fakültə/məktəb). Mənbə: `apps/organizations/permissions_tutor_circle.py`,
mövcud tenantlar: miqrasiya `organizations/0086_tutor_group_circle`; testlər:
`apps/registrar/tests/test_tutor_group_circle_2026_11_19.py`.

| əməl | açar | qeyd |
|---|---|---|
| tələbə datası (reyestr kartı, ÜOMG/transkript, FİN/telefon/ünvan, cins/yaş) | `student.registry_view`, `people.view_students` (vardı) + **`student.records_view`, `people.view_contacts`, `people.view_demographics`** | oxu fakültə üzrə |
| qrup yaratmaq, qrupa tələbə əlavə, qruplar arası köçürmə, ana qrupu alt qruplara bölmək | `unit.group_manage` (vardı) | «Qruplar» reyestri; köçürmə rəsmi `transfer_student_group` xidməti ilə |
| jurnala alt qrupdan əlavə tələbə | `journal.roster` (vardı) | sənəd (təqdimat) məcburi qalır |
| müəllimin qrupdan-qrupa təhvili | **`journal.reassign`** | «Fənn təhvili» bölməsi; açılışın QRUPU əhatədə olmalıdır |
| lab qrupları | **`journal.lab_groups`** (yeni) | QRUPU əhatədə olan jurnal; `workload.distribute` verilmir |
| xarici dil səviyyə qrupu | `journal.roster` (vardı) + **`journal.level_cohorts`** (yeni) | dil kafedrasında (artıq səviyyə qrupu olan) açır, ÖZ açdığı qrupu idarə edir; tələbə yerləşdirmə/çıxarma yalnız öz əhatəsinin tələbələri |

QƏSDƏN verilməyən: `workload.distribute` (bütün yük bölgüsü). `student.movement` 2026-11-29-dan verilir (aşağı bax).

## Əcnəbi tələbələrlə iş şöbəsi — 2026-11-25 (əl ilə qeyd)

Rollar `foreign_students_head` (55) / `foreign_students_staff` (50), UNIT; şablon
`apps/organizations/default_roles_foreign_office.py`, mövcud tenantlar `organizations/0087`.

- **Əhatə:** hər əcnəbi QRUPU üçün ayrıca üzvlük (`scope_unit` = qrup). Oxu əhatəsi fakültəyə GENİŞLƏNMİR
  (`scoping_exact.py`) — «Lifelong» fakültəsinin digər qrupları görünmür.
- **Açarlar:** proqram koordinatorunun yekun dəsti − `workload.*`, `application.handle`; ＋ `student.movement`
  (dondur / uzaqlaşdır / bərpa / məzun et), `user.import` (tələbə yaratma — yalnız öz qruplarına, `intake/scope.py`),
  `journal.view`, `grade.view`.
- **Level qrupları (2026-12-24):** `foreign_level_staff` (45, UNIT, `organizations/0105`) — əl ilə dil KAFEDRASINA
  bağlanır; yalnız `journal.view` + `journal.roster` (level qruplarına baxış, tələbə əlavə et / çıxar). Daşıyıcı əcnəbi
  tələbələrin cari jurnallarını hər yerdə OXUYUR (`registrar/journal_group_reach.py`). Bal yazmır.
- **Qrup növü** (`settings.group_kind`, `group_kind.py`): «Əcnəbi tələbələr qrupu» seçiləndə şöbəyə əhatə
  avtomatik verilir; köhnə qruplarda adında «əcnəbi» olan qrup əcnəbi sayılır. Əl ilə sinxron:
  `manage.py sync_foreign_students_office --org qku [--apply]`.
- **Əcnəbi qrupunda:** «Tələbə əlavə et» namizədləri bütün universitetdəndir; başqa bölmənin tələbəsi yalnız
  «əlavə olaraq» (məcburi köçürmə aktorun öz əhatəsindədir). Müəllim eyni saatda bir neçə əcnəbi qrupunda dərs keçə
  bilir (`registrar/foreign_parallel.py` — cədvəl toqquşması deyil).
- **Hamıya (açara görə):** qrup çekmecəsində «Tarixçə» (`student.records_view`; dondurulmuş qeydiyyatlar daxil,
  «dondurulana qədər bal»), «Məzun et» və «Qrupu məzun et» (`student.movement`).

## Dekanlıq tələbə hərəkəti + «Dekanlıq laborantı» — 2026-11-27 (əl ilə qeyd)

Şablon `apps/organizations/default_roles_dean_office.py`, mövcud tenantlar `organizations/0091`.

- **Dekan / dekan müavini:** ＋ `student.movement` (dekanda `people.manage_academic` / `student.registry_view` əvvəldən
  var idi; müavinə üçü də) — fakültəsinin tələbəsini dondurur / bərpa edir / uzaqlaşdırır / məzun edir / qrupunu dəyişir.
  Müavinə əlavə `unit.group_manage` (tələbə əlavə et, «Qrupu dəyiş», starosta). Müavində `member.invite` / `member.edit`
  / `unit.edit` YOXDUR (`journal.reassign` 2026-12-20-dən var). Tyutor / koordinator — 2026-11-29 bölməsinə bax.
- **`dean_office_assistant` «Dekanlıq laborantı»** (58, UNIT — fakültə): «Qruplar» (baxış + idarə), `journal.roster`,
  hərəkət açarları, «Tələbə reyestri», «Tarixçə», cədvəl (baxış + idarə), «Dekanlıq» müraciətləri, kataloq oxusu.
  Dərs yükü, sillabus / sual təsdiqi, üzv idarəsi yoxdur. Heyət siyahısında fakültə / məktəb / dekanlıq bölməsindəki
  «Laborant» bu rola düşür (kafedradakı — `lab_assistant`). Mövcud üzvlüklər:
  `manage.py reassign_dean_office_laborants_20261127 --org qku [--names] [--apply]` (defolt dry-run).
- **Əhatə:** yazı (hərəkət) əhatəsi `people.manage_academic` üzvlüyünün alt-ağacıdır — başqa fakültənin tələbəsi 404,
  hədəf qrup da əhatədə olmalıdır. Çekmecədəki düymələr də yalnız qrup bu əhatədədirsə görünür.
- **Bərpa et:** hədəf qrup seçilir (defolt — köhnə qrup aktivdirsə); arxiv qrupun tələbəsi də bərpa olunur.

## Tyutor / proqram koordinatoru tələbə hərəkəti — 2026-11-29 (əl ilə qeyd)

Sahib: «tyutorlara qrupa tələbə əlavə etmək, tələbəni çıxarmaq, dondurmaq, uzaqlaşdırmaq, məzun etmək rollarını
verək … dekanlıq işçisində də, dekanlıq laborantında da … proqram koordinatoruna da aiddir». Şablon
`apps/organizations/default_roles_tutor_movement.py`, mövcud tenantlar `organizations/0093`; testlər
`apps/organizations/tests/test_tutor_student_movement_2026_11_29.py` (5 rol × 5 əməl, əhatə daxili / xarici).

| əməl | açar | tyutor / koordinator | dekan / müavin / laborant |
|---|---|---|---|
| qrupa tələbə əlavə etmək | `unit.group_manage` | vardı | vardı (0091) |
| qrupdan çıxarmaq | `unit.group_manage` | vardı | vardı |
| dondurmaq (akademik məzuniyyət) | `student.movement` + `people.manage_academic` | **＋ `student.movement`** | vardı |
| uzaqlaşdırmaq (xaric) | eyni | **＋** | vardı |
| məzun etmək (tələbə / «Qrupu məzun et») | eyni | **＋** | vardı |

- **Əhatə dəyişmir:** yazı əhatəsi üzvlüyün `scope_unit` alt-ağacıdır (fakültəyə genişlənmir): fakültəyə bağlı
  tyutor fakültəsində, qrupa bağlı tyutor yalnız o qrupda işləyir; `scope_unit`-siz UNIT üzvlüyü heç nə vermir.
  Başqa fakültənin / qrupun tələbəsi 404, hədəf qrup da əhatədə olmalıdır.
- Əmr № + tarix, `StudentMovement` sətri, audit (`people.student_movement`), bildiriş — RİM ilə eyni xidmət.
- Prod: dekanlıq laborantlarının `lab_assistant` → `dean_office_assistant` köçürülməsi
  (`reassign_dean_office_laborants_20261127`) bu dalğada tətbiq olunur.

## Laborant və dekanlıq işçiləri: cədvəl, fənn təhvili — 2026-12-20 (əl ilə qeyd)

Sahib: «fənn təhvilini laborant edə bilməlidir, kafedra müdiri də, dekanlıq işçiləri də … cədvəl idarəetməsini hələlik
kafedra müdiri və laborantlarda da açaq». Şablon `apps/organizations/permissions_chair_desk.py`, mövcud tenantlar
`organizations/0103`. Kafedra müdirində və dekanda açarlar əvvəldən var idi.

| rol | `schedule.manage` | `journal.reassign` | əhatə |
|---|---|---|---|
| `lab_assistant` | **＋** | **＋** | öz kafedrası |
| `vice_dean` | vardı | **＋** | öz fakültəsi |
| `dean_office_assistant` | vardı | **＋** | öz fakültəsi |

## Tələlər (skriptdə həll olunub — silməyin)

1. **`ALLOWED_HOSTS`.**  `django.test.Client` `testserver` host-u ilə gəlir;
   `config.settings.local` onu tanımır və HƏR sorğu **400** qaytarır.  Bölmələr
   «sınıq» görünür, əslində host rədd edilib.  Skript `django.setup()`-dan
   SONRA `settings.ALLOWED_HOSTS = ["*"]` verir — yalnız prosesin öz
   yaddaşında, fayla yazmadan.
2. **Parol divarı.**  `FirstLoginPasswordMiddleware` `password_change_required`
   olan hesabı hər sorğuda parol dəyişmə səhifəsinə yönləndirir; süpürgə boş
   HTML alır və rolu «0 bölmə» kimi yazır (yalançı `alumni`-yə bənzər nəticə).
   Skript bayrağı müvəqqəti söndürür və `finally` blokunda **geri qaytarır** —
   proses yarımçıq kəsilsə belə.
3. **Tələbə seçimi.**  Yazılışı olmayan tələbə hesabında bölmələr yanlış boş
   görünür; skript ən çox `Enrollment`-i olan tələbəni seçir.

⚠️ Skript defolt olaraq **canlı bazaya** qoşulur (`--settings` verilməsə
`config.settings.local`).  Yalnız GET sorğusu göndərir, lakin `force_login()`
işlədir və bir profil bayrağını müvəqqəti söndürür — ona görə **YALNIZ QA
klonuna** (`--settings config.settings.staging_inspect` + klonun `DATABASE_URL`-i,
yuxarıdakı əmrə bax) qarşı işlədilməlidir, əsla qorunan `emsarena_db`-yə və ya
prod-a qarşı YOX.

## Çıxış formatları

| əmr | nə verir |
|---|---|
| `scripts/role_open_all.py` | rol-rol bölmə siyahısı (mətn) |
| `scripts/role_open_all.py --markdown` | bu sənəddəki iki cədvəl |
| `scripts/role_open_all.py --json out.json` | maşın oxusu (CI/diff üçün) |

Çıxış kodu: 500/istisna tapılsa `1`, təmiz keçsə `0` — CI-da qapı kimi
işlədilə bilər.
