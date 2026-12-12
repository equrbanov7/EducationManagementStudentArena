# Təhlükəsizlik və bütövlük auditi — 2026-12-12

Sahibin tapşırığı: jurnal (i/e, q/b, bal) və imtahan nəticələrinin qorunması; nəzarətçilər dəyişikliklərə baxa bilsin.

Səkkiz istiqamət ayrı-ayrı yoxlanıb: jurnal, imtahan balı, onlayn imtahan, platforma (view-as, giriş), infrastruktur, fon işləri və data-ops, kabinet, nəzarət izi. «Test» o deməkdir ki, risk işləyən testlə sübut olunub; «Kod» isə riskin kodda izlənildiyini göstərir. İlkin agent hesabatları (fayl:sətir, sübut addımları) repo xaricindədir; bu sənəd onların xülasəsidir.

## 1. Bu PR-da bağlananlar (sıra — risk)

| # | Risk | Səviyyə | Nə idi | Düzəliş |
|---|---|---|---|---|
| 1 | BACKEND-01 | Yüksək | `prod-data-ops` workflow-u (repoya «write» hüququ olan hər kəs) istənilən hesaba müddətsiz superadmin verə bilirdi; superadmin isə bütün kilidli xanaları dəyişir | Vermə bağlandı: əmr `temporary_superuser_grant_disabled` ilə rədd edir, workflow yalnız `--revoke` ötürür (sahib 2026-10-27 bu imkanı onsuz da ləğv etmişdi) |
| 2 | JOURNAL-01 / EXAMSCORE-01 | Yüksək | Müəllim yekun cədvəlində gizli `bonus__` sahəsi ilə yekun bala ±20 əlavə edə bilirdi; pəncərə və sənəd tələb olunmurdu, imtahan mərkəzinin tarixçəsində də görünmürdü | `bonus__` yalnız RİM-in «Data bərpası» hüququ ilə qəbul olunur, qalan hallarda rədd edilir |
| 3 | EXAMS-01 | Yüksək | Kodlaşdırma imtahanında eyni sualı iki dəfə göndərmək balı ikiqat edirdi (bir sual həll edən tam bal alırdı) | Sual üzrə təkrarlar atılır |
| 4 | PLAT-01 / JOURNAL-02 | Yüksək | «Başqasının adından» (FULL) rejimində «Fərdi yaradıcılıq işi», düzəliş, üzrlü, azad etmə, rubrika və jurnal bağlama marşrutları blok siyahısında yox idi — bal hədəf müəllimin adı ilə yazılırdı | 11 marşrut bloka əlavə olundu; yeni bal marşrutu siyahıya düşməyəndə tələ testi yıxılır |
| 5 | PLAT-02 | Yüksək | Prorektor (FULL view-as) imtahan mərkəzi rəhbərinin adından yekun imtahan balı yaza bilirdi | İmtahan balı, apellyasiya, 25 % nəticəsi, cavab yoxlaması, ləğv/bərpa və açar düzəlişi marşrutları view-as-da bağlandı |
| 6 | EXAMSCORE-03 | Orta | İmtahan mərkəzinin güzəşti, düzəlişi və ya apellyasiyası olan Midterm xanasını müəllim kollokvium pəncərəsində üstələyə bilirdi | Bu xanalar müəllimin yazısında toqquşma sayılır və saxlanılmır |
| 7 | JOURNAL-03 | Orta | Kilidli q/b-si olan dərsin saatını (2 → 1) dəyişməklə müəllim qayıb saatını yarıya endirə bilirdi | Saat dəyişikliyi də kilidə düşür (RİM yolu ilə) |
| 8 | JOURNAL-04 | Orta | q/b ↔ i/e növbələşməsi kilid saatını hər dəfə sıfırlayırdı; köhnə xana sonsuz açıq qalırdı | Daxiletmə günü bitəndən sonra dəyişiklik saatı sıfırlamır |
| 9 | PLAT-03 | Orta | Deaktiv edilmiş rol hələ də FULL view-as və fayl girişi verirdi | Yalnız aktiv rol sayılır |
| 10 | OVERSIGHT-03 / INFRA-02 | Orta | İmtahan balı tarixçəsi (`ExamScoreEntry`) DB-də dəyişdirilə və silinə bilirdi | PG trigger: UPDATE/DELETE/TRUNCATE rədd (yalnız istifadəçi silinəndə müəllif `NULL` olur); miqrasiya `registrar/0139` |
| 11 | OVERSIGHT-02/09, JOURNAL-05 | Orta | Bal tarixçəsi sətrində IP, brauzer, sorğu id-si və müəllifin adı saxlanmırdı (hesab silinəndə «kim» itirdi) | Dörd sahə də yazılır |
| 12 | (yeni) | Orta | Müştərinin `X-Request-ID` başlığı UUID olmayanda audit sətri səssizcə düşürdü | Başlıq yalnız UUID olarsa qəbul olunur; audit həmişə yazılır |
| 13 | CAB-C01 | Orta | Qurum tələbəsi profildə öz ad/soyadını dəyişə bilirdi; ad transkriptə, arayışa, sertifikata düşür; köhnə ad heç yerdə qalmırdı | Tələbə adı yalnız RİM-dən dəyişir; dəyişiklik köhnə/yeni dəyərlə audit olunur |
| 14 | EXAMSCORE-04 | Aşağı | 25 % nəticəsi və apellyasiyası kampusdan kənardan yazıla bilirdi | Daxili şəbəkə tələbi |
| 15 | EXAMS-03 | Aşağı | Nəzarətçi zaldakı köhnə (başqa günün) cəhdlərə qeyd/pozuntu yaza bilirdi | Nəzarətçi yalnız gedən və son 12 saatda bitən cəhdləri görür; İM hamısını |
| 16 | CAB-C02 | Aşağı | «Tələbə reyestri» CSV ixracı (təhsil haqqı ilə) audit yazmırdı və view-as-da açıq idi | Audit + view-as bloku |
| 17 | BACKEND-02 | Aşağı | PIN girişində hesab limiti tam enli hərf və ya e-poçtla keçilirdi | Limit hesaba bağlanır |

