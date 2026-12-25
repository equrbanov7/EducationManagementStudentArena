"""Viktorina: biologiya, tibb, ekologiya, psixologiya."""

from .base import section

BIOLOGY = section(
    "biology",
    "bi",
    (
        (
            "Fotosintezdə ayrılan oksigen hansı maddədən gəlir?",
            ("Sudan", "Karbon qazından", "Qlükozadan", "Xlorofildən"),
            "İşıq mərhələsində su parçalanır (fotoliz) və oksigen ayrılır.",
        ),
        (
            "DNT gel-elektroforezində hansı fraqmentlər daha uzağa gedir?",
            ("Qısa fraqmentlər", "Uzun fraqmentlər", "Hamısı eyni məsafəyə gedir", "Müsbət yüklü fraqmentlər"),
            "Gelin məsamələrindən qısa molekullar daha asan keçir; DNT mənfi yüklüdür və anoda doğru hərəkət edir.",
        ),
        (
            "Sakitlikdə tipik neyronun membran potensialı təxminən neçə millivoltdur?",
            ("−70 mV", "+70 mV", "0 mV", "−700 mV"),
            "Hüceyrənin daxili tərəfi xaricə nisbətən mənfi yüklüdür; bunu ion qradiyentləri və K⁺ kanalları yaradır.",
        ),
        (
            "Bitkidə suyun buxarlanması əsasən hansı quruluşlardan gedir?",
            ("Ağızcıqlardan", "Kök tüklərindən", "Kambidən", "Floemadan"),
            "Transpirasiya əsasən yarpaqdakı ağızcıqlardan gedir və onları qapayıcı hüceyrələr tənzimləyir.",
        ),
        (
            "Eukariot hüceyrədə ATF-in əsas hissəsi aerob tənəffüsdə harada sintez olunur?",
            ("Mitoxondridə", "Nüvədə", "Holci aparatında", "Lizosomda"),
            "Oksidləşdirici fosforlaşma mitoxondrinin daxili membranında gedir.",
        ),
        (
            "DNT-də adenin hansı əsasla cütləşir?",
            ("Timinlə", "Sitozinlə", "Quaninlə", "Urasillə"),
            "DNT-də A–T iki, G–C üç hidrogen rabitəsi ilə birləşir; urasil RNT-də olur.",
        ),
        (
            "Məhdud resurslu mühitdə populyasiyanın sayı loqistik modelə görə hansı həddə yaxınlaşır?",
            ("Mühitin tutumuna", "Sıfra", "Sonsuzluğa", "İlkin saya"),
            "Say artdıqca rəqabət güclənir və artım mühit tutumunda (K) dayanır.",
        ),
        (
            "İnsanın somatik hüceyrəsində adətən neçə xromosom var?",
            ("46", "23", "48", "44"),
            "23 cüt — 46 xromosom; cinsiyyət hüceyrələrində isə 23-dür.",
        ),
    ),
)

