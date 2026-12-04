"""«Məmnuniyyət sorğusu anketi» (sahib 2026-12-03, Word faylından) — sorğu qurucusu üçün məzmun.

Quruluş Word anketi ilə eynidir: bölmələr (I–IV), hər nömrəli sual BİR «cədvəl sualı»dır
(``QuestionKind.MATRIX``: meyarlar × 1–5 + «İstifadə etmirəm»). 1-ci sual (fakültə, ixtisas, kurs,
qrup) SORUŞULMUR — tələbənin profilindən avtomatik götürülür (cavab snapshot-u). Əkən əmr:
``surveys_seed_satisfaction``.
"""

from __future__ import annotations

TITLE = "Tələbə məmnuniyyəti sorğusu"
DESCRIPTION = (
    "Universitetdə təhsil təcrübənizi qiymətləndirin. Meyarları 1–5 bal arası qiymətləndirin "
    "(1 — ən aşağı, 5 — ən yüksək); xidmətdən istifadə etmirsinizsə «İstifadə etmirəm» seçin. "
    "Fakültə, ixtisas, kurs və qrup məlumatınız profilinizdən avtomatik götürülür — ad, soyad və tələbə "
    "nömrəsi soruşulmur."
)
MATRIX_HELP = "Aşağıdakı meyarları 1–5 bal arası qiymətləndirin."

