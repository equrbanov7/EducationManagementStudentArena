"""Açıq (sərbəst mətn) sualların avtomatik təhlili — sahib 2026-12-05.

«Açıq sualdan statistika çıxarmaq çox çətindir, hər cavabı tək-tək oxumaq lazımdır» — bu modul hər
mətn sualı üçün yığcam xülasə qurur: əsas mövzular (klasterlər), şikayət / təklif / razılıq bölgüsü,
hər mövzuya 2–3 nümunə sitat və qısa nəticə. Xarici NLP / süni intellekt YOXDUR (yeni paket yoxdur,
cavablar heç bir xarici xidmətə getmir) — deterministik, təmiz Python:

1. **Normallaşdırma** — Azərbaycan registri, ASCII qatlanması (``survey_text_lexicon.fold``:
   «yeməkxana» = «yemekxana»), stop-sözlər, yüngül şəkilçi kəsimi + 7 hərflik kök (aqlütinativ dil
   üçün sadə və dayanıqlı «prefiks kökü»).
2. **Xüsusiyyətlər** — hər cavab: lüğət mövzuları (sinonimlər bir mövzu — ``CONCEPTS``) + digər
   sözlərin kökləri. «Yoxdur», «heç nə» kimi cavablar «fikir bildirməyib» sayılır, təhlilə düşmür.
3. **Klasterləşdirmə** — acgöz (greedy) örtük: hər addımda hələ örtülməmiş cavabların ən çoxunu
   tutan söz/mövzu lövbər seçilir; demək olar ki, həmişə onunla birgə işlənən sözlər (≥ 60 %) eyni
   mövzuya birləşdirilir. Nəticə sıra-asılı deyil (bərabərlikdə açarla qırılır).
4. **Ton** — qayda əsaslı lüğət: şikayət («zəif», «işləmir», «yoxdur», «yaxşı deyil»), təklif
   («-sın/-sin», «-malı», «olardı», «lazımdır»), razılıq («əla», «razıyam», «təşəkkür»). Bir cavab
   həm şikayət, həm təklif ola bilər (faizlər üst-üstə düşə bilər).

ANONİMLİK (``survey_results`` qaydaları ilə eyni):
* Anonim sorğuda hər mövzu / ton / «digər» xanası yalnız ``≥ k`` cavab olanda görünür; süzgəc
  (fakültə / kurs …) aktivdirsə, eyni xananın süzülməmiş sayından fərq 0 və ya ``≥ k`` olmalıdır
  (``complement_ok``) — çıxma ilə kiçik qrup açılmır.
* Faizlər anonim sorğuda 5-ə yuvarlaq, saylar səbətlə (``count_bucket``); qrafik zolağı yuvarlaq
  faizdən qurulur (dəqiq say nisbətini açmır).
* Sitatlar identifikatorsuzdur, sırası göndəriş sırası deyil (gizli açarlı HMAC); e-poçt, telefon,
  link, @ad və rəqəm-hərf qarışıq kodlar (FIN, tələbə nömrəsi) «•••» ilə örtülür. Xam mətnlər onsuz da
  eyni kartda göstərilir — sitat yeni məlumat açmır, yalnız seçir.
"""

from __future__ import annotations

import hashlib
import hmac
import math
import re
from collections import Counter
from dataclasses import dataclass

from django.conf import settings

from .analytics_guard import complement_ok, count_bucket, round5
from .analytics_text import STOPWORDS_AZ, normalize
from .survey_text_lexicon import (
    COMPLAINT_SUFFIXES,
    COMPLAINT_WORDS,
    CONCEPTS,
    GENERIC,
    GENERIC_PREFIXES,
    NEGATORS,
    PRAISE_WORDS,
    SILENT,
    SUFFIX_EXCEPTIONS,
    SUGGESTION_SUFFIXES,
    SUGGESTION_WORDS,
    fold,
)

#: Təhlil üçün minimum mətn sayı (az cavabda xam siyahı kifayətdir).
MIN_TEXTS = 8
#: Bir sual üzrə təhlilə daxil olan mətnlərin tavanı (CPU sərhədi).
ANALYSIS_CAP = 10000
MAX_THEMES = 10
#: Lüğətdən kənar (sərbəst söz) mövzuların tavanı — konkret lüğət mövzuları önə keçir.
MAX_FREE_THEMES = 3
QUOTES_PER_THEME = 3
QUOTE_CHARS = 180
#: Mövzunun minimal payı (cavabların 1 %-i) və birgə işlənmə həddi (birləşdirmə üçün).
MIN_SHARE = 0.01
ABSORB_RATIO = 0.6
#: Cavabların bu payından çoxunda keçən açar «hər şey haqqında»dır — mövzu sayılmır (sahib 2026-12-05).
GENERAL_SHARE = 0.4
#: Bu qədər üst-üstə düşən iki lüğət mövzusu bir sətrə birləşir.
TWIN_RATIO = 0.8
TONES = ("complaint", "suggestion", "praise")

