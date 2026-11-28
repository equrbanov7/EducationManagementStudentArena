# Audit tapıntıları

27 noyabr 2026. Prioritet təsirin ciddiliyini, status isə auditdə əldə etdiyimiz təsdiqin dərəcəsini göstərir. Təhlükəsizlik üzrə ehtimalların sübutu statik kod icmalıdır.

### B-01 · Yüksək · Təsdiqlənib — eyni tarix və saatda laboratoriya əvəzinə mühazirə sütunu açılır

**Yer və rol.** Elektron jurnal, «Yeni dərs» və davamiyyətin avtomatik saxlanması. Jurnala təyin olunmuş müəllim. `registrar:journal_detail`, `POST action=add_lesson`.

**Adi addımlar.** Bir sintetik jurnalda eyni tarix, eyni 08:30–10:00 vaxtı və eyni müəllimlə üç əvvəldən mövcud sütun yaratdıq. Mühazirə birinci, seminar ikinci, laboratoriya üçüncü yaradılmışdı. Chrome-da müəllim «Yeni dərs»i açdı. Modal «Laboratory» və «08:30–10:00» göstərdi. «Apply» basıldıqda tətbiq həmin saatda dərs olduğunu bildirərək istifadəçiyə açılan sütunda qeydi yazmağı təklif etdi. Ünvanın göstərdiyi cədvəl başlığını DOM-dan oxuduq. Həmin sütundakı tələbənin «q/b» qeydini «i/e» seçdik.

**Gözlənən.** Mövcud uyğun laboratoriya sütununun açılması. Dərsi birmənalı seçmək mümkün olmadıqda açıq seçim tələb olunması. Müəllimin laboratoriya davamiyyətini dəyişməsi.

**Faktiki nəticə.** Brauzerin keçdiyi başlıq `Lecture` oldu. Sonrakı tək UI seçimi ilə verilənlər bazasında mühazirənin davamiyyəti `absent → present` dəyişdi. Seminar və laboratoriya `absent` qaldı. Təkcə «Apply» üç mövcud qeydi dəyişmədi. Eyni saatda yalnız mühazirənin açıldığı əlavə ssenaridə təklif olunan cədvəl slotu laboratoriya idi. Laboratoriya POST-u da 302 ilə mövcud mühazirəni açdı.

**Səbəb.** `apps/registrar/journal_detail_posts.py:171` hər cür `LessonRuleError` üçün eyni istiqamətləndirməni tətbiq edir. `apps/registrar/journal_detail_posts.py:189` yalnız günü və başlanğıc saatını süzüb ən əvvəl yaradılmış dərsi götürür. Növ, alt qrup, müəllimin əhatəsi və seçilmiş slot bu seçimə daxil olmur. `apps/registrar/gradebook_lessons.py:454` istifadəçiyə həmin sütuna yazmağı bildirir.

**Sübut.** Bir müstəqil Chrome axını və üç sintetik tətbiq/DB sınağı. Yeni gözlənti testlərinin üçü də istifadəçinin seçdiyi növ ilə açılan sütunun uyğunsuzluğuna görə uğursuzdur. İstifadəçi sayı və production-da dəyişmiş qeyd sayı ölçülməyib.

**Düzəliş və qəbul şərti.** Toqquşma səhvini ayrıca ayırın. Seçilmiş slot, jurnal, tarix, saat, növ və varsa alt qrup/müəllim əhatəsinə uyğun yeganə görünən sütuna keçin. Birdən çox uyğun sütun və ya heç bir uyğunluq halında səhvi aydın göstərin və müəllimdən sütun seçməsini istəyin. Mövcud üç növün hər birinə təkrar giriş zamanı həm DOM başlığı, həm seçilən davamiyyətin dəyişdirdiyi `LessonMark` həmin növə aid olmalıdır. Əlaqəsiz qayda səhvi başqa sütuna aparmamalıdır.

### UI-06 · Yüksək · Təsdiqlənib — Laboratoriyanı dərhal bitirəndə yazılmış cavablar qiymətləndirilən təqdimatdan kənarda qalır

