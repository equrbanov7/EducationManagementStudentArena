"""END_QUESTION formatının ETİKETSİZ bloku — sual sətri / variant sətirləri bölgüsü.

``_core.py`` 600 sətir tavanına çatdığı üçün ayrıldı (sahib 2026-12-03: kod sətirləri). Fasad
(``parsing/__init__``) bu adları ``_core`` vasitəsilə əvvəlki kimi ixrac edir.
"""

from apps.exams.constants import LABELS, QUESTION_RE

from .code_lines import is_indented, looks_like_code
from .extraction import JOINED_OPTION_BOUNDARY_RE


def _is_option_continuation(line: str) -> bool:
    if not line:
        return False
    return line[0].islower() or line[0] in ",;:-)]}"


def _coerce_unlabeled_options(option_lines: list[str]) -> list[str]:
    cleaned = [line.strip() for line in option_lines if line.strip()]
    if len(option_lines) <= len(LABELS):
        while len(cleaned) < len(LABELS):
            for idx in range(len(cleaned) - 1, -1, -1):
                parts = JOINED_OPTION_BOUNDARY_RE.split(cleaned[idx], maxsplit=1)
                if len(parts) == 2 and all(len(part.strip()) > 2 for part in parts):
                    cleaned[idx : idx + 1] = [parts[0].strip(), parts[1].strip()]
                    break
            else:
                break
        return cleaned

    options: list[str] = []
    total = len(option_lines)

    for idx, line in enumerate(option_lines):
        text = line.strip()
        if not text:
            continue

        remaining_lines = total - idx
        remaining_slots_after_new_option = len(LABELS) - len(options) - 1
        can_start_new_option = len(options) < len(LABELS) and remaining_lines - 1 >= remaining_slots_after_new_option

        if options and _is_option_continuation(text):
            options[-1] += " " + text
        elif can_start_new_option:
            options.append(text)
        elif options:
            options[-1] += " " + text

    return options[: len(LABELS)]


def _question_line_index(lines: list[str]) -> int:
    last_possible_question_index = max(0, len(lines) - len(LABELS))
    for idx in range(last_possible_question_index, -1, -1):
        line = lines[idx]
        if QUESTION_RE.match(line) or "?" in line:
            return idx
    if len(lines) > len(LABELS):
        return len(lines) - len(LABELS) - 1
    return 0


def _looks_like_question_prompt(line: str) -> bool:
    text = (line or "").strip()
    if not text:
        return False

    lower = text.lower()
    question_markers = (
        "?",
        ":",
        # az
        "hansı",
        "hansıdır",
        "hansidir",
        "nədir",
        "nedir",
        "nəyi",
        "neyi",
        "kimdir",
        "harada",
        "necə",
        "nece",
        "aiddir",
        "aid edilir",
        "istifadə",
        "istifade",
        "aşağıdakı",
        "asagidaki",
        # en
        "which",
        "what",
        "following",
        # ru
        "какой",
        "какая",
        "какое",
        "которы",
        "что такое",
        "является",
        "следующ",
        # tr
        "hangisi",
        "aşağıdaki",
        "nelerdir",
    )
    return any(marker in lower for marker in question_markers)


def _split_unlabeled_question_and_options(lines: list[str], q_idx: int) -> tuple[list[str], list[str]]:
    question_lines = [lines[q_idx]]
    option_start = q_idx + 1

    while option_start < len(lines) and len(lines) - option_start > len(LABELS):
        candidate = lines[option_start]
        # Sahib 2026-12-03: sualın kod nümunəsi (kod / girintili sətir) variant sayılmır — sual mətninə qoşulur.
        if not (_looks_like_question_prompt(candidate) or looks_like_code(candidate) or is_indented(candidate)):
            break
        question_lines.append(candidate)
        option_start += 1

    return question_lines, lines[option_start:]


__all__ = [
    "_coerce_unlabeled_options",
    "_is_option_continuation",
    "_looks_like_question_prompt",
    "_question_line_index",
    "_split_unlabeled_question_and_options",
]
