"""Viktorina: İT və şəbəkə, proqramlaşdırma, informasiya təhlükəsizliyi, robototexnika."""

from .base import section

IT = section(
    "it",
    "it",
    (
        (
            "/24 maskalı IPv4 şəbəkəsində qurğulara verilə bilən ünvanların sayı neçədir?",
            ("254", "256", "255", "128"),
            "2⁸ = 256 ünvandan biri şəbəkənin özünün, biri yayım (broadcast) ünvanıdır.",
        ),
        (
            "Domen adını IP ünvanına çevirən xidmət hansıdır?",
            ("DNS", "DHCP", "NAT", "FTP"),
            "DNS adları ünvanlara çevirir, DHCP isə qurğulara ünvan paylayır.",
        ),
        (
            "Kommutator (switch) kadrı hansı ünvana əsasən düzgün porta göndərir?",
            ("MAC ünvanına", "IP ünvanına", "Port nömrəsinə", "Domen adına"),
            "Adi kommutator ikinci (kanal) səviyyədə işləyir və MAC cədvəli saxlayır.",
        ),
        (
            "RAID 1 massivi məlumatı necə qoruyur?",
            (
                "İki diskdə eyni nüsxəni saxlayır",
                "Məlumatı sıxır",
                "Məlumatı şifrələyir",
                "Yalnız sürəti artırır, qorumur",
            ),
            "Güzgülənmə disklərdən biri sıradan çıxanda işi davam etdirir; bu, ehtiyat nüsxəni əvəz etmir.",
        ),
        (
            "HTTPS üçün standart TCP portu hansıdır?",
            ("443", "80", "22", "25"),
            "80 — HTTP, 22 — SSH, 25 — SMTP üçündür.",
        ),
        (
            "Bir fiziki kommutatorda şəbəkəni məntiqi hissələrə bölən texnologiya hansıdır?",
            ("VLAN", "VoIP", "Wi-Fi", "PoE"),
            "Hər VLAN ayrıca yayım domenidir; onların arasında trafik marşrutlaşdırma tələb edir.",
        ),
        (
            "TCP protokolu UDP-dən nə ilə fərqlənir?",
            (
                "Çatdırılmanı təsdiqləyir və itən seqmenti təkrar göndərir",
                "Heç vaxt təkrar göndərmir",
                "Yalnız simsiz şəbəkədə işləyir",
                "Bağlantı qurmadan seqmentləri nömrəsiz göndərir",
            ),
            "TCP bağlantı qurur və ardıcıllığı təmin edir, UDP isə daha yüngüldür, amma zəmanət vermir.",
        ),
        (
            "Linux-da «chmod 640 fayl» əmrindən sonra qrupun üzvləri faylla nə edə bilər?",
            ("Yalnız oxuya bilər", "Oxuya və yaza bilər", "İcra edə bilər", "Heç nə edə bilməz"),
            "6 = sahibə oxu və yazı, 4 = qrupa yalnız oxu, 0 = qalanlara icazə yoxdur.",
        ),
    ),
)

