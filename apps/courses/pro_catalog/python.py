"""Python ilə proqramlaşdırma: sıfırdan avtomatlaşdırmaya — başlanğıc səviyyədən gündəlik işlərin avtomatlaşdırılmasına.

8 mövzu: mühit və ilk proqramlar, tiplər və operatorlar, idarəetmə axını, funksiyalar və modullar, verilənlər
strukturları, fayllar və istisnalar, OOP əsasları, avtomatlaşdırma (CSV/Excel, pathlib, API, regex) + yekun layihə.
``it_catalog.backend`` (Django/REST) və ``it_catalog.data`` (Pandas/SQL) kurslarını təkrarlamır — bu, onlardan
ƏVVƏL gələn fundamental trekdir. Hər mövzuda ``deliverable`` və ``rubric`` (cəmi 10 bal) — qiymətləndirilən tapşırıq.

Video ID-ləri 2026-12-08-də YouTube oEmbed (HTTP 200 + başlıq), sənəd keçidləri HTTP 200 ilə yoxlanılıb.
Sual bankı ``python_questions.py``-dadır.
"""

from .python_questions import QUESTIONS

YT = "https://www.youtube.com/watch?v="
PYDOCS = "https://docs.python.org/3/"

COURSE = {
    "key": "python",
    "area": "it",
    "title": "Python ilə proqramlaşdırma: sıfırdan avtomatlaşdırmaya",
    "track": "python",
    "certificate_title": "Python Programming & Automation",
    "pass_percent": 80,
    "description": (
        "Proqramlaşdırmaya ilk addımını atan tələbələr üçün Python kursu: iş mühitinin qurulmasından və ilk "
        "proqramdan başlayaraq dəyişənlər, şərtlər, dövrlər, funksiyalar, verilənlər strukturları, fayllar, "
        "istisnalar və obyekt-yönümlü proqramlaşdırmanın əsaslarına qədər. Son modulda CSV və Excel faylları, "
        "qovluqlar, veb API-lər və müntəzəm ifadələrlə gündəlik işləri avtomatlaşdıran skriptlər yazılır və yekun "
        "layihə hazırlanır. Hər mövzu video dərslər, rəsmi sənədləşmə və meyarları əvvəlcədən bəlli olan "
        "qiymətləndirilən praktiki tapşırıqla müşayiət olunur. Sertifikat imtahanından ən azı 80% toplayan tələbə "
        "QR kodlu rəsmi «Python Programming & Automation» sertifikatı alır."
    ),
    "topics": [
        {
            "title": "1. İş mühiti və ilk proqramlar: Python, redaktor, virtual mühit",
            "goal": (
                "Python oxunaqlı sintaksisi olan, interpretator tərəfindən sətir-sətir icra edilən ümumi təyinatlı "
                "dildir. Bu mövzuda Python 3-ün rəsmi saytdan quraşdırılmasını, versiyanın terminalda "
                "«python3 --version» ilə yoxlanmasını, interaktiv rejimi (REPL) və «.py» faylının «python3 fayl.py» "
                "ilə işə salınmasını öyrənirsiniz. Kod redaktoru (VS Code və ya PyCharm), girinti qaydası və «#» ilə "
                "şərhlər proqramın oxunaqlılığının əsasıdır, çünki Python-da kod bloklarını məhz girinti müəyyən edir. "
                "Hər layihə üçün «python3 -m venv .venv» ilə virtual mühit yaratmaq, onu aktivləşdirmək və paketləri "
                "«pip install» ilə qurmaq layihələrin asılılıqlarını bir-birindən ayırır. print() və input() "
                "funksiyaları ilə istifadəçi ilə ilk dialoqu qurursunuz."
            ),
            "task": (
                "Layihə qovluğu yaradın, içində virtual mühit qurub aktivləşdirin və «pip install requests» ilə bir "
                "paket yükləyin; sonra «pip freeze > requirements.txt» ilə asılılıqları qeyd edin. «salam.py» "
                "skripti yazın: istifadəçidən adını və doğum ilini input() ilə soruşsun, cari ilə əsasən yaşını "
                "hesablasın və «Salam, Aysel! Bu il 20 yaşınız tamam olur.» formasında cavab çap etsin."
            ),
            "deliverable": (
                "salam.py və requirements.txt faylları, həmçinin terminalda «python3 --version» çıxışı ilə skriptin "
                "işləməsini göstərən ekran görüntüsü."
            ),
            "rubric": [
                ("Virtual mühit qurulub, requirements.txt düzgün yaradılıb", 3),
                ("Skript input() ilə məlumatı alır və yaşı düzgün hesablayır", 4),
                ("Kod oxunaqlıdır: mənalı dəyişən adları, şərhlər, düzgün girinti", 2),
                ("Ekran görüntüsü və təhvil tamdır", 1),
            ],
            "videos": [
                (
                    "Python-un quraşdırılması və ilk addımlar (Mac və Windows)",
                    YT + "YYXdXT2l-Gg",
                    "Corey Schafer · quraşdırma, terminal və ilk skript.",
                ),
                (
                    "venv: virtual mühitlərlə iş",
                    YT + "Kg1Yvry_Ydk",
                    "Corey Schafer · venv və pip ilə layihə asılılıqları (Mac/Linux).",
                ),
                (
                    "CS50P, 0-cı mühazirə: funksiyalar və dəyişənlər",
                    YT + "JP7ITIXGpHk",
                    "Harvard CS50 · ilk proqram, print() və input().",
                ),
            ],
            "links": [
                (
                    "Python interpretatorunun istifadəsi",
                    PYDOCS + "tutorial/interpreter.html",
                    "Rəsmi dərslik: interaktiv rejim və skriptin işə salınması.",
                ),
                ("venv — virtual mühitlərin yaradılması", PYDOCS + "library/venv.html", "Rəsmi sənədləşmə."),
            ],
            "labs": [],
        },
        {
            "title": "2. Dəyişənlər, verilənlər tipləri və operatorlar",
            "goal": (
                "Python-da dəyişən obyektə istinad edən addır; tipi dəyər mənimsədiləndə müəyyən olunur (dinamik "
                "tipləşmə). Əsas tiplər int, float, str, bool və None-dur: tip type() ilə yoxlanılır, int(), float() "
                "və str() ilə çevrilir — input() həmişə sətir (str) qaytardığı üçün ədədi girişi çevirmək vacibdir. "
                "Arifmetik (+, -, *, /, //, %, **), müqayisə (==, !=, <, >=) və məntiqi (and, or, not) operatorlar, "
                "həmçinin onların icra prioriteti öyrənilir. Sətirlərlə iş: indeksləmə, kəsik (slicing), len(), "
                '.upper(), .strip(), .replace(), .split() və f-sətir ilə formatlaşdırma (f"{bal:.2f}"). float '
                "ədədləri ikilik sistemdə təqribi saxlandığı üçün 0.1 + 0.2 == 0.3 ifadəsinin False verdiyini və "
                "belə hallarda round() və ya decimal modulundan istifadə edildiyini bilmək lazımdır."
            ),
            "task": (
                "«ortabal.py» proqramı yazın: tələbənin adını və üç imtahan balını (onluq kəsrli ola bilər) oxusun, "
                "orta balı iki onluq rəqəmlə çap etsin, adı böyük hərflərlə göstərsin və orta balın 51-dən az "
                "olmadığını bool dəyər kimi çıxarsın. Əlavə olaraq dərsin ümumi müddətini dəqiqə ilə (məsələn, 135) "
                "alıb // və % operatorları ilə «2 saat 15 dəqiqə» formasına çevirin."
            ),
            "deliverable": (
                "ortabal.py faylı və üç fərqli giriş dəsti (o cümlədən onluq kəsrli bal) üçün proqramın çıxışları."
            ),
            "rubric": [
                ("Tip çevrilmələri düzgündür (input() nəticəsi int/float-a çevrilir)", 3),
                ("Hesablamalar düzgündür: orta bal, // və % ilə vaxt çevrilməsi", 3),
                ("f-sətir ilə formatlaşdırma (iki onluq rəqəm, böyük hərflər)", 2),
                ("Üç fərqli giriş dəsti ilə yoxlanılıb", 2),
            ],
            "videos": [
                (
                    "Sətirlər: mətnlə iş",
                    YT + "k9TUPpGqYTo",
                    "Corey Schafer · indeksləmə, metodlar və formatlaşdırma.",
                ),
                (
                    "Tam və onluq ədədlər: rəqəmsal məlumatla iş",
                    YT + "khKv-8q7YmY",
                    "Corey Schafer · arifmetik operatorlar və tip çevrilməsi.",
                ),
                ("f-sətirlər və qabaqcıl formatlaşdırma", YT + "nghuHvKLhJA", "Corey Schafer · f-string."),
            ],
            "links": [
                (
                    "Python-a qeyri-rəsmi giriş: ədədlər və sətirlər",
                    PYDOCS + "tutorial/introduction.html",
                    "Rəsmi dərslik.",
                ),
                ("Daxili tiplər (built-in types)", PYDOCS + "library/stdtypes.html", "int, float, str, bool."),
            ],
            "labs": [],
        },
        {
            "title": "3. İdarəetmə axını: şərtlər və dövrlər",
            "goal": (
                "if / elif / else ifadəsi şərtləri yuxarıdan aşağı yoxlayır və yalnız ilk doğru budağı icra edir; "
                "bool kontekstində 0, boş sətir, boş siyahı və None yalan sayılır. for dövrü istənilən iterasiya "
                "olunan obyekt (sətir, siyahı, range()) üzərində gəzir; range(start, stop, step)-də stop dəyəri "
                "daxil deyil. while dövrü şərt doğru olduqca davam edir, ona görə sonsuz dövrdən qaçmaq üçün şərtə "
                "təsir edən dəyişən mütləq yenilənməlidir. break dövrü dərhal dayandırır, continue növbəti "
                "iterasiyaya keçir, enumerate() isə indeksi və dəyəri birlikdə verir. İç-içə dövrlər və «gözətçi» "
                "dəyərlə giriş (məsələn, boş sətir daxil edilənədək oxumaq) real skriptlərdə tez-tez işlənir."
            ),
            "task": (
                "«qiymet.py» yazın: istifadəçi balları bir-bir daxil edir, boş sətir girişi bitirir. 0–100 "
                "aralığından kənar və ya ədəd olmayan giriş üçün xəbərdarlıq verib continue ilə keçin. Hər balı "
                "universitet şkalası ilə hərfə çevirin: 91–100 A, 81–90 B, 71–80 C, 61–70 D, 51–60 E, 0–50 F. Sonda "
                "daxil edilən balların sayını, ən yüksək balı və hər hərf üzrə neçə nəticə olduğunu çap edin."
            ),
            "deliverable": (
                "qiymet.py faylı və ən azı 8 girişin (sərhəd dəyərləri 50, 51, 90, 91 və səhv girişlər daxil olmaqla) "
                "işləmə nümunəsi."
            ),
            "rubric": [
                ("Şkala düzgündür, sərhəd dəyərləri (50/51, 90/91) səhvsiz bölünür", 4),
                ("while dövrü boş sətirlə düzgün dayanır", 2),
                ("Səhv giriş continue ilə idarə olunur, proqram çökmür", 2),
                ("Yekun statistika (say, maksimum, hərflər üzrə say) düzgündür", 2),
            ],
            "videos": [
                (
                    "Şərtlər və bool: if, elif, else",
                    YT + "DZwmZ8Usvnk",
                    "Corey Schafer · müqayisə və məntiqi operatorlar.",
                ),
                (
                    "Dövrlər və iterasiya: for və while",
                    YT + "6iF8Xb7Z3wQ",
                    "Corey Schafer · break, continue, range().",
                ),
                ("CS50P, 1-ci mühazirə: şərtlər", YT + "_b6NgY_pMdw", "Harvard CS50 · şərt ifadələri."),
            ],
            "links": [
                (
                    "İdarəetmə axını alətləri",
                    PYDOCS + "tutorial/controlflow.html",
                    "Rəsmi dərslik: if, for, range(), break, continue.",
                ),
            ],
            "labs": [],
        },
        {
            "title": "4. Funksiyalar və modullar",
            "goal": (
                "Funksiya def ilə təyin olunur, parametrlər qəbul edir və nəticəni return ilə qaytarır; return "
                "yazılmayıbsa funksiya None qaytarır. Mövqe və açar sözlü arqumentlər, defolt dəyərlər, *args və "
                "**kwargs öyrənilir; dəyişkən obyektin (məsələn, []) defolt dəyər kimi yazılması bütün çağırışlar "
                "arasında paylaşılan gizli vəziyyət yaratdığı üçün klassik xəta mənbəyidir. Dəyişənlərin görünmə "
                "sahəsi LEGB qaydası (Local, Enclosing, Global, Built-in) ilə müəyyən olunur; qlobal dəyişəni "
                "funksiyanın içində dəyişmək əvəzinə nəticəni qaytarmaq daha təmiz yoldur. Docstring və tip "
                "annotasiyaları (def orta(ballar: list[float]) -> float) kodu sənədləşdirir. Kodu modullara bölmək, "
                "import və standart kitabxana (math, random, datetime, statistics), həmçinin "
                'if __name__ == "__main__": bloku faylı həm skript, həm də modul kimi istifadə etməyə imkan verir.'
            ),
            "task": (
                "«qiymet_utils.py» modulu yazın: orta_bal(ballar), herf_qiymeti(bal) və statistika(ballar) "
                "funksiyaları — sonuncu statistics modulundan istifadə edərək (minimum, maksimum, median) tuple-ı "
                "qaytarsın. «main.py» modulu import edib nümunə siyahı üçün nəticələri çap etsin. Modulun özündə "
                'if __name__ == "__main__": bloku altında funksiyaları yoxlayan assert ifadələri olsun.'
            ),
            "deliverable": (
                "qiymet_utils.py və main.py faylları: hər funksiyada docstring və tip annotasiyası, modulun özündə ən "
                "azı 5 assert yoxlaması."
            ),
            "rubric": [
                ("Funksiyalar nəticəni return ilə qaytarır və düzgün hesablayır", 4),
                ('Modul bölgüsü və if __name__ == "__main__" bloku düzgündür', 2),
                ("Docstring və tip annotasiyaları yazılıb", 2),
                ("Ən azı 5 assert yoxlaması keçir", 2),
            ],
            "videos": [
                ("Funksiyalar", YT + "9Os0o3wzS_I", "Corey Schafer · def, parametrlər, return."),
                (
                    "Modulların idxalı və standart kitabxana",
                    YT + "CqvZ3vGoGs0",
                    "Corey Schafer · import, sys.path, standart modullar.",
                ),
                (
                    "Dəyişənlərin görünmə sahəsi: LEGB qaydası",
                    YT + "QVdf0LgmICw",
                    "Corey Schafer · local, global, nonlocal.",
                ),
            ],
            "links": [
                (
                    "Funksiyaların təyini",
                    PYDOCS + "tutorial/controlflow.html#defining-functions",
                    "Rəsmi dərslik: arqumentlər, defolt dəyərlər, docstring.",
                ),
                ("Modullar", PYDOCS + "tutorial/modules.html", "Rəsmi dərslik: import və __main__."),
            ],
            "labs": [],
        },
        {
            "title": "5. Verilənlər strukturları: list, tuple, dict, set",
            "goal": (
                "list sıralı və dəyişkən kolleksiyadır (append, insert, pop, remove, sort, kəsiklər); tuple "
                "dəyişməzdir və açma (unpacking) ilə rahat işlənir; dict açar–dəyər cütlərini saxlayır, açarlar "
                "unikal və dəyişməz (hash-lənən) olmalıdır (.get(), .items(), .setdefault()); set yalnız unikal "
                "elementləri saxlayır və birləşmə, kəsişmə, fərq əməliyyatlarını dəstəkləyir. List və dict "
                "comprehension-lar çevrilmələri qısa və oxunaqlı yazmağa imkan verir. «b = a» yeni siyahı yaratmır, "
                "eyni obyektə ikinci ad verir — müstəqil nüsxə üçün a.copy() və ya a[:] lazımdır; bu fərq tez-tez "
                "xəta mənbəyidir. Strukturu düzgün seçmək performansa təsir edir: dict və set-də axtarış orta hesabla "
                "sabit vaxtda, list-də isə xətti vaxtda aparılır; sorted(..., key=...) ilə mürəkkəb sıralama edilir."
            ),
            "task": (
                "Tələbə qeydləri («Aysel», «KM-21», 87) şəklində tuple-lar siyahısında verilib. Qeydləri qruplar "
                "üzrə lüğətə yığın (qrup → ballar siyahısı), hər qrupun orta balını hesablayın, sorted() və key ilə "
                "ən yüksək nəticəli 3 tələbəni tapın. İki fənnin qeydiyyat siyahısından set əməliyyatları ilə hər "
                "ikisinə yazılanları və yalnız birinə yazılanları müəyyən edin."
            ),
            "deliverable": (
                "strukturlar.py faylı və onun çıxışı; hər addımda hansı strukturun nə üçün seçildiyini izah edən qısa "
                "şərhlər."
            ),
            "rubric": [
                ("Qruplaşdırma lüğətlə düzgün aparılır, orta ballar doğrudur", 3),
                ("Ən yaxşı 3 tələbə sorted() və key ilə düzgün tapılır", 2),
                ("set əməliyyatları (kəsişmə, simmetrik fərq) düzgündür", 2),
                ("Ən azı bir comprehension işlədilib", 1),
                ("Struktur seçimi şərhlərdə əsaslandırılıb", 2),
            ],
            "videos": [
                ("Siyahılar, tuple-lar və çoxluqlar", YT + "W8KRzm-HUcc", "Corey Schafer · list, tuple, set."),
                ("Lüğətlər: açar–dəyər cütləri", YT + "daefaLgNkw0", "Corey Schafer · dict metodları."),
                (
                    "Comprehension-lar: necə işləyir və nə üçün lazımdır",
                    YT + "3dt4OGnU5sM",
                    "Corey Schafer · list, dict və set comprehension.",
                ),
            ],
            "links": [
                (
                    "Verilənlər strukturları",
                    PYDOCS + "tutorial/datastructures.html",
                    "Rəsmi dərslik: list, tuple, set, dict.",
                ),
                (
                    "Sıralama üzrə bələdçi",
                    PYDOCS + "howto/sorting.html",
                    "sorted(), key funksiyası və sabit sıralama.",
                ),
            ],
            "labs": [],
        },
        {
            "title": "6. Fayllar və istisnalar",
            "goal": (
                "open() ilə fayl açılarkən rejim seçilir: «r» oxuma, «w» üzərinə yazma (köhnə məzmun silinir), «a» "
                'sona əlavə, «x» yalnız yeni fayl; Azərbaycan hərfləri olan mətn üçün encoding="utf-8" göstərmək '
                "vacibdir. with ifadəsi (kontekst meneceri) xəta baş versə belə faylın bağlanmasına zəmanət verir, "
                "faylı sətir-sətir oxumaq isə böyük həcmdə yaddaşa qənaət edir. İstisnalar try / except ilə konkret "
                "növlər üzrə tutulur (FileNotFoundError, ValueError, ZeroDivisionError); else bloku xəta olmadıqda, "
                "finally isə hər halda icra olunur, raise ilə öz istisnanızı qaldırırsınız. Növsüz «except:» bütün "
                "xətaları udub səhvləri gizlətdiyi üçün yalnız idarə edə biləcəyiniz istisnaları tutun. Strukturlu "
                "nəticələr json.load() və json.dump() ilə JSON faylında saxlanılır."
            ),
            "task": (
                "«ballar.txt» faylında hər sətir «Ad Soyad;bal» formatındadır, bəzi sətirlər isə xətalıdır (bal boş, "
                "hərfdən ibarət və ya 100-dən böyük). Skript faylı with və utf-8 ilə oxusun, düzgün sətirləri emal "
                "etsin, xətalı sətirləri nömrəsi və səbəbi ilə «xetalar.log» faylına «a» rejimində yazsın və "
                "nəticəni json.dump() ilə «netice.json»-a saxlasın. Fayl tapılmasa, proqram traceback ilə çökməsin, "
                "istifadəçiyə aydın mesaj versin."
            ),
            "deliverable": (
                "fayl_emal.py, ən azı 3 xətalı sətri olan nümunə ballar.txt, yaranan xetalar.log və netice.json."
            ),
            "rubric": [
                ('Fayllar with və encoding="utf-8" ilə açılır', 2),
                ("Konkret istisna növləri tutulur, növsüz except yoxdur", 3),
                ("Xətalı sətirlər nömrə və səbəblə loglanır", 3),
                ("Nəticə JSON faylına düzgün yazılır", 2),
            ],
            "videos": [
                (
                    "Fayl obyektləri: oxuma və yazma",
                    YT + "Uh2ebFW8OYM",
                    "Corey Schafer · open(), with, rejimlər.",
                ),
                (
                    "try / except ilə xətaların idarəsi",
                    YT + "NIWwJbo-9_8",
                    "Corey Schafer · except, else, finally.",
                ),
                ("CS50P, 6-cı mühazirə: fayllarla iş", YT + "KD-Yoel6EVQ", "Harvard CS50 · fayl giriş-çıxışı."),
            ],
            "links": [
                (
                    "Faylların oxunması və yazılması",
                    PYDOCS + "tutorial/inputoutput.html#reading-and-writing-files",
                    "Rəsmi dərslik: open(), with, json.",
                ),
                ("Xətalar və istisnalar", PYDOCS + "tutorial/errors.html", "Rəsmi dərslik: try, raise, finally."),
            ],
            "labs": [],
        },
        {
            "title": "7. Obyekt-yönümlü proqramlaşdırmanın əsasları",
            "goal": (
                "Sinif (class) obyektlərin şablonudur: atributlar obyektin vəziyyətini, metodlar isə davranışını "
                "təsvir edir. __init__ konstruktoru obyekt yaradılanda atributları təyin edir, self isə metodun "
                "çağırıldığı konkret nümunəyə istinaddır. Sinif atributu bütün nümunələr üçün ortaqdır, nümunə "
                "atributu isə hər obyektin özünə məxsusdur. İrsiyyət (class Magistrant(Telebe)) mövcud davranışı "
                "genişləndirir, super() valideyn metodunu çağırır, metodun alt sinifdə yenidən təyini isə "
                "polimorfizmə imkan verir. Xüsusi metodlar (__str__, __repr__, __eq__, __lt__) obyektin çapını, "
                "müqayisəsini və sıralanmasını müəyyən edir, @property isə atributa nəzarətli (yoxlamalı) giriş "
                "verir. Kiçik skriptlərdə funksiyalar kifayətdir; sinif vəziyyət və davranış birlikdə idarə "
                "olunanda faydalıdır."
            ),
            "task": (
                "«Telebe» sinfi yazın: ad, qrup və ballar siyahısı; elave_et(bal) metodu 0–100 aralığından kənar "
                "balda ValueError qaldırsın; orta_bal @property olsun; __str__ və __lt__ (orta bala görə) təyin "
                "edilsin. «Qrup» sinfi tələbələri saxlasın, en_yaxsi(n) və orta() metodları olsun. «XariciTelebe» "
                "alt sinfi ölkə atributu əlavə etsin, super().__init__() çağırsın və __str__-i yenidən təyin etsin. "
                "Sinifləri 5 nəfərlik qrupla sınayın."
            ),
            "deliverable": (
                "oop_qrup.py faylı və sınaq çıxışı, o cümlədən ValueError-un try / except ilə tutulduğu nümunə."
            ),
            "rubric": [
                ("Siniflər, __init__ və metodlar düzgün qurulub", 3),
                ("Balın yoxlanması (ValueError) və @property işləyir", 2),
                ("İrsiyyət və super() düzgün tətbiq olunub", 2),
                ("__str__ və __lt__ ilə çap və sıralama işləyir", 1),
                ("5 nəfərlik qrupla sınaq aparılıb", 2),
            ],
            "videos": [
                ("OOP: siniflər və nümunələr", YT + "ZDa-Z5JzLYM", "Corey Schafer · class, __init__, self."),
                (
                    "OOP: irsiyyət və alt siniflər",
                    YT + "RSl87lqOXDE",
                    "Corey Schafer · super(), metodun yenidən təyini.",
                ),
                (
                    "CS50P, 8-ci mühazirə: obyekt-yönümlü proqramlaşdırma",
                    YT + "e4fwY9ZsxPw",
                    "Harvard CS50 · siniflər, property, xüsusi metodlar.",
                ),
            ],
            "links": [
                ("Siniflər", PYDOCS + "tutorial/classes.html", "Rəsmi dərslik: sinif, nümunə, irsiyyət."),
                (
                    "Xüsusi metod adları (data model)",
                    PYDOCS + "reference/datamodel.html#special-method-names",
                    "__init__, __str__, __lt__ və digərləri.",
                ),
            ],
            "labs": [],
        },
        {
            "title": "8. Avtomatlaşdırma: CSV/Excel, pathlib, API, regex və yekun layihə",
            "goal": (
                "Avtomatlaşdırma təkrarlanan əl işini etibarlı skriptə həvalə etməkdir. csv modulu (DictReader, "
                "DictWriter) cədvəl məlumatını sütun adları ilə oxuyur və yazır, openpyxl kitabxanası isə Excel "
                "(.xlsx) fayllarını açır və yaradır. pathlib.Path ilə fayl yolları əməliyyat sistemindən asılı "
                'olmadan qurulur: «/» operatoru, glob("*.csv"), exists(), mkdir(parents=True, exist_ok=True); os və '
                "shutil isə mühit dəyişənləri və faylların köçürülməsi üçündür. requests kitabxanası ilə veb API-yə "
                "sorğu göndərilir: timeout mütləq verilir, status_code yoxlanılır, cavab .json() ilə lüğətə çevrilir. "
                "re modulu (search, findall, sub) e-poçt, telefon və tarix kimi nümunələri mətndən çıxarır və "
                "yoxlayır. Yekun layihədə bütün bacarıqlar argparse ilə parametrlər, logging ilə jurnal və "
                "funksiyalara bölünmüş kodla bir skriptdə birləşir."
            ),
            "task": (
                "Yekun layihə — «Qiymət hesabatı avtomatı»: skript «python3 hesabat.py giris_qovlugu cixis_qovlugu» "
                "kimi işə düşsün (argparse). Giriş qovluğundakı bütün *.csv fayllarını (hər fayl bir qrupun "
                "jurnalıdır: ad, email, bal) pathlib ilə tapsın, csv.DictReader ilə oxusun, e-poçtları regex ilə "
                "yoxlasın və hər tələbəyə hərf qiyməti versin. Nəticəni openpyxl ilə Excel faylına yazsın: hər qrup "
                "üçün ayrıca vərəq, «Xülasə» vərəqi və səhv e-poçtlar üçün ayrıca vərəq. Sonda xülasəni JSON kimi "
                "requests.post() ilə test ünvanına (https://httpbin.org/post) timeout ilə göndərib status kodunu "
                "jurnala (logging) yazsın."
            ),
            "deliverable": (
                "Layihə qovluğu: hesabat.py, requirements.txt, işə salma təlimatı olan README, nümunə CSV faylları və "
                "yaranan hesabat.xlsx; skript iki fərqli giriş qovluğu ilə xətasız işləməlidir."
            ),
            "rubric": [
                ("CSV faylları pathlib ilə tapılır və csv.DictReader ilə düzgün oxunur", 2),
                ("E-poçtlar regex ilə yoxlanılır, səhvlər ayrıca vərəqdədir", 2),
                ("Excel hesabatı (qrup vərəqləri + «Xülasə») düzgün qurulub", 2),
                ("API sorğusu timeout və status_code yoxlaması ilə göndərilir", 2),
                ("Kod keyfiyyəti: argparse, logging, funksiyalar, xətaların idarəsi", 2),
            ],
            "videos": [
                (
                    "CSV modulu: oxuma, emal və yazma",
                    YT + "q5uM4VKywbA",
                    "Corey Schafer · csv.reader, DictReader, DictWriter.",
                ),
                (
                    "requests: veb səhifələr, JSON və POST sorğuları",
                    YT + "tb8gHvYlCFs",
                    "Corey Schafer · HTTP sorğuları və API-lər.",
                ),
                (
                    "re modulu: müntəzəm ifadələr (regex)",
                    YT + "K8L6KVGG-7o",
                    "Corey Schafer · search, findall, qruplar.",
                ),
            ],
            "links": [
                ("pathlib — obyekt-yönümlü fayl yolları", PYDOCS + "library/pathlib.html", "Rəsmi sənədləşmə."),
                ("csv — CSV fayllarının oxunması və yazılması", PYDOCS + "library/csv.html", "Rəsmi sənədləşmə."),
            ],
            "labs": [],
        },
    ],
    "exam": {"title": "Python ilə proqramlaşdırma — sertifikat imtahanı", "questions": QUESTIONS},
}
