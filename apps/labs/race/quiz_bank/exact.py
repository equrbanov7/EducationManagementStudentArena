"""Viktorina: fizika, riyaziyyat, kimya, astronomiya."""

from .base import section

PHYSICS = section(
    "physics",
    "ph",
    (
        (
            "Fotoeffektdə işığın intensivliyi artır, tezliyi dəyişmir. Fotoelektronların maksimal kinetik enerjisi necə dəyişir?",
            ("Dəyişmir", "Artır", "Azalır", "Əvvəl artır, sonra azalır"),
            "Maksimal enerji yalnız tezlikdən və çıxış işindən asılıdır; intensivlik elektronların sayını artırır.",
        ),
        (
            "Kiçik rəqslər edən riyazi rəqqasın uzunluğu 4 dəfə artırılır. Periodu necə dəyişir?",
            ("2 dəfə artır", "4 dəfə artır", "2 dəfə azalır", "Dəyişmir"),
            "Period uzunluğun kvadrat kökü ilə mütənasibdir: T = 2π√(l/g).",
        ),
        (
            "Hər biri 6 Om olan iki rezistor paralel qoşulub. Ümumi müqavimət neçədir?",
            ("3 Om", "12 Om", "6 Om", "36 Om"),
            "Paralel qoşulmada R = R₁R₂/(R₁+R₂) = 36/12 = 3 Om.",
        ),
        (
            "İşıq havadan şüşəyə keçəndə hansı kəmiyyət dəyişmir?",
            ("Tezlik", "Sürət", "Dalğa uzunluğu", "Yayılma istiqaməti (maili düşəndə)"),
            "Tezliyi mənbə müəyyən edir; mühitdə sürət və onunla birlikdə dalğa uzunluğu azalır.",
        ),
        (
            "Tam qeyri-elastiki toqquşmada (cisimlər yapışır) qapalı sistemdə hansı kəmiyyət saxlanılır?",
            ("İmpuls", "Kinetik enerji", "Hər cismin sürəti", "Hər cismin impulsu"),
            "Xarici qüvvə yoxdursa ümumi impuls saxlanılır, kinetik enerjinin bir hissəsi isə daxili enerjiyə çevrilir.",
        ),
        (
            "Qızdırıcısı 500 K, soyuducusu 300 K olan Karno mühərrikinin faydalı iş əmsalı neçədir?",
            ("40 %", "60 %", "67 %", "20 %"),
            "Karno dövründə η = 1 − T₂/T₁ = 1 − 300/500 = 0,4.",
        ),
        (
            "Yüklü zərrəcik bircins maqnit sahəsinə perpendikulyar daxil olur. Maqnit qüvvəsi onun nəyini dəyişir?",
            ("Yalnız sürətinin istiqamətini", "Yalnız sürətinin qiymətini", "Kinetik enerjisini", "Yükünü"),
            "Lorens qüvvəsi sürətə həmişə perpendikulyardır, iş görmür, ona görə zərrəcik çevrə üzrə hərəkət edir.",
        ),
        (
            "Havanın müqaviməti yoxdursa, cismi üfüqə hansı bucaq altında atanda uçuş məsafəsi ən böyük olur (atılma və düşmə eyni səviyyədədir)?",
            ("45°", "30°", "60°", "90°"),
            "Məsafə sin 2α ilə mütənasibdir və 2α = 90° olanda ən böyükdür.",
        ),
        (
            "Səs dalğası hansı mühitdə yayıla bilməz?",
            ("Vakuumda", "Suda", "Poladda", "Havada"),
            "Səs mexaniki dalğadır, ona zərrəcikləri olan mühit lazımdır.",
        ),
    ),
)