Tələbə → kurs → nəşr olunmuş laboratoriya; müəllim → təqdimatı qiymətləndirmə. Müəllim kursda bir cəhdlik laboratoriya yaratdı, bir bloka iki sual idxal etdi. Tələbə A hər iki sahəni doldurub dərhal «Bitir» və təsdiq düyməsini sıxdı. Chrome yekun sorğuya HTTP 200 aldı, tətbiq təqdimatı qeyd etdi. Sonradan müəllim onu qiymətləndirə bildi. PostgreSQL-də birinci cəhddə **0/2 bağlı cavab** var idi. Hər iki dəqiq mətn istifadəçinin təqdim etmədiyi ikinci cəhddə `is_draft=true, submission_id=NULL` kimi yazılmışdı. Eyni laboratoriyada tələbə B iki sahəni eyni qaydada doldurdu, bu dəfə hər sahədən sonra adi avtosaxlama sorğusunun **HTTP 200/success=true** cavabı gözlənildi. «Bitir» HTTP 200 qaytardı; birinci cəhddə **2/2 bağlı cavab**, hər ikisi `is_draft=false` idi.

Brauzer 800 ms-lik gözləmə ilə avtosaxlama planlaşdırır. Yekun sorğu həmin saniyədə sahələri `FormData` ilə göndərir, lakin server cavab mətnlərini oradan saxlamır; o anda bazada olan cari qaralamaları təqdimata bağlayır. Gecikən avtosaxlama artıq növbəti cəhd nömrəsini hesablayır. `apps/labs/static/labs/js/lab_detail.js:217`, `:305`, `apps/labs/views/student/submissions.py:49`, `:138`, `apps/labs/lab_submission_service.py:117`. Yekun POST mövcud cavab və əlavələri əhatə etməklə konkret cəhdi atomik saxlamalı və bağlamalıdır. Avtosaxlama açıq cəhd identifikatoruna bağlanmalı, bağlanmış cəhd üçün köhnə sorğu yeni qaralama yaratmamalıdır. Eyni mətnlər ilə dərhal təsdiq və əvvəlcədən tamamlanmış avtosaxlama hər iki halda birinci cəhddə 2/2 cavab saxlamalıdır.

### B-03 · Yüksək · Təsdiqlənib — laboratoriya sualının silinməsi qiymətləndirilmiş tələbə cavabını da silir

**Yer və rol.** Müəllimin «Laboratoriya → Blokları idarə et» səhifəsi və qiymətləndirmə ekranı. Tələbənin təqdim etdiyi iş təsirlənir. `labs:delete_question`, `labs:grade_submission_page`.

**Adi addımlar.** Müəllim blok və 10 ballıq sual yaratdı. Tələbə ona ayrılmış sualı açdı, cavab yazıb saxladı və işi göndərdi. Müəllim həmin cavaba 7 bal verdi. Göndərilmiş yekun cavabın sayı 1, təqdimatın vəziyyəti «graded» idi. Müəllim sualı silmə əməliyyatını icra etdi.

**Gözlənən və faktiki nəticə.** Gələcək tapşırıqlardan sual çıxarılanda əvvəl qiymətləndirilmiş işin mətni və balın əsası oxuna bilməlidir. Silmə `200, success=true` qaytardı. PostgreSQL-də yekun cavabların sayı 1-dən 0-a endi. Təqdimat «graded / 7.00» qaldı, amma müəllimin qiymətləndirmə səhifəsinin cavabında tələbənin mətni yox idi. Təsdiq mətni sadəcə «Bu sual silinsin?» göstərir.

**Səbəb və təsir.** `apps/labs/views/teacher/questions.py:113` sualı birbaşa silir, `apps/labs/models/assignment.py:236` sualın cavablarına kaskad silinmə qoyur. Nəticədə yekun balı əsaslandıran cavab və balın sual üzrə təfərrüatı itir, sonrakı baxış və apellyasiya çətinləşir.

**Təklif və qəbul.** İstifadə edilmiş sualı gələcək təyinatlar üçün arxivləşdirin və köhnə versiyasını təqdimatla saxlayın, yaxud tarixçə mexanizmi hazır olana qədər həmin silməni izahlı rədd edin. Əhatə edən blok silinərkən də eyni şərti tətbiq edin. Tələbənin cavabı, sual mətni, sual üzrə bal və yekun qiymət sonradan müəllim və tələbə tarixçəsində yenidən açılmalıdır. Sintetik HTTP və DB izi [DB müqayisəsi](evidence/melumat-butovluyu.tsv), `case=delete_used_question`. Chrome-da ayrıca qiymət ekranında cavab mətni əvvəlcə görünürdü. «Delete → Delete this question? → Confirm» kliklərindən sonra qiymət ekranı «0 questions / No answers found / Graded» göstərdi.

### B-02 · Yüksək · Təsdiqlənib — sual sayı dəyişmədən saxlananda tələbənin başladığı laboratoriya sualı dəyişir

**Yer və rol.** Müəllim «Laboratoriya → Blokları idarə et» səhifəsində tələbə başına sual sayını saxlayır. Tələbə `labs:lab_detail` və `labs:auto_save_answer` istifadə edir. Müəllim əməliyyatı `labs:update_questions_per_student`.

