"""Viktorina: 2026-12-26 dizayn otağına əlavə olunan təcrübələr — tipoqrafiya, tor, interfeys, rəng, brend, infoqrafika, naxış, heykəl."""

from .base import section

QUESTIONS = (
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
)
