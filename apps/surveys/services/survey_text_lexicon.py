"""Açıq cavab təhlilinin lüğəti (sahib 2026-12-05) — ASCII-qatlanmış formada.

Tələbələr həm «yeməkxana», həm «yemekxana» yazır; ona görə bütün açarlar :func:`fold` ilə
(ə→e, ı→i, ö→o, ü→u, ş→s, ç→c, ğ→g) müqayisə olunur. Bu fayl yalnız VERİLƏNDİR — alqoritm
``survey_text_insights.py``-dadır. Lüğət universitet məmnuniyyət sorğularının tipik mövzularına
yönəlib; lüğətdə olmayan sözlər də klasterə düşür (öz kökü ilə), lüğət yalnız sinonimləri birləşdirir
və mövzuya oxunaqlı ad verir.
"""

from __future__ import annotations

_FOLD = str.maketrans({"ə": "e", "ı": "i", "ö": "o", "ü": "u", "ş": "s", "ç": "c", "ğ": "g", "̇": None})


def fold(text) -> str:
    """Azərbaycan registri (``İ``→i, ``I``→ı) + ASCII qatlanması + kiçik hərf."""
    return str(text or "").replace("İ", "i").replace("I", "ı").lower().translate(_FOLD)


#: Mövzu lüğəti: (açar, ad, qatlanmış söz başlanğıcları). Söz başlanğıcla uyğunlaşır
#: («yemekxana», «yemekxanada» → ``food``); ≤ 3 hərfli və «=» ilə başlayan açarlar yalnız TAM sözlə
#: («=exam» — «example» imtahan deyil).
CONCEPTS = (
    ("internet", "İnternet / Wi-Fi", ("internet", "wifi", "wi-fi", "vayfay", "sebeke", "интернет", "вайфай")),
    (
        "food",
        "Yeməkxana / bufet",
        ("yemek", "bufet", "kafe", "kafeter", "qida", "menyu", "yemekxan", "столов", "еда", "буфет"),
    ),
    ("smoking", "Siqaret çəkilməsi", ("siqaret", "papiros", "tustu", "сигарет", "курен", "курят")),
    ("library", "Kitabxana", ("kitabxan", "library", "библиот")),
    (
        "teachers",
        "Müəllimlər",
        ("muellim", "mellim", "muallim", "malim", "pedaqoq", "professor", "dosent", "teacher", "преподав", "учител"),
    ),
    ("lessons", "Mühazirə / seminar", ("muhazir", "seminar", "tedris", "lesson", "лекци", "занят")),
    ("practical", "Praktiki dərs / təcrübə", ("praktik", "tecrube", "internship", "karyera", "практик")),
    ("subjects", "Fənlər / ixtisas proqramı", ("fenn", "kurikulum", "ixtisas", "subject", "предмет")),
    ("schedule", "Dərs cədvəli / saatlar", ("cedvel", "qrafik", "saat", "расписан")),
    ("breaks", "Fasilə / nahar vaxtı", ("fasile", "tenef", "nahar", "gunorta", "перерыв")),
    ("holidays", "Bayram / tətil günləri", ("bayram", "tetil", "каникул", "праздн")),
    ("attendance", "Davamiyyət / qayıb", ("qayib", "davamiyy", "istirak", "пропуск")),
    (
        "exams",
        "İmtahan / midterm",
        ("imtahan", "midterm", "=exam", "=exams", "examin", "sessiya", "kollokv", "экзамен"),
    ),
    ("grades", "Qiymət / bal", ("qiymet", "=bal", "ballar", "bali", "ballari", "оценк")),
    ("cleanliness", "Təmizlik / sanitariya", ("temiz", "tualet", "sanitar", "gigiyen", "cirkli", "murdar", "туалет")),
    ("climate", "İstilik / havalandırma", ("isitm", "istilik", "kondisioner", "kondisaner", "havalandir", "soyuq")),
    ("fees", "Ödəniş / təhsil haqqı", ("odenis", "haqq", "endirim", "оплат")),
    ("scholarship", "Təqaüd", ("teqaud", "stipend", "стипенд")),
    (
        "rooms",
        "Auditoriya / bina",
        ("auditor", "sinif", "otaq", "bina", "korpus", "lift", "pilleken", "parta", "skamya", "stul", "ayna", "kreslo"),
    ),
    (
        "equipment",
        "Kompüter / laboratoriya",
        ("komputer", "kompyuter", "proyektor", "texnik", "avadanliq", "laborator", "lovhe", "компьютер"),
    ),
    (
        "portal",
        "Elektron sistem / portal",
        ("sistem", "portal", "sayt", "platform", "elektron", "e-universitet", "lms"),
    ),
    ("transport", "Nəqliyyat / parkovka", ("neqliyyat", "avtobus", "parkovka", "dayanacaq", "metro", "probka")),
    ("activities", "Tədbirlər / klublar", ("tedbir", "klub", "idman", "ekskursiya", "konfrans", "festival")),
    ("admin", "Dekanlıq / inzibati işlər", ("dekan", "inzibati", "rehberlik", "administras", "arayis", "kadr")),
    ("staff", "Personal / xidmət", ("personal", "xadime", "muhafiz", "isciler", "охран")),
    ("language", "Xarici dil / tədris dili", ("ingilis", "english", "=rus", "rusca", "англ", "русск")),
)