**Gözlənən.** Seçim dəyəri dəyişməyəndə əvvəlki tapşırıq və onun saxlanmış cavabı tələbənin ekranında qalır.

**Adi addımlar və faktiki nəticə.** Bir dərc edilmiş sintetik laboratoriyanın bir blokunda 10 sual, tələbə başına 1 sual təyin edildi. Tələbə səhifəsini açıb ona verilmiş suala cavab yazdı, avtomatik saxlama uğurlu oldu. Müəllim 1 dəyərini dəyişmədən «Saxla»ya basdı, tətbiq 302 qaytardı. Tələbənin yenilənmiş HTML-ində yeni sual göründü, əvvəlki sual yoxa çıxdı. PostgreSQL-də qaralama əvvəlki suala bağlı qaldı, lakin həmin sual artıq tələbəyə ayrılmış suallar arasında deyildi. İlk sınaqda tək klik kifayət etdi. Təsadüfi seçim həqiqidir və bəzi kliklərdə eyni sual da seçilə bilər.

**Təsir, səbəb və təklif.** Başlanmış işdən davam etmək çətinləşir. `apps/labs/views/teacher/blocks.py:149` bütün təyinatları yenidən bölüşdürür. `apps/labs/models/assignment.py:128` həqiqi təsadüfi seçir, `:131` əvvəlki əlaqələri əvəz edir. `apps/labs/views/student/endpoints.py:55` həmin cari dəsti göstərir. Eyni dəyərə təkrar POST-u yazısız tamamlayın. Həqiqi limit dəyişikliyində artıq cavabı və ya təqdimatı olan təyinatlar üçün versiya/aydın yenidən təyinat qaydası tətbiq edin. Eyni limiti iki dəfə saxlayıb tələbənin sualını və mövcud cavabını UI və DB-də yoxlayın. [DB müqayisəsi](evidence/melumat-butovluyu.tsv), `case=same_limit_redraw`.

### REL-01 · Yüksək · Təsdiqlənib — Celery e-poçt işini qəbul edib silir

İstifadəçi adı dəyişdirilən hesab, HR əməkdaşı və müqavilə alan işçi, yeni bloq yazısının abunəçisi təsirlənir. E-poçt seçimi aktiv olduqda normal əməliyyat istifadəçi adını dəyişdirmək, müqaviləni göndərmək və ya abunəçi olan bloqda yeni yazını dərc etməkdir. Producer uyğun işi növbəyə qoyur. Təzə worker 33 elan edilmiş tətbiq işindən 29-nu qeydiyyata alır, dördü də `core.email_tasks` modulundadır və siyahıya düşmür. Normal Celery worker-i və ayrıca producer prosesi ilə göndərilən bir nümunə məktub üçün worker hazır vəziyyətindən sonra `Received unregistered task` və `ignored and discarded` yazdı. SMTP-yə keçid baş vermədi. HR kabineti bu vəziyyətdə də istifadəçiyə müqavilənin e-poçtla göndərildiyini bildirir. İstifadəçi adının dəyişməsi və HR bildirişinin kabinetdə qalan hissəsi ayrıca saxlanır. Test konfiqurasiyası əvəzinə production settings, ayrıca fayl brokeri və locmem poçt backend-i işlədildi. Əsas giriş OTP-si sinxron yoldadır. `config/celery.py:41`, `core/email_tasks.py:198`, `apps/accounts/services/username_change_notify.py:73`, `apps/hr_contracts/services/notify.py:126` və `:143`, `apps/blog/signals.py:180`, `apps/accounts/services/auth.py:297`. Celery imports siyahısına modulu əlavə etmək, worker reyestrinə release sınağı qoymaq və e-poçt statusunu həqiqi çatdırılma ilə tutuşdurmaq lazımdır. Sintetik worker sınağında bir mesajın locmem backend-ə yalnız bir dəfə çatdığı yoxlanmalıdır.

### SEC-01 · Yüksək · Təsdiqlənib — Worker xətası məktubun məzmununu loqa yazır

