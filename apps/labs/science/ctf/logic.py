"""CTF — məntiq: internetdə axtarış tələb etməyən tapmacalar. Hər variantın DƏQİQ BİR həlli var."""

from __future__ import annotations

from itertools import permutations, product

from .base import Challenge, Puzzle


def _score(secret, guess) -> tuple[int, int]:
    exact = sum(a == b for a, b in zip(secret, guess, strict=True))
    return len(set(secret) & set(guess)), exact


def safe_puzzle(p: Puzzle) -> tuple[str, list[tuple[str, int, int]]]:
    """Seyfin kodu + kodu tək müəyyən edən ipucu sətirləri (təxmin, düzgün rəqəm, yerində)."""
    rng = p.rng()
    candidates = list(permutations("0123456789", 4))
    secret = rng.choice(candidates)
    clues = []
    while len(candidates) > 1:
        guess = rng.choice(candidates)
        if guess == secret:
            continue
        score = _score(secret, guess)
        clues.append(("".join(guess), *score))
        candidates = [c for c in candidates if _score(c, guess) == score]
    return "".join(secret), clues


def _safe(p: Puzzle) -> list[dict]:
    _secret, clues = safe_puzzle(p)
    rows = [f"{guess}   düzgün rəqəm: {digits}, onlardan yerində: {exact}" for guess, digits, exact in clues]
    return [{"kind": "text", "label": "Uğursuz cəhdlər", "body": "\n".join(rows)}]


def _lamps(p: Puzzle) -> list[dict]:
    return [{"kind": "lamps", "label": "Hər sətir bir saniyədir", "rows": [f"{b:08b}" for b in p.flag.encode()]}]


_NAMES = "ABCDEFGHIJ"


def _rules(rng):
    """Təsadüfi şərt: (mətn, yoxlama). Mətn seçilən cavab üçün doğru olanda siyahıya düşür."""
    a, b, c = rng.sample(range(len(_NAMES)), 3)
    x, y, z = _NAMES[a], _NAMES[b], _NAMES[c]
    kind = rng.randrange(6)
    if kind == 0:
        return f"{x} və {y} eyni vəziyyətdədir.", lambda s: s[a] == s[b]
    if kind == 1:
        return f"{x} və {y} fərqli vəziyyətdədir.", lambda s: s[a] != s[b]
    if kind == 2:
        return f"{x}, {y}, {z} açarlarından düz ikisi yanır.", lambda s: s[a] + s[b] + s[c] == 2
    if kind == 3:
        return f"{x} yanırsa, {y} sönülüdür.", lambda s: not (s[a] and s[b])
    if kind == 4:
        return f"{x} və ya {y} (bəlkə hər ikisi) yanır.", lambda s: bool(s[a] or s[b])
    return f"{x}, {y}, {z} açarlarından düz biri yanır.", lambda s: s[a] + s[b] + s[c] == 1


def switch_puzzle(p: Puzzle) -> tuple[str, list[str]]:
    rng = p.rng()
    states = list(product((0, 1), repeat=len(_NAMES)))
    secret = rng.choice([s for s in states if 3 <= sum(s) <= 7])
    total = sum(secret)
    left = [s for s in states if sum(s) == total]
    chosen = []
    while len(left) > 1:
        text, rule = _rules(rng)
        narrowed = [s for s in left if rule(s)]
        if rule(secret) and len(narrowed) < len(left):
            chosen.append((text, rule))
            left = narrowed
    # Artıq şərtləri at: hər qalan şərt həll üçün lazımdır.
    for item in list(chosen):
        others = [rule for text, rule in chosen if text != item[0]]
        if sum(sum(s) == total and all(rule(s) for rule in others) for s in states) == 1:
            chosen = [c for c in chosen if c[0] != item[0]]
    return "".join(map(str, secret)), [f"Cəmi {total} açar yanır.", *(text for text, _rule in chosen)]


def _switches(p: Puzzle) -> list[dict]:
    _secret, rules = switch_puzzle(p)
    body = "\n".join(f"{n}. {text}" for n, text in enumerate(rules, 1))
    return [{"kind": "text", "label": "Şərtlər — A, B, C, D, E, F, G, H, I, J açarları", "body": body}]


CHALLENGES = (
    Challenge(
        id="lamps", category="logic", level=1, title="Səkkiz lampa", word="lampa",
        story="Lövhədə səkkiz lampa hər saniyə başqa cür yanır. Bu, təsadüf deyil — kimsə mətn ötürür.",
        hints=("Yanan lampa 1, sönən lampa 0-dır. Bir sətir 8 bitdir.",
               "8 bit bir ədəddir, hər ədədin ASCII cədvəlində bir hərfi var: 01000001 = 65 = A.",
               "«Alətlər» → «İkilik»: sətirləri 0 və 1 ilə yazıb mətnə çevirin («Mətn kimi köçür» düyməsi var)."),
        why="Kompüter hər mətni belə saxlayır: hərf → ədəd → bitlər. Forma dəyişir, məzmun eyni qalır.",
        protect="Qeyri-adi formada göstərmək qorumaq deyil. Məlumatın dəyəri varsa, onu şifrələyin.",
        parts=_lamps,
    ),
    Challenge(
        id="safe", category="logic", level=2, title="Seyfin kodu", word="seyf",
        story="Seyfin kodu 4 FƏRQLİ rəqəmdir. Əvvəlki cəhdlərdən sonra seyf neçə rəqəmin düz və neçəsinin yerində "
              "olduğunu göstərib.",
        hints=("Ən az məlumat verən yox, ən çox şey istisna edən sətirdən başlayın (0 və ya 4 düzgün rəqəm).",
               "Hər rəqəm üçün «mümkün yerlər» cədvəli qurun və sətir-sətir pozun.",
               "Kod otağında 5040 variantın hamısını dövrlə yoxlamaq olar: hər sətir eyni cavabı verməlidir."),
        why="Hər cavab variantları kəskin azaldır: 5040 ehtimaldan bir neçə sətirə bir dənə qalır.",
        protect="Səhv parolda «ad düzdür, parol səhvdir» kimi köməkçi cavab verməyin — hücumçu da eyni yolla daraldır.",
        parts=_safe, answer=lambda p: f"WCU{{{safe_puzzle(p)[0]}}}", answer_format="WCU{4 rəqəm}, məsələn WCU{0123}",
    ),
    Challenge(
        id="switches", category="logic", level=3, title="On açar", word="on",
        story="On açarın hər biri ya yanır (1), ya sönülüdür (0). Bütün şərtləri ödəyən yeganə vəziyyəti tapın.",
        hints=("«Eyni» və «fərqli» şərtlərindən başlayın: onlar açarları cüt-cüt bağlayır.",
               "Bir açarın yandığını fərz edin və ziddiyyətə qədər gedin; ziddiyyət varsa, o sönülüdür.",
               "Cəmi 1024 variant var: Kod otağında on iç-içə 0/1 seçimini yoxlaya bilərsiniz."),
        why="Bu, «ödənə bilənlik» (SAT) məsələsidir — firewall qaydalarının ziddiyyətini yoxlayan proqramlar da belə işləyir.",
        protect="Qayda siyahısı böyüyəndə onu əllə yox, alətlə yoxlayın: bir ziddiyyət bütün siyahını mənasız edir.",
        parts=_switches, answer=lambda p: f"WCU{{{switch_puzzle(p)[0]}}}",
        answer_format="WCU{A-dan J-yə 10 rəqəm}, məsələn WCU{0101010101}",
    ),
)  # fmt: skip
