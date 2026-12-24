"""CTF — kriptoqrafiya: Sezar, qat-qat kodlaşdırma, XOR, Vijener, zəif RSA."""

from __future__ import annotations

import base64

from .base import Challenge, Puzzle


def shift_text(text: str, shifts) -> str:
    """Latın hərflərini növbə ilə ``shifts`` qədər irəli çəkir (hərf olmayan simvol açarı işlətmir)."""
    out, used = [], 0
    for ch in text:
        if ch.isascii() and ch.isalpha():
            start = 65 if ch.isupper() else 97
            ch = chr((ord(ch) - start + shifts[used % len(shifts)]) % 26 + start)
            used += 1
        out.append(ch)
    return "".join(out)


def _caesar(p: Puzzle) -> list[dict]:
    shift = p.rng().randrange(3, 24)
    text = f"Salam! Gorusumuz saat beside kitabxanada. Kecid kodu: {p.flag}"
    return [{"kind": "text", "label": "Tutulan məktub", "body": shift_text(text, [shift])}]


def _onion(p: Puzzle) -> list[dict]:
    inner = base64.b64encode(p.flag.encode()).decode()
    return [{"kind": "text", "label": "mesaj.txt", "body": base64.b64encode(inner.encode().hex().encode()).decode()}]


def _xor(p: Puzzle) -> list[dict]:
    key = p.rng().randrange(33, 250)
    text = f"Hesabat hazirdir. Arxivin parolu {p.flag} - hec kime gondermeyin."
    return [{"kind": "text", "label": "yaddas.hex", "body": bytes(b ^ key for b in text.encode()).hex(" ")}]


_KEYS = {
    "kitab": "Açar tələbənin çantasındadır: vərəqlənir, oxunur, 5 hərflidir.",
    "qelem": "Açar yazmaq üçündür, içində mürəkkəb olur, 5 hərflidir (ə yerinə e).",
    "derya": "Açar çaydan böyük, okeandan kiçik sudur, 5 hərflidir (ə yerinə e).",
    "bahar": "Açar Novruzla başlayan fəsildir, 5 hərflidir.",
}


def _vigenere(p: Puzzle) -> list[dict]:
    key = p.rng().choice(sorted(_KEYS))
    text = (
        "Bu metn bir nece esr evvel sinmaz sayilirdi. Sirri ondadir ki, eyni herf her defe basqa cur sifrelenir. "
        f"Lakin acar qisa olanda o tekrarlanir ve metni ele verir. Cavab budur: {p.flag}"
    )
    return [
        {"kind": "text", "label": "Şifrəli mətn", "body": shift_text(text, [ord(c) - 97 for c in key])},
        {"kind": "text", "label": "Kağızın arxasındakı qeyd", "body": _KEYS[key]},
    ]


def _is_prime(n: int) -> bool:
    return n > 1 and all(n % d for d in range(2, int(n**0.5) + 1))


def _rsa_numbers(p: Puzzle) -> tuple[int, int, list[int]]:
    rng, e, primes = p.rng(), 65537, []
    while len(primes) < 2:
        candidate = rng.randrange(600_001, 999_999, 2)
        if candidate not in primes and _is_prime(candidate) and (candidate - 1) % e:
            primes.append(candidate)
    n = primes[0] * primes[1]
    data = p.flag.encode()
    blocks = [int.from_bytes(data[i : i + 4], "big") for i in range(0, len(data), 4)]
    return n, e, [pow(m, e, n) for m in blocks]


def _rsa(p: Puzzle) -> list[dict]:
    n, e, blocks = _rsa_numbers(p)
    return [
        {"kind": "text", "label": "Açıq açar", "body": f"n = {n}\ne = {e}"},
        {"kind": "text", "label": "Şifrəli bloklar", "body": "\n".join(map(str, blocks))},
        {
            "kind": "text",
            "label": "Qeyd",
            "body": "Hər blok mətnin 4 baytıdır (böyük uc əvvəl), sonuncu qısa ola bilər.",
        },
    ]