Fon məktubları, müqavilə alan işçi, istifadəçi adı dəyişən hesab və abunəçilər. Lokal production-settings worker-də REL-01 zamanı xəta qeydi mesajın bütün gövdəsini və başlıqları çıxardı. İdarə olunan saxta ünvan loqda açıq göründü. Əsl göndəriş kontraktı HR şablonuna müqavilə nömrəsi, vəzifə, varsa qeyd, ad və adres ötürür. Nəticədə həmin məlumatların əməliyyat loqlarına əlavə olunma riski var. Production loqları araşdırılmayıb. `apps/hr_contracts/services/notify.py:126`, `:147` və `:151`, `apps/accounts/services/username_change_notify.py:76`, `config/settings/production.py:380` və `config/settings/production.py:401`, `config/celery.py:38`. Django-nun maskalama filtrini worker logger-lərində də qüvvəyə mindirin. Növbədə məzmun əvəzinə e-poçt tapşırığının daxili identifikatorunu daşıyın, xəta qeydinə yalnız tapşırıq tipi və korrelyasiya identifikatorunu yazın. Təhlükəsiz yoxlama üçün sintetik markerin worker xəta loquna düşmədiyini təsdiqləyin.

### SEC-04 · Yüksək · Ehtimal — Deaktiv rolun hüquqları bəzi qərar yollarında qala bilər

Təşkilat inzibatçısı və vaxtilə rol verilmiş əməkdaş. Rol söndürüldükdə gözlənti həmin rola bağlı hüquqların dayandırılmasıdır. Admin əməliyyatı yalnız `Role.is_active` sahəsini yeniləyir. Bəzi üzvlük sorğuları həmin bayrağı yoxlamır və middleware üzvlüyün rolundakı hüquqları birləşdirir. İmtahan statistikası ixracının worker sorğusunda da yalnız üzvlüyün aktivliyi və rol adı yoxlanır. Halbuki digər əhatə hesablayıcısı deaktiv rolları çıxarır. Bu uyğunsuzluq statik qaydada təsdiqlənib. Səhifədən və ya saxlanılan məlumatdan faktiki icazəsiz çıxış yoxlanmayıb. `apps/organizations/admin.py:294`, `apps/organizations/middleware.py:81` və `:352`, `apps/organizations/services.py:39`, `apps/organizations/scoping.py:143`, `apps/exams/export_registry.py:89`. Mərkəzi icazə həllində rolun, üzvlüyün və təşkilatın aktivliyini birlikdə tələb edin. Qəbul meyarı üçün sintetik icazə matrisində aktiv rola uyğun icazə, deaktiv rol üçün boş hüquq dəsti və gözləyən ixrac üçün rədd cavabı nəzərdə tutun.

### B-04 · Orta · Təsdiqlənib — ortadakı sual silindikdə yeni laboratoriya sualı təkrar nömrə alır

**Yer və rol.** Müəllim, «Laboratoriya → Blokları idarə et», `labs:create_question`, `labs:delete_question`, `labs:manage_blocks`.

**Gözlənən və adi addımlar.** Blokda üç sual yaradın, ikinci sualı silin, dördüncü mətnlə yeni sual yaradın. Hər sətirin nömrəsi istifadəçinin konkret sualı seçə bilməsi üçün fərqli olmalıdır.

**Faktiki nəticə və təsir.** PostgreSQL-də nömrələr 1, 3, 3 oldu. Müəllim səhifəsinin HTTP 200 cavabında iki ayrı sual üçün «3» göstərildi. Eyni nömrəyə görə tapşırığı izah etmək və hansı sualın redaktə edildiyini yoxlamaq çətinləşir.

**Səbəb, təklif və yoxlama.** `apps/labs/views/teacher/questions.py:53` növbəti sıra üçün blokdakı sayın üzərinə 1 gəlir, `apps/labs/templates/labs/manage_blocks.html:141` saxlanmış nömrəni göstərir. Yeni sıra nömrəsini blok sətri kilidi altında mövcud maksimumdan ayırın və blok daxilində unikallığı bazada qoruyun, yaxud silmədən sonra ardıcıl nömrələməni atomik yeniləyin. Ortadan silmə, təkrar əlavə və eyni vaxtda iki əlavədən sonra ekranda bütün nömrələri yoxlayın. [DB müqayisəsi](evidence/melumat-butovluyu.tsv), `case=delete_middle_and_add`.

### B-05 · Orta · Təsdiqlənib — PostgreSQL-in C kollasiyasında böyük və kiçik hərflə yazılan eyni fakültə iki dəfə yaranır

**Yer və rol.** Struktur reyestri, fakültə əlavə et, tədris şöbəsinin müdiri. `organizations:structure_unit_action` əməliyyatının dəqiq resolver adı HTTP izindədir, POST `save_unit`.

**Gözlənən və faktiki nəticə.** Əvvəl «Yeni fakültə», sonra «yeni FAKÜLTƏ» yaradıldıqda ikinci əməliyyat 400 və `name_taken` qaytarmalıdır. Mövcud repo testi də bunu tələb edir. Ayrı sintetik yoxlamada hər iki POST 200 qaytardı və eyni təşkilatda hər iki aktiv sətir DB-də oxundu. Eyni fakültənin iki struktur vahidi kimi istifadəsi mümkündür.

