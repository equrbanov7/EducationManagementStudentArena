"""Viktorina: 2026-12-26 açılan otaqlar — biznes, diplomatiya, fəlsəfə, ədəbiyyat, meşə-su, süni intellekt, sosial iş."""

from .base import section

BUSINESS = section(
    "business",
    "bz",
    (
        (
            "İkili yazılış sistemində mühasibat balansının əsas tənliyi hansıdır?",
            (
                "Aktiv = Öhdəlik + Kapital",
                "Aktiv = Gəlir − Xərc",
                "Kapital = Aktiv + Öhdəlik",
                "Gəlir = Aktiv + Kapital",
            ),
            "Müəssisənin bütün aktivləri ya borc (öhdəlik), ya da sahibin vəsaiti (kapital) hesabına yaranır.",
        ),
        (
            "Firma icarə haqqını bank hesabından nağd ödədi. Bu əməliyyat necə yazılır?",
            (
                "Debet: icarə xərci, kredit: kassa və bank",
                "Debet: kassa və bank, kredit: icarə xərci",
                "Debet: icarə xərci, kredit: satış gəliri",
                "Debet: avadanlıq, kredit: kassa və bank",
            ),
            "Xərc debetlə artır, pul isə aktivdir və azalanda kreditə yazılır.",
        ),
        (
            "Sabit xərc ayda 6 000 ₼, bir məhsulun qiyməti 3 ₼, dəyişən xərci 1,20 ₼-dır. Zərərsizlik nöqtəsi təxminən neçə ədəddir?",
            ("3 333 ədəd", "2 000 ədəd", "5 000 ədəd", "1 429 ədəd"),
            "Zərərsizlik nöqtəsi = sabit xərc ÷ töhfə marjası = 6 000 ÷ (3 − 1,20) ≈ 3 333 ədəd.",
        ),
        (
            "Layihə şəbəkəsində kritik yol nədir?",
            (
                "Başlanğıcdan sona ən uzun davam edən işlər zənciri",
                "Ən çox pul tələb edən işlər zənciri",
                "Ən az işdən ibarət olan zəncir",
                "Ən çox işçi tələb edən işlər zənciri",
            ),
            "Kritik yol layihənin ən qısa mümkün müddətini müəyyən edir: oradakı işlərin ehtiyat vaxtı sıfırdır.",
        ),
        (
            "Reklama 5 000 ₼ xərclənib və 200 yeni müştəri qazanılıb. Bir müştərinin cəlb olunma qiyməti (CAC) nə qədərdir?",
            ("25 ₼", "40 ₼", "250 ₼", "0,04 ₼"),
            "CAC = reklam xərci ÷ yeni müştəri sayı = 5 000 ÷ 200 = 25 ₼.",
        ),
        (
            "A/B sınağında p-dəyərinin 0,05-dən kiçik olması nə deməkdir?",
            (
                "Variantlar arasında həqiqi fərq olmasaydı, belə və ya daha böyük fərqin təsadüfən yaranma ehtimalı 5 %-dən az olardı",
                "B variantının yaxşı olma ehtimalı düz 95 %-dir",
                "B variantı A-dan 5 % çox satış gətirir",
                "Sınaqda iştirak edənlərin 5 %-i alış edib",
            ),
            "p-dəyəri «fərq yoxdur» fərziyyəsi doğru olanda müşahidə edilən qədər böyük fərqin təsadüfən görünmə ehtimalıdır.",
        ),
    ),
)