MEDICINE = section(
    "medicine",
    "me",
    (
        (
            "EKQ-də QRS kompleksi nəyi göstərir?",
            (
                "Mədəciklərin depolyarizasiyasını",
                "Qulaqcıqların depolyarizasiyasını",
                "Mədəciklərin repolyarizasiyasını",
                "Klapanların bağlanmasını",
            ),
            "P dişciyi qulaqcıqların, QRS mədəciklərin depolyarizasiyası, T dişciyi mədəciklərin repolyarizasiyasıdır.",
        ),
        (
            "Ürəyin normal ritmini hansı quruluş müəyyən edir?",
            ("Sinus (SA) düyünü", "Atrioventrikulyar düyün", "Purkinye lifləri", "His dəstəsi"),
            "SA düyünü ən yüksək avtomatizmə malikdir və impulsu birinci yaradır.",
        ),
        (
            "Hər iki valideyn autosom-resessiv xəstəliyin sağlam daşıyıcısıdır. Uşağın xəstə olma ehtimalı neçədir?",
            ("25 %", "50 %", "75 %", "100 %"),
            "Aa × Aa çarpazlaşmasında aa genotipinin ehtimalı 1/4-dür.",
        ),
        (
            "AB0 sistemində 0 (I) qrup qanı olan şəxsin eritrositlərində hansı antigenlər var?",
            ("Nə A, nə B antigeni", "Yalnız A", "Yalnız B", "Həm A, həm B"),
            "0 qrupunda eritrositdə A və B antigenləri yoxdur, plazmada isə anti-A və anti-B anticisimləri var.",
        ),
        (
            "Antibiotiklər hansı xəstəliyin törədicisinə təsir etmir?",
            (
                "Qrip virusuna",
                "Streptokokk anginasının törədicisinə",
                "Vərəm mikobakteriyasına",
                "Bakterial pnevmoniyanın törədicisinə",
            ),
            "Antibiotiklər bakteriyalara qarşıdır; virusların onların hədəf aldığı quruluşları yoxdur.",
        ),
        (
            "Qram boyasında qram-müsbət bakteriyalar hansı rəngdə görünür?",
            ("Bənövşəyi", "Çəhrayı", "Yaşıl", "Sarı"),
            "Qalın peptidoqlikan qatı kristal-violet–yod kompleksini saxlayır.",
        ),
        (
            "Qanda qlükozanın səviyyəsini aşağı salan hormon hansıdır?",
            ("İnsulin", "Qlükaqon", "Adrenalin", "Kortizol"),
            "İnsulin qlükozanın hüceyrələrə keçməsini və ehtiyat kimi toplanmasını artırır.",
        ),
        (
            "Bakteriyanın antibiotikə həssaslığını yoxlayan diskdiffuziya üsulunda nə ölçülür?",
            (
                "Diskin ətrafındakı ləngimə zonası",
                "Diskin üstündəki koloniyaların rəngi",
                "Qidalı mühitin pH-ı",
                "Bakteriyanın uzunluğu",
            ),
            "Disk ətrafında bakteriyanın bitmədiyi zonanın diametri cədvəl hədləri ilə müqayisə edilir.",
        ),
    ),
)

ECOLOGY = section(
    "ecology",
    "ec",
    (
        (
            "Enerji bir qida səviyyəsindən növbətiyə keçəndə orta hesabla təxminən neçə faizi ötürülür?",
            ("10 %", "50 %", "90 %", "100 %"),
            "Enerjinin çoxu tənəffüsə və istiliyə gedir, buna görə qida zəncirləri qısa olur.",
        ),
        (
            "Çaya üzvi tullantı axıdılandan sonra aşağı axında həll olmuş oksigen əvvəlcə niyə azalır?",
            (
                "Mikroorqanizmlər üzvi maddəni parçalayanda oksigen sərf edir",
                "Tullantı suyu soyudur və oksigen dibə çökür",
                "Balıqların sayı kəskin artır",
                "Çayın axın sürəti artır",
            ),
            "Bu, biokimyəvi oksigen tələbatıdır (BOT); sonra hava ilə təmas oksigeni bərpa edir.",
        ),
        (
            "Evtrofikasiyanın əsas səbəbi hansı maddələrin suya çox düşməsidir?",
            ("Azot və fosforun", "Həll olmuş oksigenin", "Qum və gilin", "Xörək duzunun"),
            "Qida maddələri yosunların kütləvi artımına səbəb olur, onların çürüməsi isə oksigeni tükədir.",
        ),
        (
            "Atmosferin aşağı qatında temperatur inversiyası çirklənməyə necə təsir edir?",
            (
                "Çirkləndiricilərin yuxarı qarışmasına mane olur",
                "Çirkləndiriciləri tez dağıdır",
                "Heç təsir etmir",
                "Tüstünü yerə çökdürüb zərərsizləşdirir",
            ),
            "Üstdəki isti hava qatı qapaq kimi işləyir və şaquli qarışmanı zəiflədir.",
        ),
        (
            "Sənaye dövründən bəri iqlim istiləşməsinə ən böyük töhfə verən, insan fəaliyyətindən gələn istixana qazı hansıdır?",
            ("Karbon qazı", "Azot", "Arqon", "Oksigen"),
            "CO₂ əsasən yanacaqların yandırılmasından yaranır; azot və oksigen istixana qazı deyil.",
        ),
        (
            "Stratosferdəki ozon qatı canlıları nədən qoruyur?",
            ("Ultrabənövşəyi şüalardan", "Turşu yağışlarından", "Radiodalğalardan", "Küləkdən"),
            "Ozon UV-C-ni tam, UV-B-nin isə çox hissəsini udur.",
        ),
        (
            "Növün təbii yaşayış yerindən kənara gətirilib yerli növləri sıxışdırması necə adlanır?",
            ("İnvaziya", "Simbioz", "Suksessiya", "Endemizm"),
            "İnvaziv növlərin yeni mühitdə çox vaxt təbii düşməni olmur.",
        ),
        (
            "Albedosu ən yüksək olan səth hansıdır?",
            ("Təzə qar", "Açıq okean", "Meşə", "Asfalt"),
            "Təzə qar düşən günəş işığının təxminən 80–90 faizini əks etdirir.",
        ),
    ),
)

