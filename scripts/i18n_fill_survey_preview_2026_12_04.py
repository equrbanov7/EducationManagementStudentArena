#!/usr/bin/env python3
"""Sorğu qurucusu: idarəçi önbaxışı + yadda saxlanmamış dəyişiklik xəbərdarlığı (sahib 2026-12-04).

``surveys.builder`` və ``surveys.respond`` — yalnız yeni msgid-lər; mövcud tərcümələrə toxunmur, təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "django": {
        "surveys.builder": {
            "Dəyişikliklər yadda saxlanmayıb": t(
                "Changes are not saved",
                "Изменения не сохранены",
                "Değişiklikler kaydedilmedi",
                "Änderungen nicht gespeichert",
            ),
            (
                "Son dəyişiklikləriniz yadda saxlanılıb. Sorğu dərc olunsun? Açılış günü auditoriyaya bildiriş gedəcək; "
                "dərcdən sonra anonimlik və auditoriya dəyişmir."
            ): t(
                "Your latest changes are saved. Publish the survey? The audience will be notified on the opening day; "
                "anonymity and audience cannot be changed after publishing.",
                "Последние изменения сохранены. Опубликовать опрос? В день открытия аудитория получит уведомление; "
                "после публикации анонимность и аудитория не меняются.",
                "Son değişiklikleriniz kaydedildi. Anket yayımlansın mı? Açılış günü hedef kitleye bildirim gidecek; "
                "yayından sonra anonimlik ve hedef kitle değişmez.",
                "Ihre letzten Änderungen sind gespeichert. Umfrage veröffentlichen? Am Eröffnungstag wird die Zielgruppe "
                "benachrichtigt; Anonymität und Zielgruppe sind nach der Veröffentlichung nicht mehr änderbar.",
            ),
            "Yadda saxlamağa keç": t(
                "Go to Save",
                "Перейти к сохранению",
                "Kaydetmeye git",
                "Zum Speichern",
            ),
            (
                "Yadda saxlanmamış dəyişiklikləriniz var. Əvvəl «Yadda saxla» düyməsini basın — sonra dərc edin "
                "(və ya digər əməli edin), əks halda son dəyişikliklər itəcək."
            ): t(
                "You have unsaved changes. Press “Save” first, then publish (or take the other action); otherwise your "
                "latest changes will be lost.",
                "У вас есть несохранённые изменения. Сначала нажмите «Сохранить», затем опубликуйте (или выполните другое "
                "действие), иначе последние изменения будут потеряны.",
                "Kaydedilmemiş değişiklikleriniz var. Önce “Kaydet” düğmesine basın, ardından yayımlayın (veya diğer "
                "işlemi yapın); aksi halde son değişiklikler kaybolur.",
                "Sie haben ungespeicherte Änderungen. Drücken Sie zuerst „Speichern“ und veröffentlichen Sie dann (oder "
                "führen Sie die andere Aktion aus), sonst gehen die letzten Änderungen verloren.",
            ),
        },
        "surveys.respond": {
            "Qurucuya qayıt": t(
                "Back to the builder",
                "Вернуться в конструктор",
                "Oluşturucuya dön",
                "Zurück zum Editor",
            ),
            (
                "forma tələbəyə belə görünəcək. Seçimləri sınaya bilərsiniz, amma cavab göndərilmir və heç nə "
                "yadda saxlanmır."
            ): t(
                "this is how students will see the form. You can try the options, but nothing is submitted or saved.",
                "так форму увидят студенты. Можно попробовать варианты, но ответ не отправляется и ничего не сохраняется.",
                "öğrenciler formu böyle görecek. Seçenekleri deneyebilirsiniz, ancak cevap gönderilmez ve hiçbir şey "
                "kaydedilmez.",
                "so sehen Studierende das Formular. Sie können die Optionen ausprobieren, es wird aber nichts gesendet "
                "oder gespeichert.",
            ),
            "Önbaxış": t("Preview", "Предпросмотр", "Önizleme", "Vorschau"),
            "Önbaxışda cavab göndərilmir": t(
                "Answers are not submitted in preview",
                "В предпросмотре ответ не отправляется",
                "Önizlemede cevap gönderilmez",
                "In der Vorschau werden keine Antworten gesendet",
            ),
        },
    },
}


def fill():
    counts = {}
    for domain, contexts in ENTRIES.items():
        for lang in LANGS:
            path = BASE / "locale" / lang / "LC_MESSAGES" / f"{domain}.po"
            existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
            blocks = []
            for context, messages in contexts.items():
                for msgid, translations in messages.items():
                    if (context, msgid) in existing:
                        continue
                    value = msgid if lang == "az" else translations[lang]
                    lines = []
                    if "%(" in msgid:
                        lines.append("#, javascript-format" if domain == "djangojs" else "#, python-format")
                    if context:
                        lines.append("msgctxt " + quote(context))
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