MATHEMATICS = section(
    "mathematics",
    "ma",
    (
        (
            "f(x) = x³ funksiyasının x = 2 nöqtəsində törəməsi neçədir?",
            ("12", "8", "6", "4"),
            "f′(x) = 3x², x = 2 olanda 3·4 = 12.",
        ),
        (
            "Simmetrik sikkə üç dəfə atılır. Ən azı bir dəfə gerb düşməsi ehtimalı neçədir?",
            ("7/8", "1/8", "1/2", "3/8"),
            "Heç gerb düşməməsinin ehtimalı (1/2)³ = 1/8-dir, tamamlayıcı hadisə 7/8 verir.",
        ),
        (
            "Determinantı sıfır olan kvadrat matris haqqında hansı fikir doğrudur?",
            ("Tərs matrisi yoxdur", "Vahid matrisdir", "Bütün elementləri sıfırdır", "Ranqı ölçüsünə bərabərdir"),
            "Tərs matris yalnız determinant sıfırdan fərqli olanda mövcuddur.",
        ),
        (
            "sin²x + cos²x ifadəsinin qiyməti hər hansı həqiqi x üçün neçədir?",
            ("1", "0", "2", "x-dən asılıdır"),
            "Vahid çevrədə nöqtənin koordinatları cos x və sin x-dir, Pifaqor teoreminə görə kvadratların cəmi 1-dir.",
        ),
        (
            "x² − 5x + 6 = 0 tənliyinin köklərinin cəmi neçədir?",
            ("5", "6", "−5", "1"),
            "Viyet teoreminə görə köklərin cəmi 5, hasili 6-dır (köklər 2 və 3).",
        ),
        (
            "Mərkəzi limit teoreminə görə, böyük n üçün müstəqil eyni paylanmış (dispersiyası sonlu) kəmiyyətlərin orta qiyməti təxminən hansı paylanmaya tabedir?",
            ("Normal", "Bərabər (uniform)", "Puasson", "Həndəsi"),
            "İlkin paylanmanın formasından asılı olmayaraq orta qiymətin paylanması normal paylanmaya yaxınlaşır.",
        ),
        ("log₂ 32 neçəyə bərabərdir?", ("5", "4", "6", "16"), "2⁵ = 32 olduğu üçün loqarifm 5-dir."),
        (
            "Qradiyent enişi üsulunda növbəti addım hansı istiqamətdə atılır?",
            ("Qradiyentin əksinə", "Qradiyent istiqamətində", "Qradiyentə perpendikulyar", "Təsadüfi istiqamətdə"),
            "Qradiyent funksiyanın ən sürətli artdığı istiqamətdir, minimumu axtaranda onun əksinə gedirik.",
        ),
        (
            "y′ = y, y(0) = 1 məsələsinin həlli hansıdır?",
            ("y = eˣ", "y = x + 1", "y = x²", "y = ln x"),
            "Eksponensial funksiya öz törəməsinə bərabərdir və e⁰ = 1.",
        ),
    ),
)

CHEMISTRY = section(
    "chemistry",
    "ch",
    (
        (
            "25 °C-də pH = 3 olan məhlulda H⁺ ionlarının qatılığı pH = 5 olandakından neçə dəfə çoxdur?",
            ("100 dəfə", "2 dəfə", "20 dəfə", "10 dəfə"),
            "pH loqarifmik şkaladır: hər vahid 10 dəfə fərq deməkdir.",
        ),
        (
            "Katalizator reaksiyanı necə sürətləndirir?",
            (
                "Aktivləşmə enerjisini azaldır",
                "Tarazlığı məhsula doğru sürüşdürür",
                "Reaksiyanın istilik effektini artırır",
                "Temperaturu yüksəldir",
            ),
            "Katalizator aktivləşmə enerjisi az olan başqa yol yaradır, tarazlıq sabitini isə dəyişmir.",
        ),
        (
            "Qalvanik elementdə oksidləşmə hansı elektrodda gedir?",
            ("Anodda", "Katodda", "Duz körpüsündə", "Hər iki elektrodda"),
            "Tərifə görə oksidləşmə anodda, reduksiya katodda baş verir.",
        ),
        (
            "Qüvvətli turşunun qüvvətli əsasla titrlənməsində ekvivalentlik nöqtəsində pH (25 °C) təxminən neçədir?",
            ("7", "1", "14", "4"),
            "Əmələ gələn duz hidroliz etmir, ona görə məhlul neytral olur.",
        ),
        (
            "Fenolftalein qələvi mühitdə (pH ≈ 10) hansı rəngdə olur?",
            ("Çəhrayı-moruğu", "Rəngsiz", "Göy", "Yaşıl"),
            "Fenolftalein turş və neytral mühitdə rəngsizdir, təxminən pH 8,2-dən sonra çəhrayılaşır.",
        ),
        ("18 q su (M = 18 q/mol) neçə moldur?", ("1 mol", "18 mol", "0,5 mol", "2 mol"), "n = m/M = 18/18 = 1 mol."),
        (
            "Sadə distillə mayeləri hansı xassəyə görə ayırır?",
            ("Qaynama temperaturu", "Rəng", "Elektrik keçiriciliyi", "Sıxlıq"),
            "Qaynama temperaturu aşağı olan komponent birinci buxarlanır və kondensatorda yenidən mayeləşir.",
        ),
        (
            "Ber–Lambert qanununa görə məhlulun qatılığı 2 dəfə artanda optik sıxlıq necə dəyişir?",
            ("2 dəfə artır", "2 dəfə azalır", "4 dəfə artır", "Dəyişmir"),
            "A = εlc: optik sıxlıq qatılıqla düz mütənasibdir.",
        ),
        (
            "Marqans(IV) oksid hidrogen-peroksidin parçalanmasında hansı rolu oynayır?",
            ("Katalizator", "Oksidləşdirici reagent", "İndikator", "Həlledici"),
            "MnO₂ parçalanmanı sürətləndirir, özü isə reaksiyanın sonunda sərf olunmur.",
        ),
    ),
)

