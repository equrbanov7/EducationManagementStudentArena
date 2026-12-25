"""Viktorina: mühəndislik, memarlıq, dizayn, detektiv və məntiq."""

from .base import section

ENGINEERING = section(
    "engineering",
    "en",
    (
        (
            "Dartılma diaqramında gərginliyin deformasiyadan xətti asılılığı hansı modulla təyin olunur?",
            ("Yunq modulu", "Sürüşmə əmsalı", "Puasson əmsalı", "Özlülük"),
            "Elastiklik həddində σ = E·ε; E materialın sərtliyini göstərir.",
        ),
        (
            "Ucları sərbəst dayaqda olan tirin ortasına topa yük qoyulub. Ən böyük əyici moment haradadır?",
            ("Tirin ortasında", "Sol dayaqda", "Sağ dayaqda", "Bütün uzunluqda eynidir"),
            "Moment dayaqlarda sıfırdır və yükün altında PL/4 qiymətinə çatır.",
        ),
        (
            "Yük yalnız düyünlərə düşən ideal fermada çubuqlar hansı qüvvələri qəbul edir?",
            ("Yalnız dartılma və ya sıxılma", "Yalnız əyilmə", "Yalnız burulma", "Yalnız kəsilmə"),
            "Oynaq birləşmələr moment ötürmür, ona görə çubuqda yalnız ox boyu qüvvə yaranır.",
        ),
        (
            "Qanadın hücum bucağı kritik həddi keçəndə nə baş verir?",
            (
                "Axın qopur və qaldırıcı qüvvə kəskin azalır",
                "Qaldırıcı qüvvə artmağa davam edir",
                "Havanın müqaviməti tamamilə yox olur",
                "Heç nə dəyişmir",
            ),
            "Bu hadisə axının qopması (stall) adlanır.",
        ),
        (
            "Hidravlik presdə böyük porşenin sahəsi kiçiyinkindən 20 dəfə çoxdur. Qüvvə neçə dəfə artır (itki yoxdur)?",
            ("20 dəfə", "10 dəfə", "40 dəfə", "400 dəfə"),
            "Paskal qanununa görə təzyiq eynidir, qüvvə isə sahə ilə mütənasibdir.",
        ),
        (
            "Sıxılmayan maye axan borunun en kəsiyinin sahəsi 2 dəfə kiçilir. Sürət necə dəyişir?",
            ("2 dəfə artır", "2 dəfə azalır", "4 dəfə artır", "Dəyişmir"),
            "Kəsilməzlik tənliyi: A₁v₁ = A₂v₂.",
        ),
        (
            "Dişli ötürmədə aparan çarxın 20, aparılanın 60 dişi var. Aparılan çarx necə fırlanır?",
            ("3 dəfə yavaş", "3 dəfə sürətli", "Eyni sürətlə", "9 dəfə yavaş"),
            "Ötürmə ədədi 60/20 = 3-dür: sürət azalır, moment isə o qədər artır (itkisiz halda).",
        ),
        (
            "Materialın qırılmadan plastik deformasiya etmək qabiliyyəti necə adlanır?",
            ("Plastiklik", "Kövrəklik", "Bərklik", "Sərtlik"),
            "Plastik material qırılmadan əvvəl nəzərəçarpacaq uzanır, kövrək material isə xəbərdarlıqsız qırılır.",
        ),
    ),
)