## 2. Nəzarət: yeni «Dəyişikliklərə nəzarət» bölməsi

Kabinetdə, «İdarəetmə» qrupunda, yalnız oxu üçündür. Bu bölmə heç bir xananı dəyişmir, yalnız diqqət tələb edən halları göstərir. Açar: `oversight.view`. Kimlərdə var:
- RİM rəhbəri (`*` ilə);
- qəyyum;
- monitorinq şöbəsinin müdiri və əməkdaşı (miqrasiya `organizations/0098`).

Rol redaktorundan götürülə bilər.

Qaydalar (hədlər `apps/accounts/services/change_oversight_rules.py → THRESHOLDS`). Yalnız əvvəlcədən yazılmış xananın dəyişməsi sayılır, ilk daxiletmə sayılmır.

| Qayda | Nə vaxt düşür |
|---|---|
| Bir saatda çoxlu düzəliş | Bir şəxs 1 saatda ≥ 40 xananı dəyişib |
| Bir gündə çoxlu jurnal | Bir şəxs 1 gündə ≥ 8 jurnalda xana dəyişib |
| Gecə və ya bazar günü | Dəyişiklik 22:00–07:00 arası və ya bazar günü edilib |
| «Data bərpası» ilə kilidli xana | RİM kilidli xananı dəyişib (hamısı, səbəbi ilə) |
| Kilidli xananı dəyişmə cəhdləri | Sistem bir şəxsin gün ərzində ≥ 10 cəhdini rədd edib |
| «Başqasının adından» yazılmış bal | Sətirdə view-as izi var (əsl icraçı göstərilir) |
| İmtahan balında dəyişiklik | İlk daxiletmədən sonrakı hər dəyişiklik (düzəliş, apellyasiya, 15 dəq., güzəşt); sənədsiz olanlar qeyd olunur |
| Keçid həddini aşan dəyişiklik | Yekun imtahan balı 17-dən aşağıdan yuxarıya qaldırılıb |

Tarix aralığı ən çox 31 gündür. Sorğular yalnız indeksli `AuditLog(organization, created_at)` və `ExamScoreEntry` üzərindən gedir.

Sonrakı addım (istəyə görə): bu qaydalar üzrə gündəlik e-poçt xülasəsi.

## 3. Sahibin qərarı lazım olanlar

1. **EXAMS-02 — oflayn göndərmə bayrağı.**
   - Problem: tələbə brauzerdən `offline_flush=1` göndərib vaxt bitəndən sonra 15 dəqiqə ərzində cavab yaza və ya dəyişə bilir. Brauzerin həqiqətən oflayn olduğunu heç nə yoxlamır.
   - Niyə dəyişmədik: axın 2026-12-05-də «heç nə itməsin» qərarı ilə qurulub.
   - Seçimlər:
     - (a) vaxtdan sonra yalnız əvvəl cavabsız qalmış suallar qəbul olunsun;
     - (b) yalnız serverin həmin cəhd üçün qeydə aldığı bağlantı kəsilməsi olanda qəbul olunsun.
2. **EXAMSCORE-02 — İM əməkdaşının apellyasiya yazısı.**
   - Problem: İM əməkdaşı (`appeal.decide` olmadan) istənilən yazılı balı cari dövrdə «apellyasiya» kimi dəyişə bilir. Sənəd, səbəb və apellyasiya qeydi tələb olunmur.
   - Yeni nəzarət bölməsi bu dəyişiklikləri «sənədsiz» kimi göstərir.
   - Seçimlər:
     - (a) apellyasiya üçün sənəd və ya qeydiyyatdakı apellyasiyaya bağ məcburi olsun;
     - (b) hüquq rol adına yox, açara bağlansın (redaktordan götürülə bilsin).