_TOKEN_RE = re.compile(r"[^\W\d_]+(?:-[^\W\d_]+)*", re.UNICODE)
_STOP = frozenset(fold(word) for word in STOPWORDS_AZ)
_SUFFIXES = tuple(
    sorted(
        (
            "larimizin lerimizin larinin lerinin larimiz lerimiz lariniz leriniz larinda lerinde larindan "
            "lerinden larina lerine larini lerini larin lerin lari leri lara lere lar ler dakilar dekiler "
            "daki deki dan den tan ten nin nun dir dur miz niz da de ta te in un si su ni nu na ne ya ye"
        ).split(),
        key=len,
        reverse=True,
    )
)
_STEM_LEN = 7
_SCRUB = (
    re.compile(r"https?://\S+|www\.\S+", re.IGNORECASE),
    re.compile(r"\S+@\S+\.\S+"),
    re.compile(r"@\w+"),
    re.compile(r"\+?\d[\d\s\-()]{5,}\d"),
    re.compile(r"\b(?=\w*\d)(?=\w*[^\W\d_])\w{5,12}\b"),
    re.compile(r"\b\d{4,}\b"),
)


# ── Mətn → xüsusiyyətlər ───────────────────────────────────────────────────


def stem(token) -> str:
    """Qatlanmış söz → kök: ən çox 3 şəkilçi kəsimi (kök ≥ 3–4 hərf), sonra 7 hərflik prefiks."""
    word = token
    for _ in range(3):
        for suffix in _SUFFIXES:
            if word.endswith(suffix) and len(word) - len(suffix) >= (3 if len(suffix) >= 3 else 4):
                word = word[: -len(suffix)]
                break
        else:
            break
    return word[:_STEM_LEN]


_CONCEPT_CACHE: dict = {}


def _prefix_match(token, prefix) -> bool:
    """≤ 3 hərfli və «=» ilə başlayan açar yalnız TAM sözlə, qalanları başlanğıcla uyğunlaşır."""
    if prefix.startswith("="):
        return token == prefix[1:]
    return token == prefix if len(prefix) <= 3 else token.startswith(prefix)


def concept_of(token):
    """Qatlanmış söz → lüğət mövzusunun açarı və ya ``None`` (keşlə)."""
    if token in _CONCEPT_CACHE:
        return _CONCEPT_CACHE[token]
    found = None
    for key, _label, prefixes in CONCEPTS:
        if any(_prefix_match(token, prefix) for prefix in prefixes):
            found = key
            break
    _CONCEPT_CACHE[token] = found
    return found


def _suffix_tone(token, suffixes) -> bool:
    return len(token) >= 5 and token not in SUFFIX_EXCEPTIONS and token.endswith(suffixes)


def _is_suggestion(token) -> bool:
    return token in SUGGESTION_WORDS or _suffix_tone(token, SUGGESTION_SUFFIXES)


def _is_complaint(token) -> bool:
    return token in COMPLAINT_WORDS or _suffix_tone(token, COMPLAINT_SUFFIXES)


def _tone_marked(token) -> bool:
    return token in PRAISE_WORDS or token in NEGATORS or _is_suggestion(token) or _is_complaint(token)


def tones_of(tokens) -> frozenset:
    """Qatlanmış sözlər → ``{"complaint", "suggestion", "praise"}`` alt-çoxluğu (qayda əsaslı).

    İnkar əvvəlki sözü çevirir: «yaxşı deyil» → şikayət (tərif deyil), «problem yoxdur» → heç biri.
    """
    complaint_at, praise_at = set(), set()
    suggestion = False
    for index, token in enumerate(tokens):
        previous = tokens[index - 1] if index else ""
        if index and token in NEGATORS:
            if previous in PRAISE_WORDS:
                praise_at.discard(index - 1)
                complaint_at.add(index)
                continue
            if previous in COMPLAINT_WORDS and previous not in NEGATORS:
                complaint_at.discard(index - 1)
                continue
        if token in PRAISE_WORDS:
            praise_at.add(index)
        if _is_suggestion(token):
            suggestion = True
        if _is_complaint(token):
            complaint_at.add(index)
    found = set()
    if complaint_at:
        found.add("complaint")
    if suggestion:
        found.add("suggestion")
    if praise_at:
        found.add("praise")
    return frozenset(found)