ARCHITECTURE = section(
    "architecture",
    "ar",
    (
        (
            "Klassik daş tağda materialın əsas işləmə növü hansıdır?",
            ("Sıxılma", "Dartılma", "Burulma", "Əyilmə"),
            "Daş sıxılmaya yaxşı, dartılmaya zəif müqavimət göstərir; tağ yükü sıxılma ilə dayaqlara ötürür.",
        ),
        (
            "Tağın yuxarı mərkəzi daşı necə adlanır?",
            ("Kilid daşı", "Kapitel", "Karniz", "Plintus"),
            "O, sonuncu qoyulur və tağın daşlarını bağlayır.",
        ),
        (
            "Şimal yarımkürəsinin orta enliklərində qışda ən çox günəş alan fasad hansı tərəfə baxır?",
            ("Cənuba", "Şimala", "Şərqə", "Qərbə"),
            "Qışda Günəş cənubda və alçaqda olur, şüaları cənub pəncərələrindən içəri düşür.",
        ),
        (
            "Zalda səs mənbəyi susandan sonra səsin 60 dB zəifləməsinə gedən vaxt necə adlanır?",
            ("Reverberasiya müddəti", "Rezonans tezliyi", "Səs izolyasiyası", "Eşitmə həddi"),
            "Danışıq zalları üçün qısa, orqan musiqisi üçün uzun müddət uyğundur.",
        ),
        (
            "Divarın istilik müqaviməti (R) böyüyəndə istilik itkisi necə dəyişir?",
            ("Azalır", "Artır", "Dəyişmir", "Əvvəl azalır, sonra artır"),
            "İstilik seli temperatur fərqi ilə düz, R ilə tərs mütənasibdir.",
        ),
        (
            "Zəlzələ zamanı bina üçün ən təhlükəli hal hansıdır?",
            (
                "Yerin rəqs tezliyi binanın məxsusi tezliyinə yaxın olanda",
                "Yerin rəqs tezliyi binanınkından çox fərqli olanda",
                "Bina yüngül olanda",
                "Yerin rəqs tezliyi sıfra yaxın olanda",
            ),
            "Rezonansda rəqsin amplitudu kəskin artır.",
        ),
        (
            "Dəmir-betonda polad armatur əsasən hansı qüvvəni qəbul edir?",
            ("Dartılmanı", "Sıxılmanı", "Yalnız binanın öz çəkisini", "Yalnız temperatur dəyişməsini"),
            "Beton sıxılmada möhkəm, dartılmada zəifdir, buna görə armatur dartılan zonaya qoyulur.",
        ),
        (
            "1:100 miqyaslı planda 5 sm uzunluqlu divar həqiqətdə neçə metrdir?",
            ("5 m", "0,5 m", "50 m", "500 m"),
            "5 sm × 100 = 500 sm = 5 m.",
        ),
    ),
)

DESIGN = section(
    "design",
    "de",
    (
        (
            "Ekranın RGB (additiv) modelində qırmızı və yaşıl işığın tam gücdə birləşməsi hansı rəngi verir?",
            ("Sarı", "Bənövşəyi", "Mavi", "Qəhvəyi"),
            "İşıqların toplanması additivdir: qırmızı + yaşıl = sarı, üçü birlikdə ağdır.",
        ),
        (
            "Çapda işlədilən CMYK modelində «K» hansı rəngdir?",
            ("Qara", "Yaşıl", "Qırmızı", "Ağ"),
            "K — «key», yəni əsas (qara) boyadır; o, tünd tonları və mətni aydın edir.",
        ),
        (
            "Bir nöqtəli perspektivdə dərinliyə gedən paralel xətlər harada birləşir?",
            ("Üfüq xəttindəki yoxolma nöqtəsində", "Vərəqin sol küncündə", "Heç yerdə", "Müşahidəçinin ayağı altında"),
            "Yoxolma nöqtəsi müşahidəçinin göz səviyyəsindəki üfüq xəttində yerləşir.",
        ),
        (
            "WCAG 2.1 AA səviyyəsində adi mətnlə fon arasında ən az kontrast nisbəti neçədir?",
            ("4,5 : 1", "2 : 1", "1 : 1", "10 : 1"),
            "Böyük mətn üçün hədd 3 : 1-dir; kontrast zəif görən istifadəçilərə oxumağı asanlaşdırır.",
        ),
        (
            "Rəng çevrəsində bir-birinin qarşısında duran rənglər necə adlanır?",
            ("Tamamlayıcı", "Analoji", "Monoxrom", "Neytral"),
            "Tamamlayıcı rənglər yan-yana ən güclü kontrast yaradır.",
        ),
        (
            "Hərflərin ucunda kiçik çıxıntılar olan şriftlər necə adlanır?",
            ("Serifli", "Serifsiz", "Eyni enli", "Dekorativ çərçivəli"),
            "Times New Roman serifli, Arial isə serifsiz şriftdir.",
        ),
        (
            "Ayrı hərf cütləri arasındakı məsafənin tənzimlənməsi necə adlanır?",
            ("Kerninq", "Ledinq", "Trekinq", "Rasterləşdirmə"),
            "Ledinq sətirlərarası məsafə, trekinq isə bütün mətnin hərfarası məsafəsidir.",
        ),
        (
            "Keyfiyyət itirmədən istənilən ölçüyə böyüdülə bilən qrafika hansıdır?",
            ("Vektor qrafikası", "Raster qrafikası", "JPEG foto", "Ekran görüntüsü"),
            "Vektor fayl pikselləri yox, xətlərin riyazi təsvirini saxlayır.",
        ),
    ),
)

