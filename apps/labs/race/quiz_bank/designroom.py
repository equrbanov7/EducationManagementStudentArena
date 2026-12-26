"""Viktorina: 2026-12-26 dizayn otağına əlavə olunan təcrübələr — tipoqrafiya, tor, interfeys, rəng, brend, infoqrafika, naxış, heykəl."""

from .base import section

QUESTIONS = (
    *section(
        "design",
        "dt-",
        (
            (
                "Tipoqrafikada «kerninq» nədir?",
                (
                    "Ayrı-ayrı hərf cütlərinin arasındakı məsafənin düzəldilməsi",
                    "Sətirlərin arasındakı məsafənin seçilməsi",
                    "Mətnin iki kənara düzləndirilməsi",
                    "Hərflərin qalınlığının dəyişdirilməsi",
                ),
                "Kerninq AV, To kimi cütlərin arasını düzəldir ki, aralar gözə bərabər görünsün.",
            ),
            (
                "Azərbaycan dilində «ildırım» sözü böyük hərflərlə necə yazılır?",
                ("İLDIRIM", "ILDIRIM", "İLDİRİM", "ILDİRİM"),
                "Kiçik i böyüyəndə İ, kiçik ı isə böyüyəndə I olur.",
            ),
            (
                "Sözləri sətirdən sətrə keçirmədən dar sütunu iki kənara düzləndirəndə adətən hansı qüsur yaranır?",
                (
                    "Sözlərin arasında geniş boşluqlar açılır",
                    "Hərflər maili olur",
                    "Sətirlər bir-birinin üstünə düşür",
                    "Mətnin rəngi solğunlaşır",
                ),
                "Sətri doldurmaq üçün söz araları genişlənir; sözləri sətirdən sətrə keçirmək bunu azaldır.",
            ),
        ),
    ),
    *section(
        "design",
        "dl-",
        (
            (
                "«Üçdə bir» bölgüsündə kadr neçə bərabər hissəyə ayrılır?",
                ("9", "3", "4", "6"),
                "İki şaquli və iki üfüqi xətt kadrı 3 × 3 = 9 bərabər hissəyə bölür.",
            ),
            (
                "Qızıl nisbətin təqribi qiyməti hansıdır?",
                ("1,618", "1,414", "1,333", "3,142"),
                "Qızıl nisbət (1 + √5) / 2 ≈ 1,618-dir.",
            ),
            (
                "Bir-birinə yaxın yerləşən elementləri gözün bir qrup kimi qəbul etməsi necə adlanır?",
                ("Yaxınlıq prinsipi", "Kontrast prinsipi", "Simmetriya prinsipi", "Perspektiva prinsipi"),
                "Geştalt psixologiyasındakı yaxınlıq prinsipinə görə göz yaxın duranları bir yerdə görür.",
            ),
        ),
    ),
    *section(
        "design",
        "dm-",
        (
            (
                "Material Design tövsiyəsinə görə toxunma hədəfi ən azı nə qədər olmalıdır?",
                ("48 × 48 dp", "16 × 16 dp", "24 × 24 dp", "96 × 96 dp"),
                "Material Design 48 × 48 dp, Apple isə 44 × 44 pt tövsiyə edir: barmağın ucu kiçik hədəfə dəqiq düşmür.",
            ),
            (
                "Fitts qanununa görə hədəfə çatma vaxtı nə vaxt azalır?",
                (
                    "Hədəf böyük və yaxın olanda",
                    "Hədəf kiçik və uzaq olanda",
                    "Hədəf parlaq rəngdə olanda",
                    "Ekranda mətn çox olanda",
                ),
                "Fitts qanununda vaxt məsafənin hədəfin eninə nisbətindən asılıdır: hədəf yaxın və iri olduqca vaxt qısalır.",
            ),
            (
                "İstifadəçi axınında «çıxılmaz ekran» nə deməkdir?",
                (
                    "Oradan heç bir başqa ekrana keçid olmayan aralıq ekran",
                    "Tapşırığın uğurla bitdiyi son ekran",
                    "Yalnız bir düyməsi olan ekran",
                    "Tətbiqin ilk açılan ekranı",
                ),
                "Çıxılmaz ekranda istifadəçi nə irəli, nə də geri gedə bilir, ona görə hər aralıq ekranın çıxışı olmalıdır.",
            ),
        ),
    ),
    *section(
        "design",
        "da-",
        (
            (
                "WCAG-nin AA səviyyəsində adi ölçülü mətnlə fonun kontrastı ən azı nə qədər olmalıdır?",
                ("4,5 : 1", "2 : 1", "3 : 1", "21 : 1"),
                "Adi mətn üçün 4,5 : 1, iri mətn üçün 3 : 1 tələb olunur; 21 : 1 ağla qaranın mümkün olan ən böyük nisbətidir.",
            ),
            (
                "Deyteranopiyada hansı iki rəng ən çox qarışdırılır?",
                ("Qırmızı ilə yaşıl", "Göy ilə sarı", "Qara ilə ağ", "Göy ilə ağ"),
                "Yaşıla həssas kolbacıqlar işləmədiyi üçün qırmızı ilə yaşılın fərqi itir, göy ilə sarı isə yaxşı seçilir.",
            ),
            (
                "Formada səhv sahə yalnız qırmızı çərçivə ilə göstərilib. Hər kəs üçün ən yaxşı düzəliş hansıdır?",
                (
                    "Çərçivənin yanına işarə və səhvi izah edən yazı əlavə etmək",
                    "Qırmızını daha parlaq etmək",
                    "Çərçivəni yaşıl etmək",
                    "Çərçivəni tamamilə silmək",
                ),
                "WCAG məlumatın yalnız rənglə verilməməsini tələb edir: işarə və yazı rəngdən asılı deyil.",
            ),
        ),
    ),
    *section(
        "design",
        "db-",
        (
            (
                "Nişanın «qoruyucu sahəsi» nədir?",
                (
                    "Nişanın ətrafında boş saxlanan yer",
                    "Nişanın üstünə çəkilən şəffaf lak",
                    "Nişanın qeydiyyat sənədi",
                    "Nişanın ən tünd rəngli hissəsi",
                ),
                "Qoruyucu sahəyə mətn, şəkil və başqa nişan girmir, ona görə nişan aydın seçilir.",
            ),
            (
                "Çox xırda və nazik cizgili nişan 16 piksellik ölçüdə niyə pis oxunur?",
                (
                    "Nazik cizgi pikseldən kiçik olur və fonla qarışır",
                    "Ekran kiçik şəkilləri ağ-qara göstərir",
                    "16 pikseldə yalnız dairə çəkmək olur",
                    "Kiçik nişanın rəngi həmişə tərsinə çevrilir",
                ),
                "Piksel bir rəng göstərir: ondan nazik cizgi fonla ortalanıb solğunlaşır.",
            ),
            (
                "Nişanı böyüdəndə tanınması üçün nə dəyişməməlidir?",
                ("Eninin hündürlüyünə nisbəti", "Santimetrlə eni", "Fayldakı piksellərin sayı", "Lövhədən məsafəsi"),
                "Ölçü dəyişə bilər, nisbət isə saxlanır, yoxsa forma uzanır və ya basılır.",
            ),
        ),
    ),
    *section(
        "design",
        "dc-",
        (
            (
                "Sütunlu qrafikdə şaquli ox niyə sıfırdan başlamalıdır?",
                (
                    "Oxucu sütunların uzunluğunu tutuşdurur",
                    "Sıfırsız ox çap olunmur",
                    "Sütunların sayı azalır",
                    "Rənglər daha parlaq görünür",
                ),
                "Ox kəsiləndə sütunların uzunluq nisbəti datadakı nisbətdən fərqlənir.",
            ),
            (
                "İkonun hündürlüyü və eni 2 dəfə böyüdüləndə sahəsi neçə dəfə artır?",
                ("4 dəfə", "2 dəfə", "3 dəfə", "8 dəfə"),
                "Sahə xətti ölçünün kvadratı ilə artır: 2 × 2 = 4.",
            ),
            (
                "İki kəmiyyətin (məsələn, istilik və satış) əlaqəsini görmək üçün hansı qrafik uyğundur?",
                ("Nöqtəli qrafik", "Dairə qrafiki", "Bir kəmiyyətin histoqramı", "Piktoqram"),
                "Nöqtəli qrafikdə hər nöqtə iki ölçünü birlikdə göstərir.",
            ),
        ),
    ),
    *section(
        "design",
        "dr-",
        (
            (
                "Fasiləsiz naxışda motiv plitənin sağ kənarından çıxırsa, düz təkrarda onun davamı harada olmalıdır?",
                (
                    "Sol kənarda, eyni hündürlükdə",
                    "Sol kənarda, yarım plitə aşağıda",
                    "Yuxarı kənarda",
                    "Plitənin mərkəzində",
                ),
                "Düz təkrarda qonşu plitə eyni hündürlükdə durur, ona görə davam sol kənarda eyni yerdən başlayır.",
            ),
            (
                "«Yarım addım» (half-drop) təkrarında qonşu sütun necə yerləşir?",
                (
                    "Plitə hündürlüyünün yarısı qədər şaquli sürüşür",
                    "Plitə eninin yarısı qədər üfüqi sürüşür",
                    "90° dönür",
                    "Güzgüdəki kimi çevrilir",
                ),
                "Yarım addımda hər növbəti sütun yarım plitə hündürlüyü qədər aşağı və ya yuxarı sürüşür.",
            ),
            (
                "Eni 53 sm olan rulonda düz təkrarlı naxış qonşu zolaqlarda birləşsin deyə plitənin eni hansı ola bilər?",
                ("26,5 sm", "24 sm", "30 sm", "40 sm"),
                "53 : 26,5 = 2, yəni rulonun eninə tam sayda plitə yerləşir.",
            ),
        ),
    ),
    *section(
        "design",
        "df-",
        (
            (
                "WCAG 2-nin AA səviyyəsində adi ölçülü mətn üçün ən kiçik kontrast nisbəti neçədir?",
                ("4,5 : 1", "2 : 1", "3 : 1", "21 : 1"),
                "Adi mətn üçün 4,5 : 1, iri mətn üçün isə 3 : 1 tələb olunur.",
            ),
            (
                "Şəkil üstündə itən mətni şəkli dəyişmədən oxunaqlı etmək üçün hansı üsul uyğundur?",
                (
                    "Şəklin üstünə yarımşəffaf tünd örtük qoyub açıq mətn yazmaq",
                    "Mətni şəklin orta rəngi ilə yazmaq",
                    "Mətni daha nazik şriftlə yazmaq",
                    "Mətni kiçiltmək",
                ),
                "Örtük fonu bərabər tündləşdirir və açıq mətnlə fon arasındakı kontrast artır.",
            ),
            (
                "Tərtibatda yaxınlıq prinsipinə görə başlıq hansı mətnə daha yaxın durmalıdır?",
                ("Aid olduğu mətnə", "Əvvəlki bölmənin mətninə", "Səhifənin kənarına", "Bütün mətnlərə eyni məsafədə"),
                "Bir-birinə yaxın duran elementləri göz bir qrup kimi qəbul edir.",
            ),
        ),
    ),
    *section(
        "design",
        "ds-",
        (
            (
                "Heykəltəraşlıqda bütöv daşdan artıq hissəni götürməklə forma yaratmaq necə adlanır?",
                ("Oyma", "Yapma", "Tökmə", "Döymə"),
                "Oymada material yalnız azalır; yapmada isə gil və ya mum əlavə edilir.",
            ),
            (
                "İtirilmiş mum üsulunda qəlib qızdırılanda nə baş verir?",
                (
                    "Mum əriyib axır və yerində boşluq qalır",
                    "Mum bərkiyib heykəlin üst qatına çevrilir",
                    "Bürünc mumla qarışıb ərinti əmələ gətirir",
                    "Qəlib əriyib mumun içinə hopur",
                ),
                "Mumun yerində qalan boşluğa sonra ərimiş metal tökülür.",
            ),
            (
                "Postament üstündə sərbəst duran heykəl nə vaxt aşmır?",
                (
                    "Kütlə mərkəzindən enən şaquli xətt dayaq sahəsinin içinə düşəndə",
                    "Kütlə mərkəzi heykəlin ən yuxarı nöqtəsində olanda",
                    "Heykəlin hündürlüyü enindən böyük olanda",
                    "Heykəl yalnız metaldan hazırlananda",
                ),
                "Şaquli xətt dayaq sahəsindən kənara çıxanda ağırlıq qüvvəsi heykəli aşırır.",
            ),
        ),
    ),
)