@dataclass(frozen=True)
class Doc:
    text: str
    silent: bool
    anchors: frozenset  # mövzu lövbəri ola bilən açarlar
    terms: frozenset  # bütün açarlar (ton sözləri də — mövzunun çipləri üçün)
    tones: frozenset


def analyse_text(text, surfaces=None) -> Doc:
    """Bir cavabın xüsusiyyətləri. ``surfaces`` (``{açar: Counter(səth forması)}``) doldurulur."""
    words = _TOKEN_RE.findall(normalize(mask(text)))
    folded = [fold(word) for word in words]
    meaningful = [token for token in folded if token not in _STOP and token not in SILENT]
    if not meaningful:
        return Doc(text, True, frozenset(), frozenset(), frozenset())
    anchors, terms = set(), set()
    for word, token in zip(words, folded, strict=True):
        if len(token) < 3 or token in _STOP or token in SILENT:
            continue
        concept = concept_of(token)
        if concept:
            key = "c:" + concept
        else:
            root = stem(token)
            if root in GENERIC or token in GENERIC or len(root) < 3 or token.startswith(GENERIC_PREFIXES):
                continue
            key = "t:" + root
        terms.add(key)
        if concept or not _tone_marked(token):
            anchors.add(key)
        if surfaces is not None and not concept:
            surfaces.setdefault(key, Counter())[word] += 1
    return Doc(text, False, frozenset(anchors), frozenset(terms), tones_of(folded))


# ── Klasterləşdirmə ────────────────────────────────────────────────────────


def _index(docs, attr) -> dict:
    index: dict = {}
    for position, doc in enumerate(docs):
        for key in getattr(doc, attr):
            index.setdefault(key, set()).add(position)
    return index


def concept_themes(docs, *, support, content) -> list:
    """Lüğət mövzuları — hər biri ayrıca (bir cavab bir neçə mövzuda ola bilər), ən böyüyü birinci.

    Sahib 2026-12-05: acgöz örtük ən geniş mövzuya (məs. «dərslər», 70 %) bütün cavabları verib konkret
    şikayətləri (yeməkxana, siqaret, qayıb …) gizlədirdi. İndi hər konkret mövzu öz payı ilə görünür;
    cavabların ``GENERAL_SHARE``-dən çoxunda keçən mövzu heç nə demədiyi üçün buraxılır.
    """
    ceiling = GENERAL_SHARE * max(content, 1)
    themes = [
        {"keys": {key}, "members": set(members)}
        for key, members in _index(docs, "anchors").items()
        if key.startswith("c:") and support <= len(members) <= ceiling
    ]
    themes.sort(key=lambda theme: (-len(theme["members"]), sorted(theme["keys"])))
    merged: list = []
    for theme in themes:
        # Demək olar ki, həmişə birgə keçən iki mövzu («korpusun qarşısında siqaret») bir sətirdir.
        twin = next((kept for kept in merged if _jaccard(kept["members"], theme["members"]) >= TWIN_RATIO), None)
        if twin:
            twin["keys"] |= theme["keys"]
            twin["members"] |= theme["members"]
        else:
            merged.append(theme)
    return merged[:MAX_THEMES]


def _jaccard(left, right) -> float:
    return len(left & right) / len(left | right) if left or right else 0.0


def cluster(docs, *, support, skip=frozenset(), content=None, limit=MAX_THEMES) -> list:
    """Lüğətdən kənar sözlər üzrə acgöz örtük — ``[{"keys": set, "members": set}]``, ən böyüyü birinci.

    ``skip`` — artıq lüğət mövzusuna düşmüş cavablar (onlar yenidən sayılmır); ``content`` verilibsə,
    cavabların ``GENERAL_SHARE``-dən çoxunda keçən söz lövbər ola bilməz.
    """
    anchors = {key: members for key, members in _index(docs, "anchors").items() if not key.startswith("c:")}
    ceiling = GENERAL_SHARE * content if content else float("inf")
    candidates = {key: members for key, members in anchors.items() if support <= len(members) <= ceiling}
    uncovered = {position for position, doc in enumerate(docs) if doc.anchors and position not in skip}
    min_gain = max(2, math.ceil(support / 2))
    themes = []
    while candidates and len(themes) < limit:
        best = min(candidates, key=lambda key: (-len(candidates[key] & uncovered), -len(candidates[key]), key))
        if len(candidates[best] & uncovered) < min_gain:
            break
        members = set(candidates.pop(best))
        keys = {best}
        for key in sorted(anchors):
            if key in keys or len(anchors[key]) < 2 or len(anchors[key]) > len(members):
                continue
            if len(anchors[key] & members) >= ABSORB_RATIO * len(anchors[key]):
                keys.add(key)
                members |= anchors[key]
                candidates.pop(key, None)
        uncovered -= members
        themes.append({"keys": keys, "members": members})
    themes.sort(key=lambda theme: (-len(theme["members"]), sorted(theme["keys"])))
    return themes


