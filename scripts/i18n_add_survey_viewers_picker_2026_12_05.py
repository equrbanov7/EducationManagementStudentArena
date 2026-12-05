#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-05: sorğu «Nəticələri görə bilənlər» seçicisi (imtahan seçicisi kimi) + sahibin gizli paneli.

Sahib: «mən seçmədiyim biri onu görməsin … sağda görəcək olanların ad, soyad, ata adı, username görünsün»;
«gizli hissə default olaraq bağlı olsun, adını elə yaz ki ilk oxunanda başa düşülsün». ``django`` kataloquna
(``surveys.builder``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_survey_viewers_picker_2026_12_05.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_B = "surveys.builder"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (
        "django",
        _B,
        "Başqa heç kim — vəzifəsindən asılı olmayaraq — bu sorğunu (qurucuda, nəticələrdə, heç yerdə) görmür, "
        "yalnız aşağıda seçdikləriniz.",
    ): (
        "Nobody else — whatever their position — sees this survey (in the builder, in results, anywhere), "
        "only the people you select below.",
        "Больше никто — независимо от должности — не видит этот опрос (в конструкторе, в результатах, нигде), "
        "только выбранные ниже.",
        "Başka hiç kimse — görevinden bağımsız olarak — bu anketi (oluşturucuda, sonuçlarda, hiçbir yerde) "
        "görmez, yalnızca aşağıda seçtikleriniz.",
        "Niemand sonst — unabhängig von der Position — sieht diese Umfrage (im Editor, in den Ergebnissen, "
        "nirgends), nur die unten Ausgewählten.",
    ),
    (
        "django",
        _B,
        "Soldan şöbə seçəndə onun və alt bölmələrinin bütün əməkdaş və müəllimləri sağda işarəli görünür — "
        "kimisə çıxarmaq üçün işarəsini götürün. Başqa şəxsi əlavə etmək üçün sağda adını yazın. Seçilənlər "
        "sorğunu dəyişə bilməz — yalnız ümumi nəticəni (faizlər, anonimlik həddi ilə) və Excel / CSV ixracını "
        "görür — cavab verənlərin adları açılmır.",
    ): (
        "When you pick a department on the left, all its staff and teachers (including sub-units) appear "
        "ticked on the right — untick someone to leave them out. Type a name on the right to add anyone else. "
        "Selected people cannot change the survey — they only see the overall result (percentages, with the anonymity threshold) and the "
        "Excel / CSV export — respondents' names are never shown.",
        "При выборе подразделения слева все его сотрудники и преподаватели (включая дочерние) отмечаются "
        "справа — снимите отметку, чтобы исключить человека. Чтобы добавить другого, введите имя справа. "
        "Выбранные не могут изменять опрос — видят только общий результат (проценты, с порогом анонимности) и выгрузку Excel / CSV — "
        "имена респондентов не раскрываются.",
        "Soldan birim seçtiğinizde onun ve alt birimlerinin tüm personeli ve öğretmenleri sağda işaretli "
        "görünür — birini çıkarmak için işaretini kaldırın. Başka birini eklemek için sağda adını yazın. "
        "Seçilenler anketi değiştiremez — yalnızca genel sonucu (yüzdeler, anonimlik eşiğiyle) ve Excel / CSV dışa aktarımını "
        "görür — yanıtlayanların adları açılmaz.",
        "Wählen Sie links eine Abteilung, erscheinen rechts alle Mitarbeitenden und Lehrkräfte (inkl. "
        "Untereinheiten) angehakt — Haken entfernen, um jemanden auszuschließen. Rechts einen Namen eingeben, "
        "um weitere Personen hinzuzufügen. Ausgewählte können die Umfrage nicht ändern — sie sehen nur das Gesamtergebnis (Prozente, mit "
        "Anonymitätsschwelle) und den Excel- / CSV-Export — Namen der Befragten bleiben verborgen.",
    ),
    ("django", _B, "Axtarmaq üçün ən az {n} hərf yazın — və ya soldan şöbə seçin"): (
        "Type at least {n} letters to search — or pick a department on the left",
        "Введите не менее {n} букв для поиска — или выберите подразделение слева",
        "Aramak için en az {n} harf yazın — veya soldan birim seçin",
        "Mindestens {n} Buchstaben eingeben — oder links eine Abteilung wählen",
    ),
    ("django", _B, "Nəticə tapılmadı"): ("Nothing found", "Ничего не найдено", "Sonuç bulunamadı", "Nichts gefunden"),
    ("django", _B, "Seçilmiş şöbə ilə daxildir — işarəni götürsəniz nəticəni görməyəcək"): (
        "Included via the selected department — untick to hide the results from them",
        "Включён через выбранное подразделение — снимите отметку, и он не увидит результат",
        "Seçilen birim üzerinden dahil — işareti kaldırırsanız sonucu görmeyecek",
        "Über die gewählte Abteilung enthalten — Haken entfernen, dann sieht die Person das Ergebnis nicht",
    ),
    ("django", _B, "Şöbə axtar"): ("Search departments", "Поиск подразделения", "Birim ara", "Abteilung suchen"),
    ("django", _B, "Seçilib"): ("Selected", "Выбрано", "Seçildi", "Ausgewählt"),
    ("django", _B, "Nəticəni görəcək şəxslər"): (
        "People who will see the results",
        "Кто увидит результаты",
        "Sonucu görecek kişiler",
        "Personen, die die Ergebnisse sehen",
    ),
    ("django", _B, "Ad, soyad, ata adı və ya istifadəçi adı"): (
        "First name, surname, patronymic or username",
        "Имя, фамилия, отчество или логин",
        "Ad, soyad, baba adı veya kullanıcı adı",
        "Vorname, Nachname, Vatersname oder Benutzername",
    ),
    ("django", _B, "Görəcək"): ("Will see", "Увидят", "Görecek", "Sehen werden"),
    ("django", _B, "+ yaradan və RİM"): (
        "+ the creator and RİM",
        "+ автор и РИМ",
        "+ oluşturan ve RİM birimi",
        "+ Ersteller und RİM",
    ),
    (
        "django",
        _B,
        "Nəticələri həmişə sorğunu yaradan (%(name)s) və RİM görür; sorğunu da yalnız onlar dəyişə bilər.",
    ): (
        "The survey creator (%(name)s) and RİM always see the results; only they can change the survey.",
        "Результаты всегда видят автор опроса (%(name)s) и РИМ; изменять опрос могут только они.",
        "Sonuçları her zaman anketi oluşturan (%(name)s) ve RİM görür; anketi yalnızca onlar değiştirebilir.",
        "Die Ergebnisse sehen immer der Ersteller (%(name)s) und RİM; nur sie dürfen die Umfrage ändern.",
    ),
    ("django", _B, "Nəticələri həmişə sorğunu yaradan və RİM görür; sorğunu da yalnız onlar dəyişə bilər."): (
        "The survey creator and RİM always see the results; only they can change the survey.",
        "Результаты всегда видят автор опроса и РИМ; изменять опрос могут только они.",
        "Sonuçları her zaman anketi oluşturan ve RİM görür; anketi yalnızca onlar değiştirebilir.",
        "Die Ergebnisse sehen immer der Ersteller und RİM; nur sie dürfen die Umfrage ändern.",
    ),
    ("django", _B, "Bu sorğunun nəticəsi sizə ayarlarda açılıb — yalnız baxa bilərsiniz."): (
        "The results of this survey were shared with you in its settings — you can only view them.",
        "Результаты этого опроса открыты вам в настройках — доступен только просмотр.",
        "Bu anketin sonucu ayarlarda size açıldı — yalnızca görüntüleyebilirsiniz.",
        "Die Ergebnisse dieser Umfrage wurden Ihnen in den Einstellungen freigegeben — nur Ansicht.",
    ),
    ("django", _B, "Kim nə cavab verib — yalnız sizə görünür"): (
        "Who answered what — visible only to you",
        "Кто что ответил — видно только вам",
        "Kim ne yanıtladı — yalnızca size görünür",
        "Wer was geantwortet hat — nur für Sie sichtbar",
    ),
    ("django", _B, "Gizli bölmə: açmaq üçün klikləyin"): (
        "Hidden section: click to open",
        "Скрытый раздел: нажмите, чтобы открыть",
        "Gizli bölüm: açmak için tıklayın",
        "Verborgener Bereich: zum Öffnen klicken",
    ),
    ("django", _B, "Cavabların sahiblərini gizlət"): (
        "Hide who gave each answer",
        "Скрыть авторов ответов",
        "Yanıt sahiplerini gizle",
        "Antwortende ausblenden",
    ),
    ("django", _B, "Cavabların sahiblərini göstər"): (
        "Show who gave each answer",
        "Показать авторов ответов",
        "Yanıt sahiplerini göster",
        "Antwortende anzeigen",
    ),
}


def main():
    """Yalnız yeni qeydləri faylın SONUNA yazır — mövcud kataloq yenidən formatlanmır (kiçik diff)."""
    for domain in ("django",):
        for lang in LOCALES:
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            existing = {(e.msgctxt, e.msgid) for e in polib.pofile(path)}
            chunks = []
            for (dom, ctx, msgid), (en, ru, tr, de) in STRINGS.items():
                if dom != domain or (ctx, msgid) in existing:
                    continue
                msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
                flags = ["python-format"] if "%(" in msgid else []
                entry = polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr, flags=flags)
                chunks.append(entry.__unicode__(wrapwidth=0))
            if chunks:
                with open(path, "a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(chunks))
            subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
