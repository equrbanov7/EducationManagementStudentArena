"""Bir cavabın oxunaqlı mətni (CSV ixracı və sahibin şəxsli görünüşü üçün ortaq)."""

from __future__ import annotations

from django.utils.translation import pgettext

from ..constants import CHOICE_KINDS, TEXT_KINDS, QuestionKind
from .answers import decode_matrix, matrix_rows
from .survey_results import likert_labels


def answer_label(question, number, choices, text, *, compact=False) -> str:
    if question.kind in TEXT_KINDS:
        return text
    if question.kind == QuestionKind.MATRIX:
        picked = decode_matrix(choices)
        if compact:  # sahib görünüşü: «1) 5 · 2) — · 3) 4» (— = «İstifadə etmirəm»)
            return " · ".join(
                f"{index}) {'—' if picked[item['key']] == 'na' else picked[item['key']]}"
                for index, item in enumerate(matrix_rows(question), start=1)
                if item["key"] in picked
            )
        na = pgettext("surveys.respond", "İstifadə etmirəm")
        return "; ".join(
            f"{item.get('label', '')}: {na if picked[item['key']] == 'na' else picked[item['key']]}"
            for item in matrix_rows(question)
            if item["key"] in picked
        )
    if question.kind in CHOICE_KINDS:
        labels = {item.get("key"): item.get("label", "") for item in (question.options or {}).get("choices") or []}
        return "; ".join(labels.get(key, key) for key in choices or [])
    if question.kind == QuestionKind.YESNO:
        return pgettext("surveys.respond", "Bəli") if number == 1 else pgettext("surveys.respond", "Xeyr")
    if question.kind == QuestionKind.LIKERT5 and number:
        return f"{number} — {likert_labels(question)[number - 1]}"
    return "" if number is None else str(number)