POLITICS = section(
    "politics",
    "po",
    (
        (
            "Birdəfəlik məhbus dilemmasında Neş tarazlığı hansıdır?",
            (
                "Hər iki tərəf xəyanət edir",
                "Hər iki tərəf əməkdaşlıq edir",
                "Biri əməkdaşlıq edir, o biri xəyanət",
                "Tarazlıq yoxdur",
            ),
            "Rəqib nə etsə də, xəyanət hər oyunçuya daha çox qazanc verir, ona görə heç kim təkbaşına gedişini dəyişmək istəmir.",
        ),
        (
            "«Gözə göz» (tit for tat) strategiyası necə oynayır?",
            (
                "İlk raundda əməkdaşlıq edir, sonra rəqibin əvvəlki gedişini təkrarlayır",
                "Həmişə xəyanət edir",
                "Hər raundda təsadüfi seçir",
                "Bir xəyanətdən sonra heç vaxt bağışlamır",
            ),
            "Strategiya xoş niyyətlə başlayır, xəyanətə xəyanətlə, əməkdaşlığa əməkdaşlıqla cavab verir.",
        ),
        (
            "Minimal qalib koalisiya nədir?",
            (
                "Hər hansı üzvü çıxsa, çoxluğunu itirən çoxluq koalisiyası",
                "Parlamentin bütün partiyalarını birləşdirən koalisiya",
                "Çoxluğu olmayan azlıq hökuməti",
                "Ən böyük iki partiyanın ittifaqı",
            ),
            "Minimal qalib koalisiyada artıq üzv yoxdur: hər partiya çoxluq üçün lazımdır.",
        ),
        (
            "Qemson qaydasına görə nazir portfelləri koalisiya partiyaları arasında necə bölünür?",
            (
                "Koalisiyaya gətirdikləri yer payına mütənasib",
                "Hər partiyaya bərabər sayda",
                "Hamısı ən böyük partiyaya",
                "Püşkatma ilə",
            ),
            "Qemson qaydası: partiyanın portfel payı onun koalisiyadakı deputat yerləri payına uyğun olur.",
        ),
        (
            "Banzaf güc indeksi nəyi ölçür?",
            (
                "Partiyanın neçə qalib koalisiyada həlledici olduğunu",
                "Partiyanın seçkidə aldığı səslərin sayını",
                "Partiyanın ideoloji oxdakı mövqeyini",
                "Hökumətdəki nazirlərin sayını",
            ),
            "İndeks partiyanın çıxması ilə qalib koalisiyanın uduzana çevrildiyi halları sayır; güc payı yer payından fərqlənə bilər.",
        ),
        (
            "Büdcə kəsiri nə deməkdir?",
            (
                "Xərclərin gəlirlərdən çox olması",
                "Gəlirlərin xərclərdən çox olması",
                "Vergi dərəcələrinin azaldılması",
                "Ehtiyat fondunun artması",
            ),
            "Kəsir zamanı çatışmayan məbləğ adətən borc hesabına ödənilir.",
        ),
    ),
)

PHILOSOPHY = section(
    "philosophy",
    "fl",
    (
        (
            "Sillogizm nəzəriyyəsini kim yaratmışdır?",
            ("Aristotel", "Pifaqor", "Evklid", "Arximed"),
            "Sillogizm — iki müqəddimədən nəticə çıxarma — haqqında nəzəriyyəni Aristotel yaratmışdır.",
        ),
        (
            "«p → q» mülahizəsi yalnız hansı halda yalandır?",
            (
                "p doğru, q yalan olanda",
                "p yalan, q doğru olanda",
                "p və q hər ikisi yalan olanda",
                "p və q hər ikisi doğru olanda",
            ),
            "İmplikasiya yalnız doğru şərtdən yalan nəticə alınanda yalandır.",
        ),
        (
            "De Morqan qanununa görə ¬(p ∧ q) hansı düsturla ekvivalentdir?",
            ("¬p ∨ ¬q", "¬p ∧ ¬q", "p ∨ q", "¬p → q"),
            "«Hər ikisi doğrudur» fikrinin inkarı «ən azı biri yalandır» deməkdir.",
        ),
        (
            "«Əgər p, onda q. q doğrudur. Deməli, p doğrudur» mühakiməsi necə adlanır?",
            ("Nəticəni təsdiq etmə səhvi", "Modus ponens", "Modus tollens", "Kontrapozisiya"),
            "q başqa səbəbdən də doğru ola bilər, ona görə bu mühakimə keçərsizdir.",
        ),
        (
            "Mübahisədə fikrin özünü yox, onu deyən adamı tənqid etmək hansı məntiqi səhvdir?",
            ("Şəxsə hücum", "Saman müqəvva", "Dairəvi sübut", "Yalançı dilemma"),
            "Şəxsə hücumda (ad hominem) arqumentin məzmunu əvəzinə onun müəllifi hədəfə alınır.",
        ),
        (
            "«Bütün M-lər P-dir. Bütün S-lər M-dir. Deməli, bütün S-lər P-dir» sillogizmində orta termin hansıdır?",
            ("M", "S", "P", "Orta termin yoxdur"),
            "Orta termin hər iki müqəddimədə olur, nəticədə isə iştirak etmir; burada o, M-dir.",
        ),
    ),
)