CODE = section(
    "code",
    "co",
    (
        (
            "Sıralanmış n elementli massivdə ikili axtarışın ən pis hal mürəkkəbliyi nədir?",
            ("O(log n)", "O(n)", "O(n²)", "O(1)"),
            "Hər addımda axtarış aralığı iki dəfə kiçilir.",
        ),
        (
            "«Son girən birinci çıxır» prinsipi ilə işləyən məlumat strukturu hansıdır?",
            ("Stek", "Növbə", "Heş cədvəli", "Qraf"),
            "Stek LIFO, növbə isə FIFO prinsipi ilə işləyir.",
        ),
        (
            "Python-da «7 // 2» ifadəsinin nəticəsi nədir?",
            ("3", "3.5", "4", "1"),
            "«//» aşağı yuvarlaqlaşdıran tam bölmədir; qalıq üçün «%» işlədilir.",
        ),
        (
            "İkilik say sistemində yazılmış 1011 ədədi onluq sistemdə neçədir?",
            ("11", "13", "10", "9"),
            "8 + 0 + 2 + 1 = 11.",
        ),
        (
            "Rekursiv funksiyanın dayanması üçün mütləq nə lazımdır?",
            ("Baza halı", "Qlobal dəyişən", "Dövr operatoru", "Massiv"),
            "Baza halı olmayanda funksiya özünü sonsuz çağırır və çağırış steki dolur.",
        ),
        (
            "SQL-də qruplaşdırılmış nəticələri şərtlə süzmək üçün hansı açar söz işlədilir?",
            ("HAVING", "ORDER BY", "DISTINCT", "LIMIT"),
            "WHERE sətirləri qruplaşdırmadan əvvəl, HAVING isə qrupları sonra süzür.",
        ),
        (
            "Birləşdirmə ilə sıralamanın (merge sort) zaman mürəkkəbliyi nədir?",
            ("O(n log n)", "O(n²)", "O(n)", "O(log n)"),
            "Massiv log n səviyyədə yarıya bölünür və hər səviyyədə n element birləşdirilir.",
        ),
        (
            "Git-də başqa budağın dəyişikliklərini cari budağa birləşdirən əmr hansıdır?",
            ("git merge", "git status", "git init", "git log"),
            "Eyni sətirlər hər iki budaqda dəyişibsə, konflikt yaranır və onu əl ilə həll etmək lazımdır.",
        ),
    ),
)

SECURITY = section(
    "ctf",
    "se",
    (
        (
            "Sezar şifrində «A» hərfi 3 yer sürüşdürülüb «D» olur. Latın əlifbasında «WCU» sözü hansı şəklə düşər?",
            ("ZFX", "TZR", "ZFW", "XDV"),
            "W→Z, C→F, U→X.",
        ),
        (
            "Parolları bazada saxlamağın düzgün yolu hansıdır?",
            (
                "Duzlu (salt) yavaş heş funksiyası ilə",
                "Açıq mətnlə",
                "Base64 ilə kodlaşdırmaqla",
                "Hamısını eyni açarla şifrələməklə",
            ),
            "bcrypt və ya Argon2 kimi funksiyalar tərsinə çevrilmir və seçib tapmağı bahalaşdırır.",
        ),
        (
            "SQL inyeksiyasından ən etibarlı müdafiə hansıdır?",
            (
                "Parametrli sorğular",
                "Yalnız HTTPS işlətmək",
                "Formada mətnin uzunluğunu məhdudlaşdırmaq",
                "Cədvəl adlarını gizli saxlamaq",
            ),
            "Parametrli sorğuda istifadəçinin mətni əmr kimi yox, yalnız dəyər kimi qəbul olunur.",
        ),
        (
            "Açıq açarlı şifrələmədə göndərilən gizli mesaj hansı açarla şifrələnir?",
            (
                "Alanın açıq açarı ilə",
                "Alanın gizli açarı ilə",
                "Göndərənin gizli açarı ilə",
                "Göndərənin açıq açarı ilə",
            ),
            "Onu yalnız alanın özündə qalan gizli açar aça bilir.",
        ),
        (
            "Mesajı şəklin piksellərində gizlətmək necə adlanır?",
            ("Steqanoqrafiya", "Heşləmə", "Sıxılma", "Autentifikasiya"),
            "Kriptoqrafiya məzmunu, steqanoqrafiya isə mesajın mövcudluğunu gizlədir.",
        ),
        (
            "Base64 nədir?",
            ("Kodlaşdırma üsulu", "Şifrələmə alqoritmi", "Heş funksiyası", "Rəqəmsal imza"),
            "Base64-də açar yoxdur: onu istənilən şəxs geri çevirə bilər, yəni sirri qorumur.",
        ),
        (
            "Bankdan gəlmiş kimi görünən və saxta səhifədə parol istəyən məktub hansı hücumdur?",
            ("Fişinq", "DDoS", "Port skanı", "Brutfors"),
            "Belə məktubdakı keçidi açmayın, ünvanı özünüz yazın və göndərəni yoxlayın.",
        ),
        (
            "Kriptoqrafik heş funksiyası üçün hansı xassə tələb olunur?",
            (
                "Nəticədən ilkin mətni tapmaq praktik olaraq mümkün deyil",
                "Nəticə açarla geri açılır",
                "Eyni mətn hər dəfə fərqli heş verir",
                "Nəticənin uzunluğu mətnin uzunluğuna bərabərdir",
            ),
            "Heş birtərəflidir, eyni giriş həmişə eyni, sabit uzunluqlu nəticə verir.",
        ),
    ),
)

