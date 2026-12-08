"""«Python ilə proqramlaşdırma: sıfırdan avtomatlaşdırmaya» kursunun sertifikat imtahanı — 57 sual.

Format: ``(sual, [4 variant], düzgün_indeks)``. Suallar 8 mövzu üzrə qruplaşdırılıb (şərhlərdə nömrə); hər sualda
yalnız bir düzgün cavab var. Variantların sırası seed zamanı deterministik qarışdırılır. Kod nümunələri
```python … ``` blokundadır (imtahan ekranında eyni enli şriftlə, girintisi ilə göstərilir); «nə çap edir»
suallarının cavabları Python 3.12 ilə yoxlanılıb.
"""

QUESTIONS = [
    # ── 1. İş mühiti və ilk proqramlar ──────────────────────────────────────────────────────────────────────────
    (
        "«salam.py» faylındakı skripti terminalda işə salmaq üçün hansı əmr düzgündür?",
        ["python3 salam.py", "pip install salam.py", "python3 --version salam.py", "venv salam.py"],
        0,
    ),
    (
        "Layihə üçün standart kitabxananın vasitəsi ilə «.venv» adlı virtual mühit yaradan əmr hansıdır?",
        ["python3 -m venv .venv", "pip install .venv", "python3 --create-venv .venv", "pip freeze .venv"],
        0,
    ),
    (
        "Python-da if, for və ya def ifadəsinin gövdəsinə hansı sətirlərin aid olduğunu nə müəyyən edir?",
        [
            "Sətirlərin girintisi (indentation)",
            "Fiqurlu mötərizələr { }",
            "begin və end açar sözləri",
            "Hər sətrin sonundakı nöqtəli vergül",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint('A', 'B', 'C', sep='-')\n```",
        ["A-B-C", "A B C", "ABC-", "A-B-C-"],
        0,
    ),
    (
        "«pip freeze > requirements.txt» əmrinin məqsədi nədir?",
        [
            "Mühitdə quraşdırılmış paketlərin siyahısını versiyaları ilə fayla yazmaq",
            "Mühitdəki bütün paketləri ən son versiyaya yeniləmək",
            "Virtual mühiti dondurub sonrakı dəyişikliklərə bağlamaq",
            "requirements.txt-dəki paketləri mühitə quraşdırmaq",
        ],
        0,
    ),
    (
        "İstifadəçi klaviaturadan 25 daxil edir. «yas = input()» sətrindən sonra yas dəyişəninin tipi nədir?",
        ["str", "int", "float", "Daxil edilən məlumata görə avtomatik int"],
        0,
    ),
    # ── 2. Dəyişənlər, tiplər və operatorlar ───────────────────────────────────────────────────────────────────
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint(7 // 2, 7 % 2, 7 / 2)\n```",
        ["3 1 3.5", "3.5 1 3", "3 1 3", "4 1 3.5"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint(2 ** 3 ** 2)\n```",
        ["512", "64", "36", "12"],
        0,
    ),
    (
        "«print(0.1 + 0.2 == 0.3)» nə çap edir və niyə?",
        [
            "False — onluq kəsrlər ikilik sistemdə dəqiq deyil, təqribi saxlanılır",
            "True — riyazi baxımdan bərabərdir",
            "TypeError — float ədədləri == ilə müqayisə oluna bilməz",
            "None — müqayisə operatoru nəticə qaytarmır",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\ns = 'Python'\nprint(s[1:4], s[-1])\n```",
        ["yth n", "Pyt n", "ytho n", "yth P"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint('3' + '4', 3 + 4)\n```",
        ["34 7", "7 7", "34 34", "TypeError xətası"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nbal = 87.456\nprint(f'{bal:.1f}')\n```",
        ["87.5", "87.4", "87.46", "87"],
        0,
    ),
    (
        "Hansı ifadə icra olunarkən TypeError verir?",
        ["'Bal: ' + 90", "'Bal: ' + str(90)", "f'Bal: {90}'", "'Bal: ' * 2"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint(bool(''), bool('0'), bool(0))\n```",
        ["False True False", "False False False", "True True False", "False True True"],
        0,
    ),
    # ── 3. İdarəetmə axını ─────────────────────────────────────────────────────────────────────────────────────
    (
        "Aşağıdakı kod nə çap edir?\n```python\nfor i in range(2, 10, 3):\n    print(i, end=' ')\n```",
        ["2 5 8", "2 5 8 11", "3 6 9", "2 4 6 8"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nx = 0\nwhile x < 5:\n    x += 2\nprint(x)\n```",
        ["6", "4", "5", "Dövr sonsuzdur, heç nə çap olunmur"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nfor i in range(5):\n    if i == 3:\n        break\n"
        "    print(i, end=' ')\n```",
        ["0 1 2", "0 1 2 3", "0 1 2 4", "3"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nfor c in 'a1b2':\n    if c.isdigit():\n        continue\n"
        "    print(c, end='')\n```",
        ["ab", "12", "a1b2", "a"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nbal = 85\nif bal >= 51:\n    herf = 'E'\nelif bal >= 81:\n"
        "    herf = 'B'\nelse:\n    herf = 'F'\nprint(herf)\n```",
        [
            "E — ilk doğru şərtin budağı icra olunur, qalanları yoxlanılmır",
            "B — 85 balı B aralığına düşür",
            "F — heç bir şərt doğru deyil",
            "EB — hər iki doğru budaq ardıcıl icra olunur",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint(list(range(5, 0, -2)))\n```",
        ["[5, 3, 1]", "[5, 3, 1, -1]", "[5, 4, 3, 2, 1]", "[]"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nfor i, ad in enumerate(['Aysel', 'Murad'], start=1):\n"
        "    print(i, ad)\n```",
        [
            "1 Aysel və növbəti sətirdə 2 Murad",
            "0 Aysel və növbəti sətirdə 1 Murad",
            "Aysel 1 və növbəti sətirdə Murad 2",
            "(1, 'Aysel') (2, 'Murad') bir sətirdə",
        ],
        0,
    ),
    # ── 4. Funksiyalar və modullar ─────────────────────────────────────────────────────────────────────────────
    (
        "Aşağıdakı kod nə çap edir?\n```python\ndef ikiqat(x):\n    x * 2\n\nprint(ikiqat(3))\n```",
        ["None", "6", "3", "SyntaxError xətası"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\ndef elave(x, s=[]):\n    s.append(x)\n    return s\n\n"
        "elave(1)\nprint(elave(2))\n```",
        ["[1, 2]", "[2]", "[1]", "[2, 1]"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nx = 10\n\ndef f():\n    x = 5\n    return x\n\nf()\nprint(x)\n```",
        ["10", "5", "None", "UnboundLocalError xətası"],
        0,
    ),
    (
        '«if __name__ == "__main__":» blokunun məqsədi nədir?',
        [
            "Fayl birbaşa işə salınanda kodu icra etmək, başqa moduldan import olunanda isə icra etməmək",
            "Faylın yalnız bir dəfə import olunmasına zəmanət vermək",
            "Proqramın əsas funksiyasını hamıdan əvvəl avtomatik çağırmaq",
            "Modulun adını «__main__» kimi dəyişmək",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\ndef f(*args, **kwargs):\n    print(args, kwargs)\n\n"
        "f(1, 2, a=3)\n```",
        ["(1, 2) {'a': 3}", "[1, 2] {'a': 3}", "(1, 2, 3) {}", "{1, 2} ('a', 3)"],
        0,
    ),
    (
        "«import math» ilə «from math import sqrt» arasındakı fərq nədir?",
        [
            "Birincidə funksiya math.sqrt(16), ikincidə birbaşa sqrt(16) kimi çağırılır",
            "Birinci bütün modulu, ikinci isə bütün funksiyaları qlobal sahəyə gətirir",
            "İkinci variant modulu daha sürətli işlədir, birinci isə yalnız REPL-də işləyir",
            "Fərq yoxdur, hər ikisində funksiya yalnız sqrt(16) kimi çağırılır",
        ],
        0,
    ),
    # ── 5. Verilənlər strukturları ─────────────────────────────────────────────────────────────────────────────
    (
        "Aşağıdakı kod nə çap edir?\n```python\na = [1, 2, 3]\nb = a\nb.append(4)\nprint(a)\n```",
        ["[1, 2, 3, 4]", "[1, 2, 3]", "[4]", "None"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nd = {'a': 1}\nprint(d.get('b', 0), len(d))\n```",
        ["0 1", "None 1", "0 2", "KeyError xətası"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint(len({1, 2, 2, 3, 3, 3}))\n```",
        ["3", "6", "5", "1"],
        0,
    ),
    (
        "Aşağıdakı kodun ikinci sətri icra olunanda nə baş verir?\n```python\nt = (1, 2, 3)\nt[0] = 5\n```",
        [
            "TypeError — tuple dəyişməzdir, elementi dəyişdirilə bilməz",
            "t (5, 2, 3) olur",
            "t (5, 1, 2, 3) olur",
            "IndexError — tuple-ın 0 indeksi yoxdur",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint([x * x for x in range(5) if x % 2 == 0])\n```",
        ["[0, 4, 16]", "[1, 9]", "[0, 1, 4, 9, 16]", "[4, 16]"],
        0,
    ),
    (
        "Hansı dəyər lüğətdə (dict) açar kimi istifadə oluna BİLMƏZ?",
        ["[1, 2] (siyahı)", "(1, 2) (tuple)", "'ad' (sətir)", "42 (tam ədəd)"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\na = {1, 2, 3}\nb = {2, 3, 4}\nprint(a & b, a - b)\n```",
        ["{2, 3} {1}", "{1, 2, 3, 4} {1}", "{2, 3} {4}", "{1, 4} {1}"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nprint(sorted(['bb', 'a', 'ccc'], key=len, reverse=True))\n```",
        ["['ccc', 'bb', 'a']", "['a', 'bb', 'ccc']", "['ccc', 'a', 'bb']", "[3, 2, 1]"],
        0,
    ),
    (
        "100 000 tələbə ID-si arasında müəyyən ID-nin olub-olmadığını tez-tez yoxlamaq lazımdır. Hansı struktur "
        "bu iş üçün ən səmərəlidir?",
        [
            "set — üzvlük yoxlaması orta hesabla sabit vaxtda aparılır",
            "list — elementlər sıra ilə saxlandığı üçün axtarış daha sürətlidir",
            "tuple — dəyişməz olduğu üçün axtarış sabit vaxtda aparılır",
            "str — bütün ID-ləri bir sətirdə birləşdirib «in» ilə axtarmaq",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nad, *qalan = ['Aysel', 87, 91, 78]\nprint(ad, qalan)\n```",
        ["Aysel [87, 91, 78]", "Aysel (87, 91, 78)", "Aysel 87", "ValueError xətası"],
        0,
    ),
    # ── 6. Fayllar və istisnalar ───────────────────────────────────────────────────────────────────────────────
    (
        "Mövcud «log.txt» faylı open('log.txt', 'w') ilə açılanda onun köhnə məzmunu ilə nə baş verir?",
        [
            "Silinir — fayl boşaldılır və yazma əvvəldən başlayır",
            "Saxlanılır, yeni mətn faylın sonuna əlavə olunur",
            "FileExistsError xətası qalxır",
            "Fayl yalnız oxumaq üçün açılır, məzmun dəyişmir",
        ],
        0,
    ),
    (
        "Fayl ilə «with open(...) as f:» şəklində işləməyin əsas üstünlüyü nədir?",
        [
            "Blokdan çıxanda, xəta baş versə belə, fayl avtomatik bağlanır",
            "Fayl daha sürətli oxunur, çünki tamamilə yaddaşa yüklənir",
            "Fayl tapılmasa avtomatik yaradılır",
            "Faylın kodlaşması (encoding) avtomatik təyin olunur",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\ntry:\n    n = int('abc')\nexcept ValueError:\n    print('A')\n"
        "else:\n    print('B')\nfinally:\n    print('C')\n```",
        ["A və C", "A, B və C", "B və C", "Yalnız A"],
        0,
    ),
    (
        "lst = [10, 20, 30] siyahısı üçün lst[10] ifadəsi hansı istisnanı qaldırır?",
        ["IndexError", "KeyError", "ValueError", "TypeError"],
        0,
    ),
    (
        "Azərbaycan hərfləri (ə, ğ, ş) olan mətn faylını bütün əməliyyat sistemlərində düzgün oxumaq üçün nə "
        "etmək lazımdır?",
        [
            "Faylı open(ad, encoding='utf-8') ilə açmaq",
            "Faylı ikilik rejimdə ('rb') açıb sətirləri str() ilə çevirmək",
            "Faylın adını latın hərfləri ilə yazmaq",
            "Faylı oxumazdan əvvəl .strip() metodunu çağırmaq",
        ],
        0,
    ),
    (
        "Növ göstərilmədən yazılan «except:» blokunun əsas problemi nədir?",
        [
            "Bütün istisnaları, o cümlədən proqramçı səhvlərini və Ctrl+C-ni udaraq xətaları gizlədir",
            "Python 3-də sintaksis xətasıdır",
            "Yalnız ilk istisnanı tutur, sonrakıları buraxır",
            "finally blokunun icrasının qarşısını alır",
        ],
        0,
    ),
    (
        "json.dump() ilə json.dumps() arasındakı fərq nədir?",
        [
            "dump() obyekti fayla yazır, dumps() isə JSON mətnini sətir (str) kimi qaytarır",
            "dump() yalnız lüğəti, dumps() isə yalnız siyahını çevirir",
            "dumps() faylı oxuyur, dump() isə faylı yazır",
            "Fərq yoxdur, dumps() köhnəlmiş addır",
        ],
        0,
    ),
    # ── 7. OOP əsasları ────────────────────────────────────────────────────────────────────────────────────────
    (
        "Sinif metodlarındakı self parametri nəyə istinad edir?",
        [
            "Metodun çağırıldığı konkret obyektə (nümunəyə)",
            "Sinfin özünə, bütün nümunələrə birlikdə",
            "Valideyn sinfə",
            "Modulun qlobal sahəsinə",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nclass Telebe:\n    say = 0\n\n    def __init__(self, ad):\n"
        "        self.ad = ad\n        Telebe.say += 1\n\nTelebe('Aysel')\nTelebe('Murad')\nprint(Telebe.say)\n```",
        ["2", "0", "1", "AttributeError xətası"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nclass Heyvan:\n    def ses(self):\n        return '...'\n\n"
        "class It(Heyvan):\n    def ses(self):\n        return 'Hav'\n\nprint(It().ses(), Heyvan().ses())\n```",
        ["Hav ...", "... ...", "Hav Hav", "... Hav"],
        0,
    ),
    (
        "Sinifdə __str__ metodu təyin olunubsa, o, adətən nə zaman çağırılır?",
        [
            "Obyekt print(obj) və ya str(obj) ilə sətrə çevrilərkən",
            "Obyekt yaradılarkən, __init__-dən əvvəl",
            "Obyekt yaddaşdan silinərkən",
            "İki obyekt == ilə müqayisə edilərkən",
        ],
        0,
    ),
    (
        "Alt sinfin __init__ metodunda super().__init__(ad, qrup) çağırışı nə edir?",
        [
            "Valideyn sinfin konstruktorunu çağırıb onun atributlarını bu obyekt üçün təyin edir",
            "Valideyn sinfin yeni, ayrıca nümunəsini yaradıb qaytarır",
            "Alt sinfin bütün metodlarını valideyn sinfə köçürür",
            "Valideyn sinfin __init__ metodunu bundan sonra çağırılmaz edir",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nclass Bal:\n    def __init__(self, deyer):\n"
        "        self._deyer = deyer\n\n    @property\n    def deyer(self):\n        return self._deyer\n\n"
        "b = Bal(90)\nprint(b.deyer)\n```",
        ["90", "<bound method Bal.deyer>", "None", "TypeError — metod mötərizəsiz çağırılıb"],
        0,
    ),
    # ── 8. Avtomatlaşdırma ─────────────────────────────────────────────────────────────────────────────────────
    (
        "Başlıq sətri «ad,bal» olan CSV faylı csv.DictReader ilə oxunanda hər sətir hansı formada qaytarılır?",
        [
            "Açarları sütun adları olan lüğət, məsələn {'ad': 'Aysel', 'bal': '87'}",
            "Dəyərləri ədədə çevrilmiş tuple, məsələn ('Aysel', 87)",
            "Vergüllə ayrılmış tək sətir, məsələn 'Aysel,87'",
            "Excel xanası obyektləri",
        ],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nimport re\nprint(re.findall(r'\\d+', 'Qrup 12, otaq 305'))\n```",
        ["['12', '305']", "[12, 305]", "['1', '2', '3', '0', '5']", "'12'"],
        0,
    ),
    (
        "Aşağıdakı kod nə çap edir?\n```python\nimport re\nprint(re.sub(r'\\s+', ' ', 'a   b  c'))\n```",
        ["a b c", "abc", "a   b  c", "['a', 'b', 'c']"],
        0,
    ),
    (
        "pathlib ilə «Path('data') / 'ballar.csv'» ifadəsi nə qaytarır?",
        [
            "Əməliyyat sisteminə uyğun ayırıcı ilə data/ballar.csv yolunu göstərən Path obyekti",
            "TypeError — Path obyekti sətirə bölünə bilməz",
            "Faylın məzmununu sətir kimi",
            "Faylın mövcud olub-olmadığını göstərən bool dəyər",
        ],
        0,
    ),
    (
        "requests.get(url, timeout=10) çağırışında timeout parametri nə üçün vacibdir?",
        [
            "Server cavab verməsə, skript sonsuz gözləmək əvəzinə 10 saniyədən sonra istisna ilə dayanır",
            "Sorğu uğursuz olarsa 10 dəfə avtomatik təkrarlanır",
            "Cavab 10 saniyə ərzində yaddaşda keşlənir",
            "Server cavabı ən çox 10 KB həcmində qəbul olunur",
        ],
        0,
    ),
    (
        "API sorğusundan sonra response.status_code dəyəri 404-dür. Bu nə deməkdir?",
        [
            "Sorğulanan resurs serverdə tapılmadı",
            "Sorğu uğurla icra olundu",
            "Serverdə daxili xəta baş verdi",
            "Sorğu üçün avtorizasiya tələb olunur",
        ],
        0,
    ),
    (
        "Excel faylı yaratmaq üçün openpyxl ilə düzgün ardıcıllıq hansıdır?",
        [
            "wb = Workbook(); ws = wb.active; ws.append(['Ad', 'Bal']); wb.save('hesabat.xlsx')",
            "ws = open('hesabat.xlsx', 'w'); ws.write('Ad,Bal'); ws.close()",
            "wb = Workbook('hesabat.xlsx'); wb.append(['Ad', 'Bal']); wb.close()",
            "csv.writer('hesabat.xlsx').writerow(['Ad', 'Bal'])",
        ],
        0,
    ),
]