LITERATURE = section(
    "literature",
    "lt",
    (
        (
            "Azərbaycan dilində sözün heca sayı nəyin sayına bərabərdir?",
            ("Saitlərin", "Samitlərin", "Hərflərin", "Şəkilçilərin"),
            "Hər hecada bir sait olur, ona görə heca sayı saitlərin sayına bərabərdir.",
        ),
        (
            "Bayatı neçə misradan ibarətdir və hər misrası neçə hecalıdır?",
            ("4 misra, 7 heca", "4 misra, 11 heca", "5 misra, 8 heca", "2 misra, 14 heca"),
            "Bayatı dörd misralıq, yeddi hecalı şeir formasıdır, qafiyə sxemi aaba-dır.",
        ),
        (
            "Qoşmanın misraları neçə hecalıdır?",
            ("11", "7", "8", "14"),
            "Qoşma 11 hecalı ölçüdə yazılır, bölgüsü 6+5 və ya 4+4+3 olur.",
        ),
        (
            "«I read a magazine» cümləsindəki «magazine» sözünün Azərbaycan dilində qarşılığı hansıdır?",
            ("jurnal", "mağaza", "kitab", "qəzet"),
            "Magazine jurnal deməkdir; «mağaza» ona yalnız səslənməsi ilə oxşayır (ingiliscə shop, store).",
        ),
        (
            "Azərbaycan dilində neytral nəqli cümlədə xəbər adətən harada gəlir?",
            ("Cümlənin sonunda", "Cümlənin əvvəlində", "Mübtədadan əvvəl", "Tamamlıqdan əvvəl"),
            "Adi söz sırası belədir: mübtəda, tamamlıq, xəbər.",
        ),
        (
            "Məktəb qaydası ilə cümlə təhlilində təyinin altından hansı xətt çəkilir?",
            ("Dalğalı xətt", "İki düz xətt", "Qırıq xətt", "Bir düz xətt"),
            "Mübtəda bir, xəbər iki düz xətlə, tamamlıq qırıq xətlə, təyin dalğalı xətlə, zərflik nöqtə-tire ilə işarələnir.",
        ),
    ),
)

