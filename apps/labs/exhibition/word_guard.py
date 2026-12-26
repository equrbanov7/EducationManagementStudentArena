"""«Sərbəst otaq» divarının söz süzgəci — saf funksiya: baza, sorğu və istifadəçi bilmir.

``check(text)`` → :class:`Verdict`. Səbəb yalnız növdür (``Reason``); hansı sözün tutulduğu qaytarılmır.
Siyahılar ``word_guard_data.py``-dədir. Eyni mətn bir neçə «görünüşdə» yoxlanır: rəqəm və işarə ilə yazılmış hərf
(``s1k``), kiril/latın oxşarı, böyük ``I``-nın iki oxunuşu, hərflər arasına qoyulmuş nöqtə, ulduz və boşluq.
Süzgəc ideal deyil: üstüörtülü təhqiri, yeni jarqonu və mənanı tutmur; ona görə şikayət və moderator var.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from functools import lru_cache

from . import word_guard_data as data


class Reason:
    INSULT, HATE, VIOLENCE, CARE = "insult", "hate", "violence", "care"
    LINK, CONTACT, PERSONAL = "link", "contact", "personal"
    ALL = (INSULT, HATE, VIOLENCE, CARE, LINK, CONTACT, PERSONAL)


@dataclass(frozen=True)
class Verdict:
    ok: bool
    reason: str = ""


# ── normallaşdırma ───────────────────────────────────────────────────────
KEEP = set("əıöüşçğİёйƏÖÜŞÇĞЁЙәөүғҝҹһӘӨҮҒҜҸҺ")


def clean(text: str) -> str:
    """Göstəriləcək mətn: NFKC, görünməz və istiqamət dəyişən simvollar, üst-üstə yığılmış işarələr yoxdur."""
    text = unicodedata.normalize("NFKC", str(text or ""))
    text = "".join(" " if ch.isspace() else ch for ch in text)
    drop = ("Cc", "Cf", "Cs", "Co", "Cn", "Mn", "Me")
    text = "".join(ch for ch in text if unicodedata.category(ch) not in drop and ch not in "\u115f\u1160\u3164\u2800")
    return " ".join(text.split())


def _base(ch: str) -> str:
    return ch if ch in KEEP or ch.isascii() else unicodedata.normalize("NFD", ch)[0]


#: Oxşar hərflər: kiril ↔ latın.
_PAIRS = "аa еe оo рp сc уy хx кk мm тt вb нh іi ѕs јj әə өö үü һh ҹç ӏl ԁd ɡg ԛq ԝw"
TO_LATIN = str.maketrans({pair[0]: pair[1] for pair in _PAIRS.split()} | {"α": "a", "ο": "o", "ε": "e", "ι": "i"})
TO_CYRILLIC = str.maketrans(dict(zip("aeopcyxkmtbhunrg", "аеорсухкмтвнипгг", strict=True)))
LEET_LATIN = str.maketrans({**dict(zip("01345@$!€", "oieasasie", strict=True)), "7": "t", "9": "g"})
LEET_LATIN_L = str.maketrans({**dict(zip("01345@$|", "oleasasl", strict=True))})
LEET_CYRILLIC = str.maketrans(dict(zip("013469@$", "оизчбяас", strict=True)))


def _chunks(text: str, table) -> str:
    """Rəqəm yalnız içində hərf olan hissədə hərf sayılır (``2 + 2`` toxunulmaz qalır)."""
    return " ".join(part.translate(table) if any(ch.isalpha() for ch in part) else part for part in text.split(" "))


def _views(text: str) -> tuple[set[str], set[str]]:
    text = "".join(_base(ch) for ch in text)
    lowers = {text.replace("I", "ı").replace("İ", "i").lower(), text.replace("İ", "i").lower()}
    lowers = {low.replace("ё", "е") for low in lowers}
    latin = {low.translate(TO_LATIN) for low in lowers}
    latin |= {_chunks(low, table) for low in latin for table in (LEET_LATIN, LEET_LATIN_L)}
    cyrillic: set[str] = set()
    if any("Ѐ" <= ch <= "ӿ" for low in lowers for ch in low):
        cyrillic = {_mixed(low) for low in lowers}
        cyrillic |= {_mixed(_chunks(low, LEET_CYRILLIC)) for low in cyrillic}
    return latin, cyrillic


def _mixed(text: str) -> str:
    """İçində kiril hərfi olan sözün latın oxşarları kirilə çevrilir."""
    return " ".join(
        part.translate(TO_CYRILLIC) if any("Ѐ" <= ch <= "ӿ" for ch in part) else part for part in text.split(" ")
    )


# ── nümunələr ────────────────────────────────────────────────────────────
_LOOSE = {"ə": "[əe]", "ı": "[ıi]", "ö": "[öo]", "ü": "[üu]", "ş": "[şs]", "ç": "[çc]", "ğ": "[ğg]"}
_LETTER = r"[^\W\d_]"


def _pattern(word: str, *, allow: bool = False) -> str:
    strict = word.startswith("=")
    word, out = word.lstrip("="), []
    for match in re.finditer(r"\*|(\w)\1*", word):
        part = match.group()
        if part == "*":
            out.append(f"{_LETTER}*")
            continue
        ch = part[0]
        cls = "[ıi]" if allow and ch in "ıi" else ch if strict else _LOOSE.get(ch, ch)
        out.append(f"{cls}{{{len(part)}}}" if allow else f"{cls}{{{len(part)},}}")
    return "".join(out)


def _words(*sources: str) -> re.Pattern:
    parts = [_pattern(word) for source in sources for word in source.split()]
    return re.compile("|".join(parts) or r"(?!)")


def _phrases(source: str) -> re.Pattern:
    parts = [" ".join(_pattern(word) for word in line.split()) for line in source.strip().splitlines()]
    return re.compile(rf"(?:^| )(?:{'|'.join(parts) or '(?!)'})(?= |$)")


_ALLOWED = re.compile("|".join(_pattern(word, allow=True) for word in data.ALLOWED.split()))
#: Sıra vacibdir: özünə zərər birinci yoxlanır — ona danlaq yox, kömək mətni gedir.
_RULES = (
    (Reason.CARE, _words(data.CARE_LATIN, data.CARE_CYRILLIC), _phrases(data.CARE_PHRASES)),
    (Reason.HATE, _words(data.HATE_LATIN, data.HATE_CYRILLIC), _phrases(data.HATE_PHRASES)),
    (Reason.VIOLENCE, _words(data.VIOLENCE_LATIN, data.VIOLENCE_CYRILLIC), _phrases(data.VIOLENCE_PHRASES)),
    (Reason.INSULT, _words(data.INSULT_LATIN, data.INSULT_CYRILLIC), _phrases(data.INSULT_PHRASES)),
)

_TOKEN = re.compile(rf"{_LETTER}+")
_MASK = re.compile(rf"({_LETTER}+)([*#•×_]{{1,3}})({_LETTER}+)")
#: Ulduzla gizlədilmiş hərf(lər)in yerinə qoyulanlar.
_FILL_ONE = ("a", "e", "ə", "i", "ı", "o", "ö", "u", "ü", "а", "е", "и", "о", "у", "я")
_FILL_MORE = ("uc", "ik", "ля", "из", "уй", "it", "əhb")
#: İki tərəfi tək hərf olan yazı çox vaxt düsturdur (``g*t``, ``x*y``); yalnız bunlar açılır.
_SHORT_MASKED = {("s", "k"), ("х", "й"), ("х", "и")}


def _joined(view: str) -> set[str]:
    """Hərflər arasına işarə və ya boşluq qoyulmuş söz."""
    found = set()
    for chunk in view.split(" "):
        pieces = _TOKEN.findall(chunk)
        singles = all(len(piece) == 1 for piece in pieces)
        # «S.İ.Kərimov» inisialdır: nöqtəli yazılış yalnız hamısı tək hərfdirsə birləşdirilir.
        if len(pieces) > 1 and (singles or "." not in chunk) and sum(map(len, pieces)) > 2:
            found.add("".join(pieces))
        for left, mask, right in _MASK.findall(chunk):
            if len(mask) > 1 or len(left + right) > 2 or (left, right) in _SHORT_MASKED:
                found.update(f"{left}{fill}{right}" for fill in (_FILL_ONE if len(mask) == 1 else _FILL_MORE))
    pieces = view.split(" ")
    for start in range(len(pieces)):
        word, single = "", False
        for piece in pieces[start : start + 12]:
            if len(piece) > 2 or not piece.isalpha():
                break
            word, single = word + piece, single or len(piece) == 1
            # yalnız ən azı üç hərf və içində tək hərf: «s i k», «si k»; «bu nə» yox
            if len(word) > 2 and single:
                found.add(word)
    return found


def _word_reason(text: str) -> str:
    latin, cyrillic = _views(text)
    plain, tokens = set(), set()
    for view in latin | cyrillic:
        words = _TOKEN.findall(view)
        tokens.update(words)
        plain.add(" ".join(words))
        tokens |= _joined(view)
    tokens = {token for token in tokens if not _ALLOWED.fullmatch(token)}
    for reason, words, phrases in _RULES:
        if any(words.fullmatch(token) for token in tokens) or any(phrases.search(line) for line in plain):
            return reason
    return ""


# ── link, əlaqə, şəxsi məlumat ───────────────────────────────────────────
_LINK = re.compile(
    r"https?:|hxxp|www\s?\.|\b(?:t|wa|bit|fb|youtu)\.(?:me|ly|be|com)\b"
    r"|\b[a-z0-9][a-z0-9-]*\.(?:com|net|org|az|ru|tr|edu|info|gov|io|me|co|app|dev|link|xyz|tv|gg|uk|de|site|online)\b"
    r"(?!\w)|(?:nöqtə|noqte|\bdot|точка)\s+(?:com|net|ru)\b"
)
_NOT_LINK = re.compile(r"\b(?:asp|vb|ado)\.net\b|\b(?:node|vue|next|three)\.js\b")
_EMAIL = re.compile(r"[\w.+-]+\s?(?:@|\(at\)|\[at\])\s?[\w-]+\s?\.\s?\w{2,}|(?:^|\s)@[A-Za-z0-9_.]{4,}")
#: Rəqəm ardıcıllığı kimi görünən adi yazılar: tarix, illər, onluq kəsr, minliklər, ardıcıl sayma.
_PLAIN_NUMBERS = re.compile(
    r"(?<!\d)(?<!\d[\s.,-])(?:\d{1,2}[./-]\d{1,2}[./-](?:19|20)\d\d|(?:19|20)\d\d[./-]\d{1,2}[./-]\d{1,2}"
    r"|(?:1\d|2[01])\d\d(?:\s?[-–—/,]\s?|\s)(?:1\d|2[01])\d\d|\d{1,2}[.,]\d+|[1-9]\d{0,2}(?:[ ,.]000){1,4}"
    r"|1\s?2\s?3\s?4\s?5\s?6\s?7(?:\s?8(?:\s?9(?:\s?10)?)?)?)(?!\d)(?![\s-]\d{2})"
)
_DIGITS = re.compile(r"\d(?:[\s().\-–_/*]{0,3}\d){6,}")
_FIN = re.compile(r"(?<![A-Za-z0-9])[0-9A-HJ-NP-Za-hj-np-z]{7}(?![A-Za-z0-9])")
_FIN_WORD = re.compile(r"\bfin\b|\bfın\b|\bpin\b|\bпин\b")


def _looks_like_fin(text: str) -> bool:
    named = bool(_FIN_WORD.search(text.replace("İ", "i").lower()))
    for token in _FIN.findall(text):
        digits = sum(ch.isdigit() for ch in token)
        turns = sum(a.isdigit() != b.isdigit() for a, b in zip(token, token[1:], strict=False))
        if 0 < digits < 7 and (turns >= 2 or named):
            return True
    return False


def _contact_reason(text: str) -> str:
    if _EMAIL.search(text):
        return Reason.CONTACT
    if _LINK.search(_NOT_LINK.sub("x", text)) or _LINK.search(_NOT_LINK.sub("x", text.lower())) and "/" in text:
        return Reason.LINK
    numbers = re.sub(r"(?<=\d)[oOоО]|[oOоО](?=\d\d)", "0", text)
    match = _DIGITS.search(_PLAIN_NUMBERS.sub("x", numbers))
    if match:
        count = sum(ch.isdigit() for ch in match.group())
        return Reason.CONTACT if count <= 13 else Reason.PERSONAL
    return Reason.PERSONAL if _looks_like_fin(text) else ""


@lru_cache(maxsize=256)
def check(text: str) -> Verdict:
    text = clean(text)
    if any(ch in data.HATE_SIGNS for ch in text):
        return Verdict(False, Reason.HATE)
    if any(ch in data.INSULT_SIGNS for ch in text):
        return Verdict(False, Reason.INSULT)
    reason = _word_reason(text) or _contact_reason(text)
    return Verdict(not reason, reason)


def masked(text: str) -> str:
    """Jurnal üçün: rədd edilmiş yazıdakı telefon, FİN və ünvan oxunmur, yalnız forması qalır."""
    return re.sub(r"[A-Za-z0-9]", "•", re.sub(r"\d", "•", clean(text)))


__all__ = ["Reason", "Verdict", "check", "clean", "masked"]
