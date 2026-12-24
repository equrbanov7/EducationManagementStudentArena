"""Kod otağının hazır tapşırıqları (2026-12-25).

Hər tapşırıq standart girişdən oxuyur, standart çıxışa yazır — istənilən dildə həll olunur. Gözlənilən cavab əllə
yazılmır: ``solve`` (etibarlı istinad həlli) girişdən hesablayır, ona görə test ilə cavab heç vaxt uyğunsuz qalmır.
Gizli testlər (``tests``) brauzerə GÖNDƏRİLMİR; :func:`public_tasks` yalnız nümunələri verir. Çıxışlar qəsdən
ASCII-dir: icra serverində Java / C++ üçün lokal UTF-8 olmaya bilər.
"""

from __future__ import annotations

from collections import Counter, deque
from collections.abc import Callable
from dataclasses import dataclass

SETS = ("start", "middle", "advanced")
#: Çətinlik → xal.
POINTS = {1: 10, 2: 20, 3: 40}


@dataclass(frozen=True)
class CodeTask:
    id: str
    set: str
    level: int
    title: str
    text: str
    input: str
    output: str
    samples: tuple[str, ...]
    tests: tuple[str, ...]
    solve: Callable[[str], str]
    hints: tuple[str, str, str]

    @property
    def points(self) -> int:
        return POINTS[self.level]


def _ints(text: str) -> list[int]:
    return [int(x) for x in text.split()]


def _prime(text: str) -> str:
    n = int(text)
    return "SADE" if n > 1 and all(n % d for d in range(2, int(n**0.5) + 1)) else "MUREKKEB"


def _fizz(text: str) -> str:
    def word(i: int) -> str:
        return ("Fizz" * (i % 3 == 0) + "Buzz" * (i % 5 == 0)) or str(i)

    return "\n".join(word(i) for i in range(1, int(text) + 1))


def _frequent(text: str) -> str:
    counts = Counter(text.split())
    word, count = min(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return f"{word} {count}"


def _brackets(text: str) -> str:
    pairs, stack = {")": "(", "]": "[", "}": "{"}, []
    for ch in text.strip():
        if ch in "([{":
            stack.append(ch)
        elif ch in pairs and (not stack or stack.pop() != pairs[ch]):
            return "NO"
    return "NO" if stack else "YES"


def _caesar(text: str) -> str:
    lines = text.splitlines()
    shift, line = int(lines[0]), lines[1]
    return "".join(chr((ord(c) - 97 - shift) % 26 + 97) if "a" <= c <= "z" else c for c in line)


def _coins(text: str) -> str:
    first, second = text.splitlines()[:2]
    target, coins = int(first), _ints(second)
    best = [0] + [target + 1] * target
    for value in range(1, target + 1):
        best[value] = min((best[value - c] + 1 for c in coins if c <= value), default=target + 1)
    return str(best[target]) if best[target] <= target else "-1"


def _increasing(text: str) -> str:
    numbers = _ints(text)[1:]
    best: list[int] = []
    for i, value in enumerate(numbers):
        best.append(1 + max((best[j] for j in range(i) if numbers[j] < value), default=0))
    return str(max(best))


def _maze(text: str) -> str:
    lines = text.split("\n")
    rows, cols = _ints(lines[0])
    grid = lines[1 : rows + 1]
    queue, seen = deque([(0, 0, 0)]), {(0, 0)}
    while queue:
        r, c, steps = queue.popleft()
        if (r, c) == (rows - 1, cols - 1):
            return str(steps)
        for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] == "." and (nr, nc) not in seen:
                seen.add((nr, nc))
                queue.append((nr, nc, steps + 1))
    return "-1"