ROBOTICS = section(
    "robotics",
    "ro",
    (
        (
            "PID tənzimləyicisində qalıcı (statik) xətanı aradan qaldıran hissə hansıdır?",
            ("İnteqral (I)", "Proporsional (P)", "Diferensial (D)", "Heç biri"),
            "İnteqral hissə xətanı zamanla toplayır və xəta sıfırlanana qədər təsiri dəyişir.",
        ),
        (
            "Ardıcıl RLC konturunda rezonans zamanı cərəyan necə olur?",
            ("Maksimal", "Sıfır", "Minimal", "Tezlikdən asılı olmur"),
            "Rezonansda induktiv və tutum müqavimətləri bir-birini kompensasiya edir, tam müqavimət R-ə bərabər olur.",
        ),
        (
            "Robotun oynaq bucaqlarından alətin ucunun mövqeyini hesablamaq necə adlanır?",
            ("Düz kinematika", "Tərs kinematika", "Dinamika", "Kalibrləmə"),
            "Tərs kinematika əks məsələdir: verilən mövqe üçün oynaq bucaqlarını tapır.",
        ),
        (
            "PWM siqnalı ilə LED-in parlaqlığı necə dəyişdirilir?",
            ("Doldurma əmsalını dəyişməklə", "Rəngi dəyişməklə", "Naqili uzatmaqla", "Qütbləri dəyişməklə"),
            "Göz sürətli yanıb-sönməni orta parlaqlıq kimi görür: yanma payı böyükdürsə, daha parlaqdır.",
        ),
        (
            "«AND» məntiq elementinin çıxışı nə vaxt 1 olur?",
            (
                "Bütün girişlər 1 olanda",
                "Ən azı bir giriş 1 olanda",
                "Bütün girişlər 0 olanda",
                "Girişlər fərqli olanda",
            ),
            "Ən azı bir giriş kifayət etsəydi bu «OR», girişlər fərqli olanda «XOR» olardı.",
        ),
        (
            "10 bitlik analoq-rəqəm çeviricisi (ADC) neçə səviyyəni fərqləndirir?",
            ("1024", "10", "100", "512"),
            "2¹⁰ = 1024 səviyyə; 5 V diapazonda addım təxminən 4,9 mV olur.",
        ),
        (
            "Ultrasəs məsafə sensoru məsafəni nəyə görə hesablayır?",
            ("Əks-sədanın qayıtma vaxtına", "Cismin rənginə", "Cismin temperaturuna", "İşığın intensivliyinə"),
            "Səs gedib-qayıtdığı üçün məsafə = sürət × vaxt / 2.",
        ),
        (
            "DC mühərrikin fırlanma istiqamətini dəyişməyə imkan verən sxem hansıdır?",
            ("H-körpü", "Gərginlik bölücüsü", "RC filtr", "Diod düzləndiricisi"),
            "H-körpünün dörd açarı mühərrikə verilən gərginliyin qütbünü dəyişir.",
        ),
    ),
)

QUESTIONS = IT + CODE + SECURITY + ROBOTICS  # fmt: skip
