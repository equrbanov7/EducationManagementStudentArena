"""Backend Developer — Python, SQL, Django, REST API."""

YT = "https://www.youtube.com/watch?v="

COURSE = {
    "key": "backend",
    "title": "Backend Developer: Python, SQL və Django",
    "track": "backend",
    "certificate_title": "Backend Developer (Python & Django)",
    "pass_percent": 80,
    "description": (
        "Server tərəfi proqramlaşdırma: Python dili, obyekt-yönümlü proqramlaşdırma, relyasion verilənlər "
        "bazası və SQL, Django ilə veb tətbiq, REST API, autentifikasiya və tətbiqin Docker ilə işə "
        "salınması. Sertifikat imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi «Backend Developer» "
        "sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Python əsasları",
            "goal": "Dəyişənlər, tiplər, şərtlər, dövrlər, funksiyalar, siyahı/lüğət/çoxluq və fayllarla iş; "
            "virtual mühit (venv) və pip.",
            "task": "Mətn faylındakı sözlərin tezliyini sayan və ən çox işlənən 10 sözü çap edən skript yazın.",
            "videos": [
                ("Python 100 saniyəyə", YT + "x7X9w_GIm1s", "Fireship · dilə qısa baxış."),
                ("Python — tam kurs", YT + "rfscVS0vtbw", "freeCodeCamp · başlanğıc üçün tam kurs."),
            ],
            "links": [("Python rəsmi dərsliyi", "https://docs.python.org/3/tutorial/", "Rəsmi sənədləşmə.")],
        },
        {
            "title": "2. Obyekt-yönümlü proqramlaşdırma (OOP)",
            "goal": "Sinif və obyekt, konstruktor, inkapsulyasiya, irsiyyət, polimorfizm; istisnaların "
            "(exception) idarəsi.",
            "task": "«Kitabxana» modelləşdirin: Book, Member, Library sinifləri; kitab vermə/qaytarma və "
            "limit aşanda öz istisnanızı qaldırın.",
            "videos": [("Python ilə OOP — tam kurs", YT + "Ej_02ICOIgs", "freeCodeCamp · OOP prinsipləri.")],
            "links": [("Python: siniflər", "https://docs.python.org/3/tutorial/classes.html", "Rəsmi bölmə.")],
        },
        {
            "title": "3. Verilənlər bazası və SQL",
            "goal": "Cədvəl, birincili/xarici açar, normallaşdırma; SELECT, WHERE, JOIN, GROUP BY, indekslər; "
            "PostgreSQL ilə iş.",
            "task": "Tələbələr, fənlər və qiymətlər cədvəllərini qurun; hər fənn üzrə orta balı və ən yaxşı "
            "3 tələbəni qaytaran sorğular yazın.",
            "videos": [
                ("SQL — tam kurs", YT + "HXV3zeQKqGY", "freeCodeCamp · verilənlər bazası əsasları."),
                ("PostgreSQL — tam kurs", YT + "qw--VYLpxG4", "freeCodeCamp · PostgreSQL praktikası."),
            ],
            "links": [("PostgreSQL rəsmi dərsliyi", "https://www.postgresql.org/docs/current/tutorial.html", "")],
        },
        {
            "title": "4. Django ilə veb tətbiq",
            "goal": "Layihə və tətbiq strukturu, model–view–template, ORM, miqrasiyalar, admin paneli, formalar.",
            "task": "«Elanlar lövhəsi» tətbiqi qurun: elan modeli, siyahı və ətraflı səhifə, yeni elan forması, "
            "admin panelində idarə.",
            "videos": [("Django — tam kurs", YT + "F5mRW0jo-U4", "freeCodeCamp · Django ilə veb tətbiq.")],
            "links": [("Django rəsmi dərsliyi", "https://docs.djangoproject.com/en/stable/intro/tutorial01/", "")],
        },
        {
            "title": "5. REST API və autentifikasiya",
            "goal": "HTTP metodları və status kodları, JSON, REST prinsipləri, token/sessiya ilə giriş, " "icazələr.",
            "task": "Elanlar tətbiqinə JSON API əlavə edin: GET siyahı, POST yeni elan (yalnız daxil olmuş "
            "istifadəçi), düzgün status kodları.",
            "videos": [("REST API 100 saniyəyə", YT + "-MTSQjw5DrM", "Fireship · REST-in məğzi.")],
            "links": [
                ("MDN: HTTP status kodları", "https://developer.mozilla.org/en-US/docs/Web/HTTP/Status", ""),
                ("Django REST framework", "https://www.django-rest-framework.org/tutorial/quickstart/", ""),
            ],
        },
        {
            "title": "6. Git, Docker və yerləşdirmə",
            "goal": "Git axını, mühit dəyişənləri, Docker image və container, docker compose ilə tətbiq + "
            "PostgreSQL.",
            "task": "Django tətbiqiniz üçün Dockerfile və compose faylı yazın; «docker compose up» ilə "
            "tətbiq + baza işə düşsün.",
            "videos": [
                ("Git və GitHub — başlanğıc", YT + "RGOj5yH7evk", "freeCodeCamp."),
                ("Docker — DevOps kursu", YT + "fqMOX6JJhGo", "freeCodeCamp · konteynerlər."),
            ],
            "links": [("Docker: başlanğıc", "https://docs.docker.com/get-started/", "Rəsmi sənədləşmə.")],
        },
    ],
    "exam": {
        "title": "Backend Developer — sertifikat imtahanı",
        "questions": [
            ("Python-da dəyişdirilə bilməyən (immutable) tip hansıdır?", ["tuple", "list", "dict", "set"], 0),
            ("len([1, [2, 3], 4]) nəyə bərabərdir?", ["3", "4", "2", "5"], 0),
            ("Python-da funksiya hansı açar sözlə təyin olunur?", ["def", "function", "func", "lambda def"], 0),
            (
                "Siniflərdə obyektin özünə istinad edən ilk parametr adətən necə adlanır?",
                ["self", "this", "me", "cls"],
                0,
            ),
            (
                "Bir sinfin başqa sinfin xüsusiyyətlərini alması necə adlanır?",
                ["İrsiyyət", "İnkapsulyasiya", "Abstraksiya", "Rekursiya"],
                0,
            ),
            (
                "Xətanı tutmaq üçün Python-da hansı blok işlədilir?",
                ["try / except", "catch / throw", "if / error", "guard / else"],
                0,
            ),
            (
                "Cədvəldə hər sətri unikal tanıyan sütun necə adlanır?",
                ["Birincili açar (primary key)", "Xarici açar", "İndeks", "Görünüş (view)"],
                0,
            ),
            (
                "İki cədvəldən yalnız uyğun gələn sətirləri qaytaran JOIN hansıdır?",
                ["INNER JOIN", "LEFT JOIN", "FULL JOIN", "CROSS JOIN"],
                0,
            ),
            (
                "Qrup üzrə aqreqat nəticəni süzmək üçün hansı ifadə işlədilir?",
                ["HAVING", "WHERE", "ORDER BY", "LIMIT"],
                0,
            ),
            (
                "SQL injection-a qarşı ən doğru üsul hansıdır?",
                [
                    "Parametrləşdirilmiş sorğular",
                    "Sorğunu böyük hərflə yazmaq",
                    "Sorğunu şifrələmək",
                    "Sütun adlarını gizlətmək",
                ],
                0,
            ),
            (
                "Django-da verilənlər bazası sxemini modelə uyğunlaşdıran əmr hansıdır?",
                [
                    "python manage.py migrate",
                    "python manage.py runserver",
                    "python manage.py shell",
                    "python manage.py collectstatic",
                ],
                0,
            ),
            (
                "Django-da model sahəsində dəyişiklikdən sonra miqrasiya faylı hansı əmrlə yaradılır?",
                ["makemigrations", "migrate", "sqlmigrate", "flush"],
                0,
            ),
            (
                "Django ORM-də bütün obyektləri qaytaran sorğu hansıdır?",
                ["Model.objects.all()", "Model.get_all()", "Model.select(*)", "Model.objects.list()"],
                0,
            ),
            (
                "Django şablonlarında dəyişən necə çap edilir?",
                ["{{ dəyişən }}", "{% dəyişən %}", "<%= dəyişən %>", "${dəyişən}"],
                0,
            ),
            (
                "Yeni resurs yaratmaq üçün REST-də adətən hansı HTTP metodu işlədilir?",
                ["POST", "GET", "DELETE", "HEAD"],
                0,
            ),
            ("Uğurla yaradılmış resurs üçün standart status kodu hansıdır?", ["201", "200", "204", "302"], 0),
            (
                "Daxil olmamış istifadəçinin qorunan resursa sorğusuna adətən hansı kod qaytarılır?",
                ["401", "404", "500", "301"],
                0,
            ),
            (
                "Parolu bazada necə saxlamaq lazımdır?",
                ["Duzlu (salt) heş kimi", "Açıq mətn kimi", "Base64 ilə", "Ehtiyat faylında"],
                0,
            ),
            ("Docker image-dən işləyən nüsxə necə adlanır?", ["Container", "Volume", "Registry", "Layer"], 0),
            (
                "Gizli açarları (SECRET_KEY, parollar) harada saxlamaq düzgündür?",
                ["Mühit dəyişənlərində", "Kodun içində", "README faylında", "Git tarixçəsində"],
                0,
            ),
        ],
    },
}
