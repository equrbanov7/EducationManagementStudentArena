#!/usr/bin/env python3
"""Vaxtı bitən, amma hələ göndərilməmiş xananın izahı (2026-12-24)."""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "registrar.journal_timing": {
        "Seçiminiz yadda saxlanılıb və internet qayıdanda göndəriləcək.": (
            "Your choice is saved and will be sent when the internet is back.",
            "Ваш выбор сохранён и будет отправлен, когда появится интернет.",
            "Seçiminiz kaydedildi ve internet geldiğinde gönderilecek.",
            "Ihre Auswahl ist gespeichert und wird gesendet, sobald das Internet wieder da ist.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