AGRO = section(
    "agro",
    "ag",
    (
        (
            "Meşə taksasiyasında ağacın diametri yerdən hansı hündürlükdə ölçülür?",
            ("1,3 m", "0,5 m", "2 m", "Gövdənin düz ortasında"),
            "Diametr «döş hündürlüyündə», yəni yerdən 1,3 m-də ölçülür, çünki dibdə gövdə qalınlaşır.",
        ),
        (
            "Müşahidəçi düz yerdə ağacdan 20 m aralıdır, gözü yerdən 1,6 m hündürdədir və ağacın təpəsini üfüqdən 45° yuxarıda görür. Ağacın hündürlüyü nə qədərdir?",
            ("21,6 m", "20 m", "18,4 m", "28,3 m"),
            "h = D · tg 45° + göz hündürlüyü = 20 · 1 + 1,6 = 21,6 m.",
        ),
        (
            "Ölçü lenti gövdənin çevrəsini C göstərir. Gövdənin diametri necə tapılır?",
            ("d = C / π", "d = C · π", "d = C / 2", "d = 2 · C"),
            "Çevrənin uzunluğu C = π · d olduğundan d = C / π.",
        ),
        (
            "Davamlı (fasiləsiz) meşə istifadəsinin əsas şərti hansıdır?",
            (
                "Kəsilən ağacın həcmi meşənin artımını keçməməlidir",
                "Hər il meşənin eyni hissəsi kəsilməlidir",
                "Yalnız ən cavan ağaclar kəsilməlidir",
                "Kəsim yalnız qışda aparılmalıdır",
            ),
            "Kəsim artımdan çox olsa, meşənin ehtiyatı ildən-ilə azalar.",
        ),
        (
            "Balıq gölməçəsində həll olmuş oksigen sutkanın hansı vaxtı adətən ən az olur?",
            ("Sübh çağı, günəş çıxmazdan əvvəl", "Günorta", "Günortadan sonra", "Axşam, günəş batan kimi"),
            "Gecə fotosintez dayanır, balıq və yosun isə oksigeni udmaqda davam edir, ona görə səhərə yaxın oksigen ən aşağı həddə düşür.",
        ),
        (
            "Akvakulturada yem əmsalı (FCR) nəyi göstərir?",
            (
                "1 kq çəki artımı üçün neçə kq yem sərf olunduğunu",
                "Bir gündə verilən yemin kütləsini",
                "Yemdəki zülalın faizini",
                "Balığın bir gündə neçə dəfə yemləndiyini",
            ),
            "FCR = verilən yem / çəki artımı; əmsal nə qədər kiçikdirsə, yem o qədər səmərəli işlənir.",
        ),
    ),
)

AI = section(
    "ai",
    "ai",
    (
        (
            "k-orta alqoritmində bir iterasiya hansı iki addımdan ibarətdir?",
            (
                "Hər nöqtəni ən yaxın mərkəzə yazmaq və mərkəzləri öz nöqtələrinin ortasına köçürmək",
                "Nöqtələri çeşidləmək və ən uzaq nöqtəni silmək",
                "k-nı bir vahid artırmaq və nöqtələri yenidən yaratmaq",
                "Mərkəzləri təsadüfi yerə atmaq və ən yaxşısını saxlamaq",
            ),
            "k-orta «təyin et» və «mərkəzi yenilə» addımlarını heç nə dəyişməyənə qədər təkrarlayır.",
        ),
        (
            "k-orta alqoritmi yığılanda nəticə həmişə mümkün olan ən yaxşı bölgüdürmü?",
            (
                "Xeyr, nəticə başlanğıc mərkəzlərdən asılıdır və yerli minimum ola bilər",
                "Bəli, həmişə ən yaxşı bölgüdür",
                "Bəli, amma yalnız k cüt ədəd olanda",
                "Xeyr, çünki alqoritm heç vaxt dayanmır",
            ),
            "Hər addım daxili məsafə cəmini azaldır, ona görə alqoritm dayanır, amma dayandığı yer yerli minimum ola bilər.",
        ),
        (
            "İki sinifli yarpaqda siniflər yarıbayarıdırsa, Cini qeyri-təmizliyi neçədir?",
            ("0,5", "0", "1", "0,25"),
            "Cini = 1 − p₀² − p₁² = 1 − 0,25 − 0,25 = 0,5; təmiz yarpaqda isə 0-dır.",
        ),
        (
            "Ağac dərinləşdikcə öyrətmə dəqiqliyi artır, yoxlama dəqiqliyi isə düşür. Bu hal necə adlanır?",
            (
                "Həddən artıq uyğunlaşma (overfitting)",
                "Zəif uyğunlaşma (underfitting)",
                "Normallaşdırma",
                "Klasterləşdirmə",
            ),
            "Model öyrətmə nöqtələrinin təsadüfi xırdalıqlarını əzbərləyir və yeni məlumatda pis işləyir.",
        ),
        (
            "Gizli qatı olmayan tək neyron hansı dəsti ayıra bilmir?",
            (
                "XOR (çarpaz künclərdə yerləşən siniflər)",
                "Bir düz xətlə ayrılan iki bulud",
                "Bir sinfi solda, o birisi sağda olan nöqtələr",
                "Bir sinfi yuxarıda, o birisi aşağıda olan nöqtələr",
            ),
            "Tək neyron yalnız bir düz sərhəd çəkir, XOR isə düz xətlə ayrılmır — gizli qat lazımdır.",
        ),
        (
            "Qradiyent enişində öyrənmə sürəti həddən artıq böyük seçilərsə, nə baş verə bilər?",
            (
                "İtki azalmaq əvəzinə böyüyür: öyrətmə dağılır",
                "Şəbəkə həmişə daha tez və daha dəqiq öyrənir",
                "Çəkilər heç dəyişmir",
                "Məlumat dəstindəki nöqtələrin sayı azalır",
            ),
            "Çox böyük addım minimumun üstündən o tərəfə tullanır, çəkilər böyüyür və itki artır.",
        ),
    ),
)