CHALLENGES = (
    Challenge(
        id="caesar", category="crypto", level=1, title="Sezarın məktubu", word="sezar",
        story="İki yoldaş yazışmanı «gizlətmək» üçün hər hərfi əlifbada eyni qədər irəli çəkib. Mətni açın.",
        hints=("Latın əlifbasında 26 hərf var, deməli cəmi 25 mümkün sürüşdürmə qalır.",
               "«Alətlər» bölməsindəki «Sezar» bütün 25 variantı bir siyahıda göstərir.",
               "Düzgün variantda mətn «Salam!» sözü ilə başlayır, cavab isə WCU{ ilə."),
        why="Sezar şifrində açar yalnız 25 cür ola bilər. Hamısını yoxlamaq kompüterə bir an, insana bir neçə "
            "dəqiqə çəkir — ona görə bu şifr heç nəyi qorumur.",
        protect="Öz şifrinizi uydurmayın. Yazışma üçün uçdan-uca şifrələnən tətbiqlərdən, fayl üçün AES istifadə edin.",
        parts=_caesar,
    ),
    Challenge(
        id="onion", category="crypto", level=1, title="Soğan qatları", word="sogan",
        story="Mesaj «şifrələnib», amma əslində üç dəfə ardıcıl kodlaşdırılıb. Qatları bir-bir soyun.",
        hints=("Böyük-kiçik hərf, rəqəm qarışığı və bəzən sonda «=» — bu, Base64 görünüşüdür.",
               "Birinci qatdan sonra yalnız 0–9 və a–f qalır. Bu, onaltılıq (hex) yazılışdır.",
               "Ardıcıllıq: Base64 → hex → Base64."),
        why="Base64 və hex kodlaşdırmadır, şifrələmə deyil: açar yoxdur, istənilən adam geri çevirə bilər.",
        protect="Parolu və şəxsi məlumatı Base64 ilə «gizlətməyin». Həqiqi şifrələmə həmişə gizli açar tələb edir.",
        parts=_onion,
    ),
    Challenge(
        id="xor", category="crypto", level=2, title="Bir baytlıq sirr", word="xor",
        story="Proqram yaddaşından tapılan baytların hər biri eyni bir baytla XOR edilib. Mətni bərpa edin.",
        hints=("XOR tərsinədir: eyni açarla ikinci dəfə XOR edəndə ilkin mətn qayıdır.",
               "Açar bir baytdır, cəmi 256 variant var. «Alətlər» → «XOR» oxunan variantları seçib göstərir.",
               "Mətn «Hesabat» sözü ilə başlayır: birinci bayt XOR «H» (0x48) = açar."),
        why="Qısa açar təkrarlananda şifrin zəifliyi açıq qalır: variantlar azdır, mətnin bir hərfini bilmək isə açarı "
            "dərhal verir.",
        protect="Proqramın içində sabit açar saxlamayın. Hazır kitabxananın AES-GCM və ya ChaCha20 rejimini götürün.",
        parts=_xor,
    ),
    Challenge(
        id="vigenere", category="crypto", level=2, title="Vijener və unudulmuş açar", word="vijener",
        story="Bu şifrdə sürüşdürmə hər hərfdə açar sözə görə dəyişir. Açarı unudan adam özünə bir qeyd saxlayıb.",
        hints=("Qeyddəki tapmacanı tapın: açar kiçik latın hərfləri ilə yazılmış 5 hərfli sözdür.",
               "«Alətlər» → «Vijener»: mətni yapışdırın, açarı yazın, «Aç» seçin.",
               "Açar yalnız hərflərdə irəliləyir: rəqəm, boşluq və mötərizə açarı «işlətmir»."),
        why="Açar qısa olanda hər 5-ci hərf eyni sürüşdürmə ilə şifrələnir və mətn 5 ayrı Sezar şifrinə bölünür.",
        protect="Açarın yanında ona işarə edən qeyd saxlamayın; parolları parol menecerində tutun.",
        parts=_vigenere,
    ),
    Challenge(
        id="rsa", category="crypto", level=3, title="Kiçik RSA", word="rsa",
        story="Kimsə RSA-nı düzgün işlədib, amma n-i çox kiçik seçib. Açıq açar hamıya bəllidir — gizli açarı özünüz qurun.",
        hints=("RSA-nın gücü n = p · q hasilini vuruqlara ayırmağın çətinliyindədir. Bu n isə cəmi 12 rəqəmlidir.",
               "p-ni tapmaq üçün tək ədədlərə √n-ə qədər bölün: «Alətlər» → «RSA» və ya Kod otağında qısa Python.",
               "φ = (p−1)(q−1), d = e⁻¹ mod φ, hər blok üçün m = cᵈ mod n; m-i 4 bayta, sonra mətnə çevirin."),
        why="n kiçik olanda onu vuruqlara ayırmaq saniyələr çəkir və gizli açar açıq açardan hesablanır.",
        protect="RSA açarı ən azı 2048 bit olmalıdır, mətn isə birbaşa yox, OAEP doldurması ilə şifrələnməlidir.",
        parts=_rsa,
    ),
)  # fmt: skip