**Səbəb və əhatə.** `apps/organizations/structure_registry_unit_actions.py:87` ad bərabərliyini `apps/organizations/name_matching.py:12` üzərindən `iexact` ilə yoxlayır. Hərf çevirməsi bazanın lokalından asılıdır. Bu bazanın `datcollate=C`, `datctype=C` parametrləri təsdiqlənib. Verilənlər bazasında həmin iki mətn üzərində ayrıca müqayisədə C kollasiyası fərqli, ICU `und-x-icu` eyni nəticə verdi. Production lokalı yoxlanmayıb.

**Təklif və qəbul.** Dəstəklənən bazalar üzrə vahid, Azərbaycan əlifbasını nəzərə alan ad normallaşdırması tətbiq edin. Eyni təşkilat və vahid növü üzrə normallaşmış aktiv adın unikallığını bazada qoruyun. `apps/accounts/tests/test_org_units_sections.py:210` və əlavə iki-POST/DB testi [DB müqayisəsi](evidence/melumat-butovluyu.tsv) bunun qəbul sınağıdır. Həm C, həm də UTF-8 ICU lokalı ilə yoxlayın.

### DR-01 · Orta · Təsdiqlənib — Aylıq bərpa yoxlaması lokal DB nüsxəsini əhatə edir

Əməliyyat heyəti və əlavə fayllara ehtiyacı olan iş axınları. Avtomatik drill lokal PostgreSQL dump-ını geri yükləyib cədvəlləri sayır. Uzaq şifrəli arxivdən və media fayllarından geri dönmə həmin workflow-un əhatəsindən kənarda qalır. Avtomatik bərpa sınağı keçsə də, qoşmaların bərpa oluna biləcəyinə dair icra sübutu yaranmır. `.github/workflows/prod-restore-drill.yml:69`, `scripts/ops/restore_drill.sh:223`, `scripts/ops/offsite_backup.sh:208`. Bu auditdə yalnız sintetik 243 cədvəlli sxem, bir hesab, bir təşkilat və bir test miqrasiya markeri ilə 2 194 151 baytlıq dump işləndi. Bərpa 7 s, say yoxlamaları daxil 8 s, scratch bazası sonda silindi. Production RTO/RPO, media və offsite bərpası ölçülməyib. Ayrı test anbarında DB və test qoşmasını bərpa edib hash-ləri və tətbiqdən açılmanı yoxlayan planlı drill əlavə edin.

### PERF-01 · Orta · Təsdiqlənib — üzvlük reyestrinin rol filtri hər əlavə rol üçün ayrıca sorğu göndərir

Superadmin Django idarəetmə panelində üzvlüklər siyahısını açır. Üzvlük sətirlərini və filtrləri sabit saxladıq. Rol sayı 176-dan 296-ya qalxdıqda təşkilatın ilkin açarla oxunması 205-dən 325-ə yüksəldi. Ümumi SQL sayı ilk sorğuda 253, sonrakı iki sorğuda 366 və 366 oldu. MembershipAdmin rol filtrini qurarkən hər rolun mətn təsviri əlaqəli təşkilatın adını oxuyur. apps/organizations/admin.py:312, apps/organizations/models.py:518. Rol seçimlərini təşkilatla birlikdə yükləyin və ya filtr üçün əvvəlcədən hazırlanmış ad qaytarın. 120 rol əlavə ediləndə göstərilən üzvlərin və sorğu sayının sabit qalmasını yoxlayın. [Sorğu qrupları və vaxtlar](evidence/admin-olcusu.tsv)

### REL-02 · Orta · Təsdiqlənib — Vaxt həddində ikinci cihaz bildirişi itirir

Mobil tətbiqə iki aktiv cihaz bağlayan alıcı. Adi axın kabinet bildirişinin yaradılması və push göndərişidir. Hər qeydiyyatlı, susdurulmamış cihaz bir bildiriş almalıdır. Saxta provayder və idarə olunan saatla 150 saniyəlik büdcə eyni bildirişin iki cihazı arasında dolduqda 2 aktiv cihazdan 1 göndəriş və 1 uğur tarixi qeydə alındı, qalan cihaz üçün 0 iş növbəyə əlavə edildi. Daxili kabinet bildirişi qalır. Səbəb davam növbəsinin `(bildiriş, cihaz)` əvəzinə yalnız başlanmış bildirişləri çıxmasıdır. `apps/notifications/push/dispatch.py:162`, `:165`, `:195`. Davam nöqtəsini bildiriş-cihaz cütü üzrə saxlayın. İki cihazlı regressiya testində ikinci partiyadan sonra hər cihazın bir çatdırılmasını tələb edin.