3. **INFRA-01 — superuser DB parolu.**
   - Problem: DB-nin superuser parolu (`MIGRATION_DATABASE_URL`) bütün tətbiq və celery konteynerlərindədir. Konteyner ələ keçərsə RLS və append-only qoruyucuları keçilir.
   - Düzəliş: parol yalnız miqrasiya addımına verilsin. Bu dəyişiklik deploy skriptinə toxunur, ona görə ayrıca və diqqətlə edilməlidir.
4. **PLAT-05 — ikinci addım.** RİM rəhbəri, rektor və idarə heyəti sədrinin hesabları (`*`) kənardan yalnız parolla daxil olur. Seçim: bu rollar üçün kənardan girişdə e-poçt OTP tələb olunsun.

## 4. Qalan riskler (bu PR-da deyil)

| Risk | Səviyyə | Qısa |
|---|---|---|
| OVERSIGHT-01 | Orta | Xana üzrə strukturlaşdırılmış tarixçə yoxdur (tələbə adla yazılır, id ilə yox) |
| OVERSIGHT-05 | Orta | «Nəzarət» (journal watch) siqnalı yalnız dərs xanalarındandır; Midterm, yekun, güzəşt siqnal vermir |
| INFRA-03 | Aşağı | `app.journal_unlock` GUC-u tətbiq rolu özü yandıra bilir; dondurulmuş xananın DELETE-i qorunmur |
| INFRA-04 | Aşağı | Şifrlənməmiş DB dump-ları ümumi celery worker-ə qoşulub (yalnız tazəlik metrikası üçün) |
| INFRA-05 | Aşağı | nginx-də iki imtahan balı ünvanı (idxal, CSV) xarici zona yoxlamasından keçmir (Django səviyyəsi qoruyur) |
| INFRA-06 | Aşağı | Anonim sorğu nginx-ə 510 MB-a qədər yükü diskə yazdıra bilir |
| INFRA-07 | Aşağı | İki M2M cədvəlində RLS / eyni-təşkilat qoruyucusu yoxdur |
| EXAMSCORE-05 | Aşağı | Jurnalın `resit__` sahəsi tarixçəsiz yazılır (yalnız `final_score.entry` olanlar) |
| JOURNAL-06 | Aşağı | Pəncərə daxilində dərs silinəndə xanalar tələbə siyahısı olmadan silinir |
| JOURNAL-07 | Aşağı | Köhnə semestrlərdə sərbəst iş mövzusu istənilən vaxt silinir (2026/2027-də bağlıdır) |
| JOURNAL-08 | Aşağı | `journal.direct_edit` vahid əhatəsinə baxmır (indi yalnız RİM-dədir) |
| EXAMS-04 | Aşağı | Əl ilə yoxlamada bal imtahanın maksimumunu yoxlamır; rəy dəyişikliyi audit olunmur |
| PLAT-04 | Aşağı | Sual göndərişinin statusu GET ilə dəyişir |
| OVERSIGHT-06/07/08 | Aşağı | Bal auditi «best-effort»-dur. Journal watch hadisələri dəyişdirilə bilir. Təmir skriptləri `.undo` tipində yazır |
| CAB-A01/A02/B01 | Orta | Kabinet: anonim yoxlamada ad axtarışı; layihə/lab fayllarına hər müəllim girişi; anonim sorğuda iki ixracın fərqi ilə bir cavabın tapılması |
| CAB-C03, CAB-A03…A08, CAB-B02…B04 | Aşağı | Kabinetin kiçik boşluqları: starosta heyət kartını görür; lab başlamadan göndərmə; kurs balı auditi; AI kilidi |

## 5. Yoxlanılıb, qaydasındadır (qısa)

- **Jurnal pəncərələri:** q/b və bal 15 dəq., i/e 1 gün, «Data bərpası» yalnız RİM, keçmiş semestr kilidi. DB trigger-i server tərəfdə də qoruyur.
- **İmtahan:** PIN brute-force limitləri; zal/kompüter bağlılığı; vaxt bitəndən sonra cavab yazılmır (EXAMS-02 istisna).
- **İmtahan balı:** idxal yalnız seçilmiş jurnalın siyahısına və FİN + tələbə nömrəsi uyğunluğuna görə işləyir.
- **Fon işləri:** passiv avtodoldurma, Midterm/final körpüləri, boş cəhdlərin bağlanması kilidlərə hörmət edir.
- **Data-ops:** prod-data-ops `APPLY` təsdiqi və backup tələb edir. Əmr adı və arqument yeridilə bilmir.
- **Ümumi:** ixracda formula neytrallaşdırma; IP saxtalaşdırma ilə limitlər keçilmir.
