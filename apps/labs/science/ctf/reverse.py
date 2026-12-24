"""CTF — tərs mühəndislik: mənbə kodu və kiçik assembler siyahısı. Kod icra OLUNMUR, yalnız oxunur."""

from __future__ import annotations

from .base import Challenge, Puzzle


def _check(p: Puzzle) -> list[dict]:
    add = p.rng().randrange(3, 20)
    numbers = [ord(c) + add for c in reversed(p.flag)]
    body = (
        f"GIZLI = {numbers}\n\n"
        "def yoxla(parol):\n"
        "    netice = []\n"
        "    for herf in reversed(parol):\n"
        f"        netice.append(ord(herf) + {add})\n"
        "    return netice == GIZLI\n\n"
        'if yoxla(input("Parol: ")):\n'
        '    print("Xos geldiniz!")\n'
        "else:\n"
        '    print("Sehv parol")\n'
    )
    return [{"kind": "code", "label": "giris.py", "body": body}]


def _license(p: Puzzle) -> list[dict]:
    rng = p.rng()
    mask, step = rng.randrange(17, 120), rng.randrange(2, 8)
    numbers = [(ord(c) ^ mask) + i * step for i, c in enumerate(p.flag)]
    body = (
        f"const LISENZIYA = [{', '.join(map(str, numbers))}];\n\n"
        "function duzgundur(acar) {\n"
        "  if (acar.length !== LISENZIYA.length) return false;\n"
        "  for (let i = 0; i < acar.length; i++) {\n"
        f"    const deyer = (acar.charCodeAt(i) ^ {mask}) + i * {step};\n"
        "    if (deyer !== LISENZIYA[i]) return false;\n"
        "  }\n"
        "  return true;\n"
        "}\n"
    )
    return [{"kind": "code", "label": "lisenziya.js", "body": body}]


def _machine(p: Puzzle) -> list[dict]:
    rng = p.rng()
    key, step, add = rng.randrange(20, 200), rng.randrange(3, 40), rng.randrange(1, 60)
    memory, k = [], key
    for ch in p.flag.encode():
        memory.append(((ch ^ k) + add) & 0xFF)
        k = (k + step) & 0xFF
    listing = (
        f"        MOV   i, 0\n"
        f"        MOV   k, 0x{key:02X}\n"
        "DOVR:   LOAD  a, giris[i]\n"
        "        XOR   a, k\n"
        f"        ADD   a, 0x{add:02X}\n"
        "        AND   a, 0xFF\n"
        "        CMP   a, yaddas[i]\n"
        "        JNE   SEHV\n"
        f"        ADD   k, 0x{step:02X}\n"
        "        AND   k, 0xFF\n"
        "        INC   i\n"
        f"        CMP   i, {len(memory)}\n"
        "        JL    DOVR\n"
        '        PRINT "Duzgundur"\n'
        "        HALT\n"
        'SEHV:   PRINT "Sehv"\n'
        "        HALT\n"
    )
    return [
        {"kind": "code", "label": "yoxlama.asm", "body": listing},
        {"kind": "text", "label": "yaddas (hex)", "body": bytes(memory).hex(" ")},
    ]


CHALLENGES = (
    Challenge(
        id="check", category="reverse", level=1, title="Parol kodun içindədir", word="kod",
        story="Proqram parolu yoxlayır, parol isə kodun özündə ədədlər şəklində yazılıb. Kodu işlətmədən oxuyun.",
        hints=("Yoxlama iki iş görür: parolu tərsinə çevirir və hər hərfin koduna sabit ədəd əlavə edir.",
               "Geri qayıtmaq üçün əməlləri tərsinə və əks ardıcıllıqla edin: əvvəl çıxın, sonra çevirin.",
               "Kod otağında: print(''.join(chr(x - N) for x in reversed(GIZLI))) — N kodda yazılan ədəddir."),
        why="Proqram istifadəçinin kompüterindədirsə, içindəki sirri də onundur: ədədlərə çevirmək yalnız ləngidir.",
        protect="Parolu kodda saxlamayın. Yoxlama serverdə, parolun yavaş heşi (Argon2, bcrypt) ilə aparılmalıdır.",
        parts=_check,
    ),
    Challenge(
        id="license", category="reverse", level=2, title="Lisenziya açarı", word="acar",
        story="Saytdakı skript lisenziya açarını brauzerdə yoxlayır. Skripti oxuyub düzgün açarı hesablayın.",
        hints=("Hər hərfin yoxlaması ayrıdır, ona görə açarı hərf-hərf tapmaq olar.",
               "Tənliyi tərsinə yazın: əvvəl i · addım çıxılır, sonra XOR edilir.",
               "XOR öz tərsidir: hərf = (LISENZIYA[i] − i · addım) ^ maska. Kod otağında bir dövr kifayətdir."),
        why="Brauzerə gedən hər skript oxuna bilər. Orada verilən «icazə» yalnız görünüşdür.",
        protect="İcazə və ödəniş yoxlamasını həmişə serverdə edin; brauzerdəki yoxlama yalnız rahatlıq üçündür.",
        parts=_license,
    ),
    Challenge(
        id="machine", category="reverse", level=3, title="Kiçik maşın", word="masin",
        story="Mənbə kodu yoxdur, yalnız uydurma prosessorun əmrləri və yaddaşı var. Hansı giriş «Düzgündür» verər?",
        hints=("Dövrün bir addımını sözlə yazın: a = giriş[i], XOR k, üstəgəl sabit, yaddaşla müqayisə.",
               "k hər addımda sabit qədər artır və 256-dan sonra sıfırdan başlayır (AND 0xFF).",
               "Tərsi: hərf = ((yaddas[i] − əlavə) & 0xFF) ^ k; sonra k = (k + addım) & 0xFF."),
        why="Əmrlər siyahısı mənbə kodu qədər danışandır: dəyişənlərin adı itir, məntiq isə qalır.",
        protect="Alqoritmin gizliliyinə yox, açarın gizliliyinə güvənin (Kerkhoffs prinsipi).",
        parts=_machine,
    ),
)  # fmt: skip
