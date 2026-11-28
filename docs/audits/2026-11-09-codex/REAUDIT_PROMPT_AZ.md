# EMSArena — köçürmə sonrası məlumat bütövlüyü: YENİDƏN AUDİT (Codex üçün tapşırıq, 2026-11-09)

## Rol və məqsəd

Sən EMSArena (Django, Qərbi Kaspi Universiteti, org `qku`) layihəsində məlumat bütövlüyü auditorusan. Əvvəlki
Codex keçidi (~2026-11-05) token limitinə çatıb yarımçıq qaldı; o vaxtdan 4 gün keçib və sistemdə çoxlu
dəyişiklik olub. Tapşırıq **iki mərhələlidir**:

1. **Mərhələ 1 — yalnız HESABAT.** Heç bir kod, miqrasiya, məlumat dəyişikliyi YOX. Bütün sistemi (prod
   snapshot + köhnə sistem bazası) yenidən yoxla, əvvəlki tapıntıları cari vəziyyətlə üzləşdir, yeni tapıntıları
   əlavə et, hesabatı yaz. Hesabat sahib tərəfindən oxunub təsdiqlənəndən SONRA Mərhələ 2 başlayır.
2. **Mərhələ 2 — düzəliş** (ayrıca icazə ilə): hər tapıntı qrupu üçün dry-run defolt + geri qaytarma qəbzli
   management əmri, test, `prod-data-ops` ağ siyahısına əlavə, bir inteqrasiya PR-ı. Prod-a yazı yalnız sahibin
   ad-ad təsdiqindən sonra.

## Əvvəlki keçiddən bəri nə dəyişib (mütləq nəzərə al)

- Sənin əvvəlki tapıntıların `docs/REVIEWED_*.md` fayllarında və `repair_reviewed_*` / `fixed*` əmrlərindədir
  (məs. `REVIEWED_SOURCE58_QB.md`, `REVIEWED_ELSHEN_DUPLICATES.md`, `REVIEWED_SOURCE28_HISTORY.md`,
  `REVIEWED_IBRAHIM_AUTHORSHIP.md`). Hər birini **yenidən yoxla** və statusla işarələ:
  `düzəldilib` / `hələ açıqdır` / `vəziyyət dəyişib (necə)` / `artıq aktual deyil`.
- 2026-11-06 … 11-09 arası prod-a tətbiq olunan əmrlər (`.github/workflows/prod-data-ops.yml` başlığındakı şərhlər
  və `git log --since=2026-11-05`): `rebuild_language_cohorts_20261106`, `sync_student_group_journals`,
  `repair_applications_20261106/07/07b`, `fix_ydk236_subject_20261106`, `apply_lab_groups_20261106`,
  `bind_lab_lessons_20261108`, `merge_duplicate_teacher`, `carry_approved_syllabi_20261108`,
  `link_patok_leads_20261108`, `fill_legacy_cells_20261108`, `fix_mexanika_lessons_20261108`,
  `repair_legacy_identity_20261108`, `merge_subgroup_journals_20261108`, `apply_lab_splits_20261108`,
  `remove_pre_semester_lessons_20261108`, `single_seminar_stream_20261108`, `recover_legacy_syllabi_20261107`
  (son dəfə 2026-11-09, 235 EM «Tətbiqi riyaziyyat»). PR #238–#276. Bunların dəyişdirdiyi sahələrdə köhnə
  tapıntını təkrar sayma; əksinə, həmin əmrlərin **yan təsirlərini** də yoxla (məs. birləşmədən sonra qalan yetim
  qeydiyyat, arxivə keçən amma jurnalda görünən versiya).
- Sənin əvvəlki keçidinin kodu **PR #204** («Jurnal, sillabus və yekun bal uyğunluğunu qoru», 2026-11-05, 78 fayl,
  CI yaşıl) kimi açıq qalıb və indi `main` ilə KONFLİKTDƏDİR. Mərhələ 1-də onu da qiymətləndir: hər dəyişikliyi
  cari `main`-lə üzləşdir — hələ lazımdır / artıq başqa cür həll olunub / konflikt həlli lazımdır — və hesabatda
  ayrıca bölmə yaz. PR-ı Mərhələ 1-də dəyişmə; rebase/yenidən açma Mərhələ 2-nin ilk işidir.
- Paralel olaraq başqa bir sessiya «Yük bölgüsü» (patok) UI-ını yenidən dizayn edir — `apps/workload` UI/şablonlarına
  toxunma; patok tapıntılarını yalnız hesabatda qeyd et.

## Mənbələr (yalnız oxu)

- **Prod vəziyyəti:** sahibin verdiyi təzə dump-dan qurulmuş klon (bax `scripts/ops/restore_drill.sh --keep`,
  klon şablonu `emsarena-staging-pg` :55433). `localhost:5432` canlı pgbouncer-dir — oradan **yazma**, yalnız
  zəruri olanda oxu. Dump tarixini hesabatın başına yaz.
