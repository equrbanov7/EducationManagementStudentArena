"""Data Analyst — Python, SQL, NumPy, Pandas, statistika, vizuallaşdırma."""

YT = "https://www.youtube.com/watch?v="

COURSE = {
    "key": "data",
    "title": "Data Analyst: Python, SQL, Pandas və vizuallaşdırma",
    "track": "data",
    "certificate_title": "Data Analyst",
    "pass_percent": 80,
    "description": (
        "Məlumatdan nəticə çıxarmağı öyrənin: SQL ilə sorğular, Python, NumPy və Pandas ilə məlumatın "
        "təmizlənməsi və təhlili, təsviri statistika, Matplotlib ilə qrafiklər və hesabat. Sertifikat "
        "imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi «Data Analyst» sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Analitik üçün Python",
            "goal": "Python sintaksisi, siyahı və lüğətlər, funksiyalar, Jupyter Notebook ilə iş.",
            "task": "Jupyter-də CSV faylını oxuyub sətir sayını, sütun adlarını və boş xanaların sayını çap edin.",
            "videos": [("Python — tam kurs", YT + "rfscVS0vtbw", "freeCodeCamp.")],
            "links": [("Python rəsmi dərsliyi", "https://docs.python.org/3/tutorial/", "")],
        },
        {
            "title": "2. SQL ilə məlumat sorğuları",
            "goal": "SELECT, WHERE, ORDER BY, GROUP BY, aqreqat funksiyalar, JOIN və alt sorğular.",
            "task": "Satış bazasında: ən çox gəlir gətirən 5 məhsul, aylar üzrə satış və orta çek məbləği.",
            "videos": [("SQL — tam kurs", YT + "HXV3zeQKqGY", "freeCodeCamp.")],
            "links": [("PostgreSQL dərsliyi", "https://www.postgresql.org/docs/current/tutorial.html", "")],
        },
        {
            "title": "3. NumPy ilə massivlər",
            "goal": "ndarray, vektorlaşdırılmış əməliyyatlar, indeksləmə, broadcasting, təsadüfi ədədlər.",
            "task": "1000 tələbənin təsadüfi ballarını yaradın; orta, median, standart sapma və 90-cı faizi hesablayın.",
            "videos": [("NumPy — başlanğıc", YT + "QUT1VHiLmmI", "freeCodeCamp.")],
            "links": [("NumPy: başlanğıc", "https://numpy.org/doc/stable/user/absolute_beginners.html", "")],
        },
        {
            "title": "4. Pandas ilə məlumatın təmizlənməsi və təhlili",
            "goal": "DataFrame, oxuma/yazma, süzgəc, groupby, merge, boş dəyərlər və təkrarların təmizlənməsi.",
            "task": "Açıq məlumat dəstini təmizləyin (boşluqlar, təkrarlar, tiplər) və qruplar üzrə xülasə cədvəli qurun.",
            "videos": [("Pandas — tam dərslik", YT + "vmEHCJofslg", "Keith Galli.")],
            "links": [("Pandas: 10 dəqiqəyə", "https://pandas.pydata.org/docs/user_guide/10min.html", "")],
        },
        {
            "title": "5. Statistikanın əsasları",
            "goal": "Orta, median, moda, dispersiya, paylanmalar, korrelyasiya, seçmə və etibar intervalı.",
            "task": "İki dəyişən arasında korrelyasiyanı hesablayın və nəticənin nə demək olduğunu 5 cümlə ilə yazın.",
            "videos": [("Statistika — universitet kursu", YT + "xxpc-HPKN28", "freeCodeCamp.")],
            "links": [],
        },
        {
            "title": "6. Vizuallaşdırma və hesabat",
            "goal": "Matplotlib ilə xətt, sütun, histoqram, səpələnmə qrafikləri; düzgün qrafik növünü seçmək.",
            "task": "Təhlilinizdən 4 qrafikli qısa hesabat hazırlayın: hər qrafikə başlıq, oxlar və bir nəticə cümləsi.",
            "videos": [
                ("Matplotlib — qısa kurs", YT + "3Xc3CA655Y4", "freeCodeCamp."),
                ("Pandas və Matplotlib ilə təhlil", YT + "a9UrKTVEeZA", "CS Dojo."),
            ],
            "links": [("Matplotlib dərslikləri", "https://matplotlib.org/stable/tutorials/index.html", "")],
        },
    ],
    "exam": {
        "title": "Data Analyst — sertifikat imtahanı",
        "questions": [
            ("Ədədlər çoxluğunun ortadakı dəyəri necə adlanır?", ["Median", "Orta", "Moda", "Dispersiya"], 0),
            ("Ən çox təkrarlanan dəyər necə adlanır?", ["Moda", "Median", "Kvartil", "Diapazon"], 0),
            (
                "Ekstremal dəyərlərə ən az həssas olan mərkəzi göstərici hansıdır?",
                ["Median", "Ədədi orta", "Cəm", "Maksimum"],
                0,
            ),
            ("Korrelyasiya əmsalı hansı aralıqda olur?", ["-1 ilə 1", "0 ilə 1", "0 ilə 100", "-∞ ilə +∞"], 0),
            (
                "Korrelyasiyanın yüksək olması nəyi sübut ETMİR?",
                ["Səbəb-nəticə əlaqəsini", "Xətti əlaqəni", "Birgə dəyişməni", "Əlaqənin istiqamətini"],
                0,
            ),
            (
                "SQL-də satırları qruplaşdırmaq üçün hansı ifadə işlədilir?",
                ["GROUP BY", "ORDER BY", "PARTITION", "SPLIT BY"],
                0,
            ),
            ("SQL-də sətirlərin sayını qaytaran funksiya hansıdır?", ["COUNT()", "SUM()", "LEN()", "SIZE()"], 0),
            (
                "Sol cədvəlin bütün sətirlərini saxlayan JOIN hansıdır?",
                ["LEFT JOIN", "INNER JOIN", "RIGHT JOIN", "SELF JOIN"],
                0,
            ),
            (
                "NumPy-da massivin formasını (ölçülərini) qaytaran atribut hansıdır?",
                [".shape", ".size()", ".dims", ".length"],
                0,
            ),
            (
                "NumPy-da iki massivin elementbəelement cəmi necə yazılır?",
                ["a + b", "np.concat(a, b)", "a.append(b)", "sum(a, b)"],
                0,
            ),
            (
                "Pandas-da CSV faylını oxuyan funksiya hansıdır?",
                ["pd.read_csv()", "pd.open_csv()", "pd.load()", "pd.csv()"],
                0,
            ),
            (
                "DataFrame-in ilk 5 sətrini göstərən metod hansıdır?",
                ["df.head()", "df.top()", "df.first()", "df.show()"],
                0,
            ),
            (
                "Pandas-da boş (NaN) dəyərləri olan sətirləri silən metod hansıdır?",
                ["df.dropna()", "df.fillna()", "df.isna()", "df.clean()"],
                0,
            ),
            (
                "Kateqoriya üzrə orta dəyər üçün hansı ifadə işlədilir?",
                ['df.groupby("kat")["x"].mean()', 'df.mean("kat")', 'df.pivot("x")', 'df.sort_values("kat")'],
                0,
            ),
            (
                "İki DataFrame-i ümumi sütun üzrə birləşdirən metod hansıdır?",
                ["pd.merge()", "pd.split()", "pd.melt()", "pd.cut()"],
                0,
            ),
            (
                "Təkrarlanan sətirləri silən Pandas metodu hansıdır?",
                ["drop_duplicates()", "unique()", "dropna()", "distinct()"],
                0,
            ),
            (
                "Davamlı dəyişənin paylanmasını göstərmək üçün ən uyğun qrafik hansıdır?",
                ["Histoqram", "Dairəvi qrafik", "Xəritə", "Cədvəl"],
                0,
            ),
            (
                "İki ədədi dəyişən arasındakı əlaqəni göstərmək üçün hansı qrafik uyğundur?",
                ["Səpələnmə (scatter)", "Dairəvi (pie)", "Sütun (bar)", "Histoqram"],
                0,
            ),
            (
                "Zamanla dəyişən göstərici üçün ən uyğun qrafik hansıdır?",
                ["Xətt qrafiki", "Dairəvi qrafik", "Qutu qrafiki", "İstilik xəritəsi"],
                0,
            ),
            (
                "Standart sapma nəyi ölçür?",
                ["Dəyərlərin ortadan səpələnməsini", "Ən böyük dəyəri", "Dəyərlərin sayını", "Medianı"],
                0,
            ),
        ],
    },
}