LOGIC = section(
    "detective",
    "lo",
    (
        (
            "Bütün A-lar B-dir. Heç bir B C deyil. Buradan hansı nəticə çıxır?",
            ("Heç bir A C deyil", "Bütün C-lər A-dır", "Bəzi A-lar C-dir", "Bütün B-lər A-dır"),
            "A-lar bütövlükdə B-nin içindədir, B ilə C isə kəsişmir.",
        ),
        (
            "«Yağış yağırsa, yol yaşdır» doğrudur. Yolun quru olduğu görünür. Nə demək olar?",
            ("Yağış yağmır", "Yağış yağır", "Heç nə demək olmaz", "Yol tezliklə yaş olacaq"),
            "Bu, modus tollens-dir: nəticə yanlışdırsa, şərt də yanlışdır.",
        ),
        (
            "Barmaq izlərinin üç əsas naxış tipi hansılardır?",
            ("Qövs, ilgək, burulğan", "Xətt, nöqtə, dairə", "Dalğa, ulduz, tor", "Üçbucaq, kvadrat, oval"),
            "Ən çox rast gəlinən naxış ilgəkdir.",
        ),
        (
            "Hadisə yerində iki cismin təması zamanı izlərin qarşılıqlı keçməsi prinsipi kimin adı ilə bağlıdır?",
            ("Edmon Lokar", "Artur Konan Doyl", "Çarlz Darvin", "Aqata Kristi"),
            "Lokar prinsipi qısaca belə deyilir: «hər təmas iz qoyur».",
        ),
        (
            "Qutuda 5 ağ və 5 qara corab var. Qaranlıqda eyni rəngli bir cütü mütləq almaq üçün ən azı neçə corab götürmək kifayətdir?",
            ("3", "2", "6", "10"),
            "İki rəng var, ona görə üç corabdan ən azı ikisi mütləq eyni rəngdə olur (Dirixle prinsipi).",
        ),
        (
            "Kağız xromatoqrafiyası sənəd ekspertizasında nəyi yoxlamağa kömək edir?",
            (
                "İki yazının eyni mürəkkəblə yazılıb-yazılmadığını",
                "Yazını yazan adamın yaşını",
                "Kağızın istehsal qiymətini",
                "Mətnin hansı dildə yazıldığını",
            ),
            "Mürəkkəbin boyaları kağızda fərqli sürətlə yayılır və hər mürəkkəb öz zolaqlarını verir.",
        ),
        (
            "2, 6, 12, 20, 30, … ardıcıllığının növbəti həddi neçədir?",
            ("42", "40", "36", "44"),
            "Hədlər n(n+1)-dir: 1·2, 2·3, 3·4, …, 6·7 = 42.",
        ),
        (
            "İki nəfərdən yalnız biri düz danışır. A deyir: «Biz ikimiz də yalançıyıq». Düz danışan kimdir?",
            ("B", "A", "Heç biri", "Hər ikisi"),
            "A düz danışsaydı, özü haqqında yalan demiş olardı; deməli A yalançıdır, düz danışan B-dir.",
        ),
    ),
)

QUESTIONS = ENGINEERING + ARCHITECTURE + DESIGN + LOGIC  # fmt: skip
