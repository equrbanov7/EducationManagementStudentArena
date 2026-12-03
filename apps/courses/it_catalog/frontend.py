"""Frontend Developer — HTML, CSS, JavaScript, React."""

YT = "https://www.youtube.com/watch?v="

COURSE = {
    "key": "frontend",
    "title": "Frontend Developer: HTML, CSS, JavaScript və React",
    "track": "frontend",
    "certificate_title": "Frontend Developer",
    "pass_percent": 80,
    "description": (
        "Sıfırdan müasir veb interfeys qurmağı öyrənin: semantik HTML, adaptiv CSS (Flexbox, Grid), "
        "JavaScript və DOM, asinxron sorğular, Git və React ilə komponent əsaslı tətbiq. Kurs praktiki "
        "tapşırıqlarla qurulub; sonda sertifikat imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi "
        "«Frontend Developer» sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Veb necə işləyir və semantik HTML",
            "goal": "Brauzer, server, HTTP sorğusu və HTML sənədinin quruluşunu anlamaq; başlıq, siyahı, "
            "keçid, şəkil, cədvəl və forma elementlərini düzgün (semantik) işlətmək.",
            "task": "Özünüz haqqında bir səhifəlik «vizit kartı» yaradın: header, nav, main, section, footer "
            "teqləri, ən azı bir cədvəl və əlaqə forması olsun. Səhifəni W3C validatorundan keçirin.",
            "videos": [
                ("HTML — başlanğıc üçün qısa kurs", YT + "UB1O30fR-EE", "Traversy Media · HTML əsasları bir videoda."),
                ("HTML5 və CSS3 — tam kurs", YT + "mU6anWqZJcc", "freeCodeCamp · sıfırdan tam kurs."),
            ],
            "links": [
                ("MDN: HTML-ə giriş", "https://developer.mozilla.org/en-US/docs/Learn/HTML", "Rəsmi bələdçi."),
            ],
        },
        {
            "title": "2. CSS: seçicilər, qutu modeli, Flexbox",
            "goal": "Seçicilər və spesifiklik, qutu modeli (margin, border, padding), rənglər, şriftlər və "
            "Flexbox ilə elementləri düzmək.",
            "task": "Vizit kartı səhifənizi stilləyin: naviqasiya menyusunu Flexbox ilə üfüqi düzün, "
            "kartları bərabər məsafə ilə yerləşdirin, hover effektləri əlavə edin.",
            "videos": [
                ("CSS — tam kurs", YT + "OXGznpKZ_sA", "freeCodeCamp · CSS-in bütün əsasları."),
                ("Flexbox 15 dəqiqəyə", YT + "fYq5PXgSsbE", "Web Dev Simplified · Flexbox-un məğzi."),
            ],
            "links": [
                ("MDN: CSS-in əsasları", "https://developer.mozilla.org/en-US/docs/Learn/CSS", "Rəsmi bələdçi."),
            ],
        },
        {
            "title": "3. CSS Grid və adaptiv (responsive) dizayn",
            "goal": "CSS Grid ilə səhifə skeleti qurmaq, media sorğuları ilə telefon, planşet və kompüter "
            "üçün uyğunlaşan dizayn hazırlamaq.",
            "task": "3 sütunlu məhsul kataloqu qurun: kompüterdə 3, planşetdə 2, telefonda 1 sütun olsun. "
            "Şəkillər konteynerdən çıxmasın.",
            "videos": [
                ("CSS Grid — qısa kurs", YT + "jV8B24rSN5o", "Traversy Media · Grid ilə layout."),
            ],
            "links": [
                (
                    "MDN: Responsive dizayn",
                    "https://developer.mozilla.org/en-US/docs/Learn/CSS/CSS_layout/Responsive_Design",
                    "Media sorğuları və axıcı layout.",
                ),
            ],
        },
        {
            "title": "4. JavaScript əsasları",
            "goal": "Dəyişənlər (let/const), tiplər, şərtlər, dövrlər, funksiyalar, massivlər və obyektlər; "
            "brauzer konsolunda kodu sınamaq.",
            "task": "Tələbə qiymətləri massivindən orta balı, ən yüksək və ən aşağı balı hesablayan "
            "funksiyalar yazın; nəticəni konsola çıxarın.",
            "videos": [
                ("JavaScript — tam kurs", YT + "PkZNo7MFNFg", "freeCodeCamp · 3 saatlıq əsaslar."),
            ],
            "links": [
                (
                    "MDN: JavaScript bələdçisi",
                    "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide",
                    "Dilin rəsmi bələdçisi.",
                ),
            ],
        },
        {
            "title": "5. DOM, hadisələr və fetch API",
            "goal": "DOM elementlərini tapmaq və dəyişmək, hadisə dinləyiciləri, forma doğrulaması, "
            "fetch və async/await ilə API-dən məlumat almaq.",
            "task": "«Tapşırıqlar siyahısı» (to-do) tətbiqi yazın: əlavə et, tamamlandı işarələ, sil; "
            "siyahı localStorage-da saxlanılsın.",
            "videos": [
                ("JavaScript DOM — qısa kurs", YT + "0ik6X4DJKCc", "Traversy Media · DOM ilə iş."),
            ],
            "links": [
                (
                    "MDN: Fetch API",
                    "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch",
                    "Asinxron sorğular.",
                ),
            ],
        },
        {
            "title": "6. Git, GitHub və React ilə komponentlər",
            "goal": "Git ilə versiya nəzarəti, GitHub-a yükləmə; React-də komponent, props, state və "
            "hook-lar (useState, useEffect).",
            "task": "To-do tətbiqinizi React-ə köçürün, layihəni GitHub-a yükləyin və GitHub Pages ilə "
            "dərc edin. Keçidi müəllimə göndərin.",
            "videos": [
                ("Git və GitHub — başlanğıc", YT + "RGOj5yH7evk", "freeCodeCamp · versiya nəzarəti."),
                ("React kursu", YT + "bMknfKXIFA8", "freeCodeCamp · React kitabxanası."),
            ],
            "links": [
                ("React: rəsmi dərslik", "https://react.dev/learn", "Rəsmi sənədləşmə."),
            ],
        },
    ],
    "exam": {
        "title": "Frontend Developer — sertifikat imtahanı",
        "questions": [
            ("HTML-də ən önəmli başlıq hansı teqlə yazılır?", ["<h1>", "<h6>", "<head>", "<title>"], 0),
            ("Səhifənin əsas məzmununu bildirən semantik teq hansıdır?", ["<main>", "<div>", "<span>", "<section>"], 0),
            ("Şəkil üçün alternativ mətn hansı atributla verilir?", ["alt", "title", "src", "href"], 0),
            (
                "CSS qutu modelində elementin daxili boşluğu necə adlanır?",
                ["padding", "margin", "border", "outline"],
                0,
            ),
            (
                "Flexbox-da elementləri əsas ox boyunca düzləyən xassə hansıdır?",
                ["justify-content", "align-items", "flex-wrap", "order"],
                0,
            ),
            ("Hansı seçici ən yüksək spesifikliyə malikdir?", ["#menu", ".menu", "nav", "*"], 0),
            (
                "Ekran eni 600px-dən kiçik olanda stil tətbiq etmək üçün nə yazılır?",
                ["@media (max-width: 600px)", "@screen 600px", "@media (min-width: 600px)", "@width < 600px"],
                0,
            ),
            (
                "CSS Grid-də 3 bərabər sütun necə yaradılır?",
                ["grid-template-columns: repeat(3, 1fr)", "grid-columns: 3", "columns: 3 equal", "grid: 3fr"],
                0,
            ),
            (
                "JavaScript-də sonradan dəyişdirilə bilməyən dəyişən necə elan olunur?",
                ["const", "let", "var", "static"],
                0,
            ),
            ("typeof null ifadəsinin nəticəsi nədir?", ['"object"', '"null"', '"undefined"', '"number"'], 0),
            ("[1, 2, 3].map(x => x * 2) nəyi qaytarır?", ["[2, 4, 6]", "[1, 2, 3]", "12", "undefined"], 0),
            ("Dəyər və tipi birlikdə müqayisə edən operator hansıdır?", ["===", "==", "=", "!="], 0),
            (
                "ID-yə görə elementi tapan DOM metodu hansıdır?",
                [
                    "document.getElementById()",
                    "document.querySelectorAll()",
                    "document.getElementsByName()",
                    "window.find()",
                ],
                0,
            ),
            (
                "Düyməyə klik hadisəsini dinləmək üçün hansı metod işlədilir?",
                ['addEventListener("click", …)', "onClick()", 'listen("click")', "attachClick()"],
                0,
            ),
            ("fetch() funksiyası nə qaytarır?", ["Promise", "Massiv", "JSON obyekti", "String"], 0),
            (
                "Brauzerdə məlumatı səhifə bağlandıqdan sonra da saxlayan API hansıdır?",
                ["localStorage", "sessionVariable", "window.cache", "document.store"],
                0,
            ),
            (
                "Git-də dəyişiklikləri yerli repozitoriyaya qeyd edən əmr hansıdır?",
                ["git commit", "git push", "git clone", "git fetch"],
                0,
            ),
            (
                "React-də komponentin daxili vəziyyətini saxlamaq üçün hansı hook işlədilir?",
                ["useState", "useEffect", "useRef", "useMemo"],
                0,
            ),
            (
                "React-də valideyn komponentdən uşağa məlumat necə ötürülür?",
                ["props ilə", "state ilə", "context menyusu ilə", "localStorage ilə"],
                0,
            ),
            (
                "React-də siyahı elementlərinə niyə «key» verilir?",
                ["Elementləri sabit tanımaq üçün", "Stil vermək üçün", "Sıralamaq üçün", "Şifrələmək üçün"],
                0,
            ),
        ],
    },
}