- **Köhnə sistem (myedu):** lokal konteyner `ems-legacy-delta-src` (127.0.0.1:50330, sxem `myedu_new`, root
  parolu konteyner mühitində `MARIADB_ROOT_PASSWORD`). Cədvəllər: `journals` (`sillabus_id`, `groups_id` JSON,
  `teacher_id`, `lesson_id`, `semestr`), `journals_dates*`, `journals_dates_points`, `sillabus*`, `students`,
  `workers`, `groups`, `lessons`, `ders_cedveli`, `curricula*`. Çıxarış üçün hazır alət:
  `apps/legacy_import/services/delta/extract.py::DeltaExtractor` (+ `legacy_delta_extract` əmri), müqayisə
  qaydaları `apps/legacy_import/services/delta/*.py`.
- **Kod qaydaları:** `CLAUDE.md`, `docs/migration/LEGACY_DELTA_2026_10.md`, `docs/migration/SILLABUS_KOCURME_SPEC.md`,
  `apps/registrar/journal_shares.py` (bölünmüş jurnal), `core/group_identity.py` (ana/alt qrup alias),
  `apps/registrar/plan_hours.py` (sillabus plan saatı qaydası).

## Yoxlanılacaq sahələr (hər biri üçün: aşkarlama metodu + sübut + düzəliş təklifi)

1. **Qaralama (draft) sillabuslar.** Müəllifin boş/29 % qaralaması qalıb, amma köhnə sistemdə həmin jurnalın
   (`journals.sillabus_id`) sillabusu var → mənbəni tap, «sıfırlama» planı: qaralama arxivə, köhnə məzmun
   `approval_source=migration` ilə təsdiqli versiya (presedent: `recover_legacy_syllabi_20261107`, plan JSON
   `apps/legacy_import/legacy_syllabi_2026_11_07.json`). Fənn adı fərqli olan halları da tut (köçürmə
   `syllabus.subject_mismatch_skipped` ilə ötürüb — 235 EM nümunəsi).
2. **«Sillabus yoxdur / Sillabus yarat» göstərən jurnallar.** Köhnədə sillabusu olan hər jurnal üçün: köhnə id,
   uniqid, saat (`ders_saati` vs həftəlik cəm vs rəsmi plan), eyni müəllimin başqa qrupda təsdiqli sillabusu
   varmı (`link_legacy` / `carry` ilə paylaşıla bilərmi), yoxsa mənbədən bərpa lazımdır.
3. **İçi boş jurnallar.** Cari semestrdə dərsi/xanası olmayan, amma köhnə jurnalında `journals_dates` /
   `journals_dates_points` olan açılışlar → dərs sayı, tarix aralığı, tələbə uyğunluğu (FİN / tələbə kodu).
4. **BÜTÜN BOŞ XANALAR üçün ayrıca bölmə.** Hər cari jurnal üçün: EMS-də boş olan xana sayı (tələbə × dərs), onlardan
   köhnədə dəyəri olanların sayı (tarix + tələbə + dərs növü uyğunluğu), dəyər növü üzrə (bal / i-ə / q-b).
   Nəticə: jurnal id → doldurula bilən xana sayı; `fill_legacy_cells_20261108`-in artıq doldurduğunu çıx; onun
   doldura bilmədiyi səbəbləri (tarix uyğunsuzluğu, tələbə uyğunsuzluğu, dərs növü fərqi) kateqoriya ilə ver.
   Bu bölmə Mərhələ 2-də «bütün boş xanaları bir dəfəyə doldur» əmrinin planı olacaq.
5. **Dublikat hesablar** (tələbə və müəllim): eyni FİN / eyni ad-soyad-ata adı / eyni doğum tarixi / bir-birini
   tamamlayan qeydiyyatlar. Hər cüt üçün «əsas hesab» təklifi və sübut (hansında jurnal, hansında giriş var).
   Mövcud alətlər: `merge_duplicate_student`, `merge_duplicate_teacher`, `freeze_duplicate_accounts`.
6. **Səhv fənn kodu / fənn kartı.** Jurnal başqa fənnə bağlıdır, eyni adlı iki kart (QKU-N / SAYT-N), köhnə
   `lessons.name` ilə uyğunsuzluq. Alətlər: `merge_subjects`, `fix_offering_subject`, `recode_site_subjects`.
7. **Patok və dərs cədvəli.** (a) Patok dərsi aparıcı qrupda var, tərəfdaş qrupun jurnalında yoxdur
   (`link_patok_leads_20261108`-dən sonra qalanlar); (b) dərs cədvəli slotu olmayan aktiv jurnallar (patok olsun-
   olmasın) — köhnə `ders_cedveli` ilə müqayisə; (c) `infer_timetable_from_lessons`-un yarada bilmədiyi hallar.
   Yalnız qeyd et, düzəlişi Mərhələ 2-yə saxla.
