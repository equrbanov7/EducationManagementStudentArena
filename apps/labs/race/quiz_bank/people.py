"""Viktorina: iqtisadiyyat, dilçilik, tarix, turizm və coğrafiya."""

from .base import section

ECONOMICS = section(
    "economics",
    "eo",
    (
        (
            "Təklif dəyişmədən tələb artanda bazarda tarazlıq qiyməti necə dəyişir?",
            ("Artır", "Azalır", "Dəyişmir", "Sıfıra enir"),
            "Tələb əyrisi sağa sürüşür: həm tarazlıq qiyməti, həm də miqdarı artır (təklif əyrisi yüksələndirsə).",
        ),
        (
            "Seçim edəndə imtina olunan ən yaxşı alternativin dəyəri necə adlanır?",
            ("Fürsət xərci", "Sabit xərc", "Batmış xərc", "Orta xərc"),
            "Buna alternativ xərc də deyilir; pulsuz görünən qərarda bu, məsələn, sərf olunan vaxtdır.",
        ),
        (
            "Qiymətlərin ümumi səviyyəsinin davamlı artması necə adlanır?",
            ("İnflyasiya", "Deflyasiya", "Devalvasiya", "Emissiya"),
            "İnflyasiya zamanı eyni məbləğə daha az mal almaq olur.",
        ),
        (
            "Portfelə müxtəlif aktivlər əlavə etmək (diversifikasiya) əsasən hansı riski azaldır?",
            ("Ayrı-ayrı aktivlərə xas riski", "Bütün bazarın riskini tam", "İnflyasiyanı", "Vergiləri"),
            "Bazarın ümumi (sistematik) riski diversifikasiya ilə aradan qalxmır.",
        ),
        (
            "1000 manat ildə 10 % mürəkkəb faizlə 2 ilə qoyulur. Sonda nə qədər olar?",
            ("1210 manat", "1200 manat", "1100 manat", "1020 manat"),
            "1000 × 1,1 × 1,1 = 1210: ikinci il faiz əvvəlki faizin üzərinə də gəlir.",
        ),
        (
            "Bir ölkənin ərazisində il ərzində yaradılan son əmtəə və xidmətlərin bazar dəyəri necə adlanır?",
            ("Ümumi daxili məhsul", "Dövlət büdcəsi", "Ticarət balansı", "Valyuta ehtiyatı"),
            "Ümumi daxili məhsulda (ÜDM) aralıq mallar ayrıca sayılmır ki, dəyər iki dəfə hesablanmasın.",
        ),
        (
            "Mərkəzi bank uçot dərəcəsini artıranda kreditlər adətən necə dəyişir?",
            ("Bahalaşır", "Ucuzlaşır", "Pulsuz olur", "Ləğv edilir"),
            "Baha kredit tələbi azaldır və inflyasiyanı ləngitməyə kömək edir.",
        ),
        (
            "Qiymət 10 % qalxanda tələb 20 % azalırsa, tələb necədir?",
            ("Elastik", "Qeyri-elastik", "Vahid elastik", "Tam qeyri-elastik"),
            "Elastikliyin modulu 20/10 = 2-dir, yəni 1-dən böyükdür.",
        ),
    ),
)

