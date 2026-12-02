"""İdxalda KOD sətirləri — sətir sonu və girinti itməsin (sahib 2026-12-03: «kod bitişik olur»).

Mətn yapışdırma, Word/PDF yükləmə və yazılı blok yollarının ortaq köməkçiləri. Kod meyarı
``core.code_text.is_code_line`` — göstərmədə (``render_code_text``) işlənən «güclü» əlamətlərin EYNİSİ,
ona görə parserin «kod» saydığı sətir tələbəyə də kod bloku kimi görünür.
"""

from __future__ import annotations

import re

from core.code_text import is_code_line

#: Girintili sətir: tab və ya ən azı 2 boşluq (``core.code_text._INDENTED`` ilə eyni hədd).
_INDENTED_RE = re.compile(r"^(?:\t| {2,})\S")
#: Sətir əvvəlindəki sual/variant etiketi («5.», «B)», «*C)») — kod yoxlaması etiketsiz mətnə aparılır.
_LABEL_PREFIX_RE = re.compile(r"^\s*(?:[*+]?\s*[A-Ea-e]\s*[\)\.]|\d{1,4}\s*[\)\.])\s+")
#: ``` ``` ``` çəpəri (istəyə bağlı dil adı ilə) — içindəki sətirlər həmişə koddur.
FENCE_RE = re.compile(r"^\s*```")


def is_indented(line: str | None) -> bool:
    """Sətir girintili başlayırmı (NBSP də boşluq sayılır — Word-dən gələn kod)."""
    return bool(_INDENTED_RE.match((line or "").replace(" ", " ")))


def looks_like_code(line: str | None) -> bool:
    """Etiket («B)», «5.») atıldıqdan sonra sətir kod kimidirmi."""
    return is_code_line(_LABEL_PREFIX_RE.sub("", line or "", count=1))


def clean_code_line(raw: str | None) -> str:
    """Kod sətri: NBSP → boşluq, tab → 4 boşluq, sağdakı boşluq atılır; girinti və daxili boşluqlar QALIR."""
    return (raw or "").replace(" ", " ").expandtabs(4).rstrip()


def dedent_lines(lines: list[str]) -> list[str]:
    """Ortaq sol girintini at (``textwrap.dedent`` kimi) — kodun NİSBİ girintisi qalır, bütöv sürüşmə yox."""
    widths = [len(line) - len(line.lstrip(" \t")) for line in lines if line.strip()]
    cut = min(widths) if widths else 0
    return [line[cut:] for line in lines] if cut else list(lines)


def join_code_aware(lines: list[str]) -> str:
    """Sətirləri birləşdir: adi mətn boşluqla (əvvəlki kimi), kod / girintili sətir (və ondan sonrakı) sətir sonu ilə."""
    out = ""
    prev_code = False
    for line in lines:
        code = looks_like_code(line) or is_indented(line)
        if not out:
            out = line.strip()
        elif code or prev_code:
            out = f"{out}\n{line.rstrip()}"
        else:
            out = f"{out} {line.strip()}"
        prev_code = code
    return out


__all__ = ["FENCE_RE", "clean_code_line", "dedent_lines", "is_indented", "join_code_aware", "looks_like_code"]
