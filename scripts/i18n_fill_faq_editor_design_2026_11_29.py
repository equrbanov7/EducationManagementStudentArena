#!/usr/bin/env python3
"""Video dərsləri redaktoru — yeni dizayn (sahib 2026-11-29); yalnız yeni msgid-ləri əlavə edir.

Şablonlar: apps/accounts/templates/accounts/profile/faq_editor/{list,form,_field}.html,
forma: apps/accounts/views/profile/faq_editor_forms.py (kontekstsiz)."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

T = {
    "Ad və ya mövzu üzrə axtar": (
        "Search by title or topic",
        "Поиск по названию или теме",
        "Başlık veya konuya göre ara",
        "Nach Titel oder Thema suchen",
    ),
    "Dərslər": ("Lessons", "Уроки", "Dersler", "Lektionen"),
    "Əsas məlumat": ("Basic information", "Основные сведения", "Temel bilgiler", "Grundangaben"),
    "{count} rol seçilib": (
        "{count} roles selected",
        "Выбрано ролей: {count}",
        "{count} rol seçildi",
        "{count} Rollen ausgewählt",
    ),
    "Hamı görür": ("Visible to everyone", "Видят все", "Herkes görür", "Für alle sichtbar"),
    "Dərs təşkilatdakı hər kəsə görünür.": (
        "The lesson is visible to everyone in the organisation.",
        "Урок виден всем в организации.",
        "Ders kurumdaki herkese görünür.",
        "Die Lektion ist für alle in der Organisation sichtbar.",
    ),
    "Giriş icazəsi": ("Access permission", "Разрешение на доступ", "Erişim izni", "Zugriffsberechtigung"),
    "Addımlar və fəsillər": ("Steps and chapters", "Шаги и главы", "Adımlar ve bölümler", "Schritte und Kapitel"),
    "Video və subtitr": ("Video and subtitles", "Видео и субтитры", "Video ve altyazı", "Video und Untertitel"),
    "Təhlükəli əməliyyatlar": ("Danger zone", "Опасные действия", "Riskli işlemler", "Gefahrenbereich"),
    "Bu təşkilatda edilən dəyişikliklər silinir, standart dərs qayıdır.": (
        "Changes made in this organisation are removed and the standard lesson returns.",
        "Изменения в этой организации удаляются, возвращается стандартный урок.",
        "Bu kurumda yapılan değişiklikler silinir, standart ders geri gelir.",
        "Änderungen in dieser Organisation werden entfernt, die Standardlektion kehrt zurück.",
    ),
    "Fayl seçin": ("Choose file", "Выберите файл", "Dosya seçin", "Datei wählen"),
    "Fayl seçilməyib": ("No file chosen", "Файл не выбран", "Dosya seçilmedi", "Keine Datei ausgewählt"),
    "Əməliyyat seçin": ("Select operations", "Выберите действия", "İşlem seçin", "Vorgänge auswählen"),
    "{count} əməliyyat seçilib": (
        "{count} operations selected",
        "Выбрано действий: {count}",
        "{count} işlem seçildi",
        "{count} Vorgänge ausgewählt",
    ),
    "Əməliyyat axtar…": ("Search operations…", "Поиск действия…", "İşlem ara…", "Vorgang suchen…"),
    "Videonu yalnız seçdiyiniz bütün əməliyyatlara icazəsi olanlar görəcək. Bir neçə əməliyyat seçə bilərsiniz.": (
        "Only people allowed to perform all selected operations will see the video. You can select several operations.",
        "Видео увидят только те, у кого есть доступ ко всем выбранным действиям. Можно выбрать несколько действий.",
        "Videoyu yalnızca seçtiğiniz tüm işlemlere izni olanlar görecek. Birden fazla işlem seçebilirsiniz.",
        "Nur wer alle ausgewählten Vorgänge ausführen darf, sieht das Video. Sie können mehrere Vorgänge auswählen.",
    ),
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for msgid, tr in T.items():
            if ("", msgid) in existing:
                continue
            value = msgid if lang == "az" else tr[i - 1]
            blocks.append(f"msgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