# ── Təqdimat ───────────────────────────────────────────────────────────────


_CONCEPT_LABELS = {key: label for key, label, _prefixes in CONCEPTS}


def label_of(key, surfaces) -> str:
    if key.startswith("c:"):
        return _CONCEPT_LABELS.get(key[2:], key[2:])
    forms = surfaces.get(key)
    return forms.most_common(1)[0][0] if forms else key[2:]


def short_label(key, surfaces) -> str:
    return normalize(label_of(key, surfaces).split(" / ")[0]) if key.startswith("c:") else label_of(key, surfaces)


def mask(text) -> str:
    """E-poçt, telefon, link, @ad, FIN / nömrə kimi parçaları «•••» ilə örtür (sitat da, çiplər də)."""
    clean = " ".join(str(text or "").split())
    for pattern in _SCRUB:
        clean = pattern.sub("•••", clean)
    return clean


def scrub(text) -> str:
    """Sitat: :func:`mask` + uzunluq həddi."""
    clean = mask(text)
    if len(clean) > QUOTE_CHARS:
        clean = clean[:QUOTE_CHARS].rsplit(" ", 1)[0].rstrip(",.;:-") + "…"
    return clean


def _stable(salt, text) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{salt}:{text}".encode(), hashlib.sha256).hexdigest()


def _quotes(docs, positions, keys, salt) -> list:
    def rank(position):
        doc = docs[position]
        length = len(doc.text.strip())
        fit = 0 if 25 <= length <= 220 else (1 if length < 25 else 2)
        return (-len(doc.terms & keys), fit, _stable(salt, doc.text))

    seen, quotes = set(), []
    for position in sorted(positions, key=rank):
        quote = scrub(docs[position].text)
        marker = fold(quote)
        if not quote or marker in seen:
            continue
        seen.add(marker)
        quotes.append(quote)
        if len(quotes) >= QUOTES_PER_THEME:
            break
    return quotes


class _Guard:
    """Anonim sorğuda xananın görünməsi: ``≥ k`` və süzgəcdə tamamlayıcı fərq 0 / ``≥ k``."""

    def __init__(self, *, anonymous, k, total, baseline_docs):
        self.anonymous, self.k, self.total = anonymous, k, total
        self.baseline = baseline_docs

    def ok(self, count, baseline_count=None) -> bool:
        if not self.anonymous:
            return True
        if count == 0 and self.baseline is None:
            return True
        return complement_ok(count, self.k, baseline_count if self.baseline is not None else None)

    def pct(self, count):
        if not self.total:
            return 0, "0"
        if self.anonymous:
            value = round5(count / self.total)
            return value, ("<5" if value == 0 and count else str(value))
        value = round(100.0 * count / self.total)
        return value, str(value)

    def count_label(self, count) -> str:
        return count_bucket(count) if self.anonymous else str(count)

    def cell(self, count, baseline_count=None) -> dict:
        if not self.ok(count, baseline_count):
            return {"hidden": True, "pct": 0, "pct_label": "", "count_label": ""}
        pct, label = self.pct(count)
        return {"hidden": False, "pct": pct, "pct_label": label, "count_label": self.count_label(count)}