### REL-03 · Orta · Təsdiqlənib — Xülasə yaranmadığı halda müəllim xəbərdar edilmiş sayılır

Fənn qovluğunda tələbə işi təqdim edir, müəllim kabinetində yeni iş xülasəsini gözləyir. Bildiriş xidmətinin bir dəfəlik süni nasazlığında təqdim edilmiş sətirdə `teacher_notified_at` doldu. Növbəti, məcburi xülasə icrası 0 qaytardı və müəllimin bildiriş qutusunda uyğun 0 sətir qaldı. Təhvilin özü saxlanıb. Xidmət bildiriş yaradılmasını commit sonrasına keçirir, xətanı tutur, lakin xəbərləndirmə nişanını çatdırılmadan əvvəl yazır. `apps/subject_folder/services/notify.py:75`, `:78`, `:218`, `:243`. Bildirişi və xəbərdarlıq nişanını vahid tranzaksiyada yazın və ya uğursuzluğu təkrar sınayan davamlı növbə yaradın. Müvəqqəti xətadan sonra düzələn növbəti cəhddə 1 bildiriş və 1 tarix olmalıdır.

### REL-04 · Orta · Təsdiqlənib — Gözləmə zalında iki açıq pəncərədən birini bağlayan tələbə nəzarətçidə ayrılmış görünür

Final imtahanının gözləmə zalında bilet sahibi tələbə və zal nəzarətçisi. Eyni hesab və eyni bilet ilə iki pəncərə açılır, sonra bir pəncərə bağlanır. Qalan pəncərə canlı olduğu müddətdə tələbə monitorda qoşulmuş görünməlidir. Sintetik PostgreSQL, Redis cache və Channels ilə ilkin monitor göstəricisi `true` oldu, birinci bağlantı bağlanan kimi nəzarətçi `student_disconnected` aldı və eyni tələbənin monitor sətrində `connected=false` oldu. Açıq ikinci pəncərənin heartbeat-i bunu `true` etdi. Kod bilet üzrə vahid presence açarını hər disconnect-də silir. Həmin anda imtahanın başlanğıc sayına təsir ehtimalı var, çünki start əməliyyatı bu xəritəni oxuyur. `apps/exams/consumers.py:316`, `apps/exams/services/final_center/presence.py:35`, `apps/exams/services/final_center/monitor.py:117`, `apps/exams/services/final_center/sessions.py:121`. Hər bağlantı üçün ayrıca vaxtı bitən qeyd saxlayın və son canlı bağlantı bağlananda ayrılma hadisəsi göndərin. İki tablı qəbul sınağında birincini bağlayandan sonra monitor və start sayğacı 1 qalmalıdır.

### SEC-02 · Orta · Ehtimal — İki təşkilatda dərs deyən müəllimin xülasələri birləşə bilər

Fənn qovluğunda eyni müəllim iki təşkilatda təhvil gözləyir. Dövri iş bütün təşkilatlar üzrə xülasə qurur, qruplaşdırma yalnız alıcının ID-si ilədir. Xülasəyə ilk sətirin təşkilat ID-si verilir. Bir təşkilatdakı son bildiriş vaxtı digərinin də göndərilmə vaxtına təsir edə bilər. Təsir başqa təşkilatın iş adının eyni müəllimin yanlış kabinet kontekstində görünməsi ehtimalıdır. Başqa şəxsin məlumat əldə etməsi sübut edilməyib. `apps/subject_folder/tasks.py:62`, `apps/subject_folder/services/notify.py:215`, `:229`, `:237`. Qruplaşdırmanı və fasilə yoxlamasını təşkilat və alıcı cütü ilə məhdudlaşdırın. Hərəsində fərqli sintetik tapşırıq olan iki təşkilat üçün iki ayrıca xülasənin yaradılması qəbul meyarıdır.

### SEC-03 · Orta · Təsdiqlənib — Python lock fayllarında vaxtı keçmiş təhlükəsizlik istisnaları

