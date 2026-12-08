"""Layihə idarəetməsi: Agile, Scrum və rəqəmsal layihələr — sertifikatlı peşəkar kurs (8 modul + yekun layihə).

Klassik (proqnozlaşdırılan) layihə idarəetməsindən Agile, Scrum və Kanban-a qədər: başlanma və maraqlı tərəflər,
əhatə və WBS, kritik yol və Gantt, büdcə, EVM və risklər, Agile düşüncə tərzi, Scrum, Kanban və metrikalar,
bağlanma və yekun layihə. Hər mövzuda ``deliverable`` (tələbənin təqdim etdiyi iş) və ``rubric``
(``[(meyar, bal)]``, cəmi 10) var — bunlar qiymətləndirilən kurs tapşırıqlarına çevrilir.

Video ID-ləri 2026-12-08-də YouTube oEmbed (HTTP 200 + başlıq), sənəd keçidləri HTTP 200 ilə yoxlanılıb.
Sual bankı ``pm_questions.py``-dadır.
"""

from .pm_questions import QUESTIONS

YT = "https://www.youtube.com/watch?v="
WIKI = "https://en.wikipedia.org/wiki/"
ATL = "https://www.atlassian.com/"

COURSE = {
    "key": "pm",
    "area": "business",
    "title": "Layihə idarəetməsi: Agile, Scrum və rəqəmsal layihələr",
    "track": "pm",
    "certificate_title": "Project Management Professional (Agile & Scrum)",
    "pass_percent": 80,
    "description": (
        "Layihəni ideyadan təhvilə qədər idarə etməyi öyrənin: layihənin başlanması və maraqlı tərəflər, əhatə "
        "dairəsi və WBS, kritik yol və Gantt diaqramı ilə cədvəl, büdcə, qazanılmış dəyər (EVM) və risklərin "
        "idarə edilməsi, Agile düşüncə tərzi, Scrum və Kanban. Hər modulda universitet və İT layihələrindən "
        "götürülmüş praktiki tapşırıq var və o, qiymətləndirmə meyarları (rubrika) ilə yoxlanılır. Kurs yekun "
        "layihə ilə bitir: bir real layihə üçün nizamnamədən bağlanma hesabatına qədər tam idarəetmə paketi "
        "hazırlayırsınız. Sertifikat imtahanından ən azı 80% toplayan tələbə QR kodla yoxlanılan rəsmi "
        "«Project Management Professional (Agile & Scrum)» sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Layihənin başlanması: məqsəd, nizamnamə və maraqlı tərəflər",
            "goal": (
                "Layihə müəyyən başlanğıcı və sonu olan, unikal nəticə yaradan müvəqqəti fəaliyyətdir; gündəlik "
                "təkrarlanan əməliyyatlardan (operations) məhz bununla fərqlənir. Başlanma mərhələsində layihənin "
                "niyə lazım olduğu (biznes əsaslandırması), ölçülə bilən SMART məqsədləri və uğur meyarları "
                "müəyyən edilir; əhatə, müddət və xərc «üçlü məhdudiyyət» kimi bir-birinə bağlıdır və birinin "
                "dəyişməsi digərlərinə və keyfiyyətə təsir edir. Layihə nizamnaməsi (project charter) layihəni "
                "rəsmən təsdiqləyən, sponsoru və layihə menecerini, məqsədləri, ilkin müddət və büdcəni, əsas "
                "riskləri və məhdudiyyətləri göstərən qısa sənəddir. Maraqlı tərəflər (stakeholders) layihədən "
                "təsirlənən və ya ona təsir edə bilən hər kəsdir: onlar təsir–maraq matrisi ilə təhlil edilir, "
                "hər qrup üçün ünsiyyət strategiyası seçilir. RACI matrisi hər iş üzrə kimin icra etdiyini (R), "
                "kimin son cavabdeh olduğunu (A — həmişə bir nəfər), kimlə məsləhətləşildiyini (C) və kimin "
                "məlumatlandırıldığını (I) aydınlaşdırır."
            ),
            "task": (
                "Universitetiniz üçün real layihə seçin (məsələn, tələbə müraciətlərinin onlayn qəbulu modulu və "
                "ya kitabxana üçün mobil tətbiq). Bir–iki səhifəlik layihə nizamnaməsi hazırlayın: biznes "
                "əsaslandırması, 3 SMART məqsəd, əhatə sərhədləri, sponsor, ilkin müddət və büdcə, 3 əsas risk. "
                "Ən azı 8 maraqlı tərəfi təsir–maraq matrisində yerləşdirib hər biri üçün ünsiyyət üsulunu "
                "göstərin və 5 əsas iş üçün RACI cədvəli qurun."
            ),
            "deliverable": (
                "Layihə nizamnaməsi (1–2 səhifə, PDF) və maraqlı tərəflər reyestri: təsir–maraq matrisi və RACI "
                "cədvəli ilə birlikdə."
            ),
            "rubric": [
                ("Biznes əsaslandırması aydındır, məqsədlər SMART meyarlarına cavab verir", 3),
                ("Nizamnamə tamdır: sponsor, sərhədlər, müddət, büdcə və risklər göstərilib", 3),
                ("Maraqlı tərəflərin təhlili və ünsiyyət strategiyası əsaslandırılıb", 2),
                ("RACI cədvəli düzgündür (hər işdə yalnız bir «A»)", 2),
            ],
            "videos": [
                (
                    "Layihənin başlanmasının əsas hissələri",
                    YT + "28vZa0qOHkg",
                    "Grow with Google · başlanma mərhələsi, məqsədlər və əhatə.",
                ),
                (
                    "Layihə nizamnaməsi necə yazılır",
                    YT + "I4JsU42IO6g",
                    "ProjectManager · nizamnamənin bölmələri nümunə ilə.",
                ),
                (
                    "Maraqlı tərəflərin təhlili",
                    YT + "PXCo92Iag3g",
                    "ProductPlan · maraqlı tərəfləri müəyyən etmək və prioritetləşdirmək.",
                ),
            ],
            "links": [
                ("Project charter", WIKI + "Project_charter", "Nizamnamənin məqsədi və tipik məzmunu."),
                ("Stakeholder analysis", WIKI + "Stakeholder_analysis", "Maraqlı tərəflərin təhlili üsulları."),
            ],
        },
        {
            "title": "2. Əhatə dairəsi, tələblər və işin bölgü strukturu (WBS)",
            "goal": (
                "Əhatə dairəsi (scope) layihənin nəyi təhvil verəcəyini və — ən az onun qədər vacib olaraq — nəyi "
                "etməyəcəyini müəyyən edir. Tələblər maraqlı tərəflərlə müsahibə, seminar və mövcud sənədlərin "
                "təhlili ilə toplanır, funksional və qeyri-funksional tələblərə ayrılır və MoSCoW (Must, Should, "
                "Could, Won't) üsulu ilə prioritetləşdirilir. İşin bölgü strukturu (WBS) bütün işi təhvil veriləcək "
                "nəticələr üzrə iyerarxik şəkildə iş paketlərinə (work package) qədər parçalayır; «100% qaydası»na "
                "görə alt elementlər valideyn elementin işini tam və artıqsız əhatə etməlidir. Əhatənin baza xətti "
                "əhatə bəyanatı, WBS və WBS lüğətindən ibarətdir. Təsdiqlənməmiş dəyişikliklərin yığılması "
                "(scope creep) və sifarişçinin istəmədiyi «bəzəklərin» əlavə edilməsi (gold plating) rəsmi "
                "dəyişiklik nəzarəti prosesi ilə idarə olunur."
            ),
            "task": (
                "1-ci modulda seçdiyiniz layihə üçün əhatə bəyanatı yazın: təhvil veriləcək nəticələr, qəbul "
                "meyarları, istisnalar (əhatədən kənar olanlar), fərziyyələr və məhdudiyyətlər. Ən azı 15 tələbi "
                "MoSCoW ilə prioritetləşdirin. Üç səviyyəli WBS qurun (ən azı 12 iş paketi) və 3 iş paketi üçün "
                "WBS lüğəti yazın. Sonda sponsorun «mobil bildirişlər də əlavə edilsin» tələbi üçün dəyişiklik "
                "sorğusu doldurun: təsvir, əsaslandırma, müddətə, xərcə və risklərə təsir, qərar."
            ),
            "deliverable": (
                "Əhatə bəyanatı, MoSCoW ilə prioritetləşdirilmiş tələblər siyahısı, WBS diaqramı və WBS lüğəti, "
                "doldurulmuş dəyişiklik sorğusu (bir PDF faylında)."
            ),
            "rubric": [
                ("Əhatə bəyanatında nəticələr, qəbul meyarları və istisnalar aydındır", 3),
                ("WBS «100% qaydası»na uyğundur və iş paketləri idarə oluna biləndir", 3),
                ("Tələblər düzgün təsnif edilib və MoSCoW ilə əsaslı prioritetləşdirilib", 2),
                ("Dəyişiklik sorğusu təsiri (müddət, xərc, risk) real qiymətləndirir", 2),
            ],
            "videos": [
                (
                    "İşin bölgü strukturu (WBS) nədir?",
                    YT + "wEWhnodF6ig",
                    "ProjectManager · WBS-in quruluşu və iş paketləri.",
                ),
                (
                    "WBS beş dəqiqəyə",
                    YT + "akO2Lf1fHmM",
                    "Online PM Courses — Mike Clayton · WBS-in qısa izahı.",
                ),
                (
                    "Əhatə bəyanatı dörd addımda",
                    YT + "QDLk2QIuJkg",
                    "Adriana Girdler · əhatə bəyanatının hazırlanması.",
                ),
            ],
            "links": [
                ("Work breakdown structure", WIKI + "Work_breakdown_structure", "WBS və «100% qaydası»."),
                (
                    "Atlassian: WBS bələdçisi",
                    ATL + "work-management/project-management/work-breakdown-structure",
                    "WBS-in qurulması nümunələrlə.",
                ),
                ("Scope creep", WIKI + "Scope_creep", "Nəzarətsiz əhatə artımının səbəbləri və qarşısı."),
            ],
        },
        {
            "title": "3. Cədvəl: asılılıqlar, kritik yol və Gantt diaqramı",
            "goal": (
                "Cədvəl WBS-in iş paketlərindən fəaliyyətlərin çıxarılması, onların ardıcıllığının (asılılıqların) "
                "və müddətlərinin qiymətləndirilməsi ilə qurulur; ən geniş yayılmış asılılıq «Başa çatma → Başlama» "
                "(FS) tipidir. Müddəti qiymətləndirmək üçün üç nöqtəli üsul (PERT) nikbin, ən ehtimal və bədbin "
                "dəyərləri birləşdirir: (O + 4M + P) / 6. Kritik yol metodu (CPM) irəli keçidlə ən tez başlama və "
                "bitmə (ES, EF), geri keçidlə ən gec başlama və bitmə (LS, LF) vaxtlarını, onlardan da ehtiyat "
                "vaxtını (float = LS − ES) hesablayır; ehtiyatı sıfır olan ən uzun yol kritik yoldur və layihənin "
                "minimum müddətini təyin edir. Gantt diaqramı fəaliyyətləri zaman oxunda zolaqlarla, asılılıqları "
                "oxlarla, mühüm nöqtələri (milestone) sıfır müddətli işarələrlə göstərir. Cədvəli sıxlaşdırmaq "
                "üçün «crashing» (kritik fəaliyyətə əlavə resurs vermək) və «fast tracking» (ardıcıl işləri paralel "
                "aparmaq) istifadə olunur: birincisi xərci, ikincisi yenidən işləmə riskini artırır."
            ),
            "task": (
                "Layihənizin WBS-indən ən azı 12 fəaliyyət çıxarın; hər biri üçün üç nöqtəli qiymətləndirmə ilə "
                "müddəti və asılılıqları cədvəldə göstərin. Şəbəkə diaqramı çəkib irəli və geri keçidlə ES, EF, LS, "
                "LF və ehtiyat vaxtını hesablayın, kritik yolu işarələyin. İstənilən alətdə (ProjectLibre, "
                "GanttProject, MS Project və ya cədvəl redaktoru) ən azı 3 mühüm nöqtəsi olan Gantt diaqramı qurun. "
                "Sponsor müddəti 2 həftə qısaltmağı xahiş edərsə, crashing və fast tracking variantlarını xərc və "
                "risk baxımından müqayisə edin."
            ),
            "deliverable": (
                "Fəaliyyətlər cədvəli (müddət və asılılıqlarla), hesablamaları göstərilmiş şəbəkə diaqramı, Gantt "
                "diaqramı və cədvəlin sıxlaşdırılması üzrə qısa təhlil."
            ),
            "rubric": [
                ("Fəaliyyətlər, asılılıqlar və üç nöqtəli müddətlər düzgün müəyyən edilib", 2),
                ("ES, EF, LS, LF, ehtiyat vaxtı və kritik yol düzgün hesablanıb", 4),
                ("Gantt diaqramı oxunaqlıdır, asılılıqlar və mühüm nöqtələr göstərilib", 2),
                ("Crashing və fast tracking variantlarının müqayisəsi əsaslıdır", 2),
            ],
            "videos": [
                (
                    "İrəli və geri keçid: layihə müddəti və kritik yol",
                    YT + "4oDLMs11Exs",
                    "Engineer4Free · addım-addım hesablama nümunəsi.",
                ),
                (
                    "Kritik yol metodu (CPM) nədir?",
                    YT + "rxGcV0tuxRU",
                    "Online PM Courses — Mike Clayton · CPM-in məntiqi.",
                ),
                (
                    "Gantt diaqramları sadə dillə",
                    YT + "cGkHjby1xKM",
                    "ProjectManager · Gantt diaqramının qurulması.",
                ),
            ],
            "links": [
                ("Critical path method", WIKI + "Critical_path_method", "CPM, ehtiyat vaxtı və kritik yol."),
                ("Gantt chart", WIKI + "Gantt_chart", "Gantt diaqramının tarixi və elementləri."),
                ("Three-point estimation", WIKI + "Three-point_estimation", "Üç nöqtəli (PERT) qiymətləndirmə."),
            ],
        },
        {
            "title": "4. Büdcə, qazanılmış dəyər (EVM) və risklərin idarə edilməsi",
            "goal": (
                "Xərclər analoq (oxşar keçmiş layihəyə əsasən), parametrik (vahid qiyməti × miqdar) və "
                "aşağıdan-yuxarı (hər iş paketini ayrıca qiymətləndirib cəmləmək) üsullarla qiymətləndirilir; "
                "büdcəyə müəyyən edilmiş risklər üçün ehtiyat fondu (contingency reserve) əlavə olunur. Qazanılmış "
                "dəyər metodu (EVM) planlaşdırılmış dəyəri (PV), qazanılmış dəyəri (EV) və faktiki xərci (AC) "
                "müqayisə edir: CV = EV − AC, SV = EV − PV, CPI = EV / AC, SPI = EV / PV; CPI < 1 büdcənin "
                "aşıldığını, SPI < 1 cədvəldən geri qalmanı göstərir. Risk baş verəcəyi qeyri-müəyyən olan və "
                "məqsədlərə təsir edən hadisədir: hər risk ehtimal və təsir üzrə qiymətləndirilir, risk reyestrində "
                "sahibi, əlaməti (trigger) və cavab planı ilə qeyd olunur. Təhdidlərə cavab strategiyaları qaçma "
                "(avoid), ötürmə (transfer), azaltma (mitigate) və qəbul etmədir (accept); müsbət risklər "
                "(imkanlar) üçün isə istifadə etmə, gücləndirmə və bölüşmə strategiyaları tətbiq olunur."
            ),
            "task": (
                "Layihəniz üçün aşağıdan-yuxarı büdcə hazırlayın: əmək (rol × saat × saatlıq dərəcə), avadanlıq və "
                "lisenziyalar, hosting və 10% ehtiyat fondu. Ən azı 10 riskdən ibarət risk reyestri qurun (təsvir, "
                "ehtimal 1–5, təsir 1–5, bal, sahib, əlamət, cavab strategiyası) və riskləri 5×5 ehtimal–təsir "
                "matrisində göstərin. Verilmiş vəziyyət üçün EVM hesablayın: PV = 40 000 AZN, EV = 32 000 AZN, "
                "AC = 36 000 AZN — CV, SV, CPI və SPI-ni tapın və rəhbərliyə 3–4 cümləlik status şərhi yazın."
            ),
            "deliverable": (
                "Büdcə cədvəli (XLSX), risk reyestri və ehtimal–təsir matrisi, EVM hesablamaları və status şərhi."
            ),
            "rubric": [
                ("Büdcə aşağıdan-yuxarı qurulub, ehtiyat fondu əsaslandırılıb", 2),
                ("Risk reyestri tamdır: ehtimal, təsir, sahib, əlamət və cavab strategiyası", 3),
                ("Cavab strategiyaları risklərin xarakterinə uyğun seçilib", 2),
                ("EVM göstəriciləri düzgün hesablanıb və status şərhi doğru nəticə çıxarır", 3),
            ],
            "videos": [
                (
                    "Layihə xərclərini necə qiymətləndirmək olar",
                    YT + "YQ2Wi3Jh3X0",
                    "Online PM Courses — Mike Clayton · xərclərin qiymətləndirilməsi metodu.",
                ),
                (
                    "Risk reyestri nədir və nə vaxt istifadə olunur",
                    YT + "voR0FBnC2ZU",
                    "ProjectManager · risk reyestrinin sütunları.",
                ),
                (
                    "Qazanılmış dəyər metodu (EVM) beş dəqiqəyə",
                    YT + "sAZZ5av9kk0",
                    "Online PM Courses — Mike Clayton · PV, EV, AC və indekslər.",
                ),
            ],
            "links": [
                ("Earned value management", WIKI + "Earned_value_management", "EVM düsturları və şərhi."),
                ("Risk register", WIKI + "Risk_register", "Risk reyestrinin quruluşu."),
            ],
        },
        {
            "title": "5. Agile düşüncə tərzi: manifest, prinsiplər və istifadəçi hekayələri",
            "goal": (
                "Tələblərin tez dəyişdiyi mühitdə hər şeyi əvvəlcədən planlayan şəlalə (waterfall) yanaşması çox "
                "vaxt gec və yanlış nəticə verir; Agile isə qısa iterasiyalarla işləyən məhsul təhvil verib rəy "
                "əsasında uyğunlaşmağı təklif edir. 2001-ci il Agile manifesti 4 dəyəri bəyan edir: proseslər və "
                "alətlərdən çox fərdlər və qarşılıqlı əlaqə, hərtərəfli sənədləşmədən çox işləyən proqram təminatı, "
                "müqavilə danışıqlarından çox müştəri ilə əməkdaşlıq, plana əməl etməkdən çox dəyişikliyə cavab "
                "vermək — sağdakılar da dəyərlidir, lakin soldakılar daha üstün tutulur. 12 prinsip tez-tez təhvili, "
                "davamlı texniki mükəmməlliyi, sadəliyi və özünü təşkil edən komandaları vurğulayır. Agile-da "
                "tələblər istifadəçi hekayələri («... kimi, ... istəyirəm ki, ...») şəklində yazılır, INVEST "
                "meyarlarına cavab verir və Given / When / Then formatlı qəbul meyarları ilə yoxlanılır. Sabit "
                "büdcə və mərhələlər daxilində Agile icrasını birləşdirən hibrid yanaşma universitet və dövlət "
                "layihələrində tez-tez seçilir."
            ),
            "task": (
                "Layihənizi Agile yanaşmaya uyğunlaşdırın: bir cümləlik məhsul vizyonu yazın, 3 istifadəçi rolu "
                "(persona) müəyyən edin və ən azı 12 istifadəçi hekayəsi hazırlayın. Hər hekayə INVEST meyarlarına "
                "cavab versin və Given / When / Then formatında ən azı 2 qəbul meyarı olsun. Böyük hekayələrdən "
                "birini (epic) 3–4 kiçik hekayəyə bölün. Sonda layihəniz üçün şəlalə, Agile və hibrid yanaşmaları "
                "müqayisə edən qısa cədvəl qurub seçiminizi əsaslandırın."
            ),
            "deliverable": (
                "Məhsul vizyonu, personalar, qəbul meyarları ilə ən azı 12 istifadəçi hekayəsi, epic-in bölünməsi "
                "və yanaşmaların müqayisə cədvəli."
            ),
            "rubric": [
                ("Məhsul vizyonu və personalar aydın və layihəyə uyğundur", 2),
                ("İstifadəçi hekayələri düzgün formatdadır və INVEST meyarlarına cavab verir", 3),
                ("Qəbul meyarları yoxlanıla biləndir (Given / When / Then)", 3),
                ("Şəlalə, Agile və hibrid yanaşmaların müqayisəsi və seçim əsaslandırılıb", 2),
            ],
            "videos": [
                ("Agile nədir?", YT + "Z9QbYZh1YXY", "Mark Shead · Agile-ın mahiyyəti animasiya ilə."),
                (
                    "Agile manifesti: 4 dəyər",
                    YT + "rf8Gi2RLKWQ",
                    "CollabNet VersionOne · manifestin dəyərlərinin qısa izahı.",
                ),
                (
                    "Yaxşı istifadəçi hekayəsi necə yazılır",
                    YT + "7hoGqhb6qAs",
                    "The Agile Shop · hekayə formatı və qəbul meyarları.",
                ),
            ],
            "links": [
                ("Agile manifesti", "https://agilemanifesto.org/", "Manifestin rəsmi mətni (4 dəyər)."),
                ("Agile manifestinin 12 prinsipi", "https://agilemanifesto.org/principles.html", "Rəsmi mətn."),
                (
                    "Atlassian: istifadəçi hekayələri",
                    ATL + "agile/project-management/user-stories",
                    "Hekayələr, epic-lər və nümunələr.",
                ),
            ],
        },
        {
            "title": "6. Scrum: cavabdehliklər, hadisələr, artefaktlar və öhdəliklər",
            "goal": (
                "Scrum mürəkkəb məhsulların inkişafı üçün yüngül çərçivədir və empirizmə — şəffaflıq, yoxlama və "
                "uyğunlaşmaya — əsaslanır. Scrum komandası (adətən 10 nəfərdən az) üç cavabdehlikdən ibarətdir: "
                "Product Owner məhsulun dəyərini maksimuma çatdırır və Product Backlog-u idarə edir; Scrum Master "
                "Scrum-un effektivliyinə cavabdehdir, maneələrin aradan qaldırılmasına kömək edir və komandaya "
                "xidmət edən lider kimi çıxış edir; Developers hər Sprint-də istifadəyə yararlı Increment yaradır. "
                "Hadisələr: Sprint (bir aydan çox olmayan sabit müddət), Sprint Planning, hər gün 15 dəqiqəlik "
                "Daily Scrum, Sprint Review və Sprint Retrospective. Artefaktlar və öhdəlikləri: Product Backlog — "
                "Product Goal, Sprint Backlog — Sprint Goal, Increment — Definition of Done (hazır sayılma tərifi). "
                "Product Backlog-un incələşdirilməsi (refinement) davamlı fəaliyyətdir; qiymətləndirmə üçün story "
                "point və Planning Poker kimi texnikalar geniş yayılıb."
            ),
            "task": (
                "5 nəfərlik tələbə komandası kimi layihənizin 2 həftəlik Sprint-ini planlaşdırın və cavabdehlikləri "
                "bölüşdürün. Product Backlog-u (ən azı 15 element) dəyərə görə sıralayın, üst elementləri Planning "
                "Poker ilə (Fibonacci şkalası) story point-lə qiymətləndirin. Sprint Goal yazın, komandanın "
                "tutumuna uyğun Sprint Backlog seçin və ən azı 6 bənddən ibarət Definition of Done tərtib edin. "
                "Hər Scrum hadisəsi üçün gündəm, iştirakçılar və maksimal müddəti göstərən Sprint təqvimi hazırlayın."
            ),
            "deliverable": (
                "Sıralanmış və qiymətləndirilmiş Product Backlog, Sprint Goal və Sprint Backlog, Definition of Done "
                "və Scrum hadisələrinin təqvimi (cədvəl və ya Jira/Trello lövhəsinin ixracı)."
            ),
            "rubric": [
                ("Cavabdehliklər Scrum Guide-a uyğun bölüşdürülüb", 2),
                ("Product Backlog dəyərə görə sıralanıb və əsaslı qiymətləndirilib", 3),
                ("Sprint Goal və Sprint Backlog real tutuma uyğundur", 2),
                ("Definition of Done yoxlanıla biləndir, hadisələrin təqvimi düzgündür", 3),
            ],
            "videos": [
                ("Scrum-a giriş: 7 dəqiqə", YT + "9TycLR0TqFA", "Uzility · Scrum çərçivəsinin icmalı."),
                (
                    "Agile məhsul sahibliyi qısaca",
                    YT + "502ILHjX9EE",
                    "Henrik Kniberg · Product Owner-in rolu və backlog-un idarəsi.",
                ),
                (
                    "Definition of Done-un hazırlanması",
                    YT + "2MD5onpE6jg",
                    "Scrum.org · hazır sayılma tərifi necə qurulur.",
                ),
            ],
            "links": [
                ("Scrum Guide (2020)", "https://scrumguides.org/scrum-guide.html", "Scrum-un rəsmi bələdçisi."),
                ("Atlassian: Scrum", ATL + "agile/scrum", "Scrum hadisələri və artefaktları praktikada."),
            ],
        },
        {
            "title": "7. Kanban, iş axını və Agile metrikaları",
            "goal": (
                "Kanban işin axınını vizuallaşdıran və təkmilləşdirən metoddur: lövhədə mərhələlər sütunlarla "
                "(məsələn, Backlog → Analiz → İcra → Test → Hazır), işlər kartlarla göstərilir. Əsas prinsip davam "
                "edən işi (WIP) məhdudlaşdırmaqdır: sütunun limiti doludursa, yeni iş «çəkilmir», komanda əvvəlcə "
                "başlanmış işi bitirir — bu, çoxişliliyi və darboğazları azaldır. Little qanununa görə orta dövr "
                "müddəti = orta WIP / ötürmə qabiliyyəti (throughput), yəni WIP azaldıqca işlər daha tez bitir. "
                "Kanban metrikaları lead time (sorğunun yaranmasından təhvilə qədər), cycle time (işə "
                "başlanmasından bitməyə qədər), throughput və kumulyativ axın diaqramıdır (CFD); Scrum-da isə "
                "velocity, burndown və burnup qrafikləri istifadə olunur. Scrum sabit müddətli Sprint-lərlə, Kanban "
                "isə fasiləsiz axınla işləyir: dəstək və xidmət komandaları üçün çox vaxt Kanban, məhsul inkişafı "
                "üçün Scrum və ya onların qarışığı (Scrumban) daha uyğundur."
            ),
            "task": (
                "Universitetin İT dəstək xidməti (parol bərpası, printer nasazlığı, yeni hesab və s.) üçün Kanban "
                "lövhəsi layihələndirin: sütunlar, hər sütunun «hazır» tərifi və WIP limitləri. Ən azı 20 tapşırıqdan "
                "ibarət 4 həftəlik nümunə məlumat dəsti tərtib edin (yaranma, başlanma, bitmə tarixləri) və lead "
                "time, cycle time, həftəlik throughput hesablayın, kumulyativ axın diaqramı qurub darboğazı "
                "müəyyən edin. Bundan əlavə, 3 Sprint-in nümunə məlumatı ilə velocity hesablayıb burndown qrafiki "
                "çəkin və növbəti Sprint üçün real tutumu əsaslandırın."
            ),
            "deliverable": (
                "Kanban lövhəsinin dizaynı (WIP limitləri ilə), metrikaların hesablandığı cədvəl (XLSX), CFD və "
                "burndown qrafikləri, darboğaz və tutum üzrə qısa təhlil."
            ),
            "rubric": [
                ("Kanban lövhəsi, «hazır» tərifləri və WIP limitləri əsaslandırılıb", 3),
                ("Lead time, cycle time və throughput düzgün hesablanıb", 3),
                ("CFD və burndown qrafikləri düzgün qurulub və şərh olunub", 2),
                ("Darboğaz və növbəti Sprint tutumu üzrə nəticələr məntiqlidir", 2),
            ],
            "videos": [
                (
                    "Scrum və Kanban: fərq nədir?",
                    YT + "rIaz-l1Kf8w",
                    "Development That Pays · iki yanaşmanın müqayisəsi.",
                ),
                (
                    "WIP limiti niyə lazımdır",
                    YT + "W92wG-HW8gg",
                    "David Lowe · davam edən işin məhdudlaşdırılması.",
                ),
                (
                    "Burndown, burnup və velocity",
                    YT + "2K84aZn9AY8",
                    "Online PM Courses — Mike Clayton · Agile qrafiklərinin oxunması.",
                ),
            ],
            "links": [
                ("Atlassian: Kanban", ATL + "agile/kanban", "Kanban lövhəsi və prinsipləri."),
                ("Atlassian: WIP limitləri", ATL + "agile/kanban/wip-limits", "WIP limitlərinin seçilməsi."),
                ("Atlassian: Agile metrikaları", ATL + "agile/project-management/metrics", "Əsas metrikalar."),
            ],
        },
        {
            "title": "8. Layihənin bağlanması, retrospektiva və yekun layihə",
            "goal": (
                "Bağlanma tez-tez unudulan, lakin layihənin dəyərini təsdiqləyən mərhələdir: nəticələrin sifarişçi "
                "tərəfindən rəsmi qəbulu (sign-off), məhsulun istismar komandasına təhvili (sənədlər, təlim, dəstək "
                "planı), müqavilələrin bağlanması və resursların azad edilməsi. Layihə vaxtından əvvəl dayandırılsa "
                "belə, bağlanma prosesi aparılır və görülən iş sənədləşdirilir. «Öyrənilmiş dərslər» (lessons "
                "learned) nəyin yaxşı getdiyini, nəyin getmədiyini və gələcəkdə nəyin fərqli ediləcəyini qeyd edib "
                "təşkilatın bilik bazasına əlavə olunur; Agile komandalarında bu, hər Sprint-in sonunda keçirilən "
                "retrospektiva ilə davamlı aparılır. Yekun hesabat ilkin məqsədləri, əhatəni, müddəti və büdcəni "
                "faktiki nəticələrlə müqayisə edir və faydaların necə ölçüləcəyini göstərir. Yekun layihə kursun "
                "bütün modullarını — nizamnamədən WBS-ə, cədvəldən risklərə, Scrum-dan metrikalara qədər — bir real "
                "layihənin tam idarəetmə paketində birləşdirir."
            ),
            "task": (
                "Yekun layihə: seçdiyiniz universitet və ya İT layihəsi üçün tam idarəetmə paketi hazırlayın — "
                "nizamnamə, əhatə bəyanatı və WBS, kritik yolu göstərilmiş Gantt diaqramı, büdcə və risk reyestri, "
                "Product Backlog və 2 Sprint planı, EVM və Agile metrikaları ilə status hesabatı. Paketi yekun "
                "hesabat (plan və fakt müqayisəsi), təhvil-qəbul aktı nümunəsi və ən azı 8 qeyddən ibarət "
                "«öyrənilmiş dərslər» reyestri ilə tamamlayın. Komandanızla Start / Stop / Continue formatında "
                "retrospektiva keçirib nəticələrini əlavə edin və 10 dəqiqəlik təqdimat hazırlayın."
            ),
            "deliverable": (
                "Yekun layihə paketi (PDF və ya arxiv): bütün modulların sənədləri, yekun hesabat, təhvil-qəbul "
                "aktı, öyrənilmiş dərslər reyestri, retrospektivanın nəticələri və 10 dəqiqəlik təqdimat slaydları."
            ),
            "rubric": [
                ("Paket tamdır və bütün modulların sənədləri bir-biri ilə uzlaşır", 3),
                ("Yekun hesabat plan və faktı düzgün müqayisə edir, faydalar ölçülə biləndir", 2),
                ("Öyrənilmiş dərslər və retrospektiva konkret, tətbiq oluna bilən nəticələr verir", 2),
                ("Təqdimat aydın, strukturlu və vaxt limitinə uyğundur", 3),
            ],
            "videos": [
                (
                    "Layihənin bağlanması: 5 addım",
                    YT + "Fl5BVFzigt8",
                    "Adriana Girdler · bağlanma mərhələsinin addımları.",
                ),
                (
                    "Öyrənilmiş dərslər iclası necə keçirilir",
                    YT + "cemERTeeQ7M",
                    "Online PM Courses — Mike Clayton · lessons learned praktikası.",
                ),
                (
                    "Sprint Retrospective-in aparılması",
                    YT + "TD-XsdD2n3s",
                    "Scrum.org · retrospektivanın fasilitasiyası.",
                ),
            ],
            "links": [
                ("Lessons learned", WIKI + "Lessons_learned", "Öyrənilmiş dərslərin toplanması və istifadəsi."),
                (
                    "Atlassian Team Playbook: retrospektiva",
                    ATL + "team-playbook/plays/retrospective",
                    "Retrospektivanın addım-addım ssenarisi.",
                ),
                ("Project management", WIKI + "Project_management", "Layihə idarəetməsinin ümumi icmalı."),
            ],
        },
    ],
    "exam": {"title": "Layihə idarəetməsi: Agile və Scrum — sertifikat imtahanı", "questions": QUESTIONS},
}
