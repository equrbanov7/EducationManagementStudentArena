"""AI / Machine Learning — ML əsasları, scikit-learn, neyron şəbəkələr, PyTorch, prompt engineering."""

YT = "https://www.youtube.com/watch?v="

COURSE = {
    "key": "ai",
    "title": "Süni intellekt və maşın öyrənməsi (AI / ML)",
    "track": "ai",
    "certificate_title": "AI / Machine Learning Specialist",
    "pass_percent": 80,
    "description": (
        "Süni intellektin əsasları: nəzarətli və nəzarətsiz öyrənmə, model qurma və qiymətləndirmə "
        "(scikit-learn), neyron şəbəkələr və dərin öyrənmə (PyTorch), böyük dil modelləri ilə məsuliyyətli iş "
        "və prompt mühəndisliyi. Sertifikat imtahanından ən azı 80% toplayan tələbə QR kodlu rəsmi "
        "«AI / Machine Learning» sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. Süni intellekt nədir?",
            "goal": "AI, ML və dərin öyrənmə arasındakı fərq; tətbiq sahələri; məlumat, model və öyrənmə anlayışı.",
            "task": "Universitet həyatında AI ilə həll oluna biləcək 3 problemi təsvir edin: giriş məlumatı, "
            "çıxış və uğurun ölçüsü.",
            "videos": [("Süni intellekt nədir? (5 dəqiqə)", YT + "2ePf9rue1Ao", "Dr. Raj Ramesh.")],
            "links": [],
        },
        {
            "title": "2. Maşın öyrənməsinin əsasları",
            "goal": "Reqressiya və klassifikasiya, təlim/test bölgüsü, overfitting, xüsusiyyətlər (features).",
            "task": "Sadə məlumat dəstində xətti reqressiya qurun və test dəstində xətanı hesablayın.",
            "videos": [("Hamı üçün maşın öyrənməsi", YT + "i_LwzRVP7bg", "freeCodeCamp · tam kurs.")],
            "links": [("Google ML Crash Course", "https://developers.google.com/machine-learning/crash-course", "")],
        },
        {
            "title": "3. scikit-learn ilə modellər",
            "goal": "Pipeline, ön emal, qərar ağacları, k-ən yaxın qonşu, çarpaz yoxlama və metriklər.",
            "task": "Iris məlumat dəstində iki model müqayisə edin; dəqiqlik, precision və recall-u cədvəldə verin.",
            "videos": [("scikit-learn — qısa kurs", YT + "0B5eIE_1vpU", "freeCodeCamp.")],
            "links": [("scikit-learn: başlanğıc", "https://scikit-learn.org/stable/getting_started.html", "")],
        },
        {
            "title": "4. Neyron şəbəkələr",
            "goal": "Neyron, qatlar, aktivasiya funksiyaları, itki funksiyası, qradiyent enmə, geri yayılma.",
            "task": "Bir gizli qatlı şəbəkənin işini öz sözlərinizlə sxem üzərində izah edin (1 səhifə).",
            "videos": [("Neyron şəbəkə nədir?", YT + "aircAruvnKk", "3Blue1Brown · vizual izah.")],
            "links": [],
        },
        {
            "title": "5. PyTorch ilə dərin öyrənmə",
            "goal": "Tensorlar, avtomatik diferensiallama, model sinfi, təlim dövrü, GPU anlayışı.",
            "task": "PyTorch ilə əlyazma rəqəmləri (MNIST) tanıyan sadə şəbəkə qurun, dəqiqliyi qeyd edin.",
            "videos": [("PyTorch ilə dərin öyrənmə", YT + "V_xro1bcAuA", "freeCodeCamp · tam kurs.")],
            "links": [("PyTorch dərslikləri", "https://pytorch.org/tutorials/beginner/basics/intro.html", "")],
        },
        {
            "title": "6. Böyük dil modelləri və prompt mühəndisliyi",
            "goal": "LLM-lərin işləmə prinsipi, aydın prompt yazmaq, nümunələrlə yönləndirmə, halüsinasiya "
            "riski, akademik dürüstlük və məlumat məxfiliyi.",
            "task": "Eyni tapşırıq üçün 3 fərqli prompt yazın, nəticələri müqayisə edin və ən yaxşısının "
            "niyə daha yaxşı olduğunu izah edin.",
            "videos": [("Prompt mühəndisliyi", YT + "_ZvnD73m40o", "freeCodeCamp.")],
            "links": [],
        },
    ],
    "exam": {
        "title": "AI / Machine Learning — sertifikat imtahanı",
        "questions": [
            (
                "Etiketlənmiş məlumatla öyrənmə necə adlanır?",
                ["Nəzarətli öyrənmə", "Nəzarətsiz öyrənmə", "Gücləndirici öyrənmə", "Ötürmə öyrənməsi"],
                0,
            ),
            (
                "Ev qiymətinin proqnozu hansı növ məsələdir?",
                ["Reqressiya", "Klassifikasiya", "Klasterləşdirmə", "Ölçü azaltma"],
                0,
            ),
            (
                "E-poçtun «spam/spam deyil» ayrılması hansı növ məsələdir?",
                ["Klassifikasiya", "Reqressiya", "Klasterləşdirmə", "Assosiasiya"],
                0,
            ),
            (
                "Model təlim məlumatında yaxşı, yeni məlumatda pis işləyirsə bu necə adlanır?",
                ["Overfitting", "Underfitting", "Normallaşma", "Regularizasiya"],
                0,
            ),
            (
                "Modelin keyfiyyətini ədalətli ölçmək üçün nə edilir?",
                [
                    "Ayrıca test dəstində yoxlanılır",
                    "Təlim dəstində yoxlanılır",
                    "Parametrlər artırılır",
                    "Məlumat azaldılır",
                ],
                0,
            ),
            (
                "Etiketsiz məlumatı oxşarlığa görə qruplaşdıran alqoritm hansıdır?",
                ["K-means", "Xətti reqressiya", "Logistik reqressiya", "Naive Bayes"],
                0,
            ),
            ("scikit-learn-də modeli öyrədən metod hansıdır?", ["fit()", "train()", "learn()", "run()"], 0),
            ("scikit-learn-də proqnoz verən metod hansıdır?", ["predict()", "forecast()", "guess()", "output()"], 0),
            (
                "Balanssız siniflərdə yalnız «accuracy»yə baxmaq niyə yanıltıcıdır?",
                [
                    "Çox sinfi təxmin edən model də yüksək dəqiqlik göstərə bilər",
                    "Accuracy həmişə 100% olur",
                    "Accuracy hesablanmır",
                    "Recall ilə eynidir",
                ],
                0,
            ),
            (
                "Çarpaz yoxlama (cross-validation) nə üçündür?",
                [
                    "Modelin sabitliyini bir neçə bölgüdə yoxlamaq üçün",
                    "Məlumatı şifrələmək üçün",
                    "Modeli sürətləndirmək üçün",
                    "Etiketləri yaratmaq üçün",
                ],
                0,
            ),
            (
                "Neyron şəbəkədə qeyri-xəttiliyi verən komponent hansıdır?",
                ["Aktivasiya funksiyası", "Çəki matrisi", "Giriş qatı", "Öyrənmə sürəti"],
                0,
            ),
            ("ReLU funksiyası mənfi girişə nə qaytarır?", ["0", "1", "-1", "Girişin özünü"], 0),
            (
                "Qradiyent enmədə «öyrənmə sürəti» nəyi təyin edir?",
                ["Addımın ölçüsünü", "Qatların sayını", "Məlumatın həcmini", "Siniflərin sayını"],
                0,
            ),
            (
                "Geri yayılma (backpropagation) nə hesablayır?",
                ["İtkinin çəkilərə görə qradiyentlərini", "Proqnozun özünü", "Məlumatın ortasını", "Model ölçüsünü"],
                0,
            ),
            ("PyTorch-da çoxölçülü massiv necə adlanır?", ["Tensor", "Frame", "Matrix list", "Vector set"], 0),
            (
                "Bir dövrdə bütün təlim məlumatının modeldən keçməsi necə adlanır?",
                ["Epoch", "Batch", "Step", "Layer"],
                0,
            ),
            (
                "Böyük dil modelinin uydurma, amma inandırıcı cavab verməsi necə adlanır?",
                ["Halüsinasiya", "Overfitting", "Tokenləşmə", "Kəşləmə"],
                0,
            ),
            (
                "Daha keyfiyyətli cavab üçün promptda nə etmək faydalıdır?",
                [
                    "Kontekst, format və nümunə vermək",
                    "Mümkün qədər qısa yazmaq",
                    "Sualı gizlətmək",
                    "Yalnız açar sözlər yazmaq",
                ],
                0,
            ),
            (
                "AI alətinə hansı məlumatı daxil etmək OLMAZ?",
                ["Şəxsi və məxfi məlumatları", "Ümumi elmi sualları", "Açıq mənbə kodunu", "Öz qaralamanızı"],
                0,
            ),
            (
                "Akademik işdə AI-dan istifadə edərkən düzgün yanaşma hansıdır?",
                [
                    "Qaydalara uyğun istifadə edib mənbəni göstərmək və yoxlamaq",
                    "Cavabı yoxlamadan təhvil vermək",
                    "İstifadəni gizlətmək",
                    "Başqasının adı ilə təqdim etmək",
                ],
                0,
            ),
        ],
    },
}
