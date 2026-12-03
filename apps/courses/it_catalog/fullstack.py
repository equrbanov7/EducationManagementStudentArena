"""Full-Stack Developer — JavaScript/TypeScript, Node.js, Express, React, PostgreSQL, Docker."""

YT = "https://www.youtube.com/watch?v="

COURSE = {
    "key": "fullstack",
    "title": "Full-Stack Developer: Node.js, Express, React və PostgreSQL",
    "track": "fullstack",
    "certificate_title": "Full-Stack Developer (JavaScript)",
    "pass_percent": 80,
    "description": (
        "Bir dildə — JavaScript/TypeScript ilə — həm server, həm interfeys: Node.js və Express ilə REST API, "
        "PostgreSQL, React ilə klient, autentifikasiya və Docker ilə dərc. Kurs sonunda tam işlək layihə "
        "qurursunuz. Sertifikat imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi «Full-Stack Developer» "
        "sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Müasir JavaScript və TypeScript",
            "goal": "ES6+ (destructuring, spread, modullar, arrow funksiyalar), Promise və async/await; "
            "TypeScript tipləri və interfeyslər.",
            "task": "Valyuta çevirmə modulunu TypeScript ilə yazın: tiplər, xəta halları və 5 vahid test.",
            "videos": [
                ("JavaScript proqramlaşdırma — tam kurs", YT + "jS4aFq5-91M", "freeCodeCamp."),
                ("TypeScript — tam dərslik", YT + "30LWjhZzg50", "freeCodeCamp."),
            ],
            "links": [("TypeScript Handbook", "https://www.typescriptlang.org/docs/handbook/intro.html", "")],
        },
        {
            "title": "2. Node.js əsasları",
            "goal": "Node.js icra mühiti, npm paketləri, modullar, fayl sistemi, event loop anlayışı.",
            "task": "Qovluqdakı faylların ölçüsünü hesablayıb JSON hesabatı yazan CLI alət hazırlayın.",
            "videos": [
                ("Node.js 7 addımda", YT + "ENrzD9HAZK4", "Fireship · qısa bələdçi."),
                ("Node.js və Express — tam kurs", YT + "Oe421EPjeBE", "freeCodeCamp."),
            ],
            "links": [("Node.js: başlanğıc", "https://nodejs.org/en/learn/getting-started/introduction-to-nodejs", "")],
        },
        {
            "title": "3. Express ilə REST API",
            "goal": "Marşrutlar, middleware, doğrulama, xəta idarəsi, REST prinsipləri və status kodları.",
            "task": "«Tapşırıqlar» üçün CRUD API qurun (GET/POST/PUT/DELETE), sorğu gövdəsini yoxlayın, "
            "xətalarda düzgün kod qaytarın.",
            "videos": [("REST API 100 saniyəyə", YT + "-MTSQjw5DrM", "Fireship.")],
            "links": [("Express bələdçisi", "https://expressjs.com/en/guide/routing.html", "")],
        },
        {
            "title": "4. PostgreSQL və verilənlər modeli",
            "goal": "Relyasion model, SQL sorğuları, əlaqələr, tranzaksiyalar; Node.js-dən parametrləşdirilmiş "
            "sorğular.",
            "task": "Tapşırıqlar API-ni yaddaşdan PostgreSQL-ə köçürün; istifadəçi–tapşırıq əlaqəsi qurun.",
            "videos": [("PostgreSQL — tam kurs", YT + "qw--VYLpxG4", "freeCodeCamp.")],
            "links": [("PostgreSQL dərsliyi", "https://www.postgresql.org/docs/current/tutorial.html", "")],
        },
        {
            "title": "5. React klienti və autentifikasiya",
            "goal": "React komponentləri, state, effektlər, API ilə əlaqə, formalar; JWT/sessiya ilə giriş.",
            "task": "Tapşırıqlar API-si üçün React interfeysi yazın: giriş, siyahı, əlavə/redaktə/sil.",
            "videos": [
                ("React — başlanğıc", YT + "SqcY0GlETPk", "Programming with Mosh."),
                ("React kursu", YT + "bMknfKXIFA8", "freeCodeCamp."),
            ],
            "links": [("React: rəsmi dərslik", "https://react.dev/learn", "")],
        },
        {
            "title": "6. Docker və dərc",
            "goal": "Dockerfile, çoxmərhələli build, docker compose ilə API + DB + klient, mühit dəyişənləri.",
            "task": "Bütün layihəni compose ilə bir əmrlə işə salın və README-də addımları yazın.",
            "videos": [("Docker ilə Node.js və Express", YT + "9zUHg7xjIqQ", "freeCodeCamp · DevOps.")],
            "links": [("Docker: başlanğıc", "https://docs.docker.com/get-started/", "")],
        },
    ],
    "exam": {
        "title": "Full-Stack Developer — sertifikat imtahanı",
        "questions": [
            ("const { a, b } = obj; ifadəsi necə adlanır?", ["Destructuring", "Spread", "Hoisting", "Currying"], 0),
            (
                "await açar sözü hansı funksiyanın içində işlədilə bilər?",
                ["async funksiyanın", "istənilən funksiyanın", "yalnız konstruktorun", "yalnız generatorun"],
                0,
            ),
            (
                "TypeScript kodu brauzerdə işləmək üçün nəyə çevrilir?",
                ["JavaScript-ə", "WebAssembly-yə", "Java bayt-koduna", "Python-a"],
                0,
            ),
            (
                "TypeScript-də obyektin formasını təsvir edən konstruksiya hansıdır?",
                ["interface", "struct", "schema", "model"],
                0,
            ),
            (
                "Node.js layihəsinin asılılıqları hansı faylda qeyd olunur?",
                ["package.json", "requirements.txt", "pom.xml", "Gemfile"],
                0,
            ),
            (
                "Node.js-in asinxron əməliyyatları idarə edən mexanizmi necə adlanır?",
                ["Event loop", "Thread pool manager", "Garbage collector", "JIT"],
                0,
            ),
            (
                "Express-də sorğu ilə cavab arasında işləyən funksiyalar necə adlanır?",
                ["Middleware", "Controller", "Reducer", "Hook"],
                0,
            ),
            (
                "Express-də JSON gövdəsini oxumaq üçün hansı middleware qoşulur?",
                ["express.json()", "express.static()", "express.Router()", "express.text()"],
                0,
            ),
            ("Resursu tam əvəz edən REST metodu hansıdır?", ["PUT", "PATCH", "POST", "GET"], 0),
            ("Tapılmayan resurs üçün HTTP status kodu hansıdır?", ["404", "403", "400", "500"], 0),
            (
                "SQL-də bir neçə əməliyyatın «ya hamısı, ya heç biri» icrası necə adlanır?",
                ["Tranzaksiya", "Trigger", "View", "Cursor"],
                0,
            ),
            (
                "Node.js-dən SQL sorğusuna istifadəçi dəyərini ötürməyin təhlükəsiz yolu hansıdır?",
                [
                    "Parametrləşdirilmiş sorğu ($1, $2)",
                    "String birləşdirmə",
                    "eval()",
                    "Template literal ilə birbaşa yazmaq",
                ],
                0,
            ),
            (
                "React-də komponent ilk dəfə render olunanda API sorğusu üçün hansı hook işlədilir?",
                ["useEffect", "useState", "useContext", "useId"],
                0,
            ),
            (
                "React-də formadakı input-un dəyəri state-də saxlanırsa, bu necə adlanır?",
                ["Controlled component", "Pure component", "Portal", "Fragment"],
                0,
            ),
            (
                "JWT tokeni adətən hansı HTTP başlığında göndərilir?",
                ["Authorization: Bearer …", "Content-Type", "Accept-Language", "Cache-Control"],
                0,
            ),
            (
                "CORS nəyi tənzimləyir?",
                [
                    "Başqa mənşədən (origin) sorğulara icazəni",
                    "Verilənlər bazası bağlantısını",
                    "Şifrələmə alqoritmini",
                    "Kəşləmə müddətini",
                ],
                0,
            ),
            ("Dockerfile-da baza image hansı təlimatla göstərilir?", ["FROM", "BASE", "IMAGE", "USE"], 0),
            (
                "Bir neçə konteyneri birlikdə təsvir edən fayl hansıdır?",
                ["compose.yaml", "Dockerfile", ".dockerignore", "package-lock.json"],
                0,
            ),
            (
                "Parolları serverdə saxlamaq üçün hansı yanaşma düzgündür?",
                ["bcrypt kimi heş funksiyası", "Base64", "AES ilə açarı kodda saxlamaq", "Açıq mətn"],
                0,
            ),
            (
                "npm install --save-dev ilə qurulan paket nə üçündür?",
                ["Yalnız inkişaf/test mühiti üçün", "Yalnız prod üçün", "Qlobal alət üçün", "Brauzer üçün"],
                0,
            ),
        ],
    },
}
