"""Yolkanın qaydaları: mövsüm, oyuncaqlar, ortalamaya görə pillələr, rənglər, yolkanın forması və ulduz.

Server tərəfdəki TƏK mənbə buradır; brauzer yalnız göstərir. Pillələr qiymət şkalasının hədləri ilə üst-üstə düşür
(51 — E, 71 — C, 81 — B, 91 — A). Ortalama sistemin ÜMG-sidir (``apps.registrar.public.student_averages``).

ULDUZ. Onu yalnız ən yüksək ortalamalı tələbə taxır. Sıra: ÜMG yüksək olan → bərabərdirsə ÜMG-yə düşən krediti çox
olan → bu da bərabərdirsə həmin tələbələrin HAMISI haqlıdır və ulduzu ilk taxan saxlayır (bazada mövsümə bir ulduz).
Bir-iki fənlə təsadüfi «100» olmasın deyə ən azı :data:`STAR_MIN_CREDITS` kredit tələb olunur. Taxılan ulduz
mövsümün sonuna qədər qalır (sonradan ortalamalar dəyişsə də).
"""

from __future__ import annotations

from datetime import date

from django.conf import settings
from django.utils import timezone
from django.utils.translation import pgettext_lazy

from core import runtime_settings
from core.runtime_settings_labs import KEY_YOLKA_ENABLED

from ..models.yolka import GRID

CTX = "labs.yolka"

#: Sıra SABİTDİR — brauzerə oyuncaq bu siyahıdakı nömrəsi ilə gedir (yenisini yalnız sona əlavə edin).
KINDS = (
    "ball",
    "bell",
    "cane",
    "snowflake",
    "gift",
    "lantern",
    "pomegranate",
    "crystal",
    "heart",
    "cone",
    "candle",
    "mitten",
    "snowman",
    "icicle",
    "house",
    "buta",
)
KIND_LABELS = {
    "ball": pgettext_lazy(CTX, "Kürə"),
    "bell": pgettext_lazy(CTX, "Zınqırov"),
    "cane": pgettext_lazy(CTX, "Şirniyyat çubuğu"),
    "snowflake": pgettext_lazy(CTX, "Qar dənəciyi"),
    "gift": pgettext_lazy(CTX, "Hədiyyə qutusu"),
    "lantern": pgettext_lazy(CTX, "Fənər"),
    "pomegranate": pgettext_lazy(CTX, "Nar"),
    "crystal": pgettext_lazy(CTX, "Büllur ulduz"),
    "heart": pgettext_lazy(CTX, "Ürək"),
    "cone": pgettext_lazy(CTX, "Qoza"),
    "candle": pgettext_lazy(CTX, "Şam"),
    "mitten": pgettext_lazy(CTX, "Əlcək"),
    "snowman": pgettext_lazy(CTX, "Qar adamı"),
    "icicle": pgettext_lazy(CTX, "Buz salxımı"),
    "house": pgettext_lazy(CTX, "Evcik"),
    "buta": pgettext_lazy(CTX, "Buta"),
}
#: Tələbə pillələri: (ən az ÜMG, ad, oyuncaqlar). Hər pillə özündən aşağıdakıları da açır.
TIERS = (
    (0, pgettext_lazy(CTX, "Hamı üçün"), ("ball", "heart", "cone")),
    (51, pgettext_lazy(CTX, "Ortalama 51 və yuxarı"), ("bell", "cane", "candle", "mitten")),
    (71, pgettext_lazy(CTX, "Ortalama 71 və yuxarı"), ("snowflake", "gift", "snowman")),
    (81, pgettext_lazy(CTX, "Ortalama 81 və yuxarı"), ("lantern", "pomegranate", "icicle", "house")),
    (91, pgettext_lazy(CTX, "Ortalama 91 və yuxarı"), ("crystal", "buta")),
)
#: Müəllim və digər əməkdaşlara bütün oyuncaqlar açıqdır (sahib 2026-12-26).
STAFF_KINDS = KINDS
STAFF_LABEL = pgettext_lazy(CTX, "Əməkdaşlar üçün")

COLORS = ("red", "gold", "blue", "green", "violet", "silver")
COLOR_LABELS = {
    "red": pgettext_lazy(CTX, "Qırmızı"),
    "gold": pgettext_lazy(CTX, "Qızılı"),
    "blue": pgettext_lazy(CTX, "Mavi"),
    "green": pgettext_lazy(CTX, "Yaşıl"),
    "violet": pgettext_lazy(CTX, "Bənövşəyi"),
    "silver": pgettext_lazy(CTX, "Gümüşü"),
}

STAR_MIN_CREDITS = 30

# ── yolkanın forması (0…GRID toru) — TƏK mənbə: SVG (şablon) və brauzerin yoxlaması da bu rəqəmlərdən qurulur ────
#: Budaq qatları yuxarıdan aşağı: (təpənin y-i, ətəyin y-i, ətəyin yarım eni).
LAYERS = ((120, 340, 150), (230, 510, 220), (390, 690, 290), (560, 880, 370))
TREE_CENTER_X = GRID // 2
#: Ulduzun mərkəzi.
STAR_SPOT = (TREE_CENTER_X, 92)
#: Oyuncaq budağın lap kənarından və təpənin ucundan asılmır.
_EDGE, _TIP, _HEM = 14, 34, 8
_SCALLOPS = (5, 7, 9, 11)