TASKS: tuple[CodeTask, ...] = (
    CodeTask(
        "salam", "start", 1, "Adla salamlama",
        "Proqram bir ad oxuyur və həmin adla salam verir.",
        "Bir sətir: ad (latın hərfləri ilə).", "«Salam, <ad>!» sətri.",
        ("Aysel\n",), ("Murad\n", "Leyla\n"), lambda t: f"Salam, {t.strip()}!",
        ("Əvvəlcə bir sətri oxuyub dəyişəndə saxlayın.",
         "Mətnləri birləşdirin: «Salam, » + ad + «!». Vergüldən sonra boşluq var.",
         "Python: ad = input() — sonra print(\"Salam, \" + ad + \"!\")"),
    ),
    CodeTask(
        "cem", "start", 1, "İki ədədin cəmi",
        "Bir sətirdə verilən iki tam ədədin cəmini tapın.",
        "Bir sətirdə boşluqla ayrılmış iki tam ədəd.", "Bir ədəd: cəm.",
        ("3 5\n",), ("-7 7\n", "1000000 2345678\n", "-15 -20\n"), lambda t: str(sum(_ints(t))),
        ("Oxunan sətir mətndir — toplamazdan əvvəl onu ədədlərə çevirmək lazımdır.",
         "Sətri boşluğa görə iki hissəyə bölün, hər hissəni tam ədədə çevirin.",
         "Python: a, b = map(int, input().split())"),
    ),
    CodeTask(
        "cut_tek", "start", 1, "Cüt, yoxsa tək",
        "Verilmiş tam ədədin cüt və ya tək olduğunu yazın.",
        "Bir tam ədəd.", "Cütdürsə CUT, təkdirsə TEK.",
        ("8\n", "13\n"), ("0\n", "-3\n", "1000001\n"), lambda t: "TEK" if int(t) % 2 else "CUT",
        ("Cüt ədəd 2-yə qalıqsız bölünür.",
         "Qalıq əməli % ilə tapılır: n % 2.",
         "Mənfi tək ədəddə bəzi dillər qalığı -1 verir, ona görə «0-a bərabərdirmi» şərtini yoxlayın."),
    ),
    CodeTask(
        "boyuk", "start", 1, "Üç ədədin ən böyüyü",
        "Üç tam ədəddən ən böyüyünü çap edin.",
        "Bir sətirdə üç tam ədəd.", "Ən böyük ədəd.",
        ("4 9 2\n",), ("-5 -9 -1\n", "7 7 7\n", "100 3 99\n"), lambda t: str(max(_ints(t))),
        ("Hələlik ən böyük hesab etdiyiniz ədədi bir dəyişəndə saxlayın.",
         "Birinci ədədlə başlayın, qalan ikisini onunla növbə ilə müqayisə edin.",
         "0 ilə başlamayın: bütün ədədlər mənfi olanda cavab səhv çıxar."),
    ),
    CodeTask(
        "cem_n", "start", 1, "1-dən n-ə qədər cəm",
        "1 + 2 + … + n cəmini hesablayın.",
        "Bir tam ədəd n (1 ≤ n ≤ 1 000 000).", "Cəm.",
        ("5\n",), ("1\n", "100\n", "1000000\n"), lambda t: str(int(t) * (int(t) + 1) // 2),
        ("Dövr qurun və hər addımda ədədi cəmə əlavə edin.",
         "Dövrün n-i də götürdüyünə baxın: Python-da range(1, n + 1).",
         "n = 1 000 000 olanda cəm 32 bitlik int-ə sığmır — C++ və Java-da long long / long götürün."),
    ),
    CodeTask(
        "vurma", "start", 1, "Vurma cədvəli",
        "Verilmiş ədədin 1-dən 10-a qədər vurma cədvəlini çap edin.",
        "Bir tam ədəd n.", "10 sətir: «n x i = nəticə» (x — latın hərfi).",
        ("3\n",), ("7\n", "12\n"), lambda t: "\n".join(f"{int(t)} x {i} = {int(t) * i}" for i in range(1, 11)),
        ("1-dən 10-a qədər gedən bir dövr kifayətdir.",
         "Hər sətirdə boşluqlara diqqət edin: «3 x 1 = 3».",
         "Python: print(n, \"x\", i, \"=\", n * i)"),
    ),
    CodeTask(
        "fizzbuzz", "middle", 1, "FizzBuzz",
        "1-dən n-ə qədər ədədləri çap edin. 3-ə bölünənin yerinə Fizz, 5-ə bölünənin yerinə Buzz, "
        "hər ikisinə bölünənin yerinə FizzBuzz yazın.",
        "Bir tam ədəd n (1 ≤ n ≤ 100).", "n sətir.",
        ("5\n",), ("1\n", "15\n", "47\n"), _fizz,
        ("Şərtlərin sırası vacibdir.",
         "Əvvəlcə həm 3-ə, həm 5-ə bölünməni yoxlayın, sonra ayrı-ayrılıqda.",
         "n % 15 == 0 — hər ikisinə bölünür deməkdir."),
    ),
    CodeTask(
        "palindrom", "middle", 1, "Palindrom",
        "Söz soldan sağa və sağdan sola eyni oxunursa YES, yoxsa NO yazın.",
        "Bir sətir: kiçik latın hərfləri ilə söz.", "YES və ya NO.",
        ("ana\n", "alma\n"), ("a\n", "abccba\n", "abcda\n"),
        lambda t: "YES" if t.strip() == t.strip()[::-1] else "NO",
        ("Sözün tərsini qurub özü ilə müqayisə edin.",
         "Başqa yol: birinci hərfi sonuncu ilə, ikincini sondan ikinci ilə tutuşdurun.",
         "Python-da s[::-1] sətri tərsinə çevirir."),
    ),
    CodeTask(
        "sait", "middle", 1, "Saitləri say",
        "Mətndə neçə sait hərf (a, e, i, o, u) olduğunu tapın.",
        "Bir sətir: kiçik latın hərfləri və boşluqlar.", "Saitlərin sayı.",
        ("salam dunya\n",), ("brr\n", "aeiou aeiou\n", "kod yazmaq maraqlidir\n"),
        lambda t: str(sum(c in "aeiou" for c in t)),
        ("Sətri hərf-hərf gəzin.",
         "Hər hərfin «aeiou» içində olub-olmadığını yoxlayın və sayğacı artırın.",
         "C++-da cin >> s boşluqda dayanır — bütün sətir üçün getline(cin, s) işlədin."),
    ),
    CodeTask(
        "sade", "middle", 2, "Sadə ədəd",
        "Verilmiş ədədin sadə olub-olmadığını yoxlayın.",
        "Bir tam ədəd n (1 ≤ n ≤ 1 000 000 000).", "Sadədirsə SADE, deyilsə MUREKKEB.",
        ("7\n", "9\n"), ("1\n", "2\n", "999999937\n", "999950884\n"), _prime,
        ("1 sadə ədəd deyil, 2 isə sadədir.",
         "n-ə qədər bütün ədədləri yoxlamaq çox vaxt aparır.",
         "Bölənləri yalnız √n-ə qədər yoxlayın: d * d <= n."),
    ),
    CodeTask(
        "sirala", "middle", 2, "Ədədləri sırala",
        "Ədədləri azdan çoxa sıralayıb bir sətirdə çap edin.",
        "Birinci sətir: n. İkinci sətir: n tam ədəd.", "Boşluqla ayrılmış sıralı ədədlər.",
        ("5\n4 1 3 9 1\n",), ("1\n42\n", "6\n-3 0 -10 7 7 2\n", "8\n8 7 6 5 4 3 2 1\n"),
        lambda t: " ".join(map(str, sorted(_ints(t)[1:]))),
        ("Hər dilin hazır sıralama funksiyası var.",
         "Əvvəlcə mətnləri ədədə çevirin, yoxsa «10» «9»-dan əvvəl gələr.",
         "JavaScript-də sort() mətn kimi sıralayır: a.sort((x, y) => x - y) yazın."),
    ),
    CodeTask(
        "tez_soz", "middle", 2, "Ən çox təkrarlanan söz",
        "Mətndə ən çox rast gəlinən sözü və sayını tapın. Say bərabərdirsə, əlifba sırası ilə birinci gələni yazın.",
        "Bir sətir: boşluqla ayrılmış kiçik latın hərfli sözlər.", "Söz və sayı, boşluqla.",
        ("alma armud alma nar\n",), ("nar alma\n", "b a b a c\n", "kod kod kod test test\n"), _frequent,
        ("Söz → say cütlüyünü lüğətdə (map) saxlayın.",
         "Lüğəti doldurandan sonra ən böyük sayı axtarın.",
         "Bərabərlik halında sözləri əlifba sırası ilə müqayisə edin: söz < ən_yaxşı."),
    ),
    CodeTask(
        "moterize", "advanced", 2, "Mötərizələr düzgündürmü",
        "Sətirdəki (), [] və {} mötərizələri düzgün açılıb-bağlanırsa YES, yoxsa NO yazın.",
        "Bir sətir: yalnız mötərizələr.", "YES və ya NO.",
        ("([]{})\n", "([)]\n"), ("(((\n", ")(\n", "{[()()]}[]\n"), _brackets,
        ("Sonuncu açılan mötərizə birinci bağlanmalıdır.",
         "Bu «son girən — birinci çıxır» qaydası stekdir: açılanı stekə qoyun.",
         "Bağlananda stekin üstündəki uyğun olmalıdır; sonda stek boş qalmalıdır."),
    ),
    CodeTask(
        "sezar", "advanced", 2, "Sezar şifrini aç",
        "Mətn hər hərfi əlifbada k yer irəli çəkməklə şifrələnib (z-dən sonra a gəlir). İlkin mətni bərpa edin.",
        "Birinci sətir: k (0–25). İkinci sətir: şifrəli mətn (kiçik latın hərfləri və boşluq).", "Açılmış mətn.",
        ("3\nvdodp\n",), ("0\nabc xyz\n", "13\nxbq lnmnend\n", "25\nz zz a\n"), _caesar,
        ("Hərfi 0–25 aralığında nömrəyə çevirin: a = 0.",
         "k çıxın və nəticə mənfi olanda əlifbanın sonuna keçin.",
         "(nömrə - k + 26) % 26. Boşluğu olduğu kimi saxlayın."),
    ),
    CodeTask(
        "qepik", "advanced", 3, "Ən az sikkə",
        "Verilmiş sikkələrlə məbləği tam ödəmək üçün ən azı neçə sikkə lazımdır? "
        "Hər sikkədən istənilən qədər götürmək olar.",
        "Birinci sətir: məbləğ (1–10 000). İkinci sətir: sikkələrin dəyərləri.", "Ən az say və ya mümkün deyilsə -1.",
        ("6\n1 3 4\n",), ("7\n2 4\n", "100\n1 5 10 25 50\n", "9999\n7 12 50\n"), _coins,
        ("Həmişə ən böyük sikkəni götürmək səhv cavab verə bilər: 6 = 4+1+1, amma 3+3 daha azdır.",
         "Kiçik məbləğlərdən başlayın: hər məbləğ üçün ən az sayı cədvəldə saxlayın.",
         "en_az[m] = 1 + min(en_az[m - sikkə]) — bütün sikkələr üzrə. en_az[0] = 0."),
    ),
    CodeTask(
        "artan", "advanced", 3, "Ən uzun artan ardıcıllıq",
        "Sıranı pozmadan, bəzi ədədləri ataraq alınan ən uzun ciddi artan ardıcıllığın uzunluğunu tapın.",
        "Birinci sətir: n (1–2000). İkinci sətir: n tam ədəd.", "Bir ədəd: uzunluq.",
        ("6\n3 1 4 2 5 9\n",), ("1\n5\n", "5\n5 4 3 2 1\n", "10\n2 7 1 8 2 8 18 28 4 59\n"), _increasing,
        ("Hər ədəd üçün «bu ədədlə bitən ən uzun ardıcıllıq» sualını cavablandırın.",
         "Ondan əvvəlki və ondan kiçik ədədlərin ən yaxşı nəticəsinə 1 əlavə edin.",
         "Cavab son ədədin yox, bütün ədədlərin nəticələrinin ən böyüyüdür."),
    ),
    CodeTask(
        "labirint", "advanced", 3, "Labirintdən çıxış",
        "Sol yuxarı küncdən sağ aşağı küncə ən qısa yolun addım sayını tapın. "
        "Yalnız yuxarı, aşağı, sola və sağa getmək olar.",
        "Birinci sətir: sətir və sütun sayı (2–30). Sonra xəritə: nöqtə — yol, # — divar.",
        "Addım sayı və ya yol yoxdursa -1.",
        ("3 4\n..#.\n#...\n###.\n",),
        ("2 2\n.#\n#.\n", "4 4\n....\n.##.\n.##.\n....\n", "5 5\n.....\n####.\n.....\n.####\n.....\n"), _maze,
        ("Bir xanadan bütün istiqamətlərə eyni vaxtda yayılan dalğa təsəvvür edin.",
         "Bu, eninə axtarışdır (BFS): növbəyə xananı və ona qədər olan addım sayını qoyun.",
         "Ziyarət olunan xananı növbəyə qoyan anda işarələyin, yoxsa eyni xana çox dəfə girər."),
    ),
)  # fmt: skip

TASKS_BY_ID = {task.id: task for task in TASKS}


def public_task(task: CodeTask, row=None) -> dict:
    """Brauzerə gedən hissə — gizli testlər və istinad həlli YOXDUR."""
    return {
        "id": task.id,
        "set": task.set,
        "level": task.level,
        "points": task.points,
        "title": task.title,
        "text": task.text,
        "input": task.input,
        "output": task.output,
        "samples": [{"input": s, "output": task.solve(s)} for s in task.samples],
        "tests": len(task.tests),
        "hints": list(task.hints),
        "solved": bool(row and row.solved_at),
        "attempts": row.attempts if row else 0,
    }


def _normal(text: str) -> list[str]:
    lines = [line.rstrip() for line in str(text or "").replace("\r\n", "\n").split("\n")]
    while lines and not lines[-1]:
        lines.pop()
    return lines


def output_matches(task: CodeTask, stdin: str, output: str) -> bool:
    """Sətirlərin sonundakı boşluq və sondakı boş sətirlər nəzərə alınmır."""
    return _normal(output) == _normal(task.solve(stdin))


__all__ = ["CodeTask", "SETS", "TASKS", "TASKS_BY_ID", "output_matches", "public_task"]