Bütün backend və CI mühiti. Production lock-da 96, test lock-da 109 paket `pip-audit 2.10.0` ilə istisnasız yoxlanıb. Hər iki siyahıda yalnız Twisted 26.4.0 üçün eyni 8 təhlükəsizlik elanı çıxdı. CI onların hamısını açıq istisna edir. Əvvəlki əsaslandırma növbəti sabit buraxılışı gözləməyi tələb edir. Twisted 26.10.0 30 oktyabr 2026-da dərc olunub. Ayrı müvəqqəti siyahıda bu versiya üzrə eyni skaner 0 elan qaytardı. EMSArena-da istismar və ya konkret modulun əlçatanlığı təsdiqlənməyib. `requirements/production.lock:1194`, `requirements/test.lock:1544`, `.github/workflows/_security.yml:86` və `:94`. Uyğunluq sınaqlarından sonra lock-ları yeniləyin, köhnələn istisnaları çıxarın. `pip-audit` və Channels/Daphne inteqrasiya sınaqlarını yenidən işlədin. [Twisted 26.10.0 buraxılışı](https://pypi.org/project/Twisted/26.10.0/).

### UI-01 · Orta · Təsdiqlənib — Əlaqə səhifəsindəki iki WhatsApp keçidi nümunə nömrəsini açır

Açıq əlaqə səhifəsini aktiv etmiş təşkilatın qonağı. `/contact/` səhifəsində WhatsApp kartına və sosial nişanın keçid ünvanına baxın. Hər ikisində eyni sıfırlardan ibarət ünvandır, birinci kart onu ən sürətli cavab kanalı kimi göstərir. Gözlənti təşkilatın təyin etdiyi nömrədir. Brauzerdə mobil və masaüstü DOM, HTTP 200 və şablon eyni nəticəni verdi. WhatsApp xidmətinə sorğu göndərilmədi. `apps/contact/templates/contact/contact.html:47`, `:54`. Nömrəni təşkilat konfiqurasiyasından oxuyub doğrulayın, boş olduqda hər iki keçidi gizlədin. Qeydiyyatın bağlı olduğu quruluşda kontakt səhifəsinin ayrıca aktivləşdirilməsi tələb olunur.

### UI-03 · Orta · Təsdiqlənib — Əlaqə formasında bir dəfə nəzərdə tutulan göndərişdən iki qeyd yaranır

`/contact/`, qonaq. Ad, sintetik e-poçt və düzgün mətn daxil edib “Göndər” düyməsini iki dəfə sıxın. Playwright klikləri 90 ms ara ilə icra etdi, hər HTTP cavabının brauzerə çatması 700 ms gecikdirildi. İki POST serverə çatdı, PostgreSQL-də eyni e-poçt və dəqiq eyni məzmun üçün iki qeyd yarandı. Nəzarət sınağında tək klik və refresh bir qeyd yaratdı, qısa etibarsız mesaj saxlanmadı. Təkrar müraciətlər iş növbəsinə əlavə olunur. `apps/contact/templates/contact/contact.html:147`, `apps/contact/views.py:109`, `apps/contact/services.py:222`. Formaya hər açılış üçün birdəfəlik göndəriş açarı, serverdə atomik deduplikasiya və brauzerdə in-flight düymə bloklaması əlavə edin. Eyni açarla iki paralel sorğu bir yazı yaratmalı, müstəqil yeni müraciət saxlanmalıdır.

### UI-04 · Orta · Təsdiqlənib — Məlumatsız filtr klaviatura fokusunda adsız düyməyə çevrilir

Rektor, `/accounts/profile/?section=accounting`; semestri olmayan sintetik təşkilat. Semestr filtrinə Tab ilə keçin. Brauzerdə 324×34 piksel, fokus qəbul edən, aktiv, accessible name-i boş açılan düymə var. Onun əsasındakı `select[name=ac_semester]` sıfır variant göstərir. Beləliklə, ekran oxuyucusu filtrin nə etdiyini deyə bilmir və ümid edilən seçim əlçatan deyil. HR analitikası və laboratoriya qrupları bölmələrində də mobil tarama eyni sinifdə adsız düymə tapdı. `static/js/bootstrap_select.js:110`, `:274`, `apps/accounts/templates/accounts/profile/sections/accounting/_filters.html:20`. Yeni düyməni native sahənin label və ya aria-labelledby mətni ilə bağlayın, seçim olmadıqda səbəbi göstərib düyməni deaktiv edin. Boş və dolu select üçün klaviatura və accessible-name sınağı qoyun.

### ADM-01 · Aşağı · Təsdiqlənib — admin sual formalarının sağındakı sahələr ekranın kənarına çıxır

Superadmin test sualı və proqramlaşdırma sualı yaratma formalarını açır. 1 440 px masaüstü pəncərəsində sənədin eni uyğun olaraq 1 616 və 2 002 px oldu. Variantın düzgünlüyü və proqramlaşdırma testinin balı kimi sahələr sağ sərhəddən kənarda idi. TabularInline cədvəllərinin valideyn elementi üfüqi daşmanı bütün sənədə ötürür. apps/exams/admin.py:30, :36, :78 və :126. Cədvələ lokal üfüqi sürüşdürmə və ya dar ekran üçün şaquli forma verin. Hər iki ölçüdə son sahəyə klaviatura ilə çatmağı və bütün sənədin enini yoxlayın.

### CRS-01 · Aşağı · Təsdiqlənib — kurs mövzusunun iki birbaşa ünvanı HTTP 500 qaytarır

Kurs sahibi öz kursunda mövzu əlavə etmə və mövcud mövzunu redaktə etmə ünvanını ayrıca tabda açır. Hər iki GET TemplateDoesNotExist ilə 500 qaytardı. CreateView və UpdateView standart GET-i qəbul edir və mövcud olmayan courses/coursetopic_form.html şablonunu axtarır. Modalın etibarlı POST-u 200 verdi və mövzu bazada yarandı. apps/courses/urls.py:60 və :62, apps/courses/views/teacher/topics.py:30 və :79. Modal sonluqları üçün GET zamanı kurs səhifəsinə yönləndirmə və ya aydın 405 cavabı təyin edin. Hər iki GET və modal POST eyni sınaqda yoxlanmalıdır.

### QA-01 · Aşağı · Təsdiqlənib — qrup yaratma səhifəsinin E2E testi yazma ünvanını açır

Brauzer testi qrup yaratma formasını yoxlamaq üçün /exams/groups/create/ ünvanına GET göndərir. Bu ünvan yalnız POST üçündür. Chrome-da naviqasiya HTTP cavab xətası ilə dayandı. Bu paketdə 31 sınağın 30-u keçdi. tests/e2e/test_course_workflows.py:23 və :108, apps/exams/urls.py:320, apps/exams/views/teacher/groups.py:276. Formanı qrup yaratma icazəsi olan hesabla create_student_group route-undan açın və forma elementini yoxlayın. POST-u ayrıca çağırıb yaradılmış qrupun bazada olmasını təsdiqləyin.

### UI-02 · Aşağı · Təsdiqlənib — Dörd xarici dildə imtahan və dil qrupu əməliyyatlarının üç mətni Azərbaycanca qalır

İmtahan Mərkəzi əməkdaşı və dil qruplarını idarə edən jurnal heyəti. Xarici dili seçib tamamlanmış biletin təkrar cəhd düyməsinə, davam edən cəhdin xəta mesajına və jurnalın dil qrupu keçidinin izahına baxın. İngilis, rus, türk və alman dilləri üçün hazır MO kataloqları üç çağırışın hər birinə orijinal Azərbaycan mətni qaytarır. İngilis, rus, türk və alman interfeysinin həmin hissəsi qarışıq dildə göstərilir. `apps/exams/templates/exams/exam_center/session_detail.html:96`, `apps/exams/services/final_center/ticket_reopen.py:32`, `apps/registrar/templates/registrar/partials/_language_cohort_manage_entry.html:2`. Reponun `check_i18n_catalogs.py --report` yoxlaması üç çatışmayan mənbə açarını göstərir. Bütün dillərdə müvafiq kontekstləri PO kataloqlarına əlavə edib MO fayllarını yenidən yığın. Əməliyyatların hər dil üçün brauzer icrası aparılmayıb.

### UI-05 · Aşağı · Təsdiqlənib — Yeni qonaq sessiyası saxlanmış əlaqə təsdiqi keçidində göndərmə uğuru görür

`/contact/?sent=1`, qonaq. Uğurlu göndərişdən sonra brauzerdəki ünvanı kopyalayıb ayrıca təzə qonaq sessiyasında açın. Yeni sessiyada forma doldurulmadan “Mesajınız göndərildi!” və cavab vədi göstərildi. Təsdiq yalnız ünvanın `sent=1` parametrindən qurulur. Gözlənti təsdiqin real göndərişə və onu edən sessiyaya bağlanmasıdır. `apps/contact/views.py:129`, `:135`, `apps/contact/templates/contact/contact.html:74`. Uğurlu yazıdan sonra sessiyaya bağlı receipt və ya bir dəfəlik Django mesajı istifadə edin; saxlanmış linki başqa sessiyada açanda ümumi formanı göstərmək üçün reqressiya testi əlavə edin.

[HTTP və DB ölçmələri](evidence/performans.tsv) · [Jurnal və laboratoriya təsdiqləri](evidence/melumat-butovluyu.tsv) · [Brauzer sınaqları](evidence/interaktiv-axinlar.tsv) · [Laboratoriya təhvilinin vaxtları](evidence/lab-tehvil.tsv) · [Müdafiə sınaqları](evidence/mudafie.md)
