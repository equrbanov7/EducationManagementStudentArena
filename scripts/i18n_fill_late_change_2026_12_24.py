#!/usr/bin/env python3
"""Vaxtında seçilib gec çatan qeyd — jurnal tarixçəsi (2026-12-24)."""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "registrar.journal_history": {
        "gec çatıb, %(t)s seçilib": (
            "arrived late, chosen at %(t)s",
            "пришло с опозданием, выбрано в %(t)s",
            "geç ulaştı, %(t)s seçildi",
            "verspätet eingegangen, gewählt um %(t)s",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