PSYCHOLOGY = section(
    "psychology",
    "ps",
    (
        (
            "Stroop effektində sözün mənası ilə yazıldığı rəng uyğun gəlməyəndə nə baş verir?",
            ("Rəngi adlandırmaq ləngiyir", "Rəngi adlandırmaq sürətlənir", "Oxumaq mümkün olmur", "Rənglər görünmür"),
            "Oxumaq avtomatlaşıb və rəngin adlandırılmasına mane olur.",
        ),
        (
            "Corc Millerin 1956-cı il məqaləsinə görə qısamüddətli yaddaşın həcmi təxminən neçə elementdir?",
            ("7 ± 2", "20 ± 5", "2 ± 1", "50 ± 10"),
            "Elementləri mənalı qruplara birləşdirmək (chunking) daha çox məlumat saxlamağa kömək edir.",
        ),
        (
            "Siyahını yadda saxlayanda ilk və son sözlərin ortadakılardan yaxşı xatırlanması necə adlanır?",
            ("Sıra mövqeyi effekti", "Halo effekti", "Plasebo effekti", "Zeyqarnik effekti"),
            "İlk sözlərin üstünlüyü «primacy», sonuncularınkı «recency» effekti adlanır.",
        ),
        (
            "İvan Pavlovun itlərlə təcrübələri hansı öyrənmə növünü göstərib?",
            ("Klassik şərtlənməni", "Operant şərtlənməni", "Müşahidə ilə öyrənməni", "Qavrayışla (insaytla) öyrənməni"),
            "Neytral siqnal yeməklə dəfələrlə birləşdiriləndə özü ağız suyu ifrazı yaradırdı.",
        ),
        (
            "İnsanın öz fikrini təsdiqləyən məlumatı seçib axtarması hansı idrak təhrifidir?",
            ("Təsdiqləmə təhrifi", "Lövbər effekti", "Sonradan ağıllılıq təhrifi", "Yaxınlıq effekti"),
            "Bu təhrif (confirmation bias) əks faktları gözdən qaçırmağa səbəb olur.",
        ),
        (
            "Təcrübədə nə iştirakçı, nə də onunla işləyən tədqiqatçı qrup bölgüsünü bilmirsə, bu necə adlanır?",
            ("İkiqat kor üsul", "Uzununa tədqiqat", "Keys tədqiqatı", "Sorğu"),
            "Bu üsul həm iştirakçının, həm tədqiqatçının gözləntilərinin nəticəyə təsirini azaldır.",
        ),
        (
            "Ebbinqhausun unutma əyrisinə görə yeni öyrənilən məlumat təkrarlanmasa nə vaxt ən sürətlə unudulur?",
            ("Öyrənmədən dərhal sonrakı saatlarda", "Bir ildən sonra", "Həmişə eyni sürətlə", "Yalnız yuxuda"),
            "Unutma əvvəl sürətli, sonra yavaş gedir; aralıqlı təkrar onu ləngidir.",
        ),
        (
            "Korrelyasiya əmsalı r = −0,9 nəyi göstərir?",
            ("Güclü tərs xətti əlaqəni", "Zəif düz əlaqəni", "Əlaqənin olmamasını", "Səbəb-nəticə əlaqəsinin sübutunu"),
            "İşarə istiqaməti, modul isə gücü göstərir; korrelyasiya özü səbəbi sübut etmir.",
        ),
    ),
)

QUESTIONS = BIOLOGY + MEDICINE + ECOLOGY + PSYCHOLOGY  # fmt: skip