def text_insights(texts, *, k=1, anonymous=False, baseline_texts=None, salt="") -> dict | None:
    """Sualın mətn cavabları → xülasə; cavab azdırsa ``None``.

    ``baseline_texts`` — süzgəc aktivdirsə eyni sualın SÜZÜLMƏMİŞ mətnləri (anonim sorğuda
    tamamlayıcı yoxlama üçün); ``salt`` — sitat sırasının HMAC duzu (sorğu + sual).
    """
    texts = [text for text in texts if str(text or "").strip()][:ANALYSIS_CAP]
    if len(texts) < max(MIN_TEXTS, k if anonymous else 0):
        return None
    surfaces: dict = {}
    docs = [analyse_text(text, surfaces) for text in texts]
    baseline = [analyse_text(text) for text in baseline_texts[:ANALYSIS_CAP]] if baseline_texts is not None else None
    total = len(docs)
    guard = _Guard(anonymous=anonymous, k=k, total=total, baseline_docs=baseline)
    content = sum(1 for doc in docs if not doc.silent)
    support = max(k if anonymous else 2, 2, math.ceil(MIN_SHARE * content))

    def base_count(predicate):
        return None if baseline is None else sum(1 for doc in baseline if predicate(doc))

    silent_n = total - content
    tones = []
    for tone in TONES:
        count = sum(1 for doc in docs if tone in doc.tones)
        tones.append({"key": tone, **guard.cell(count, base_count(lambda doc, t=tone: t in doc.tones))})
    neutral_n = sum(1 for doc in docs if not doc.silent and not doc.tones)
    neutral = guard.cell(neutral_n, base_count(lambda doc: not doc.silent and not doc.tones))
    silent = guard.cell(silent_n, base_count(lambda doc: doc.silent))

    anchor_df = {key: len(members) for key, members in _index(docs, "anchors").items()}
    themes, hidden_themes, covered, shown_keys = [], 0, set(), set()
    concepts = concept_themes(docs, support=support, content=content)
    in_concepts = set().union(*(theme["members"] for theme in concepts)) if concepts else set()
    free = cluster(docs, support=support, skip=in_concepts, content=content, limit=MAX_FREE_THEMES)
    found = sorted(concepts + free, key=lambda theme: (-len(theme["members"]), sorted(theme["keys"])))
    for theme in found[:MAX_THEMES]:
        keys, members = theme["keys"], theme["members"]
        count = len(members)
        cell = guard.cell(count, base_count(lambda doc, keys=keys: bool(doc.anchors & keys)))
        if cell["hidden"]:
            hidden_themes += 1
            continue
        primary = members - covered
        covered |= members
        shown_keys |= keys
        tone_counts = Counter(tone for position in members for tone in docs[position].tones)
        dominant = next(
            (tone for tone, n in sorted(tone_counts.items(), key=lambda item: (-item[1], TONES.index(item[0]))) if n),
            "",
        )
        cooc = Counter(key for position in members for key in docs[position].terms if key not in keys)
        floor = max(2, math.ceil(0.15 * count))
        chips = [
            short_label(key, surfaces) for key, n in sorted(cooc.items(), key=lambda i: (-i[1], i[0])) if n >= floor
        ]
        anchor = min(keys, key=lambda key: (not key.startswith("c:"), -anchor_df.get(key, 0), key))
        concept_keys = sorted((key for key in keys if key.startswith("c:")), key=lambda key: (-anchor_df[key], key))
        themes.append(
            {
                "label": " · ".join(label_of(key, surfaces) for key in concept_keys) or label_of(anchor, surfaces),
                "terms": [short_label(key, surfaces) for key in sorted(keys - {anchor}) if not key.startswith("c:")][:3]
                + chips[:3],
                **cell,
                "tone": dominant,
                "tone_counts": {tone: tone_counts.get(tone, 0) for tone in TONES},
                "quotes": _quotes(docs, primary or members, keys, salt),
            }
        )
    other_n = sum(1 for position, doc in enumerate(docs) if doc.anchors and position not in covered)
    top_pct = max((theme["pct"] for theme in themes), default=0) or 1
    for theme in themes:
        theme["bar"] = round(100 * theme["pct"] / top_pct)
    leaders = {}
    for tone in TONES:
        best = max(themes, key=lambda theme, t=tone: theme["tone_counts"][t], default=None)
        if best and best["tone_counts"][tone] >= max(2, k if anonymous else 2):
            leaders[tone] = best["label"]
    for theme in themes:
        theme.pop("tone_counts")
    return {
        "total_label": guard.count_label(total),
        "themes": themes,
        "hidden_themes": hidden_themes,
        "tones": tones,
        "tones_visible": any(not tone["hidden"] for tone in tones),
        "neutral": neutral,
        "silent": silent,
        "other": (
            guard.cell(other_n, base_count(lambda doc: doc.anchors and not (doc.anchors & shown_keys)))
            if themes
            else {"hidden": True}
        ),
        "leaders": leaders,
        "anonymous": anonymous,
    }