#: Hər cavabda keçən, mövzu deyə bilməyən söz BAŞLANĞICLARI (qatlanmış): «dərs», «dərslər», «dərsdə»…
#: Sahib 2026-12-05: «Dərslər / tədris» 70 % alıb hər şeyi udurdu — konkret mövzular itirdi.
GENERIC_PREFIXES = ("ders", "univer", "telebe", "tehsil")

#: Mövzu ola bilməyən (çox ümumi) sözlər — qatlanmış kök başlanğıcı.
GENERIC = frozenset("""
    universitet universitetimiz univer telebe telebeler fakulte wcu tehsil oxumaq oxuyuram
    sey seyler hamisi her hec biraz bir cox daha cun cunki amma lakin ancaq olar olmaz bele
    ele istifade etmek edilmesi olunmasi olmasi zaman vaxt gun gunler semester il ders-de
    sorgu anket sual cavab fikir fikrim teklif teklifim teklifler gore ucun ile
    tez tez-tez yeni kohne daim hemise bezen artiq hele lap en cox coxlu az
    elaqe menimle bizimle sizinle onunla gelen gelir edirem edirik
    """.split())

#: «Fikir bildirməyib» — cavab bütünlüklə bunlardan ibarətdirsə, mövzu/ton təhlilinə düşmür.
SILENT = frozenset("""
    yox yoxdur yoxdu yoxdurr hec hecne hecbiri hecbir ne nedi bilmirem bilmirik
    teklif teklifim teklifimiz no none nothing nope - ok okay нет ничего
    sey her hamisi normal normaldir
    """.split())

#: Ton işarələri (qatlanmış, tam söz).
COMPLAINT_WORDS = frozenset("""
    pis pisdir pisdi zeif zeifdir berbad berbaddir problem problemdir problemler problemi narazi naraziyam
    cetin cetindir cetinlik catismir catmir catismazliq xarab xarabdir gecikir gecikme kesilir cirkli
    soyuq soyuqdur bahali bahadir darixdirici yorucu yetersiz kifayetsiz sikayet teessuf eziyyet
    deyil deyildir deyiller yox yoxdur yoxdu yavas yavasdir qarisiq ednaqolay narahat narahatliq
    edaletsiz edaletsizdir edaletsizlik absurd absurddur biabir hormetsiz hormetsizlik veclemirler
    bad poor slow worst problem problems terrible плохо плохой нет проблема проблемы ужасно медленно
    """.split())
SUGGESTION_WORDS = frozenset("""
    olardi olsa olsaydi edilse isterdim isterdik isteyirem isteyirik teklif teklifim teklifimiz teklifler
    lazim lazimdir gerek gerekdir kas xahis xahisim zehmet elave artirilmasi artirmaq yaxsilasdirmaq
    should please need would suggest suggestion надо нужно хотелось предлагаю предложение желательно
    """.split())
PRAISE_WORDS = frozenset("""
    ela eladir yaxsi yaxsidir yaxsiydi mukemmel mukemmeldir gozel gozeldir super razi raziyam razidir
    memnun memnunam memnunuq tesekkur tesekkurler tesekkurlerimi sagolun sagol beyenirem beyendim
    mohtesem qeseng xos xosdur maraqli maraqlidir faydali faydalidir
    good great excellent thanks thank perfect nice хорошо отлично спасибо нравится супер
    """.split())
#: Tərifi ləğv edən növbəti söz («yaxşı deyil», «razı qalmadım»).
NEGATORS = frozenset("deyil deyildir deyiller deyilem olmur olmadi qalmadim qalmadiq yox yoxdur not".split())
#: Təklif feili şəkilçiləri (qatlanmış): «-sın/-sin/-sun/-sün» (əmr), «-malı/-məli».
SUGGESTION_SUFFIXES = ("sin", "sun", "malidir", "melidir", "mali", "meli", "malidi", "melidi")
#: Şikayət feili şəkilçiləri: inkar indiki / keçmiş zaman («işləmir», «olmur», «gəlmədi»).
COMPLAINT_SUFFIXES = ("mir", "mur", "madi", "medi", "mayib", "meyib", "mirlar", "mirler")
#: Şəkilçisi uyğun gəlsə də ton daşımayan sözlər.
SUFFIX_EXCEPTIONS = frozenset("temir emir kemir zamir insin hissin dersin sessin usun bosun".split())