def on_tree(x: int, y: int) -> bool:
    """Nöqtə budaq qatlarından birinin üstündədirmi."""
    for top, bottom, half in LAYERS:
        if top + _TIP <= y <= bottom - _HEM:
            if abs(x - TREE_CENTER_X) <= half * (y - top) / (bottom - top) - _EDGE:
                return True
    return False


def layer_paths() -> list[str]:
    """Hər qatın SVG ``d`` sətri (aşağıdan yuxarı — çəkilmə sırası): üçbucaq, ətəyi dalğalı (sallanan budaqlar)."""
    paths = []
    for (top, bottom, half), scallops in zip(LAYERS, _SCALLOPS):
        left, step = TREE_CENTER_X - half, 2 * half / scallops
        d = [f"M{TREE_CENTER_X} {top}L{TREE_CENTER_X + half} {bottom}"]
        for index in range(scallops, 0, -1):
            end = left + (index - 1) * step
            d.append(f"Q{round(end + step / 2)} {bottom + 34} {round(end)} {bottom}")
        paths.append("".join(d) + "Z")
    return paths[::-1]


def star_points(outer: int = 62, inner: int = 26) -> str:
    """Beşguşəli ulduzun SVG ``points`` sətri (mərkəz — :data:`STAR_SPOT`)."""
    from math import cos, pi, sin

    cx, cy = STAR_SPOT
    spots = []
    for index in range(10):
        radius, angle = (inner if index % 2 else outer), -pi / 2 + index * pi / 5
        spots.append(f"{round(cx + cos(angle) * radius, 1)},{round(cy + sin(angle) * radius, 1)}")
    return " ".join(spots)


def geometry() -> dict:
    """Brauzerin yer yoxlaması üçün — :func:`on_tree` ilə eyni rəqəmlər."""
    return {"layers": LAYERS, "inset": {"tip": _TIP, "hem": _HEM, "edge": _EDGE}, "kinds": KINDS, "colors": COLORS}


def tree_art() -> dict:
    """Yolkanın SVG-si üçün rəqəmlər — böyük otaq və ana səhifədəki blok eyni rəsmi çəkir."""
    return {
        "layers": layer_paths(),
        "lights": [{"x": x, "y": y, "tone": tone} for x, y, tone in lights()],
        "star": star_points(),
    }


def lights() -> list[tuple[int, int, int]]:
    """Girlyandın lampaları: ``(x, y, rəng nömrəsi)`` — hər qatda sallanan bir sıra."""
    found = []
    for number, (top, bottom, half) in enumerate(LAYERS):
        y0 = top + (bottom - top) * 0.72
        reach = half * (y0 - top) / (bottom - top) - 44
        count = 4 + number * 2
        for index in range(count):
            share = index / (count - 1)
            sag = 26 * (1 - (2 * share - 1) ** 2)
            found.append((round(TREE_CENTER_X - reach + 2 * reach * share), round(y0 - 14 + sag), (index + number) % 4))
    return found


# ── mövsüm ─────────────────────────────────────────────────────────────────────────────────────────────────────
def season(today: date | None = None) -> int | None:
    """Qarşılanan il: 1 dekabr – 31 yanvar arasında açıqdır, qalan vaxt ``None`` (yolka yığışdırılıb)."""
    today = today or timezone.localdate()
    if getattr(settings, "LAB_YOLKA_ALWAYS_OPEN", False):
        return today.year + 1 if today.month >= 7 else today.year
    if today.month == 12:
        return today.year + 1
    if today.month == 1:
        return today.year
    return None


def current_season() -> int | None:
    """Açıq mövsüm; söndürmə açarı bağlıdırsa və ya mövsüm deyilsə ``None``."""
    if not runtime_settings.get_bool(KEY_YOLKA_ENABLED):
        return None
    return season()


# ── pillələr ───────────────────────────────────────────────────────────────────────────────────────────────────
def student_kinds(average) -> tuple[str, ...]:
    """Tələbənin ortalamasına görə aça bildiyi oyuncaqlar; ortalaması hələ yoxdursa (``None``) yalnız birinci pillə."""
    value = -1.0 if average is None else float(average)
    allowed: list[str] = []
    for floor, _label, kinds in TIERS:
        if floor == 0 or value >= floor:
            allowed.extend(kinds)
    return tuple(allowed)


def allowed_kinds(*, student: bool, average=None) -> tuple[str, ...]:
    return student_kinds(average) if student else STAFF_KINDS


def leaders(scores: dict) -> frozenset:
    """Ulduza haqqı çatan tələbələr (``{tələbə_id: (ÜMG, kredit)}``-dən) — qayda modulun başındadır."""
    ranked = [
        (value, credits, student_id) for student_id, (value, credits) in scores.items() if credits >= STAR_MIN_CREDITS
    ]
    if not ranked:
        return frozenset()
    best = max(ranked)[:2]
    return frozenset(student_id for value, credits, student_id in ranked if (value, credits) == best)
