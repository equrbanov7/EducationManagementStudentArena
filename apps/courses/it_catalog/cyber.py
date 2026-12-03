"""Cyber Security — şəbəkə, Linux, veb təhlükəsizliyi, OWASP, kriptoqrafiya, insident."""

YT = "https://www.youtube.com/watch?v="

COURSE = {
    "key": "cyber",
    "title": "Kibertəhlükəsizliyin əsasları (Cyber Security)",
    "track": "security",
    "certificate_title": "Cyber Security Fundamentals",
    "pass_percent": 80,
    "description": (
        "Rəqəmsal dünyada müdafiənin əsasları: təhlükələr və risklər, kompüter şəbəkələri, Linux, veb "
        "tətbiqlərin zəiflikləri (OWASP Top 10), kriptoqrafiya, parol və hesab təhlükəsizliyi, fişinqə qarşı "
        "davranış və insidentə cavab. Yalnız qanuni, icazəli və etik praktika öyrədilir. Sertifikat "
        "imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi «Cyber Security Fundamentals» sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Kibertəhlükəsizliyə giriş",
            "goal": "CIA üçlüyü (məxfilik, bütövlük, əlçatanlıq), təhlükə, zəiflik və risk; hücum növləri; etika və qanun.",
            "task": "Öz rəqəmsal həyatınız üçün risk xəritəsi hazırlayın: 5 aktiv, onların təhlükələri və qorunma tədbirləri.",
            "videos": [
                ("Kibertəhlükəsizlik nədir? (7 dəqiqə)", YT + "inWWhr5tnEA", "Simplilearn."),
                ("Kibertəhlükəsizlik — başlanğıc kursu", YT + "U_P23SqJaDc", "Tam kurs."),
            ],
            "links": [],
        },
        {
            "title": "2. Kompüter şəbəkələri",
            "goal": "OSI və TCP/IP modelləri, IP ünvan, port, DNS, HTTP/HTTPS, firewall və VPN anlayışı.",
            "task": "Ev/kampus şəbəkənizin sadə sxemini çəkin; hansı cihazın hansı portlarla işlədiyini qeyd edin.",
            "videos": [("Kompüter şəbəkələri kursu", YT + "qiQR5rTSshw", "freeCodeCamp · Network+.")],
            "links": [],
        },
        {
            "title": "3. Linux və komanda sətri",
            "goal": "Fayl sistemi, icazələr (chmod/chown), istifadəçilər, proseslər, loglar; əsas əmrlər.",
            "task": "Virtual maşında Linux qurun; yeni istifadəçi yaradın, faylın icazələrini dəyişin və "
            "auth logunu araşdırın.",
            "videos": [("Linux — qısa kurs", YT + "ROjZy1WbCIA", "freeCodeCamp.")],
            "links": [],
        },
        {
            "title": "4. Veb təhlükəsizliyi və OWASP Top 10",
            "goal": "Injection, XSS, CSRF, sınmış autentifikasiya, təhlükəsiz konfiqurasiya; müdafiə prinsipləri.",
            "task": "Yalnız öz laboratoriya mühitinizdə (məs. OWASP Juice Shop) bir zəifliyi tapın və onun "
            "kodda necə düzəldiləcəyini yazın.",
            "videos": [("OWASP: injection hücumları", YT + "rWHvp7rUka8", "F5 DevCentral.")],
            "links": [("OWASP Top 10", "https://owasp.org/www-project-top-ten/", "Rəsmi siyahı.")],
        },
        {
            "title": "5. Kriptoqrafiya və hesab təhlükəsizliyi",
            "goal": "Simmetrik və asimmetrik şifrələmə, heş, rəqəmsal imza, TLS; güclü parol, parol meneceri, MFA.",
            "task": "Hesablarınızda iki mərhələli doğrulamanı aktivləşdirin və parol siyasəti üçün 1 səhifəlik "
            "tövsiyə yazın.",
            "videos": [("Kibertəhlükəsizlik — tam kurs", YT + "hXSFdwIOfnE", "Simplilearn.")],
            "links": [],
        },
        {
            "title": "6. Sosial mühəndislik və insidentə cavab",
            "goal": "Fişinq əlamətləri, sosial mühəndislik, zərərli proqramlar, ehtiyat nüsxə; insident zamanı "
            "addımlar və bildiriş.",
            "task": "Saxta (fişinq) məktub nümunəsini təhlil edin: 5 şübhəli əlaməti göstərin və düzgün reaksiyanı yazın.",
            "videos": [],
            "links": [],
        },
    ],
    "exam": {
        "title": "Kibertəhlükəsizlik — sertifikat imtahanı",
        "questions": [
            (
                "CIA üçlüyündə «C» nəyi bildirir?",
                ["Məxfilik (Confidentiality)", "Nəzarət (Control)", "Şifrə (Cipher)", "Uyğunluq (Compliance)"],
                0,
            ),
            (
                "Məlumatın icazəsiz dəyişdirilməməsi hansı prinsipdir?",
                ["Bütövlük (integrity)", "Əlçatanlıq", "Məxfilik", "Anonimlik"],
                0,
            ),
            (
                "DDoS hücumu əsasən hansı prinsipi hədəfləyir?",
                ["Əlçatanlıq (availability)", "Məxfilik", "Bütövlük", "Autentifikasiya"],
                0,
            ),
            ("HTTPS standart olaraq hansı portdan işləyir?", ["443", "80", "21", "25"], 0),
            ("Domen adını IP ünvana çevirən xidmət hansıdır?", ["DNS", "DHCP", "FTP", "SMTP"], 0),
            (
                "Şəbəkə trafikini qaydalar əsasında süzən vasitə hansıdır?",
                ["Firewall", "Router cədvəli", "Switch", "Proxy kəşi"],
                0,
            ),
            ("Linux-da faylın icazələrini dəyişən əmr hansıdır?", ["chmod", "chown", "ls -l", "passwd"], 0),
            ("Linux-da ən yüksək səlahiyyətli istifadəçi necə adlanır?", ["root", "admin", "superuser0", "system"], 0),
            (
                "Ən az imtiyaz prinsipi nə deməkdir?",
                [
                    "Hər kəsə yalnız işi üçün lazım olan icazə verilir",
                    "Hamıya admin hüququ verilir",
                    "İcazələr heç vaxt yoxlanılmır",
                    "Yalnız rəhbər giriş edir",
                ],
                0,
            ),
            (
                "İstifadəçi girişini SQL sorğusuna birbaşa birləşdirmək hansı zəifliyə yol açır?",
                ["SQL injection", "XSS", "CSRF", "Clickjacking"],
                0,
            ),
            (
                "Səhifəyə zərərli skript yeridilməsi necə adlanır?",
                ["XSS", "SQL injection", "Brute force", "Phishing"],
                0,
            ),
            (
                "CSRF-ə qarşı geniş yayılmış müdafiə hansıdır?",
                ["CSRF tokeni", "Parolu uzatmaq", "Port dəyişmək", "Şəkilləri sıxmaq"],
                0,
            ),
            (
                "Parolu saxlamaq üçün ən düzgün üsul hansıdır?",
                ["Duzlu, yavaş heş (bcrypt/argon2)", "MD5 heşi", "Açıq mətn", "Base64"],
                0,
            ),
            (
                "Asimmetrik şifrələmədə məlumat kimin açarı ilə şifrələnir ki, yalnız alıcı oxusun?",
                ["Alıcının açıq açarı ilə", "Göndərənin gizli açarı ilə", "Ortaq parol ilə", "Heş ilə"],
                0,
            ),
            (
                "Heş funksiyasının əsas xüsusiyyəti hansıdır?",
                [
                    "Birtərəflidir — nəticədən girişi bərpa etmək praktik deyil",
                    "Açarla geri açılır",
                    "Nəticə hər dəfə fərqlidir",
                    "Yalnız mətn üçündür",
                ],
                0,
            ),
            (
                "Çoxfaktorlu autentifikasiya (MFA) nə əlavə edir?",
                ["Paroldan əlavə ikinci doğrulama faktoru", "Daha uzun parol", "Daha sürətli giriş", "Avtomatik çıxış"],
                0,
            ),
            (
                "Fişinq məktubunun tipik əlaməti hansıdır?",
                [
                    "Təcili tələb və şübhəli keçid",
                    "Rəsmi domendən gəlməsi",
                    "Şəxsi müraciət olmaması həmişə normaldır",
                    "Qrammatik səhvsiz mətn",
                ],
                0,
            ),
            (
                "Şübhəli məktubdakı keçidə kliklədinizsə ilk addım nədir?",
                [
                    "Dərhal IT/təhlükəsizlik xidmətinə bildirmək və parolu dəyişmək",
                    "Heç kimə deməmək",
                    "Kompüteri satmaq",
                    "Keçidi dostlara göndərmək",
                ],
                0,
            ),
            (
                "Ransomware-ə qarşı ən etibarlı hazırlıq hansıdır?",
                [
                    "Müntəzəm, ayrıca saxlanan ehtiyat nüsxələr",
                    "Ekran qoruyucusu",
                    "Brauzer tarixçəsini silmək",
                    "Monitoru söndürmək",
                ],
                0,
            ),
            (
                "Başqasının sisteminə icazəsiz «test» məqsədli giriş haqqında düzgün fikir hansıdır?",
                [
                    "Qanunsuzdur — yalnız yazılı icazə ilə test edilir",
                    "Öyrənmək üçün caizdir",
                    "Zərər verilməsə qanunidir",
                    "Gecə edilərsə problem yoxdur",
                ],
                0,
            ),
        ],
    },
}