#: ``(bölmə başlığı, [sual, …])``; sual: ``("matrix", mətn, [meyarlar])`` | ``(növ, mətn, izah, məcburi)``.
PAGES = [
    (
        "II. Təhsil proqramı və tədris prosesi",
        [
            (
                "matrix",
                "Təhsil proqramının məqsədləri və məzmunu barədə məlumatlılığınızı və uyğunluğu qiymətləndirin.",
                [
                    "İxtisasın məqsədləri və gözlənilən təlim nəticələri mənə aydındır.",
                    "Tədris planındakı fənlər ixtisasım üzrə zəruri bilik və bacarıqları formalaşdırır.",
                    "Fənlərin ardıcıllığı və semestrlər üzrə bölgüsü məntiqlidir.",
                    "Ümumi və ixtisas fənləri arasında balans qorunur.",
                    "Fənlərin məzmunu müasir elmi, texnoloji və peşə tələblərinə uyğundur.",
                    "Seçmə fənlər akademik maraqlarıma və seçim ehtiyaclarıma uyğundur.",
                    "Proqram nəzəri biliklərlə praktiki bacarıqları əlaqələndirir.",
                ],
            ),
            (
                "matrix",
                "Fənlərin sillabusu, məzmunu və təlim nəticələrini qiymətləndirin.",
                [
                    "Sillabus və fənnin qiymətləndirmə tələbləri semestrin əvvəlində təqdim olunur.",
                    "Fənnin məqsədi, mövzuları və təlim nəticələri aydın göstərilir.",
                    "Dərslərdə sillabusda nəzərdə tutulan mövzular əhatə olunur.",
                    "Tədris materialları kifayət qədər dolğun, anlaşıqlı və aktualdır.",
                    "Tapşırıqlar nəzəri bilikləri tətbiq etməyə imkan verir.",
                    "Fənnin sonunda nəzərdə tutulan bilik və bacarıqları əldə etdiyimi düşünürəm.",
                ],
            ),
            (
                "matrix",
                "Tədris metodlarını və müəllimlərin tədris fəaliyyətini qiymətləndirin.",
                [
                    "Mövzular aydın, ardıcıl və anlaşıqlı izah olunur.",
                    "Müəllimlər dərslərə hazırlıqlı gəlir və dərs vaxtından səmərəli istifadə edirlər.",
                    "Müxtəlif tədris metodları, rəqəmsal vasitələr və praktiki nümunələrdən istifadə olunur.",
                    "Tələbələrin sual verməsi, müzakirəsi və dərsdə fəal iştirakı təşviq edilir.",
                    "Müəllimlər sualları cavablandırır və zəruri akademik dəstək göstərirlər.",
                    "Tələbələrlə ünsiyyətdə etik, obyektiv və hörmətli münasibət qorunur.",
                ],
            ),
            (
                "matrix",
                "Praktiki təlim, laboratoriya və peşə təcrübəsi imkanlarını qiymətləndirin.",
                [
                    "Praktiki məşğələlərin sayı və müddəti kifayətdir.",
                    "Laboratoriya və praktiki dərslər nəzəri bilikləri möhkəmləndirir.",
                    "Avadanlıq, proqram təminatı və digər tədris resursları kifayətdir.",
                    "Təcrübə, layihə və real iş mühiti ilə əlaqəli fəaliyyət imkanları mövcuddur.",
                ],
            ),
            (
                "matrix",
                "İmtahan və qiymətləndirmə sisteminin şəffaflığını və obyektivliyini qiymətləndirin.",
                [
                    "Qiymətləndirmə meyarları və bal bölgüsü əvvəlcədən aydın elan olunur.",
                    "İmtahan və tapşırıqlar tədris olunmuş mövzulara və təlim nəticələrinə uyğundur.",
                    "Qiymətləndirmə bilik və bacarıqlarımı obyektiv əks etdirir.",
                    "Nəticələr və səhvlərim barədə izahat / geribildirim almaq mümkündür.",
                    "İmtahan cədvəli və akademik prosedurlar vaxtında elan olunur.",
                ],
            ),
            (
                "matrix",
                "Tədris yükünün və ECTS kreditlərinin uyğunluğunu qiymətləndirin.",
                [
                    "Fənlər üzrə tapşırıq və müstəqil iş həcmi realdır.",
                    "Fənlər üzrə tələb olunan ümumi vaxt nəzərdə tutulan kredit yükünə uyğundur.",
                    "Semestr ərzində fənlər arasında iş yükü balanslı bölüşdürülür.",
                    "Tapşırıq və imtahanların eyni dövrə həddindən artıq toplanması baş vermir.",
                ],
            ),
            (
                "matrix",
                "Təhsil proqramının əmək bazarına və gələcək peşə fəaliyyətinə hazırlığını qiymətləndirin.",
                [
                    "Proqram ixtisasım üzrə müasir peşə bilikləri formalaşdırır.",
                    "Proqram problem həlli, analitik düşünmə və müstəqil qərarvermə bacarıqlarını inkişaf etdirir.",
                    "Proqram kommunikasiya, komanda işi və rəqəmsal bacarıqları inkişaf etdirir.",
                    "Universitet təcrübə, işəgötürənlərlə əlaqə və karyera imkanları barədə məlumat verir.",
                ],
            ),
        ],
    ),
    (
        "III. Akademik dəstək, xidmətlər və universitet mühiti",
        [
            (
                "matrix",
                "Akademik və inzibati dəstək xidmətlərinin əlçatanlığını qiymətləndirin.",
                [
                    "Dekanlıq və müvafiq şöbələrə müraciət etmək asandır.",
                    "Akademik və inzibati müraciətlərə vaxtında cavab verilir.",
                    "Akademik məsləhət və istiqamətləndirmə imkanları mövcuddur.",
                    "Elektron tədris və informasiya sistemlərindən istifadə rahatdır.",
                    "Tələbə Dəstək Mərkəzinin fəaliyyəti və müraciət imkanları barədə məlumatlıyam.",
                    "Tələbə dəstəyi və müraciət mexanizmləri ehtiyaclarıma cavab verir.",
                ],
            ),
            (
                "matrix",
                "Kitabxana, informasiya və tədris resurslarını qiymətləndirin.",
                [
                    "Kitabxana fondunun və elektron resursların həcmi kifayətdir.",
                    "Kitabxanada fərdi və qrup şəklində çalışma şəraiti uyğundur.",
                    "İnternet, Wi-Fi və kompüter resursları tədris ehtiyaclarını qarşılayır.",
                    "Auditoriya və laboratoriyaların texniki təchizatı qənaətbəxşdir.",
                ],
            ),
            (
                "matrix",
                "Universitetin fiziki mühitini, təmizliyini və təhlükəsizliyini qiymətləndirin.",
                [
                    "Auditoriyalarda işıqlandırma, havalandırma və temperatur şəraiti uyğundur.",
                    "Sanitar qovşaqlarda təmizlik və gigiyena təmin olunur.",
                    "Universitet ərazisində təhlükəsizlik və nizam-intizam qənaətbəxşdir.",
                    "İstirahət, müstəqil çalışma və tələbə ünsiyyəti üçün məkanlar kifayətdir.",
                    "Universitetin idman və sosial fəaliyyət imkanları qənaətbəxşdir.",
                ],
            ),
            (
                "matrix",
                "Yeməkxana və digər gündəlik tələbə xidmətlərini qiymətləndirin.",
                [
                    "Yeməkxanada təqdim olunan məhsulların keyfiyyəti qənaətbəxşdir.",
                    "Məhsulların qiymətləri tələbə büdcəsinə uyğundur.",
                    "Məhsul çeşidi və xidmət səviyyəsi qənaətbəxşdir.",
                ],
            ),
            (
                "matrix",
                "Universitetdə tələbə iştirakçılığı və tələbə səsinin nəzərə alınmasını qiymətləndirin.",
                [
                    "Tələbələr universitetin inkişafı ilə bağlı fikir və təkliflərini təqdim edə bilirlər.",
                    "Tələbələrin müraciət və şikayətlərinə diqqətlə yanaşılır.",
                    "Tələbə klubları, tədbirlər və sosial fəaliyyətlərdə iştirak imkanları mövcuddur.",
                    "Sorğu və müraciətlərdən sonra görülən tədbirlər barədə tələbələrə məlumat verilir.",
                ],
            ),
        ],
    ),
    (
        "IV. Ümumi məmnuniyyət və təkmilləşdirmə təklifləri",
        [
            ("likert5", "A) Universitetdən ümumi məmnunluq", "1 — heç məmnun deyiləm, 5 — tam məmnunam.", True),
            ("likert5", "B) Seçdiyim ixtisasdan məmnunluq", "1 — heç məmnun deyiləm, 5 — tam məmnunam.", True),
            ("nps", "C) Universiteti digər abituriyentlərə tövsiyə etmə ehtimalım", "0 — heç, 10 — mütləq.", True),
            (
                "text",
                "Universitetdə ilk növbədə hansı sahənin təkmilləşdirilməsini istəyirsiniz və konkret təklifiniz nədir?",
                "Ən vacib hesab etdiyiniz bir və ya iki məsələni qeyd edin. İstəsəniz, universitetin müsbət hesab "
                "etdiyiniz tərəfini də yaza bilərsiniz.",
                False,
            ),
        ],
    ),
]