ASTRONOMY = section(
    "astronomy",
    "as",
    (
        (
            "Yerdə fəsillərin növbələşməsinin əsas səbəbi nədir?",
            (
                "Fırlanma oxunun mailliyi",
                "Yerin Günəşə yaxınlaşıb-uzaqlaşması",
                "Ayın cazibəsi",
                "Günəşin parlaqlığının dəyişməsi",
            ),
            "Ox orbit müstəvisinin normalına təxminən 23,4° meyillidir; Yer Günəşə ən yaxın yanvarda olur.",
        ),
        (
            "Bədirlənmiş Ay zamanı Yer, Ay və Günəş necə yerləşir?",
            (
                "Yer Günəşlə Ayın arasındadır",
                "Ay Yerlə Günəşin arasındadır",
                "Günəş Yerlə Ayın arasındadır",
                "Düz bucaq əmələ gətirirlər",
            ),
            "Bu vəziyyətdə Ayın Yerə baxan üzü tam işıqlanır.",
        ),
        (
            "Keplerin ikinci qanununa görə planet orbitinin hansı nöqtəsində ən sürətli hərəkət edir?",
            ("Perihelidə", "Afelidə", "Hər yerdə eyni sürətlə", "Kiçik oxun ucunda"),
            "Bərabər vaxtda bərabər sahə örtülür, ona görə Günəşə yaxın olanda sürət böyükdür.",
        ),
        (
            "Orbitinin böyük yarımoxu 4 a.v. olan planetin Günəş ətrafında dolanma periodu neçə ildir?",
            ("8 il", "4 il", "16 il", "2 il"),
            "Keplerin üçüncü qanunu: T² = a³ = 64, deməli T = 8 il.",
        ),
        (
            "Tranzit üsulu ekzoplaneti hansı əlamətə görə tapır?",
            (
                "Ulduzun parlaqlığının dövri azalmasına görə",
                "Planetin öz işığına görə",
                "Ulduzun rənginin qırmızılaşmasına görə",
                "Radio siqnala görə",
            ),
            "Planet ulduzun qabağından keçəndə onun işığının kiçik bir hissəsini örtür.",
        ),
        (
            "Günəşin enerjisinin əsas mənbəyi nədir?",
            (
                "Hidrogenin heliuma çevrilməsi",
                "Uranın parçalanması",
                "Kimyəvi yanma",
                "Meteoritlərin düşməsi",
            ),
            "Günəşin mərkəzində termonüvə sintezi gedir: hidrogen nüvələri birləşib helium əmələ gətirir və kütlə fərqi enerjiyə çevrilir.",
        ),
        (
            "Günəş sistemində ən böyük planet hansıdır?",
            ("Yupiter", "Saturn", "Neptun", "Uran"),
            "Yupiterin kütləsi bütün digər planetlərin birlikdə kütləsindən çoxdur.",
        ),
        (
            "İşıq ili nəyin vahididir?",
            ("Məsafənin", "Vaxtın", "Sürətin", "Parlaqlığın"),
            "Bu, işığın vakuumda bir ildə getdiyi yoldur — təxminən 9,46 trilyon kilometr.",
        ),
    ),
)

QUESTIONS = PHYSICS + MATHEMATICS + CHEMISTRY + ASTRONOMY  # fmt: skip