LINGUISTICS = section(
    "linguistics",
    "li",
    (
        (
            "Mənanı fərqləndirən ən kiçik səs vahidi necə adlanır?",
            ("Fonem", "Morfem", "Leksem", "Sintaqm"),
            "Məsələn, «daş» və «baş» sözlərini yalnız ilk fonem fərqləndirir.",
        ),
        (
            "Dilin mənalı ən kiçik vahidi hansıdır?",
            ("Morfem", "Fonem", "Hərf", "Heca"),
            "«Kitablar» sözündə iki morfem var: «kitab» və «-lar».",
        ),
        (
            "Azərbaycan dili hansı dil ailəsinə aiddir?",
            ("Türk dilləri", "Hind-Avropa dilləri", "Sami dilləri", "Slavyan dilləri"),
            "Türk dillərinin oğuz qrupuna daxildir; türk və türkmən dilləri də bu qrupdadır.",
        ),
        (
            "Azərbaycan dilinə xas olan ahəng qanunu nəyi tənzimləyir?",
            (
                "Sözdə saitlərin uyğunlaşmasını",
                "Cümlədə sözlərin sırasını",
                "Vurğunun yerini",
                "Hərflərin yazılış formasını",
            ),
            "Qalın saitli kökə qalın, incə saitli kökə incə saitli şəkilçi qoşulur: dağ-lar, ev-lər.",
        ),
        (
            "Müxtəlif dillərin səslərini vahid işarələrlə yazmaq üçün hansı sistem işlədilir?",
            ("Fonetik əlifba (IPA)", "Morze əlifbası", "Brayl yazısı", "ASCII"),
            "Beynəlxalq Fonetik Əlifbada hər səsə ayrıca işarə uyğun gəlir, ona görə tələffüz dildən asılı olmadan yazılır.",
        ),
        (
            "Zipf qanununa əsasən böyük mətndə ən çox işlənən söz 1000 dəfə təkrarlanırsa, ikinci yerdəki söz təxminən neçə dəfə təkrarlanır?",
            ("500", "100", "1000", "10"),
            "Sözün tezliyi siyahıdakı sıra nömrəsi ilə təxminən tərs mütənasibdir: 1000 / 2 = 500.",
        ),
        (
            "Tələffüzdə «b» və «p» samitləri nə ilə fərqlənir?",
            (
                "Səs tellərinin titrəməsi ilə",
                "Dodaqların iştirakı ilə",
                "Hecanın sayı ilə",
                "Yalnız ucalıqla",
            ),
            "Hər ikisi qoşadodaq samitidir: «b» cingiltili, «p» kardır.",
        ),
        (
            "Mənaca əks olan sözlər necə adlanır?",
            ("Antonimlər", "Sinonimlər", "Omonimlər", "Paronimlər"),
            "Məsələn: isti — soyuq; sinonimlər yaxın mənalı, omonimlər eyni səslənən sözlərdir.",
        ),
    ),
)

HISTORY = section(
    "history",
    "hi",
    (
        (
            "Arxeologiyada pozulmamış qatlar üçün hansı qayda işləyir?",
            (
                "Aşağı qat yuxarıdakından qədimdir",
                "Yuxarı qat daha qədimdir",
                "Bütün qatlar eyni yaşdadır",
                "Qatın yaşı rənginə görə bilinir",
            ),
            "Bu, stratiqrafiyanın üstqoyma prinsipidir.",
        ),
        (
            "Radiokarbon üsulu ilə hansı tapıntının yaşını birbaşa təyin etmək olar?",
            ("Odun kömürünün", "Qızıl üzüyün", "Şüşə qabın", "Bazalt daşın"),
            "Üsul canlı orqanizmdən qalmış karbon tələb edir və təxminən 50 min ilə qədər işləyir.",
        ),
        (
            "Karbon-14-ün yarımparçalanma dövrü təxminən nə qədərdir?",
            ("5730 il", "570 il", "57 300 il", "1 milyon il"),
            "Hər 5730 ildən bir nümunədəki ¹⁴C-nin miqdarı yarıya enir.",
        ),
        (
            "Şumerlərin gil lövhələrdə işlətdiyi yazı necə adlanır?",
            ("Mixi yazı", "Heroqlif", "Runi yazı", "Kiril yazısı"),
            "İşarələr yumşaq gilə qamış çubuqla basılırdı və mıxa bənzəyirdi.",
        ),
        (
            "Rozetta daşı hansı yazının oxunmasında açar rolu oynayıb?",
            ("Qədim Misir heroqliflərinin", "Çin yazısının", "Mayya yazısının", "Qotik yazının"),
            "Daşda eyni mətn heroqlif, demotik və qədim yunan yazısı ilə verilib; Şampolyon 1822-ci ildə açarı tapıb.",
        ),
        (
            "Avropada yığma metal hərflərlə işləyən çap dəzgahını XV əsrdə kim qurub?",
            ("İohann Qutenberq", "Leonardo da Vinçi", "Qalileo Qaliley", "İsaak Nyuton"),
            "Qutenberqin Maynsdakı mətbəəsi kitabı ucuzlaşdırıb biliyin yayılmasını sürətləndirdi.",
        ),
        (
            "Azərbaycan Xalq Cümhuriyyəti hansı ildə elan olunub?",
            ("1918", "1920", "1905", "1991"),
            "Cümhuriyyət 28 may 1918-ci ildə elan olunub.",
        ),
        (
            "Qobustanın qayaüstü rəsmləri hansı ildə UNESCO-nun Ümumdünya İrsi siyahısına salınıb?",
            ("2007", "1977", "1995", "2020"),
            "«Qobustan qayaüstü təsvirlərinin mədəni landşaftı» siyahıya 2007-ci ildə daxil edilib.",
        ),
    ),
)