SOCIAL = section(
    "social",
    "so",
    (
        (
            "Sosioqramda hər iki istiqamətdə ox olan iki şagird nəyi göstərir?",
            ("Qarşılıqlı seçimi", "Rədd edilməni", "Təcrid olunmanı", "Sorğuda səhvi"),
            "Hər iki şagird bir-birini seçibsə, bu, qarşılıqlı seçimdir və qrupun birliyini göstərən əsas göstəricidir.",
        ),
        (
            "Sosiometriyada heç bir seçim almayan qrup üzvü necə adlanır?",
            ("Təcrid olunmuş", "Ulduz", "Lider", "Qarşılıqlı seçilən"),
            "Heç kimin seçmədiyi üzv sosiometrik baxımdan təcrid olunmuş sayılır.",
        ),
        (
            "Sadə təsadüfi seçmədə seçmə ölçüsünü 4 dəfə artırsaq, təsadüfi xəta təxminən necə dəyişir?",
            ("2 dəfə azalır", "4 dəfə azalır", "Dəyişmir", "2 dəfə artır"),
            "Təsadüfi xəta 1/√n ilə mütənasibdir: √4 = 2.",
        ),
        (
            "Sorğuya yalnız özü istəyənlərin cavab verdiyi seçmə necə adlanır?",
            ("Könüllü cavab seçməsi", "Təbəqəli seçmə", "Sadə təsadüfi seçmə", "Sistematik seçmə"),
            "Könüllü cavabda fəal və ya narazı insanlar çox düşür, ona görə nəticə sürüşür.",
        ),
        (
            "Seçmə ölçüsünü artırmaq hansı xətanı azaltmır?",
            ("Sistematik xətanı (sürüşməni)", "Təsadüfi xətanı", "Standart xətanı", "Etibarlılıq intervalının enini"),
            "Sürüşmə seçmənin kimləri əhatə etməməsindən yaranır; böyük, amma yanlış seçmə eyni səhvi təkrarlayır.",
        ),
        (
            "Sosial işdə müdaxilə planı adətən hansı mərhələdən sonra qurulur?",
            (
                "Ehtiyacların qiymətləndirilməsindən sonra",
                "İşin bağlanmasından sonra",
                "Yekun monitorinqdən sonra",
                "Xidmət başa çatandan sonra",
            ),
            "Əvvəlcə ehtiyaclar qiymətləndirilir, sonra plan qurulur, müdaxilə aparılır və nəticə izlənilir.",
        ),
    ),
)

QUESTIONS = BUSINESS + POLITICS + PHILOSOPHY + LITERATURE + AGRO + AI + SOCIAL
