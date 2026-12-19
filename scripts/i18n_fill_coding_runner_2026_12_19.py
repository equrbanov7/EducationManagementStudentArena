#!/usr/bin/env python3
"""Praktiki (kod) imtahan açarı + icra serveri «məşğuldur» mətni (sahib 2026-12-19).

Yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")


def t(az, en, ru, tr, de):
    return dict(zip(LANGS, (az, en, ru, tr, de)))


HELP = (
    "Yandırılanda müəllim praktiki (kod yazma) imtahanı yarada bilir, tələbə kodunu işlədib yoxlaya bilir. "
    "Söndürüləndə bu imtahan növü gizlənir və tələbə kodu işlədə bilmir; yaradılmış imtahanlar və cavablar "
    "silinmir. Kod icra serveri söndürülübsə, «İşlət» düyməsi «icra serveri əlçatan deyil» göstərir."
)
BUSY = "The code runner is busy. Your run will be retried automatically in a moment."

ENTRIES = {
    "core.runtime_settings": {
        "Praktiki (kod) imtahanlar": t(
            "Praktiki (kod) imtahanlar",
            "Practical (coding) exams",
            "Практические (программирование) экзамены",
            "Uygulamalı (kodlama) sınavlar",
            "Praktische (Programmier-)Prüfungen",
        ),
        HELP: t(
            HELP,
            "When on, teachers can create practical (coding) exams and students can run and check their code. "
            "When off, this exam type is hidden and students cannot run code; existing exams and answers are not "
            "deleted. If the code runner is switched off, the «Run» button shows «code runner unavailable».",
            "Когда включено, преподаватель может создавать практические (программирование) экзамены, а студент — "
            "запускать и проверять свой код. Когда выключено, этот тип экзамена скрыт и студент не может запускать "
            "код; созданные экзамены и ответы не удаляются. Если сервер выполнения кода выключен, кнопка «Запустить» "
            "показывает «сервер выполнения недоступен».",
            "Açıkken öğretmen uygulamalı (kodlama) sınav oluşturabilir, öğrenci kodunu çalıştırıp kontrol edebilir. "
            "Kapalıyken bu sınav türü gizlenir ve öğrenci kod çalıştıramaz; oluşturulan sınavlar ve cevaplar "
            "silinmez. Kod çalıştırma sunucusu kapalıysa «Çalıştır» düğmesi «çalıştırma sunucusu kullanılamıyor» "
            "gösterir.",
            "Wenn aktiviert, können Lehrkräfte praktische (Programmier-)Prüfungen erstellen und Studierende ihren "
            "Code ausführen und prüfen. Wenn deaktiviert, ist dieser Prüfungstyp ausgeblendet und Studierende "
            "können keinen Code ausführen; vorhandene Prüfungen und Antworten werden nicht gelöscht. Ist der "
            "Ausführungsserver aus, zeigt die Schaltfläche «Ausführen» «Ausführungsserver nicht erreichbar».",
        ),
    },
    "exams.view.coding.error": {
        BUSY: t(
            "Kod icra serveri hazırda məşğuldur. Kodunuz bir neçə saniyəyə avtomatik yenidən işlədiləcək.",
            BUSY,
            "Сервер выполнения кода сейчас занят. Ваш код будет автоматически запущен повторно через несколько "
            "секунд.",
            "Kod çalıştırma sunucusu şu anda meşgul. Kodunuz birkaç saniye içinde otomatik olarak yeniden "
            "çalıştırılacak.",
            "Der Ausführungsserver ist gerade ausgelastet. Ihr Code wird in wenigen Sekunden automatisch erneut "
            "ausgeführt.",
        ),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for context, messages in ENTRIES.items():
            for msgid, translations in messages.items():
                if (context, msgid) in existing:
                    continue
                lines = ["msgctxt " + quote(context), "msgid " + quote(msgid), "msgstr " + quote(translations[lang])]
                blocks.append("\n".join(lines) + "\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