TOURISM = section(
    "tourism",
    "to",
    (
        (
            "Coğrafi enlik hansı xəttdən hesablanır?",
            ("Ekvatordan", "Qrinviç meridianından", "Şimal qütbündən", "Tropikdən"),
            "Enlik ekvatordan 0°–90° şimala və cənuba, uzunluq isə Qrinviç meridianından ölçülür.",
        ),
        (
            "Yer 15° fırlananda günəş vaxtı nə qədər dəyişir?",
            ("1 saat", "15 dəqiqə", "4 saat", "24 saat"),
            "360° 24 saata bərabərdir, deməli 15° bir saatdır.",
        ),
        (
            "1:50 000 miqyaslı xəritədə 4 sm yerdə neçə kilometrdir?",
            ("2 km", "20 km", "4 km", "0,5 km"),
            "4 sm × 50 000 = 200 000 sm = 2 km.",
        ),
        (
            "Topoqrafik xəritədə horizontalların (izohipslərin) sıx olması nəyi göstərir?",
            ("Dik yamacı", "Düzənliyi", "Meşəni", "Dərin suyu"),
            "Sıx xətlər qısa məsafədə böyük hündürlük fərqi deməkdir.",
        ),
        (
            "Kürə üzərində iki nöqtə arasında ən qısa yol nə üzrə gedir?",
            ("Böyük çevrənin qövsü", "Paralel", "Həmişə meridian", "Loksodrom"),
            "Buna görə uzaq uçuşlar düz xəritədə əyri görünür.",
        ),
        (
            "Maqnit meyli nədir?",
            (
                "Coğrafi və maqnit şimalı arasındakı bucaq",
                "Kompas əqrəbinin uzunluğu",
                "Yamacın üfüqə nisbətən dikliyi",
                "Yerin fırlanma oxunun mailliyi",
            ),
            "Xəritə azimutu ilə kompas azimutunu uyğunlaşdıranda bu bucağı nəzərə almaq lazımdır.",
        ),
        (
            "Dünyanın sahəsinə görə ən böyük gölü hansıdır?",
            ("Xəzər dənizi", "Baykal", "Viktoriya", "Yuxarı göl"),
            "Xəzər okeanla birləşmir, ona görə coğrafiyada göl sayılır; Baykal isə ən dərin göldür.",
        ),
        (
            "Otelçilikdə ADR göstəricisi nəyi bildirir?",
            (
                "Satılmış otağın orta günlük qiymətini",
                "Otağın orta sahəsini",
                "Gün ərzində boş qalan otaqların sayını",
                "Bir otağa düşən işçi sayını",
            ),
            "ADR = otaq gəliri / satılmış otaqların sayı; dolumla birlikdə RevPAR verir.",
        ),
    ),
)

QUESTIONS = ECONOMICS + LINGUISTICS + HISTORY + TOURISM  # fmt: skip
