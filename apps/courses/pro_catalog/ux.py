"""UX/UI dizayn: istifadəçi tədqiqatından interaktiv prototipə — sertifikatlı peşəkar kurs (8 mövzu).

Kurs boyu tələbə bir layihə üzərində işləyir — universitetin «Elektron arayış sifarişi» xidmətinin yenidən
dizaynı: tədqiqat → səyahət xəritəsi → informasiya arxitekturası → vayrfreym → vizual dizayn → Figma prototipi və
test → əlçatanlıq auditi və yekun keys-stadi. Hər mövzuda ``deliverable`` (təhvil veriləcək iş) və ``rubric``
(meyar, bal; cəmi 10) var — bunlar kursun qiymətləndirilən tapşırıqlarına çevrilir.

Video ID-ləri 2026-12-08-də YouTube oEmbed (HTTP 200 + başlıq), sənəd keçidləri HTTP 200 ilə yoxlanılıb.
Sual bankı ``ux_questions.py``-dadır.
"""

from .ux_questions import QUESTIONS

YT = "https://www.youtube.com/watch?v="
WIKI = "https://en.wikipedia.org/wiki/"
NNG = "https://www.nngroup.com/articles/"

COURSE = {
    "key": "ux",
    "title": "UX/UI dizayn: istifadəçi tədqiqatından interaktiv prototipə",
    "track": "uiux",
    "area": "arts",
    "certificate_title": "UX/UI Design Professional",
    "pass_percent": 80,
    "description": (
        "İstifadəçi təcrübəsi (UX) və interfeys (UI) dizaynını peşəkar səviyyədə öyrənin: dizayn təfəkkürü, "
        "istifadəçi müsahibələri, sorğular və personalar, səyahət xəritələri, informasiya arxitekturası, "
        "vayrfreym, tipoqrafiya, rəng, tor və dizayn sistemləri, Figma-da interaktiv prototip, istifadə "
        "rahatlığı testi və WCAG əlçatanlıq standartları. Kurs boyu universitetin real xidmətini — elektron "
        "arayış sifarişini — tədqiqatdan prototipə qədər yenidən dizayn edir və hər mərhələni qiymətləndirilən "
        "tapşırıq kimi təhvil verirsiniz. Sonda yekun keys-stadi portfolionuzun əsas işinə çevrilir. Sertifikat "
        "imtahanından ən azı 80% toplayan tələbə QR kodla yoxlanılan rəsmi «UX/UI Design Professional» "
        "sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. UX əsasları və dizayn təfəkkürü",
            "goal": (
                "UX istifadəçinin məhsulla bütün qarşılıqlı əlaqəsini — ehtiyacın yaranmasından tapşırığın "
                "başa çatmasına qədər — əhatə edir, UI isə bu təcrübənin görünən və toxunulan qatıdır. Yaxşı "
                "təcrübə faydalı, istifadəsi rahat, əlçatan və etibarlı olur; bunu dizaynerin zövqü deyil, real "
                "istifadəçilərlə yoxlanılan qərarlar müəyyən edir. Dizayn təfəkkürü (empatiya, problemin təyini, "
                "ideya, prototip, test) və «Double Diamond» modeli problemi düzgün tapmağı həlli tapmaqdan ayırır. "
                "Nilsenin 10 evristikası (sistemin vəziyyətinin görünməsi, səhvlərin qarşısının alınması, "
                "yadda saxlamaq əvəzinə tanımaq və s.) mövcud interfeysi sürətlə qiymətləndirməyə imkan verir. "
                "Bu mövzuda UX dizaynerin rolunu, məhsul komandasındakı yerini və iterativ iş tərzini öyrənirsiniz."
            ),
            "task": (
                "Universitetin mövcud «Elektron arayış sifarişi» xidmətini (və ya oxşar tələbə xidmətini) Nilsenin "
                "10 evristikası üzrə qiymətləndirin: hər pozuntu üçün ekran görüntüsü, pozulan evristika, "
                "ciddilik dərəcəsi (0–4) və qısa təklif yazın. Sonra layihə üçün dizayn təfəkkürü mərhələlərinə "
                "uyğun ilkin iş planı tərtib edin."
            ),
            "deliverable": (
                "Ən azı 8 tapıntıdan ibarət evristik qiymətləndirmə cədvəli (PDF) və dizayn təfəkkürü mərhələləri "
                "üzrə bir səhifəlik layihə planı."
            ),
            "rubric": [
                ("Tapıntıların evristikalara düzgün aid edilməsi", 3),
                ("Ciddilik dərəcələrinin əsaslandırılması", 2),
                ("Təkliflərin konkretliyi və icra oluna bilməsi", 3),
                ("Layihə planının dizayn təfəkkürü mərhələlərinə uyğunluğu", 2),
            ],
            "videos": [
                ("UX dizayn nədir? Tam icmal", YT + "SRec90j6lTY", "AJ&Smart · UX dizaynerin işi və prosesi."),
                ("Dizayn təfəkkürü 101", YT + "6lmvCqvmjfE", "NNgroup · mərhələlər qısa və aydın."),
                ("UX dizayn əslində nədir?", YT + "Ovj4hFxko7c", "UX Mastery · sahəyə giriş."),
            ],
            "links": [
                ("UX-in tərifi", NNG + "definition-user-experience/", "Nielsen Norman Group."),
                ("Dizayn təfəkkürü 101", NNG + "design-thinking/", "Nielsen Norman Group · mərhələlər."),
            ],
        },
        {
            "title": "2. İstifadəçi tədqiqatı: müsahibə, sorğu və persona",
            "goal": (
                "Tədqiqat dizayn qərarlarını fərziyyədən faktlara keçirir. Keyfiyyət metodları (müsahibə, "
                "müşahidə) «niyə» sualına, kəmiyyət metodları (sorğu, analitika) isə «nə qədər» sualına cavab "
                "verir; metod tədqiqat sualına və layihə mərhələsinə görə seçilir. Yaxşı müsahibə açıq, "
                "istiqamətləndirməyən suallarla keçmiş real təcrübəyə fokuslanır, sorğu isə hər sualda yalnız bir "
                "şeyi soruşur və cavab variantlarını balanslı verir. Toplanan qeydlər yaxınlıq diaqramı ilə "
                "mövzulara qruplaşdırılır və tapıntılar tədqiqata əsaslanan personalarda ümumiləşdirilir. Etik "
                "qaydalar — razılıq, anonimlik, məlumatların qorunması — tədqiqatın ayrılmaz hissəsidir."
            ),
            "task": (
                "Arayış sifarişi xidməti üçün tədqiqat planı yazın (məqsəd, suallar, iştirakçı profili), 8–10 "
                "suallıq müsahibə bələdçisi hazırlayın və ən azı 5 tələbə ilə (əyani və qiyabi) müsahibə aparın. "
                "Paralel olaraq 8–12 suallıq qısa onlayn sorğu keçirin. Nəticələri yaxınlıq diaqramı ilə sintez "
                "edib 2 persona yaradın."
            ),
            "deliverable": (
                "Tədqiqat planı, müsahibə bələdçisi, anonimləşdirilmiş qeydlərin yaxınlıq diaqramı və tədqiqat "
                "məlumatlarına əsaslanan 2 persona (bir PDF və ya FigJam keçidi)."
            ),
            "rubric": [
                ("Tədqiqat planının və sualların keyfiyyəti (açıq, istiqamətləndirməyən)", 3),
                ("Sintezin dərinliyi: mövzular və dəlillər", 3),
                ("Personaların real məlumatlara əsaslanması", 3),
                ("Etik qaydalar: razılıq və anonimlik", 1),
            ],
            "videos": [
                ("Hansı tədqiqat metodunu nə vaxt seçməli", YT + "OtUWbsvCujM", "NNgroup · metodların xəritəsi."),
                ("Müsahibənin 3 növü", YT + "jy-QGuWE7PQ", "NNgroup · strukturlu, yarımstrukturlu, sərbəst."),
                ("Personalar 101", YT + "rv9yfrV-EAs", "NNgroup · persona nədir və necə qurulur."),
            ],
            "links": [
                ("İstifadəçi müsahibələri 101", NNG + "user-interviews/", "Nielsen Norman Group."),
                ("Personalar: tədqiqata əsaslanan model", NNG + "persona/", "Nielsen Norman Group."),
            ],
        },
        {
            "title": "3. Səyahət xəritəsi, empatiya xəritəsi və problem bəyanatı",
            "goal": (
                "Səyahət xəritəsi personanın konkret məqsədə çatmaq üçün keçdiyi mərhələləri, hərəkətlərini, "
                "düşüncələrini və emosiyalarını bir vizual hekayədə birləşdirir; emosiya əyrisinin ən aşağı "
                "nöqtələri ağrı nöqtələrini və dizayn imkanlarını göstərir. Empatiya xəritəsi (deyir, düşünür, edir, "
                "hiss edir) istifadəçinin daxili dünyasını görməyə kömək edir. Xidmət planı (service blueprint) isə "
                "arxa plandakı işçiləri və sistemləri də göstərir. Tapıntılar istifadəçi ehtiyacı bəyanatına "
                "(istifadəçi + ehtiyac + səbəb) çevrilir, sonra «Necə edə bilərik ki...?» sualları ilə ideya "
                "yaratmağa açılır. Düzgün problem bəyanatı hazır həlli deyil, həll ediləcək ehtiyacı təsvir edir."
            ),
            "task": (
                "Personalarınızdan biri üçün «arayışa ehtiyac yarandı → arayış əldə edildi» səyahət xəritəsi "
                "qurun: 5–7 mərhələ, hərəkətlər, düşüncələr, emosiya əyrisi və imkanlar. Ən böyük 3 ağrı nöqtəsini "
                "seçib hər biri üçün ehtiyac bəyanatı və 3 «Necə edə bilərik ki...?» sualı yazın."
            ),
            "deliverable": (
                "Səyahət xəritəsi (FigJam və ya PDF), empatiya xəritəsi və prioritetləşdirilmiş 3 problem bəyanatı "
                "ilə «Necə edə bilərik ki...?» sualları."
            ),
            "rubric": [
                ("Səyahət xəritəsinin tamlığı: mərhələlər, emosiyalar, imkanlar", 3),
                ("Ağrı nöqtələrinin tədqiqat dəlilləri ilə əsaslandırılması", 2),
                ("Problem bəyanatlarının həll-neytral və konkret olması", 3),
                ("«Necə edə bilərik ki...?» suallarının keyfiyyəti", 2),
            ],
            "videos": [
                ("Səyahət xəritəsi 101", YT + "2W13ext26kQ", "NNgroup · komponentlər və məqsəd."),
                ("Səyahət xəritəsinin 5 addımı", YT + "M0I5gdoon6o", "NNgroup · xəritənin qurulması."),
                ("İstifadəçi ehtiyacı bəyanatları", YT + "kT0ZqwdPYRM", "NNgroup · problemin təyini."),
            ],
            "links": [
                ("Səyahət xəritəsi 101", NNG + "journey-mapping-101/", "Nielsen Norman Group."),
                ("İstifadəçi ehtiyacı bəyanatları", NNG + "user-need-statements/", "Nielsen Norman Group."),
            ],
        },
        {
            "title": "4. İnformasiya arxitekturası və istifadəçi axınları",
            "goal": (
                "İnformasiya arxitekturası (İA) məzmunun necə təşkil olunduğunu, adlandırıldığını və tapıldığını "
                "müəyyən edir; o, təşkilatın daxili strukturunu deyil, istifadəçinin zehni modelini əks "
                "etdirməlidir. Açıq kart çeşidləməsi istifadəçilərin məzmunu necə qruplaşdırdığını, qapalı kart "
                "çeşidləməsi və ağac testi isə təklif olunan strukturun işləyib-işləmədiyini göstərir. Sayt "
                "xəritəsi iyerarxiyanı, istifadəçi axını isə konkret tapşırığın addımlarını, qərar nöqtələrini və "
                "səhv yollarını təsvir edir. Hik qanunu və yayvan/dərin iyerarxiya seçimi naviqasiyanın "
                "mürəkkəbliyini idarə etməyə kömək edir."
            ),
            "task": (
                "Tələbə xidmətləri bölməsinin 25–30 məzmun elementi ilə 5+ iştirakçıda açıq kart çeşidləməsi "
                "aparın, nəticəyə əsasən sayt xəritəsi qurun və onu ağac testi ilə yoxlayın. Sonra «arayış sifarişi» "
                "üçün əsas yol, alternativ yollar və səhv halları (məs. ödəniş alınmadı) daxil olmaqla istifadəçi "
                "axını diaqramı çəkin."
            ),
            "deliverable": (
                "Kart çeşidləməsi nəticələri, yenilənmiş sayt xəritəsi, ağac testi göstəriciləri (uğur faizi) və "
                "arayış sifarişinin istifadəçi axını diaqramı."
            ),
            "rubric": [
                ("Kart çeşidləməsinin düzgün aparılması və təhlili", 3),
                ("Sayt xəritəsinin istifadəçi zehni modelinə uyğunluğu", 2),
                ("İstifadəçi axınında qərar nöqtələri və səhv hallarının əhatəsi", 3),
                ("Ağac testi nəticələrinin şərhi", 2),
            ],
            "videos": [
                ("İnformasiya arxitekturası: 3 əsas model", YT + "v39z0JPeIc8", "NNgroup · İA modelləri."),
                ("Kart çeşidləməsi: niyə və nə vaxt", YT + "B0IT9gJWpnw", "NNgroup · metodun tətbiqi."),
                ("İstifadəçi səyahəti və istifadəçi axını", YT + "dsviXwJwslI", "NNgroup · fərq və istifadə yeri."),
            ],
            "links": [
                ("Kart çeşidləməsi: tərif", NNG + "card-sorting-definition/", "Nielsen Norman Group."),
                (
                    "İstifadəçi səyahətləri və istifadəçi axınları",
                    NNG + "user-journeys-vs-user-flows/",
                    "Nielsen Norman Group.",
                ),
            ],
        },
        {
            "title": "5. Eskiz və vayrfreym: aşağı dəqiqlikdən orta dəqiqliyə",
            "goal": (
                "Vayrfreym ekranın skeletini — məzmun bloklarını, iyerarxiyanı, naviqasiyanı və əsas "
                "interaksiyaları — rəng və şrift detallarına girmədən göstərir. Kağız eskizləri və «Crazy 8s» "
                "kimi texnikalar az vaxtda çoxlu variant yaratmağa, aşağı dəqiqlikli vayrfreymlər isə strukturu "
                "ucuz sınamağa imkan verir. Mobil-öncəlikli yanaşma ən vacib məzmunu prioritetləşdirməyə məcbur "
                "edir. Vayrfreymdə mümkün qədər real mətn istifadə olunmalıdır ki, uzun adlar və boş vəziyyətlər "
                "erkən görünsün. Vayrfreym, maket və prototip arasındakı fərqi bilmək hər mərhələdə düzgün alət "
                "seçməyə kömək edir."
            ),
            "task": (
                "Arayış sifarişinin əsas ekranları üçün (arayış növünün seçimi, məlumatların təsdiqi, ödəniş, "
                "sifariş statusu) əvvəlcə «Crazy 8s» ilə kağız eskizləri çəkin, ən yaxşı variantı seçin və Figma-da "
                "mobil üçün orta dəqiqlikli vayrfreymə çevirin. Boş, yüklənmə və səhv vəziyyətlərini də göstərin."
            ),
            "deliverable": (
                "Eskizlərin fotoşəkilləri və Figma faylı keçidi: ən azı 6 mobil vayrfreym ekranı, vəziyyətlər "
                "(boş, yüklənmə, səhv) və ekranları birləşdirən vayrfreymflou."
            ),
            "rubric": [
                ("İdeya müxtəlifliyi və seçimin əsaslandırılması", 2),
                ("Məzmun iyerarxiyası və naviqasiyanın aydınlığı", 3),
                ("Vəziyyətlərin (boş, yüklənmə, səhv) əhatəsi", 3),
                ("Real məzmun və mobil-öncəlikli yanaşma", 2),
            ],
            "videos": [
                ("İlk vayrfreyminizi necə yaratmalı", YT + "qpH7-KFWZRI", "CareerFoundry · addım-addım dərs."),
                ("Prototip və vayrfreym", YT + "miVcrftnhzM", "NNgroup · nə vaxt hansını seçməli."),
                ("Figma başlanğıc üçün: ideyaları araşdırın", YT + "dXQ7IHkTiMM", "Figma · rəsmi dərs (1/4)."),
            ],
            "links": [
                ("Website wireframe", WIKI + "Website_wireframe", "Vayrfreymin növləri və məqsədi."),
                ("Vayrfreymflou (wireflows)", NNG + "wireflows/", "Nielsen Norman Group."),
            ],
        },
        {
            "title": "6. Vizual UI dizayn: tipoqrafiya, rəng, tor və dizayn sistemi",
            "goal": (
                "Vizual dizayn iyerarxiyanı ölçü, kontrast, çəki, boşluq və yerləşmə ilə qurur və istifadəçinin "
                "diqqətini əsas hərəkətə yönəldir. Tipoqrafik şkala (başlıq, əsas mətn, etiket) məhdud və ardıcıl "
                "ölçülərlə oxunaqlılıq yaradır; rəng palitrası əsas, ikinci dərəcəli, neytral və semantik "
                "(uğur, xəbərdarlıq, səhv) rollara bölünür. 8 nöqtəli tor və sütun sistemi aralıqları və "
                "düzülüşü sabit saxlayır. Dizayn sistemi tokenləri (rəng, şrift, aralıq), komponentləri və "
                "istifadə qaydalarını bir yerdə toplayaraq komandanı vahid dildə danışdırır; atomar dizayn "
                "komponentləri atom, molekul və orqanizm səviyyələrində təşkil edir."
            ),
            "task": (
                "Layihəniz üçün mini dizayn sistemi qurun: rəng tokenləri (kontrast yoxlaması ilə), tipoqrafik "
                "şkala, 8 nöqtəli aralıq şkalası, düymə, daxiletmə sahəsi, kart və status nişanı komponentləri "
                "(variantlar və vəziyyətlərlə). Sonra vayrfreymlərinizi bu sistemlə yüksək dəqiqlikli maketə "
                "çevirin."
            ),
            "deliverable": (
                "Figma faylında stil bələdçisi səhifəsi (tokenlər, şkala, komponentlər) və həmin komponentlərdən "
                "qurulmuş ən azı 6 yüksək dəqiqlikli ekran."
            ),
            "rubric": [
                ("Vizual iyerarxiya və oxunaqlılıq", 3),
                ("Rəng və tipoqrafiya tokenlərinin ardıcıl istifadəsi", 2),
                ("Komponentlərin variant və vəziyyətlərinin tamlığı", 3),
                ("Tor və aralıqların sabitliyi", 2),
            ],
            "videos": [
                ("Vizual iyerarxiya", YT + "8OTbyWndY9M", "NNgroup · diqqətin idarə olunması."),
                ("Tipoqrafiyanın 10 qaydası", YT + "QrNi9FmdlxY", "The Futur · şriftlə işləmə qaydaları."),
                ("Dizayn sistemlərinə giriş", YT + "YLo6g58vUm0", "Figma · rəsmi dərs (1-ci dərs)."),
            ],
            "links": [
                ("Material Design 3: tipoqrafiya", "https://m3.material.io/styles/typography/overview", "Google."),
                ("Material Design 3: rəng sistemi", "https://m3.material.io/styles/color/system/overview", "Google."),
            ],
        },
        {
            "title": "7. Figma-da interaktiv prototip və istifadə rahatlığı testi",
            "goal": (
                "Prototip dizayn ideyasını kod yazmadan real istifadəyə yaxın şəkildə sınamağa imkan verir. Figma-da "
                "çərçivələr interaksiyalarla (klik, hover, overlay) birləşdirilir, «Smart animate» vəziyyətlər "
                "arasında hamar keçid yaradır, komponent variantları isə interaktiv elementlərin davranışını "
                "modelləşdirir. İstifadə rahatlığı testində iştirakçıya göstəriş deyil, real ssenari əsasında "
                "tapşırıq verilir, o, ucadan düşünür, moderator isə müdaxilə etmədən müşahidə edir. Kiçik iterativ "
                "testlərdə 5 iştirakçı problemlərin böyük hissəsini aşkarlayır; tapşırıq uğuru, vaxt, səhvlər və "
                "SUS anketi nəticələri ölçülür və tapıntılar ciddiliyə görə prioritetləşdirilir."
            ),
            "task": (
                "Yüksək dəqiqlikli ekranlarınızdan arayış sifarişinin tam yolunu əhatə edən klikləmə prototipi "
                "qurun. 3 ssenarili test planı yazın, 5 tələbə ilə moderasiyalı test aparın (uzaqdan da ola "
                "bilər), tapşırıq uğurunu və SUS balını hesablayın. Ən ciddi 3 problemi düzəldib prototipin ikinci "
                "versiyasını hazırlayın."
            ),
            "deliverable": (
                "Figma prototip keçidi (v1 və v2), test planı və ssenarilər, nəticələr cədvəli (uğur, vaxt, SUS) "
                "və prioritetləşdirilmiş tapıntılar ilə qısa test hesabatı."
            ),
            "rubric": [
                ("Prototipin tamlığı və interaksiyaların düzgünlüyü", 2),
                ("Test ssenarilərinin neytral və real olması", 2),
                ("Nəticələrin ölçülməsi və təhlili", 3),
                ("Tapıntılara əsasən iterasiya (v1 → v2)", 3),
            ],
            "videos": [
                ("Figma başlanğıc üçün: prototip qurun", YT + "lTIeZ2ahEkQ", "Figma · rəsmi dərs (3/4)."),
                ("İstifadə rahatlığı testi 101", YT + "n8MnoJyl3W4", "NNgroup · metodun əsasları."),
                ("İştirakçıya ucadan düşünməyə kömək edin", YT + "tXJqAYDbRzI", "NNgroup · moderasiya texnikası."),
            ],
            "links": [
                (
                    "Figma: prototiplər bələdçisi",
                    "https://help.figma.com/hc/en-us/articles/360040314193-Guide-to-prototyping-in-Figma",
                    "Figma Help Center.",
                ),
                ("İstifadə rahatlığı testi 101", NNG + "usability-testing-101/", "Nielsen Norman Group."),
            ],
        },
        {
            "title": "8. Əlçatanlıq (WCAG) və yekun layihə: keys-stadi və portfolio",
            "goal": (
                "Əlçatanlıq məhsulun görmə, eşitmə, hərəkət və idrak məhdudiyyəti olan insanlar da daxil olmaqla "
                "hamı tərəfindən istifadəsini təmin edir. WCAG 2.2 dörd prinsipə (qavranıla bilən, idarə oluna "
                "bilən, anlaşıqlı, möhkəm) əsaslanır; AA səviyyəsində adi mətn üçün kontrast ən azı 4,5:1, iri mətn "
                "və interfeys elementləri üçün 3:1 olmalı, məlumat yalnız rənglə ötürülməməli, bütün funksiyalar "
                "klaviatura ilə əlçatan və fokus görünən olmalıdır. Yekun keys-stadi kontekst və problemi, sizin "
                "rolunuzu, tədqiqat və dizayn qərarlarını, test nəticələrini və ölçülən təsiri hekayə şəklində "
                "təqdim edir — işə götürən yalnız son ekranları deyil, düşüncə prosesinizi görmək istəyir."
            ),
            "task": (
                "Prototipinizi WCAG 2.2 AA üzrə yoxlayın: rəng kontrastı, mətnli səhv mesajları, fokus ardıcıllığı, "
                "toxunma hədəflərinin ölçüsü və şəkillər üçün alternativ mətn. Tapıntıları düzəldin. Sonra bütün "
                "kurs layihəsini (tədqiqatdan v2 prototipə qədər) portfolio üçün keys-stadi kimi tərtib edin."
            ),
            "deliverable": (
                "WCAG 2.2 AA yoxlama siyahısı (düzəlişlərdən əvvəl/sonra) və 8–12 səhifəlik keys-stadi: problem, rol, "
                "proses, əsas qərarlar, test nəticələri, yekun ekranlar və öyrənilən dərslər (PDF və ya veb səhifə)."
            ),
            "rubric": [
                ("WCAG yoxlamasının tamlığı və düzəlişlər", 3),
                ("Keys-stadinin hekayə strukturu və aydınlığı", 2),
                ("Dizayn qərarlarının tədqiqat və test dəlilləri ilə əsaslandırılması", 3),
                ("Vizual təqdimatın keyfiyyəti", 2),
            ],
            "videos": [
                ("Veb əlçatanlığa və W3C standartlarına giriş", YT + "20SHvU2PKsM", "W3C WAI · rəsmi giriş."),
                ("Figma-da rəng kontrastının yoxlanması", YT + "5uvU1-2xq3U", "Figma · kontrast yoxlaması."),
                ("UX portfolio üçün keys-stadi hazırlamaq", YT + "jt1WroGHvBs", "NNgroup · keys-stadinin quruluşu."),
            ],
            "links": [
                (
                    "WCAG 2 icmalı",
                    "https://www.w3.org/WAI/standards-guidelines/wcag/",
                    "W3C Web Accessibility Initiative.",
                ),
                ("UX dizayn portfolioları", NNG + "ux-design-portfolios/", "Nielsen Norman Group."),
            ],
        },
    ],
    "exam": {"title": "UX/UI dizayn — sertifikat imtahanı", "questions": QUESTIONS},
}
