"""Sual/variant davam sətirlərinin birləşdirilməsi (sahib 2026-11-20: kod nümunəsi bir sətrə düşürdü)."""

from __future__ import annotations

import re

from core.code_text import is_code_line

from .code_lines import is_indented

#: Tək etiket sətri («A)» / «*B.») — variant mətni (kod) NÖVBƏTİ sətirlərdədir (sahib 2026-11-20, sual 63).
_BARE_OPTION_RE = re.compile(r"^\s*([*+])?\s*([A-E])\s*[\)\.]\s*$")


def _join_line(base: str, line: str) -> str:
    """Sual/variant davam sətri — SƏTİR SONU və girinti saxlanılır (sahib 2026-11-20: kod nümunəsi birləşirdi).

    Göstərmə ``core.code_text.render_code_text`` (kod bloku + ``pre-wrap``) sətirləri alt-alta saxlayır; əvvəl
    burada boşluqla birləşdirildiyi üçün «values = [...]\nprint(values[2])» bir sətrə düşürdü.
    """
    line = line.rstrip()
    if not base.strip():
        return line.strip()
    return f"{base}\n{line}"


def _option_code_continues(base: str, line: str) -> bool:
    """Variant davamı KOD sətridir (sahib 2026-12-03): girintili, variant artıq çoxsətirli, ya da hər iki sətir kod.

    PDF-in sözü sətir sonunda kəsdiyi adi mətn (girintisiz, kod əlaməti yox) əvvəlki kimi boşluqla birləşir.
    """
    if not base:
        return False
    return is_indented(line) or "\n" in base or (is_code_line(base.rsplit("\n", 1)[-1]) and is_code_line(line))


def _join_option(current: dict, label: str, line: str) -> str:
    """Variant davamı: adi mətn boşluqla (əvvəlki kimi), tək «A)» etiketindən sonrakı / kod sətri sətir-sətir."""
    base = current["options"][label]
    if label in current.get("_block_options", ()) or _option_code_continues(base, line):
        return _join_line(base, line)
    return f"{base} {line.strip()}" if base else line.strip()


def _start_block_option(current: dict, line: str) -> str | None:
    """Tək «A)» sətri → boş variant açılır, kod növbəti sətirlərdən gəlir; etiketi qaytarır (yoxsa ``None``)."""
    m_bare = _BARE_OPTION_RE.match(line)
    if not m_bare:
        return None
    label = m_bare.group(2).upper()
    current["options"][label] = ""
    current.setdefault("_block_options", set()).add(label)
    if m_bare.group(1) and label not in current["correct"]:
        current["correct"].append(label)
    return label
