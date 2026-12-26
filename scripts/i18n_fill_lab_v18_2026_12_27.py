#!/usr/bin/env python3
"""Laboratoriya v18 (2026-12-27): sərginin «Ayın tələbə işi» səsverməsi və müəllim turları; yalnız yeni msgid-lər sona yazılır."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Başqa istifadəçinin adından baxarkən səs vermək olmur.": (
            "You cannot vote while viewing as another user.",
            "Нельзя голосовать, просматривая систему от имени другого пользователя.",
            "Başka bir kullanıcının adına görüntülerken oy veremezsiniz.",
            "Während der Ansicht als anderer Benutzer ist keine Abstimmung möglich.",
        ),
        "Yalnız tələbələr səs verə bilər.": (
            "Only students can vote.",
            "Голосовать могут только студенты.",
            "Yalnızca öğrenciler oy verebilir.",
            "Nur Studierende können abstimmen.",
        ),
        "Bu işə səs vermək olmur: yalnız divardakı tələbə işləri seçilir.": (
            "You cannot vote for this work: only student works on the wall can be chosen.",
            "За эту работу голосовать нельзя: можно выбрать только студенческие работы на стене.",
            "Bu esere oy verilemez: yalnızca duvardaki öğrenci eserleri seçilebilir.",
            "Für diese Arbeit kann nicht abgestimmt werden: Wählbar sind nur Arbeiten von Studierenden an der Wand.",
        ),
        "Öz işinizə səs vermək olmur.": (
            "You cannot vote for your own work.",
            "Нельзя голосовать за свою работу.",
            "Kendi eserinize oy veremezsiniz.",
            "Sie können nicht für Ihre eigene Arbeit stimmen.",
        ),
        "Belə tur yoxdur və ya silinib.": (
            "This tour does not exist or has been deleted.",
            "Такого тура нет или он удалён.",
            "Böyle bir tur yok veya silinmiş.",
            "Diese Tour existiert nicht oder wurde gelöscht.",
        ),
        "Tur hələ təsdiqlənməyib.": (
            "The tour has not been approved yet.",
            "Тур ещё не утверждён.",
            "Tur henüz onaylanmadı.",
            "Die Tour wurde noch nicht genehmigt.",
        ),
        "Tura 3–10 əsər seçin.": (
            "Choose 3–10 works for the tour.",
            "Выберите для тура 3–10 работ.",
            "Tur için 3–10 eser seçin.",
            "Wählen Sie 3–10 Werke für die Tour.",
        ),
        "Bir əsər turda iki dəfə ola bilməz.": (
            "A work cannot appear twice in a tour.",
            "Одна работа не может быть в туре дважды.",
            "Bir eser turda iki kez yer alamaz.",
            "Ein Werk darf in einer Tour nicht zweimal vorkommen.",
        ),
        "Turun adını yazın.": (
            "Enter the tour title.",
            "Введите название тура.",
            "Turun adını girin.",
            "Geben Sie den Titel der Tour ein.",
        ),
        "Tur qurmaq icazəniz yoxdur.": (
            "You do not have permission to create tours.",
            "У вас нет прав на создание туров.",
            "Tur oluşturma izniniz yok.",
            "Sie haben keine Berechtigung, Touren zu erstellen.",
        ),
        "Turu yalnız onu quran müəllim dəyişə bilər.": (
            "Only the teacher who created the tour can change it.",
            "Изменить тур может только создавший его преподаватель.",
            "Turu yalnızca onu oluşturan öğretim elemanı değiştirebilir.",
            "Nur die Lehrkraft, die die Tour erstellt hat, kann sie ändern.",
        ),
        "Çox tur qurmusunuz. Əvvəl lazım olmayanı silin.": (
            "You have created too many tours. Delete the ones you do not need first.",
            "Вы создали слишком много туров. Сначала удалите ненужные.",
            "Çok fazla tur oluşturdunuz. Önce gerekmeyenleri silin.",
            "Sie haben zu viele Touren erstellt. Löschen Sie zuerst nicht benötigte.",
        ),
        "Xatirə zalının lövhəsinə sual yazılmır. Qeyd yaza bilərsiniz.": (
            "Questions cannot be added to a memorial hall panel. You can write a note.",
            "К стенду мемориального зала нельзя добавить вопрос. Вы можете написать заметку.",
            "Anma salonundaki panoya soru yazılmaz. Not yazabilirsiniz.",
            "Zu Tafeln der Gedenkhalle können keine Fragen gestellt werden. Sie können eine Notiz schreiben.",
        ),
        "Tura yalnız hamıya açıq zallardakı əsərləri əlavə etmək olar.": (
            "Only works in halls open to everyone can be added to a tour.",
            "В тур можно добавить только работы из залов, открытых для всех.",
            "Tura yalnızca herkese açık salonlardaki eserler eklenebilir.",
            "Einer Tour können nur Werke aus für alle geöffneten Sälen hinzugefügt werden.",
        ),
        "Sərgi turu təsdiq gözləyir": (
            "An exhibition tour is awaiting approval",
            "Тур по выставке ожидает утверждения",
            "Sergi turu onay bekliyor",
            "Eine Ausstellungstour wartet auf Genehmigung",
        ),
        "Tur bu arada dəyişib. Yenidən açıb baxın.": (
            "The tour has changed in the meantime. Open it again and review it.",
            "Тур за это время изменился. Откройте и просмотрите его заново.",
            "Tur bu arada değişti. Yeniden açıp inceleyin.",
            "Die Tour wurde inzwischen geändert. Öffnen und prüfen Sie sie erneut.",
        ),
        "Sərgi turunuz təsdiqləndi": (
            "Your exhibition tour has been approved",
            "Ваш тур по выставке утверждён",
            "Sergi turunuz onaylandı",
            "Ihre Ausstellungstour wurde genehmigt",
        ),
    }
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
