"""«Layihə idarəetməsi: Agile, Scrum və rəqəmsal layihələr» kursunun sertifikat imtahanı — 55 sual.

Format: ``(sual, [4 variant], düzgün_indeks)``. Suallar 8 modul üzrə qruplaşdırılıb (şərhlərdə nömrə); hər sualda
yalnız bir düzgün cavab var. Variantların sırası seed zamanı deterministik qarışdırılır.
"""

QUESTIONS = [
    # ── 1. Başlanma, nizamnamə, maraqlı tərəflər ────────────────────────────────────────────────────────────────
    (
        "Aşağıdakılardan hansı gündəlik əməliyyat deyil, layihədir?",
        [
            "Universitet üçün yeni elektron kitabxana sisteminin 6 ay ərzində qurulması",
            "Kitabxanada hər gün qaytarılan kitabların qeydə alınması",
            "Serverlərin hər gecə ehtiyat nüsxəsinin çıxarılması",
            "Tələbə müraciətlərinin gündəlik cavablandırılması",
        ],
        0,
    ),
    (
        "Layihə nizamnaməsinin (project charter) əsas funksiyası nədir?",
        [
            "Layihəni rəsmən təsdiqləmək və layihə menecerinə resurslardan istifadə səlahiyyəti vermək",
            "Hər fəaliyyətin dəqiq başlama və bitmə tarixlərini müəyyən etmək",
            "Komanda üzvlərinin gündəlik tapşırıqlarını izləmək",
            "Podratçı ilə bağlanan hüquqi müqaviləni əvəz etmək",
        ],
        0,
    ),
    (
        "Maliyyə prorektorunun layihəyə təsiri böyükdür, lakin gündəlik gedişata marağı azdır. Təsir–maraq "
        "matrisinə görə onunla münasibətdə tövsiyə olunan strategiya hansıdır?",
        [
            "Razı saxlamaq: vaxtaşırı qısa və dəqiq məlumat vermək",
            "Yaxından idarə etmək: hər gün ətraflı hesabat göndərmək",
            "Yalnız müşahidə etmək və heç bir məlumat verməmək",
            "Bütün texniki müzakirələrə və gündəlik iclaslara dəvət etmək",
        ],
        0,
    ),
    (
        "RACI matrisində bir iş üçün neçə nəfər «A» (Accountable — son cavabdeh) ola bilər?",
        [
            "Yalnız bir nəfər",
            "İşi icra edən hər kəs",
            "Ən azı iki nəfər — biri ehtiyat üçün",
            "Məhdudiyyət yoxdur, komanda özü razılaşır",
        ],
        0,
    ),
    (
        "Hansı məqsəd SMART meyarlarına ən yaxşı cavab verir?",
        [
            "1 sentyabr 2027-dək müraciətlərin 90%-ni onlayn qəbul etmək və orta cavab müddətini 3 iş gününə endirmək",
            "Tələbə xidmətlərini mümkün qədər yaxşılaşdırmaq",
            "Yaxın gələcəkdə müasir onlayn müraciət sistemi qurmaq",
            "Müraciətlərin qəbulunu daha sürətli və rahat etmək",
        ],
        0,
    ),
    (
        "Sponsor layihənin müddətini qısaltmağı tələb edir, lakin büdcə və əhatə dəyişməməlidir. «Üçlü "
        "məhdudiyyət» baxımından ən real nəticə hansıdır?",
        [
            "Keyfiyyət və ya risk səviyyəsi təsirlənəcək və bu, sponsora açıq bildirilməlidir",
            "Heç bir təsiri olmayacaq, çünki komanda daha çox çalışacaq",
            "Əhatə dəyişmədiyi üçün müddət öz-özünə qısalacaq",
            "Yalnız layihə menecerinin iş yükü artacaq, layihəyə təsir olmayacaq",
        ],
        0,
    ),
    # ── 2. Əhatə, tələblər, WBS ─────────────────────────────────────────────────────────────────────────────────
    (
        "WBS-də «100% qaydası» nə deməkdir?",
        [
            "Alt elementlər valideyn elementin işini tam və artıq iş olmadan əhatə etməlidir",
            "Hər iş paketi layihə büdcəsinin tam məbləğini göstərməlidir",
            "Layihə 100% bitməyənədək WBS dəyişdirilə bilməz",
            "Bütün komanda üzvləri hər iş paketində iştirak etməlidir",
        ],
        0,
    ),
    (
        "WBS-in ən aşağı səviyyəsində olan, xərci və müddəti etibarlı qiymətləndirilə və idarə edilə bilən element "
        "necə adlanır?",
        ["İş paketi (work package)", "Mühüm nöqtə (milestone)", "Epic", "Nəzarət hesabı (control account)"],
        0,
    ),
    (
        "Sifarişçi iclaslar arasında şifahi olaraq kiçik yeni funksiyalar istəyir, komanda isə onları "
        "qiymətləndirmə və təsdiq olmadan sistemə əlavə edir. Bu hal necə adlanır və düzgün yanaşma hansıdır?",
        [
            "Scope creep; hər dəyişiklik dəyişiklik nəzarəti prosesi ilə qiymətləndirilib təsdiqlənməlidir",
            "Gold plating; komanda bunu davam etdirə bilər, çünki sifarişçi razıdır",
            "Fast tracking; işlər paralel aparıldığı üçün əlavə addım lazım deyil",
            "Proqressiv dəqiqləşdirmə; heç bir sənədləşmə tələb olunmur",
        ],
        0,
    ),
    (
        "Developer sifarişçinin istəmədiyi «gözəl» əlavə animasiyaları öz təşəbbüsü ilə interfeysə əlavə edir. "
        "Bu hal necə adlanır?",
        ["Gold plating", "Scope creep", "Crashing", "Resurs səviyyələndirmə"],
        0,
    ),
    (
        "MoSCoW prioritetləşdirməsində «W» hərfi nəyi bildirir?",
        [
            "Won't have (this time) — bu dəfə edilməyəcək, lakin qeyd olunur",
            "Wish — arzu olunan və mütləq ediləcək",
            "Weekly — hər həftə yoxlanılacaq",
            "Waiting — sifarişçinin cavabını gözləyir",
        ],
        0,
    ),
    (
        "Əhatənin baza xətti (scope baseline) hansı komponentlərdən ibarətdir?",
        [
            "Əhatə bəyanatı, WBS və WBS lüğəti",
            "Layihə nizamnaməsi, büdcə və risk reyestri",
            "Gantt diaqramı, kritik yol və resurs planı",
            "Product Backlog, Sprint Backlog və Increment",
        ],
        0,
    ),
    (
        "Əhatə bəyanatına «istisnalar» (əhatədən kənar olanlar) bölməsi niyə yazılır?",
        [
            "Maraqlı tərəflərin gözləntilərini idarə etmək və sonradan mübahisələrin qarşısını almaq üçün",
            "Büdcəni avtomatik olaraq azaltmaq üçün",
            "Layihənin bütün risklərini aradan qaldırmaq üçün",
            "Komanda üzvlərinin iş saatlarını hesablamaq üçün",
        ],
        0,
    ),
    # ── 3. Cədvəl, kritik yol, Gantt ────────────────────────────────────────────────────────────────────────────
    (
        "Fəaliyyətlər: A (3 gün); B (5 gün, A-dan sonra); C (4 gün, A-dan sonra); D (2 gün, B və C bitdikdən sonra). "
        "Layihənin minimum müddəti və kritik yolu hansıdır?",
        ["10 gün; A–B–D", "9 gün; A–C–D", "14 gün; A–B–C–D", "8 gün; A–B"],
        0,
    ),
    (
        "Fəaliyyətlər: A (3 gün); B (5 gün, A-dan sonra); C (4 gün, A-dan sonra); D (2 gün, B və C bitdikdən sonra). "
        "C fəaliyyətinin ümumi ehtiyat vaxtı (total float) neçə gündür?",
        ["1 gün", "0 gün", "4 gün", "2 gün"],
        0,
    ),
    (
        "Kritik yolda olan fəaliyyət 3 gün gecikərsə (digər şərtlər dəyişməzsə), nə baş verir?",
        [
            "Layihənin bitmə tarixi 3 gün gecikir",
            "Gecikmə ehtiyat vaxtı hesabına udulur, layihə gecikmir",
            "Yalnız həmin fəaliyyətin büdcəsi artır",
            "Kritik yol avtomatik başqa yola keçir və gecikmə olmur",
        ],
        0,
    ),
    (
        "Fəaliyyət üçün nikbin müddət 4 gün, ən ehtimal müddət 6 gün, bədbin müddət 14 gündür. PERT düsturu "
        "(O + 4M + P) / 6 ilə gözlənilən müddət neçə gündür?",
        ["7 gün", "8 gün", "6 gün", "9 gün"],
        0,
    ),
    (
        "Cədvəli qısaltmaq üçün dizayn tam bitmədən proqramlaşdırmaya paralel başlanır. Bu hansı texnikadır və "
        "əsas riski nədir?",
        [
            "Fast tracking; yenidən işləmə (rework) riski artır",
            "Crashing; xərclər heç vaxt artmır",
            "Resurs səviyyələndirmə; müddət həmişə uzanır",
            "Gold plating; keyfiyyət azalır",
        ],
        0,
    ),
    (
        "Gantt diaqramında mühüm nöqtə (milestone) üçün hansı ifadə doğrudur?",
        [
            "Müddəti sıfırdır və mühüm hadisəni (məsələn, «Sistem istifadəyə verildi») işarələyir",
            "Layihədə ən uzun davam edən fəaliyyətdir",
            "Hər həftənin sonunda avtomatik yaranan nəzarət nöqtəsidir",
            "Yalnız büdcə xərclərini göstərən zolaqdır",
        ],
        0,
    ),
    (
        "«Serverin quraşdırılması bitmədən tətbiqin yerləşdirilməsi başlaya bilməz» asılılığı hansı tipdir?",
        [
            "Başa çatma → Başlama (Finish-to-Start)",
            "Başlama → Başlama (Start-to-Start)",
            "Başa çatma → Başa çatma (Finish-to-Finish)",
            "Başlama → Başa çatma (Start-to-Finish)",
        ],
        0,
    ),
    # ── 4. Büdcə, EVM, risklər ──────────────────────────────────────────────────────────────────────────────────
    (
        "Layihədə PV = 50 000 AZN, EV = 40 000 AZN, AC = 45 000 AZN-dir. Layihənin vəziyyəti necədir?",
        [
            "Həm cədvəldən geri qalır (SPI = 0,8), həm də büdcəni aşır (CPI ≈ 0,89)",
            "Cədvəldən qabaqdadır və büdcəyə qənaət edir",
            "Cədvəldən geri qalır, lakin büdcəyə qənaət edir",
            "Cədvələ uyğun gedir, yalnız büdcəni aşır",
        ],
        0,
    ),
    (
        "CPI = 1,25 nəyi göstərir?",
        [
            "Xərclənən hər 1 manata 1,25 manatlıq iş görülüb — büdcəyə qənaət edilir",
            "Layihə büdcəni 25% aşıb",
            "Layihə cədvəldən 25% geri qalır",
            "Layihənin 25%-i tamamlanıb",
        ],
        0,
    ),
    (
        "Server avadanlığının zədələnməsi riskinin maliyyə nəticəsi sığorta və ya zəmanət müqaviləsi ilə başqa "
        "tərəfə keçirilir. Bu hansı risk cavab strategiyasıdır?",
        ["Ötürmə (transfer)", "Qaçma (avoid)", "Azaltma (mitigate)", "Qəbul etmə (accept)"],
        0,
    ),
    (
        "Komanda tanımadığı yeni çərçivə (framework) ilə bağlı gecikmə riskini aradan qaldırmaq üçün layihədə yaxşı "
        "bildiyi texnologiyaya keçir. Bu hansı strategiyadır?",
        [
            "Qaçma (avoid) — riskin mənbəyini plandan çıxarmaq",
            "Ötürmə (transfer)",
            "Qəbul etmə (accept)",
            "Gücləndirmə (enhance)",
        ],
        0,
    ),
    (
        "Hər iş paketinin xərcini ayrıca qiymətləndirib nəticələri cəmləmək hansı qiymətləndirmə üsuludur?",
        ["Aşağıdan-yuxarı (bottom-up)", "Analoq (analogous)", "Parametrik (parametric)", "Yuxarıdan-aşağı (top-down)"],
        0,
    ),
    (
        "Risk reyestrində ehtimal və təsir 1–5 şkalası ilə qiymətləndirilir. Hansı risk birinci növbədə diqqət "
        "tələb edir?",
        [
            "Ehtimal 4, təsir 5 (bal 20)",
            "Ehtimal 5, təsir 1 (bal 5)",
            "Ehtimal 1, təsir 5 (bal 5)",
            "Ehtimal 3, təsir 3 (bal 9)",
        ],
        0,
    ),
    (
        "Ehtiyat fondu (contingency reserve) nə üçün nəzərdə tutulur?",
        [
            "Müəyyən edilmiş risklər baş verdikdə onlara cavab vermək üçün",
            "Layihənin sonunda komanda üzvlərinə mükafat vermək üçün",
            "Əhatəyə sifarişçinin yeni funksiyalarını əlavə etmək üçün",
            "Layihə bitdikdən sonra qalan vəsaiti saxlamaq üçün",
        ],
        0,
    ),
    # ── 5. Agile düşüncə tərzi ──────────────────────────────────────────────────────────────────────────────────
    (
        "Agile manifestinə görə hansı müddəa doğrudur?",
        [
            "Hərtərəfli sənədləşmədən çox işləyən proqram təminatı üstün tutulur",
            "Dəyişikliyə cavab verməkdən çox plana əməl etmək üstün tutulur",
            "Müştəri ilə əməkdaşlıqdan çox müqavilə danışıqları üstün tutulur",
            "Fərdlər və qarşılıqlı əlaqədən çox proseslər və alətlər üstün tutulur",
        ],
        0,
    ),
    (
        "Agile manifestinə görə sənədləşmə haqqında hansı ifadə doğrudur?",
        [
            "Sənədləşmə dəyərlidir, lakin işləyən məhsul ondan daha üstün tutulur",
            "Agile layihədə heç bir sənəd yazılmır",
            "Sənədləşmə işləyən məhsuldan daha vacibdir",
            "Sənədlər yalnız layihənin sonunda bir dəfə yazıla bilər",
        ],
        0,
    ),
    (
        "Hansı halda Agile yanaşma şəlalə modelindən daha uyğundur?",
        [
            "Tələblər qeyri-müəyyəndir və istifadəçi rəyi ilə tez-tez dəyişəcək (məsələn, yeni tələbə mobil tətbiqi)",
            "Tələblər qanunvericiliklə tam sabitlənib və dəyişməyəcək",
            "Bünövrənin tökülməsi kimi geri qaytarılmaz ardıcıl işlər görülür",
            "Nəticə yalnız layihənin sonunda bir dəfə təhvil verilə bilər",
        ],
        0,
    ),
    (
        "İstifadəçi hekayəsi üçün INVEST meyarlarında «T» hərfi nəyi bildirir?",
        [
            "Testable — yoxlanıla bilən, aydın qəbul meyarı olan",
            "Technical — texniki dildə yazılmış",
            "Timeboxed — bir iş gününə sığan",
            "Transferable — başqa komandaya ötürülə bilən",
        ],
        0,
    ),
    (
        "Hansı istifadəçi hekayəsi düzgün formatda yazılıb?",
        [
            "Tələbə kimi imtahan nəticələrimi telefonda görmək istəyirəm ki, universitetə getmədən balımı bilim",
            "Verilənlər bazasına «results» cədvəli əlavə edilsin",
            "Sistem sürətli və rahat olmalıdır",
            "Backend komandası API-ni 10 sentyabradək yazmalıdır",
        ],
        0,
    ),
    (
        "Qəbul meyarlarının «Given / When / Then» formatında «When» hissəsi nəyi təsvir edir?",
        [
            "İstifadəçinin etdiyi hərəkəti və ya baş verən hadisəni",
            "Başlanğıc vəziyyəti (ilkin şərtləri)",
            "Gözlənilən nəticəni",
            "Hekayənin story point qiymətini",
        ],
        0,
    ),
    (
        "Agile prinsiplərinə görə işləyən proqram təminatı necə təhvil verilməlidir?",
        [
            "Tez-tez — bir neçə həftədən bir neçə aya qədər, qısa intervallara üstünlük verməklə",
            "Yalnız layihənin sonunda, bütün funksiyalar hazır olanda",
            "İldə bir dəfə, rəsmi qəbul komissiyası ilə",
            "Yalnız sifarişçi yazılı tələb etdikdə",
        ],
        0,
    ),
    # ── 6. Scrum ────────────────────────────────────────────────────────────────────────────────────────────────
    (
        "Scrum Guide-a görə Product Backlog-un sıralanmasına kim cavabdehdir?",
        ["Product Owner", "Scrum Master", "Developers", "Layihənin sponsoru"],
        0,
    ),
    (
        "Daily Scrum-un maksimal müddəti və əsas məqsədi nədir?",
        [
            "15 dəqiqə; Sprint Goal-a doğru irəliləyişi yoxlamaq və növbəti günün işini uyğunlaşdırmaq",
            "1 saat; rəhbərliyə ətraflı hesabat vermək",
            "15 dəqiqə; Product Backlog-a yeni tələblər əlavə etmək",
            "30 dəqiqə; komanda üzvlərinin fərdi performansını qiymətləndirmək",
        ],
        0,
    ),
    (
        "Scrum Guide-a görə Sprint-in müddəti haqqında hansı ifadə doğrudur?",
        [
            "Bir aydan çox olmayan sabit müddətdir; əvvəlki Sprint bitən kimi növbəti başlayır",
            "İş bitənə qədər lazım olduğu qədər uzadıla bilər",
            "Həmişə düz 2 həftədir",
            "Hər Sprint-in müddəti iş həcminə görə yenidən seçilməlidir",
        ],
        0,
    ),
    (
        "Increment artefaktının öhdəliyi (commitment) hansıdır?",
        ["Definition of Done", "Sprint Goal", "Product Goal", "Velocity"],
        0,
    ),
    (
        "Developers başqa şöbənin server girişini gecikdirməsi səbəbindən işləyə bilmir. Scrum-a görə bu maneənin "
        "aradan qaldırılmasına kim kömək etməlidir?",
        ["Scrum Master", "Product Owner", "Sifarişçi", "Ən təcrübəli developer tək başına"],
        0,
    ),
    (
        "Sprint Review-un əsas məqsədi nədir?",
        [
            "Sprint-in nəticəsini maraqlı tərəflərlə yoxlamaq və növbəti addımları birgə müəyyən etmək",
            "Komandanın iş üsullarını və qarşılıqlı əlaqəsini müzakirə edib təkmilləşdirmək",
            "Növbəti Sprint-in tapşırıqlarını developerlər arasında bölüşdürmək",
            "Hər developerin gündəlik hesabatını dinləmək",
        ],
        0,
    ),
    (
        "Sprint-in ortasında Product Owner yeni vacib funksiya istəyir. Scrum-a uyğun düzgün addım hansıdır?",
        [
            "Funksiya Product Backlog-a əlavə edilib sıralanır; Sprint Goal-a zərər verən dəyişiklik edilmir",
            "Developers cari işi dərhal dayandırıb yeni funksiyanı götürür",
            "Scrum Master tələbi rədd edir və Product Owner-i iclaslardan kənarlaşdırır",
            "Sprint yeni funksiya üçün avtomatik olaraq bir həftə uzadılır",
        ],
        0,
    ),
    # ── 7. Kanban və metrikalar ─────────────────────────────────────────────────────────────────────────────────
    (
        "Kanban lövhəsində «Test» sütununun WIP limiti 3-dür və sütunda artıq 3 kart var. Developer öz işini "
        "bitirib. Nə etməlidir?",
        [
            "Kartı «İcra» sütununda saxlayıb «Test» sütunundakı işlərin bitməsinə kömək etməlidir",
            "Limitə baxmayaraq kartı «Test» sütununa keçirməlidir",
            "Dərhal Backlog-dan yeni iş götürməlidir",
            "«Test» sütununun WIP limitini 5-ə qaldırmalıdır",
        ],
        0,
    ),
    (
        "Komandada orta WIP 12 tapşırıq, orta throughput həftədə 4 tapşırıqdır. Little qanununa görə orta cycle "
        "time təxminən nə qədərdir?",
        ["3 həftə", "48 həftə", "0,33 həftə", "8 həftə"],
        0,
    ),
    (
        "Lead time ilə cycle time arasındakı fərq nədir?",
        [
            "Lead time sorğunun yaranmasından təhvilə, cycle time isə işə faktiki başlanmasından bitməyə qədərdir",
            "İkisi eyni göstəricidir, sadəcə müxtəlif alətlərdə belə adlanır",
            "Cycle time həmişə lead time-dan uzundur",
            "Lead time yalnız Scrum-da, cycle time isə yalnız şəlalə modelində ölçülür",
        ],
        0,
    ),
    (
        "Son üç Sprint-də komanda 18, 22 və 20 story point bitirib. Növbəti Sprint-in planlaşdırılmasında ən "
        "əsaslı tutum hansıdır?",
        [
            "Təxminən 20 story point (orta velocity)",
            "30 story point — komanda daha çox çalışmalıdır",
            "22 story point — həmişə ən yaxşı nəticə əsas götürülür",
            "Velocity planlaşdırmada istifadə olunmur, tutum təsadüfi seçilir",
        ],
        0,
    ),
    (
        "Sprint burndown qrafikində xətt 4 gün ərzində üfüqi qalıb (qalan iş azalmır). Bu nəyə işarə edə bilər?",
        [
            "Komanda maneə ilə üzləşib və ya işlər yarımçıq qalır, bitirilmir",
            "Komanda planlaşdırılandan daha sürətli işləyir",
            "Sprint uğurla, vaxtından əvvəl tamamlanıb",
            "Product Backlog-dan elementlər silinib",
        ],
        0,
    ),
    (
        "Kumulyativ axın diaqramında (CFD) «Test» zolağı zaman keçdikcə genişlənir. Bu nəyi göstərir?",
        [
            "Test mərhələsində iş yığılır — darboğaz yaranıb",
            "Test mərhələsi ən sürətli işləyən mərhələdir",
            "Layihə tamamlanmaq üzrədir",
            "Yeni sorğuların daxil olması dayanıb",
        ],
        0,
    ),
    (
        "Universitetin İT dəstək xidmətinə müraciətlər gün ərzində gözlənilmədən daxil olur və tez həll "
        "edilməlidir. Hansı yanaşma daha uyğundur?",
        [
            "Kanban — fasiləsiz axın və WIP limitləri ilə",
            "Scrum — dəyişməz 4 həftəlik Sprint-lərlə, yeni müraciətlər növbəti Sprint-ə qədər gözləyir",
            "Şəlalə — bütün müraciətlər ilin əvvəlində planlaşdırılır",
            "Gantt diaqramı — hər müraciət üçün ayrıca kritik yol hesablanır",
        ],
        0,
    ),
    # ── 8. Bağlanma, retrospektiva, yekun layihə ────────────────────────────────────────────────────────────────
    (
        "Layihənin bağlanmasında nəticələrin sifarişçi tərəfindən rəsmi qəbulu (sign-off) niyə vacibdir?",
        [
            "Əhatənin yerinə yetirildiyini təsdiqləyir və məsuliyyəti istismar tərəfinə ötürməyə əsas verir",
            "Komandanın məzuniyyətə çıxmasına icazə verir",
            "Risk reyestrini avtomatik olaraq bağlayır",
            "Layihənin büdcəsini artırmağa imkan verir",
        ],
        0,
    ),
    (
        "Öyrənilmiş dərslər (lessons learned) haqqında hansı yanaşma ən düzgündür?",
        [
            "Layihə boyu mütəmadi toplanır, sonda ümumiləşdirilib təşkilatın bilik bazasına əlavə edilir",
            "Yalnız layihə uğursuz olduqda yazılır",
            "Yalnız layihə menecerinin şəxsi qeydləri kimi saxlanılır",
            "Yalnız sifarişçinin şikayətlərinin siyahısından ibarətdir",
        ],
        0,
    ),
    (
        "Sprint Retrospective-in məqsədi nədir?",
        [
            "Keyfiyyət və effektivliyi artırmaq üçün komandanın iş üsullarını, alətlərini və əlaqələrini yoxlamaq",
            "Hazır Increment-i maraqlı tərəflərə nümayiş etdirmək",
            "Product Backlog-u yenidən qiymətləndirmək və sıralamaq",
            "Sprint-in uğursuzluğunda günahkar komanda üzvünü müəyyən etmək",
        ],
        0,
    ),
    (
        "Yeni elektron jurnal sistemi istismara verilir. Təhvil paketinə ən azı nə daxil edilməlidir?",
        [
            "İstifadəçi və administrator sənədləri, təlim, dəstək və eskalasiya qaydası",
            "Yalnız mənbə kodunun arxivi",
            "Yalnız layihə komandasının əlaqə nömrələri",
            "Yalnız Gantt diaqramının son versiyası",
        ],
        0,
    ),
    (
        "Bağlanma hesabatında «faydaların reallaşması» (benefits realization) nəyi göstərir?",
        [
            "Nəticənin təşkilata gətirdiyi dəyəri (məsələn, müraciətlərə cavab müddətinin azalmasını)",
            "Komanda üzvlərinin iş saatlarının cəmini",
            "Layihədə istifadə olunan alətlərin sayını",
            "Keçirilmiş Sprint-lərin sayını",
        ],
        0,
    ),
    (
        "Sponsor layihəni vaxtından əvvəl dayandırır. Bağlanma prosesi haqqında hansı ifadə doğrudur?",
        [
            "Bağlanma yenə aparılır: görülən iş sənədləşdirilir, resurslar azad edilir, dərslər qeyd olunur",
            "Layihə dayandırıldığı üçün heç bir bağlanma tələb olunmur",
            "Layihənin bütün sənədləri dərhal silinməlidir",
            "Yalnız büdcənin qalığı qaytarılır, başqa iş görülmür",
        ],
        0,
    ),
    (
        "Yekun layihənin status hesabatında SPI = 0,85, CPI = 1,05-dir və bitməmiş işlərin əksəriyyəti kritik "
        "yoldadır. Ən məqsədəuyğun tədbir hansıdır?",
        [
            "Kritik yoldakı fəaliyyətlər üçün crashing və ya fast tracking variantlarını qiymətləndirmək",
            "Kritik yolda olmayan fəaliyyətlərə əlavə adam vermək",
            "CPI 1-dən böyük olduğu üçün büdcəni azaltmaq",
            "Heç nə etməmək, çünki xərclər plan daxilindədir",
        ],
        0,
    ),
]
