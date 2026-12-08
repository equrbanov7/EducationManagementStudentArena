"""«UX/UI dizayn: istifadəçi tədqiqatından interaktiv prototipə» kursunun sertifikat imtahanı — 48 sual.

Format: ``(sual, [4 variant], düzgün_indeks)``. Suallar 8 mövzu üzrə qruplaşdırılıb (şərhlərdə nömrə); hər sualda
yalnız bir düzgün cavab var. Variantların sırası seed zamanı deterministik qarışdırılır.
"""

QUESTIONS = [
    # ── 1. UX əsasları və dizayn təfəkkürü ─────────────────────────────────────────────────────────────────────
    (
        "UX (istifadəçi təcrübəsi) ilə UI (istifadəçi interfeysi) arasındakı fərqi ən dəqiq hansı ifadə təsvir edir?",
        [
            "UX istifadəçinin məhsulla bütün qarşılıqlı əlaqəsini, UI isə bu əlaqənin vizual və interaktiv qatını "
            "əhatə edir",
            "UX yalnız mobil tətbiqlərə, UI isə yalnız veb saytlara aiddir",
            "UX rənglər və şriftlərlə, UI isə istifadəçi müsahibələri ilə məşğul olur",
            "UX və UI eyni anlayışdır, sadəcə müxtəlif şirkətlər fərqli adlandırır",
        ],
        0,
    ),
    (
        "Stanford d.school modelinə görə dizayn təfəkkürünün mərhələlərinin düzgün ardıcıllığı hansıdır?",
        [
            "Empatiya → Problemin təyini → İdeya yaratma → Prototip → Test",
            "İdeya yaratma → Prototip → Empatiya → Test → Problemin təyini",
            "Prototip → Test → Empatiya → İdeya yaratma → Problemin təyini",
            "Problemin təyini → Prototip → İdeya yaratma → Empatiya → Test",
        ],
        0,
    ),
    (
        "«Double Diamond» (ikiqat almaz) modelində birinci almazın əsas məqsədi nədir?",
        [
            "Düzgün problemi tapmaq: əvvəl geniş araşdırmaq, sonra problemi daraltmaq",
            "Hazır həlli proqramlaşdırıb istifadəyə vermək",
            "Brend rənglərini və loqonu seçmək",
            "Son məhsulun satış qiymətini müəyyən etmək",
        ],
        0,
    ),
    (
        "Tələbə portalında fayl yüklənərkən ekranda heç bir göstərici yoxdur və tələbələr düyməni təkrar-təkrar "
        "basırlar. Nilsenin hansı evristikası pozulub?",
        [
            "Sistemin vəziyyətinin görünməsi (visibility of system status)",
            "Estetik və minimalist dizayn",
            "Kömək və sənədləşmə",
            "Sistemlə real dünya arasında uyğunluq",
        ],
        0,
    ),
    (
        "«İstifadəçi mərkəzli dizayn» (user-centered design) yanaşmasının əsas prinsipi hansıdır?",
        [
            "Dizayn qərarları real istifadəçilərin ehtiyaclarına əsaslanır və iterativ şəkildə onlarla yoxlanılır",
            "Dizayn qərarlarını yalnız layihə rəhbəri öz zövqünə görə verir",
            "Əvvəlcə bütün funksiyalar proqramlaşdırılır, istifadəçi rəyi isə yalnız buraxılışdan sonra toplanır",
            "Rəqiblərin interfeysi olduğu kimi köçürülür, çünki istifadəçilər ona artıq öyrəşib",
        ],
        0,
    ),
    (
        "Formada istifadəçidən əvvəlki addımda daxil etdiyi qrup kodunu yadda saxlayıb yenidən yazması tələb "
        "olunur. Hansı evristika pozulur?",
        [
            "Yadda saxlamaq əvəzinə tanımaq (recognition rather than recall)",
            "Çeviklik və istifadə səmərəliliyi",
            "İstifadəçi nəzarəti və azadlığı",
            "Kömək və sənədləşmə",
        ],
        0,
    ),
    # ── 2. İstifadəçi tədqiqatı: müsahibə, sorğu, persona ──────────────────────────────────────────────────────
    (
        "İstifadəçi müsahibəsi üçün hansı sual ən yaxşı tərtib olunub?",
        [
            "«Sonuncu dəfə arayış sifariş edəndə nə baş verdiyini addım-addım danışa bilərsinizmi?»",
            "«Yeni arayış sifarişi tətbiqini istifadə edərdinizmi?»",
            "«Arayış sifarişinin çətin olduğunu düşünmürsünüzmü?»",
            "«Sizcə düymə yaşıl olsa daha yaxşı olmazmı?»",
        ],
        0,
    ),
    (
        "Kəmiyyət (quantitative) və keyfiyyət (qualitative) tədqiqatları arasındakı əsas fərq nədir?",
        [
            "Kəmiyyət tədqiqatı «nə qədər?» və «hansı tezlikdə?» suallarına ədədlərlə, keyfiyyət tədqiqatı isə «niyə» "
            "sualına müşahidə və müsahibə ilə cavab verir",
            "Kəmiyyət tədqiqatı həmişə 5 iştirakçı ilə, keyfiyyət tədqiqatı isə ən azı 1000 iştirakçı ilə aparılır",
            "Keyfiyyət tədqiqatı yalnız buraxılışdan sonra, kəmiyyət tədqiqatı isə yalnız ideya mərhələsində mümkündür",
            "Onlar arasında fərq yoxdur, yalnız hesabatın formatı dəyişir",
        ],
        0,
    ),
    (
        "Sorğu (anketi) hazırlayarkən hansı sual tərtibi metodoloji baxımdan səhvdir?",
        [
            "«Portal sürətli və rahatdırmı?» — bir sualda iki fərqli şeyi soruşmaq",
            "«Son bir ayda portala neçə dəfə daxil olmusunuz?» — konkret dövrə bağlı sual",
            "Likert şkalasında neytral variantın («Nə razıyam, nə də razı deyiləm») olması",
            "Sorğunun sonunda könüllü açıq sualın olması",
        ],
        0,
    ),
    (
        "Personanın (persona) əsas məqsədi nədir?",
        [
            "Tədqiqat məlumatlarına əsaslanaraq hədəf istifadəçi qrupunun məqsədlərini, ehtiyaclarını və "
            "davranışını komanda üçün yaddaqalan formada ümumiləşdirmək",
            "Məhsulun reklam kampaniyası üçün uydurma qəhrəman yaratmaq",
            "Hər bir real istifadəçinin şəxsi məlumatlarını bir sənəddə toplamaq",
            "Dizaynerin öz şəxsi üstünlüklərini sənədləşdirmək",
        ],
        0,
    ),
    (
        "Müsahibə zamanı iştirakçı «Bu forma çox qarışıqdır» deyir. Moderatorun ən düzgün növbəti addımı hansıdır?",
        [
            "«Hansı hissəsi sizə qarışıq gəldi? Bir az ətraflı danışa bilərsinizmi?» deyə neytral dəqiqləşdirmək",
            "«Əslində forma çox sadədir, sadəcə diqqətli oxumaq lazımdır» deyə izah etmək",
            "Mövzunu dəyişib növbəti suala keçmək",
            "Formanın necə doldurulmalı olduğunu dərhal göstərmək",
        ],
        0,
    ),
    (
        "15 müsahibədən sonra komanda yüzlərlə qeydi mövzulara görə qruplaşdırmaq istəyir. Ən uyğun sintez "
        "metodu hansıdır?",
        [
            "Yaxınlıq diaqramı (affinity diagram)",
            "Gantt diaqramı",
            "A/B testi",
            "Sayt xəritəsi (sitemap)",
        ],
        0,
    ),
    # ── 3. Səyahət xəritəsi və problem bəyanatı ────────────────────────────────────────────────────────────────
    (
        "İstifadəçi səyahət xəritəsinin (user journey map) tipik komponentləri hansılardır?",
        [
            "Aktor, ssenari və məqsəd, mərhələlər, hərəkətlər, düşüncələr və emosiyalar, imkanlar",
            "Yalnız ekranların ardıcıllığı və düymələrin adları",
            "Server arxitekturası və verilənlər bazası cədvəlləri",
            "Rəng palitrası, şriftlər və ikonlar",
        ],
        0,
    ),
    (
        "Empatiya xəritəsinin (empathy map) dörd klassik kvadrantı hansılardır?",
        [
            "Deyir, düşünür, edir, hiss edir",
            "Görür, alır, satır, paylaşır",
            "Problem, həll, qiymət, kanal",
            "Güclü tərəf, zəif tərəf, imkan, təhlükə",
        ],
        0,
    ),
    (
        "Hansı ifadə yaxşı tərtib olunmuş istifadəçi ehtiyacı bəyanatıdır (user need statement)?",
        [
            "«İş-təhsil qrafiki sıx olan qiyabi tələbəyə dekanlığa getmədən arayış sifariş etmək lazımdır, çünki "
            "dekanlığın iş saatları onun iş vaxtı ilə üst-üstə düşür»",
            "«Portala mavi rəngli böyük «Sifariş et» düyməsi əlavə etmək lazımdır»",
            "«İstifadəçilər daha yaxşı tətbiq istəyirlər»",
            "«Arayış modulunu React ilə yenidən yazmaq lazımdır»",
        ],
        0,
    ),
    (
        "«Necə edə bilərik ki...?» (How Might We) sualının rolu nədir?",
        [
            "Problem bəyanatını ideya yaratmağa açıq, lakin istiqamətli suala çevirmək",
            "Layihənin büdcəsini hesablamaq",
            "Hazır həllin düzgünlüyünü sübut etmək",
            "İstifadəçi testinin ssenarisini yazmaq",
        ],
        0,
    ),
    (
        "Səyahət xəritəsində emosiya əyrisinin ən aşağı nöqtəsi «ödəniş qəbzinin yüklənməsi» mərhələsinə "
        "düşür. Bu, komanda üçün nə deməkdir?",
        [
            "Bu mərhələ ən böyük ağrı nöqtəsidir və dizayn imkanları üçün prioritet namizəddir",
            "Bu mərhələni xəritədən silmək lazımdır, çünki mənfi təsir bağışlayır",
            "Problemin səbəbi istifadəçilərdir, onlara təlim keçmək kifayətdir",
            "Emosiya əyrisi dekorativ elementdir və qərar qəbuluna təsir etmir",
        ],
        0,
    ),
    (
        "Səyahət xəritəsi (journey map) ilə xidmət planı (service blueprint) arasındakı əsas fərq nədir?",
        [
            "Xidmət planı istifadəçiyə görünən addımlarla yanaşı arxa plandakı prosesləri, işçiləri və sistemləri "
            "də göstərir",
            "Səyahət xəritəsi yalnız proqramçılar, xidmət planı isə yalnız müştərilər üçündür",
            "Xidmət planı vizual deyil, yalnız mətn formasında olur",
            "Heç bir fərq yoxdur, terminlər sinonimdir",
        ],
        0,
    ),
    # ── 4. İnformasiya arxitekturası və istifadəçi axınları ────────────────────────────────────────────────────
    (
        "Açıq (open) kart çeşidləməsində (card sorting) iştirakçılardan nə tələb olunur?",
        [
            "Kartları özlərinə məntiqli gələn qruplara ayırmaq və qruplara özləri ad vermək",
            "Kartları dizaynerin əvvəlcədən adlandırdığı kateqoriyalara yerləşdirmək",
            "Hazır menyuda konkret elementi tapmaq",
            "Kartların rəngini və şriftini seçmək",
        ],
        0,
    ),
    (
        "Mövcud naviqasiya iyerarxiyasında istifadəçilərin lazımi bölməni tapıb-tapmadığını vizual dizayndan "
        "asılı olmayaraq yoxlamaq üçün hansı metod uyğundur?",
        [
            "Ağac testi (tree testing)",
            "Açıq kart çeşidləməsi",
            "Göz izləmə (eye tracking) ilə vizual test",
            "Fokus qrup müzakirəsi",
        ],
        0,
    ),
    (
        "İstifadəçi axını (user flow) diaqramı nəyi təsvir edir?",
        [
            "İstifadəçinin konkret məqsədə çatmaq üçün keçdiyi ekranları, qərar nöqtələrini və addımları",
            "Şirkətin təşkilati strukturunu",
            "Saytın bütün səhifələrinin vizual dizaynını",
            "Serverlər arasında verilənlərin ötürülməsini",
        ],
        0,
    ),
    (
        "Universitet saytının menyusu fakültələrin daxili struktur adları ilə qurulub və tələbələr «Təqaüd» "
        "səhifəsini tapa bilmirlər. Əsas informasiya arxitekturası problemi nədir?",
        [
            "Struktur istifadəçinin zehni modelinə deyil, təşkilatın daxili quruluşuna əsaslanır",
            "Menyunun rəngi kifayət qədər kontrastlı deyil",
            "Saytda kifayət qədər animasiya yoxdur",
            "Səhifələrin yüklənmə sürəti aşağıdır",
        ],
        0,
    ),
    (
        "Sayt xəritəsi (sitemap) ilə istifadəçi axını arasındakı fərq hansıdır?",
        [
            "Sayt xəritəsi məzmunun iyerarxik strukturunu, istifadəçi axını isə konkret tapşırığın ardıcıl yolunu "
            "göstərir",
            "Sayt xəritəsi yalnız mobil tətbiqlər, istifadəçi axını isə yalnız veb saytlar üçündür",
            "İstifadəçi axını vizual dizaynın son mərhələsidir, sayt xəritəsi isə proqram kodudur",
            "Fərq yoxdur, hər ikisi eyni diaqramdır",
        ],
        0,
    ),
    (
        "Hik qanununa (Hick's law) görə menyuda seçimlərin sayı artdıqca nə baş verir?",
        [
            "Qərar qəbul etmək üçün lazım olan vaxt artır",
            "İstifadəçi düyməni daha sürətlə tapır",
            "Ekranda kontrast avtomatik yüksəlir",
            "Səhifənin yüklənmə vaxtı azalır",
        ],
        0,
    ),
    # ── 5. Vayrfreym (wireframe) ──────────────────────────────────────────────────────────────────────────────
    (
        "Aşağı dəqiqlikli (low-fidelity) vayrfreymin əsas üstünlüyü nədir?",
        [
            "Strukturu və iyerarxiyanı tez və ucuz sınamağa imkan verir, müzakirəni rəng-şrift detallarından "
            "yayındırmır",
            "Birbaşa proqramçılara son piksel dəqiqliyində spesifikasiya kimi təhvil verilir",
            "Brend rənglərini və real fotoşəkilləri yoxlamaq üçün ən yaxşı vasitədir",
            "İstifadəçi testini tamamilə əvəz edir",
        ],
        0,
    ),
    (
        "Vayrfreymdə real mətn əvəzinə hər yerdə «Lorem ipsum» işlətməyin əsas riski nədir?",
        [
            "Real məzmunun uzunluğu və strukturu ilə bağlı problemlər (uzun adlar, sətrə sığmama) gec aşkarlanır",
            "Fayl ölçüsü həddindən artıq böyüyür",
            "Figma faylı açılmır",
            "Vayrfreym avtomatik olaraq yüksək dəqiqlikli maketə çevrilir",
        ],
        0,
    ),
    (
        "Vayrfreym, maket (mockup) və prototip arasındakı düzgün fərq hansıdır?",
        [
            "Vayrfreym strukturu, maket statik vizual görünüşü, prototip isə interaktiv davranışı göstərir",
            "Vayrfreym ən son mərhələdir, prototip isə ilk qələm eskizidir",
            "Maket yalnız kağızda, vayrfreym isə yalnız kodla hazırlanır",
            "Üçü də eyni şeydir, sadəcə fərqli proqramlarda adlanır",
        ],
        0,
    ),
    (
        "«Crazy 8s» texnikası nə üçün istifadə olunur?",
        [
            "8 dəqiqədə 8 fərqli eskiz çəkərək qısa vaxtda çoxlu ideya variantı yaratmaq",
            "8 istifadəçi ilə istifadə rahatlığı testi aparmaq",
            "8 rəngdən ibarət palitra seçmək",
            "Səhifəni 8 sütunlu torla bölmək",
        ],
        0,
    ),
    (
        "Mobil-öncəlikli (mobile-first) yanaşmada vayrfreymlər niyə əvvəlcə kiçik ekran üçün çəkilir?",
        [
            "Məhdud sahə dizayneri ən vacib məzmunu və funksiyanı prioritetləşdirməyə məcbur edir",
            "Kiçik ekranlarda dizayn qaydaları tətbiq olunmur",
            "Mobil cihazlarda rəngdən istifadə etmək olmaz",
            "Böyük ekranlar üçün dizayn ümumiyyətlə lazım deyil",
        ],
        0,
    ),
    (
        "Vayrfreymflou (wireflow) nədir?",
        [
            "Vayrfreym ekranlarını istifadəçi axını oxları ilə birləşdirən, interaksiya və keçidləri göstərən sənəd",
            "Vayrfreymlərin rənglənmiş versiyası",
            "Proqram kodundan avtomatik yaradılan diaqram",
            "Yalnız mətnlərdən ibarət sayt xəritəsi",
        ],
        0,
    ),
    # ── 6. Vizual UI dizayn: tipoqrafiya, rəng, tor, dizayn sistemi ───────────────────────────────────────────
    (
        "8 nöqtəli tor (8pt grid) sistemində hansı aralıq dəyərləri ardıcıl istifadə olunur?",
        [
            "8, 16, 24, 32, 40 piksel kimi 8-in misilləri",
            "7, 13, 19, 27 piksel kimi təsadüfi dəyərlər",
            "Yalnız 8 piksel, başqa heç bir dəyər",
            "Ekran enindən asılı olaraq hər dəfə fərqli faiz",
        ],
        0,
    ),
    (
        "Vizual iyerarxiya yaratmağın əsas vasitələri hansılardır?",
        [
            "Ölçü, rəng və kontrast, çəki, boşluq və yerləşmə",
            "Yalnız animasiya və səs effektləri",
            "Səhifədəki sözlərin sayı",
            "Faylın formatı və ölçüsü",
        ],
        0,
    ),
    (
        "UI dizaynında tipoqrafik şkalanın (type scale) məqsədi nədir?",
        [
            "Başlıq, əsas mətn və etiketlər üçün məhdud, ardıcıl ölçü dəstindən istifadə edərək iyerarxiya və "
            "bütövlük yaratmaq",
            "Hər ekranda mümkün qədər çox fərqli şriftdən istifadə etmək",
            "Mətnin ölçüsünü ekranın parlaqlığına görə dəyişmək",
            "Bütün mətnləri eyni ölçüdə göstərmək",
        ],
        0,
    ),
    (
        "Dizayn tokenləri (design tokens) nədir?",
        [
            "Rəng, şrift ölçüsü, aralıq kimi dizayn qərarlarının adlandırılmış və təkrar istifadə olunan dəyərləri "
            "(məs. color-primary, space-16)",
            "Figma-ya daxil olmaq üçün istifadə olunan şifrələr",
            "Dizaynerlərə ödənilən bonus xalları",
            "Yalnız ikonlardan ibarət kitabxana",
        ],
        0,
    ),
    (
        "Atomar dizayn (atomic design) metodologiyasında «molekul» nəyə nümunədir?",
        [
            "Etiket, daxiletmə sahəsi və düymədən ibarət axtarış forması",
            "Tək bir rəng və ya şrift",
            "Bütöv səhifə şablonu",
            "Real məzmunla doldurulmuş son səhifə",
        ],
        0,
    ),
    (
        "Tətbiqin bir ekranında əsas düymə yaşıl, digərində mavi, üçüncüsündə isə narıncıdır. Bu problemin "
        "sistemli həlli hansıdır?",
        [
            "Dizayn sistemində vahid «əsas düymə» komponenti və rəng tokeni müəyyən edib bütün ekranlarda "
            "istifadə etmək",
            "Hər ekran üçün ayrı dizayner təyin etmək",
            "Düymələri tamamilə silib mətn keçidləri ilə əvəzləmək",
            "Rəng fərqini saxlamaq, çünki müxtəliflik istifadəçinin diqqətini cəlb edir",
        ],
        0,
    ),
    # ── 7. Prototip və usability testi (Figma) ─────────────────────────────────────────────────────────────────
    (
        "Yakob Nilsenin tədqiqatına görə kiçik iterativ keyfiyyət testində (usability testing) təxminən neçə iştirakçı "
        "problemlərin böyük hissəsini (~85%) aşkarlamağa kifayət edir?",
        ["5 iştirakçı", "1 iştirakçı", "50 iştirakçı", "500 iştirakçı"],
        0,
    ),
    (
        "«Ucadan düşünmə» (think-aloud) protokolunda iştirakçıdan nə xahiş olunur?",
        [
            "Tapşırığı yerinə yetirərkən nə düşündüyünü, nə axtardığını və nə gözlədiyini səsli ifadə etmək",
            "Test bitdikdən sonra yazılı esse yazmaq",
            "Moderatorun hər addımı izah etməsini sakitcə dinləmək",
            "Yalnız «bəli» və ya «xeyr» cavabı vermək",
        ],
        0,
    ),
    (
        "İstifadə rahatlığı testi (usability test) üçün hansı tapşırıq düzgün tərtib olunub?",
        [
            "«Sabah təqaüd idarəsinə təqdim etmək üçün təhsil aldığınızı təsdiqləyən arayış lazımdır. "
            "Onu sifariş edin.»",
            "Yuxarı sağ küncdəki «Arayışlar» menyusuna klikləyib «Yeni sifariş» düyməsini basın.",
            "«Arayış sifarişi səhifəsini bəyəndinizmi?»",
            "«Saytda nəyi dəyişərdiniz?»",
        ],
        0,
    ),
    (
        "Figma-da bir komponentin «əsas» (main component) nüsxəsinə edilən dəyişiklik nəyə təsir edir?",
        [
            "Ondan yaradılmış bütün nüsxələrə (instance), əgər həmin xassə nüsxədə ayrıca dəyişdirilməyibsə",
            "Yalnız əsas komponentin özünə, nüsxələr dəyişmir",
            "Faylın bütün çərçivələrinin rəngini dəyişir",
            "Heç nəyə, çünki komponentlər yalnız ixrac üçündür",
        ],
        0,
    ),
    (
        "Figma prototipində eyni adlı qatların vəziyyətləri arasında hamar keçid animasiyası yaratmaq üçün hansı "
        "animasiya növü istifadə olunur?",
        ["Smart animate", "Instant", "Dissolve", "Export as GIF"],
        0,
    ),
    (
        "Sistem istifadəyə yararlılıq şkalası (SUS) haqqında hansı ifadə doğrudur?",
        [
            "10 ifadədən ibarət anketdir, nəticə 0–100 aralığında hesablanır və təxminən 68 orta göstərici sayılır",
            "İstifadəçinin göz hərəkətlərini ölçən cihazdır",
            "Nəticəsi birbaşa faizlə ifadə olunur, 68 bal 68% uğurlu tapşırıq deməkdir",
            "Yalnız proqramçıların doldurduğu texniki yoxlama siyahısıdır",
        ],
        0,
    ),
    # ── 8. Əlçatanlıq (WCAG) və yekun keys-stadi ───────────────────────────────────────────────────────────────
    (
        "WCAG-in dörd əsas prinsipi (POUR) hansılardır?",
        [
            "Qavranıla bilən, idarə oluna bilən, anlaşıqlı, möhkəm",
            "Sürətli, ucuz, gözəl, təhlükəsiz",
            "Rəngli, interaktiv, mobil, animasiyalı",
            "Planlaşdırma, dizayn, proqramlaşdırma, buraxılış",
        ],
        0,
    ),
    (
        "WCAG 2.2 AA səviyyəsinə görə adi ölçülü mətnlə fon arasında minimum kontrast nisbəti nə qədər olmalıdır?",
        ["4,5:1", "2:1", "3:1", "10:1"],
        0,
    ),
    (
        "Formada səhv doldurulmuş sahələr yalnız qırmızı çərçivə ilə göstərilir. Hansı WCAG tələbi pozulur?",
        [
            "Məlumat yalnız rənglə ötürülməməlidir (Use of Color) — mətnli səhv izahı və ya ikon da lazımdır",
            "Video üçün subtitr olmalıdır",
            "Səhifənin dili göstərilməlidir",
            "Sayt 2 saniyədən tez yüklənməlidir",
        ],
        0,
    ),
    (
        "Yalnız dekorativ məqsəd daşıyan şəkil üçün ekran oxuyucusu baxımından düzgün yanaşma hansıdır?",
        [
            'Boş alt atributu (alt="") vermək ki, ekran oxuyucusu onu ötürsün',
            "alt atributuna faylın adını (məs. «IMG_2041.jpg») yazmaq",
            "alt atributuna «şəkil» sözünü yazmaq",
            "Şəkli mətnin içinə yerləşdirib alt atributunu tamamilə silmək",
        ],
        0,
    ),
    (
        "Klaviatura ilə naviqasiya edən istifadəçi üçün hansı tələb vacibdir?",
        [
            "Bütün interaktiv elementlərə klaviatura ilə çatmaq mümkün olmalı və fokus görünən olmalıdır",
            "Fokus göstəricisini dizayn təmizliyi üçün CSS ilə gizlətmək lazımdır",
            "Klaviatura istifadəçiləri yalnız ana səhifəni görməlidir",
            "Bütün əməliyyatlar yalnız siçanın sağ düyməsi ilə yerinə yetirilməlidir",
        ],
        0,
    ),
    (
        "Portfolio üçün UX keys-stadisinin (case study) ən güclü strukturu hansıdır?",
        [
            "Kontekst və problem, sizin rolunuz, tədqiqat və prosesdə qəbul edilən qərarlar, nəticə və ölçülən "
            "təsir, öyrənilən dərslər",
            "Yalnız ən gözəl son ekranların böyük şəkilləri, izahsız",
            "İstifadə olunan bütün proqramların siyahısı və onların loqoları",
            "Layihə zamanı yazılmış bütün mesajların tam surəti",
        ],
        0,
    ),
]