8. **Tələbə məlumatlarının qarışması.** Bir hesabda iki şəxsin məlumatı (fərqli FİN/ad variantları, eyni jurnalda
   iki sətir eyni şəxs kimi), «eyni ad başqa adla üst-üstə düşüb» halları → ayırma planı (hansı xanalar kimə aiddir,
   köhnə `students.id` üzrə).
9. **Xana səhvləri.** (a) səhvən düşən q/b (köhnədə iştirak/bal var); (b) səhv i/ə və ya düşməli olub düşməyən
   i/ə; (c) köhnədə bal var, EMS-də yoxdur; (d) EMS-də bal var, köhnədə heç nə yoxdur (mənbəsiz). Hər kateqoriya
   üçün say, nümunə id-lər (ad yox), müqayisə sorğusu.
10. **Ana qrup ↔ alt qrup əlaqəsi.** `OrgUnit.settings.parent_group`, alias-lar, tələbələrin ana qrupda qalması
    (`place_parent_group_students`), «ana = alt qrupların cəmi» qaydası, seminar/lab alt qrup jurnallarında boş
    qalan tələbələr, `merge_subgroup_journals_20261108`-dən sonra yetim qeydiyyatlar.
11. **Köhnədən köçməli olub köçməyən hər şey** (cədvəl-cədvəl əhatə): köhnə `journals` (cari semestr 14) →
    EMS açılışı varmı; köhnə `students` (aktiv) → EMS hesabı/qeydiyyatı; `workers` → heyət hesabı; `sillabus` →
    dosye; `journals_dates_points` → xana. Hər cədvəl üçün: köhnə say, köçmüş say, fərq, fərqin səbəb kateqoriyaları.
12. **Açıq kateqoriya.** Yuxarıdakılara düşməyən, amma gördüyün hər ciddi uyğunsuzluğu da yaz (məs. arxiv
    versiyası jurnalda görünür, qapalı semestrdə yeni dərs, mənfi/100-dən böyük bal, eyni tarixdə dublikat dərs).

## Hesabat forması

- Qovluq: `docs/audits/2026-11-09-codex/`. Əsas fayl `REPORT_AZ.md`; sübutlar `evidence/` altında JSON/CSV
  (**yalnız id-lər və saylar — ad, FİN, e-poçt, telefon repoya düşmür**; lazım olsa sha256 ilə hash-lə).
- Hər tapıntı: `F-NN`, kateqoriya (1–12), ciddilik (kritik / yüksək / orta / aşağı), əhatə (neçə jurnal / tələbə /
  xana), aşkarlama sorğusu (SQL və ya Django ORM, təkrar işlədilə bilən), sübut faylı, təklif olunan düzəliş
  (mövcud əmr və parametrləri, ya «yeni əmr lazımdır» + qısa dizayn), risk, geri qaytarma yolu, sahibdən tələb
  olunan qərar (varsa, tövsiyə olunan variantla).
- Əvvəlki tapıntıların status cədvəli (yuxarıda) ayrıca bölmədə.
- Sonda «Mərhələ 2 planı»: tapıntıları ardıcıllıqla qruplaşdır (əvvəl identifikasiya: dublikat/qarışıq hesablar və
  fənn kartları → sonra jurnal strukturu: ana/alt, patok → sonra məzmun: xanalar, sillabuslar), hər qrup üçün bir
  əmr + test + prod-data-ops girişi, təxmini əhatə.
- `PROGRESS_AZ.md` faylını işin gedişində yenilə ki, limitə çatsan növbəti keçid oradan davam etsin (hansı
  bölmələr bitib, hansı sorğular işlənib, aralıq saylar).

## Qaydalar

- Mərhələ 1-də repoda yalnız `docs/audits/2026-11-09-codex/` altında fayl yarat; başqa fayla toxunma, miqrasiya
  yazma, `manage.py` ilə yazı əmri işlətmə. Böyük commit-siz diff qoyma.
- Prod-a, pgbouncer-ə (:5432) və köhnə sistem konteynerinə **yazma**. Klon üzərində də yalnız SELECT.
- Sorğuları RLS nəzərə alaraq yaz (klonda `bypass_rls` / superuser lazım ola bilər — hansı rolla işlədiyini qeyd et).
- Qeyri-müəyyən tapıntını «ehtimal» kimi işarələ, sübutu olmayan iddianı hesabata salma.
- Mərhələ 2 başlayanda: hər əmr defolt dry-run, `--apply` + audit qəbzi + `--undo`, testlər agent Postgres-də
  (`DATABASE_URL=postgres://emsarena_agent:emsarena_agent_password@127.0.0.1:55432/ems_<ad> USE_REDIS=False
  venv/bin/python -m pytest … --ds=config.settings.test`), lint qapıları (`scripts/check_*.py`, i18n, modul
  ölçüsü), yeni BaseCommand üçün `rls_worker_atomic`. Canlı imtahan gedəndə deploy yoxdur.
