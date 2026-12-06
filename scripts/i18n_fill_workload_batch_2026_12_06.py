#!/usr/bin/env python3
"""«Yük bölgüsü» partiyası (sahib 2026-12-06): köçürmə seçicisi, görünən xətalar, kredit, sehrbaz təklifi — yeni msgid-lər.

Mövcud tərcümələrə toxunmur; yeni sətirlər faylın SONUNA əlavə olunur; təkrar işlətmək təhlükəsizdir.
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


CTX = "accounts.workload"

ENTRIES = {
    "django": {
        CTX: {
            "Bu pəncərə nə edir?": t(
                "What does this window do?", "Что делает это окно?", "Bu pencere ne yapar?", "Was macht dieses Fenster?"
            ),
            "Bölmə": t("Section", "Раздел", "Bölüm", "Abschnitt"),
            "Daha çox sətir göstər": t(
                "Show more rows", "Показать больше строк", "Daha fazla satır göster", "Weitere Zeilen anzeigen"
            ),
            "Fənn adı, qrup (məs. 409) və ya müəllim…": t(
                "Subject, group (e.g. 409) or teacher…",
                "Предмет, группа (напр. 409) или преподаватель…",
                "Ders adı, grup (ör. 409) veya öğretmen…",
                "Fach, Gruppe (z. B. 409) oder Lehrkraft…",
            ),
            "Fənn səhvən sizin kafedranın yük bölgüsünə düşübsə və onu başqa kafedra tədris edirsə, həmin sətri (fənn + qruplar) o kafedranın yük bölgüsünə köçürün. Saatlar və müəllim bölgüsü sətirlə gedir; jurnal və qiymətlər saxlanılır.": t(
                "If a subject landed in your department's workload by mistake and another department teaches it, move that row (subject + groups) to that department's workload. Hours and teacher assignments move with the row; the journal and grades are kept.",
                "Если предмет ошибочно попал в нагрузку вашей кафедры, а преподаёт его другая кафедра, перенесите эту строку (предмет + группы) в нагрузку той кафедры. Часы и распределение преподавателей переносятся вместе со строкой; журнал и оценки сохраняются.",
                "Ders yanlışlıkla bölümünüzün yük dağılımına düştüyse ve onu başka bölüm veriyorsa, o satırı (ders + gruplar) o bölümün yük dağılımına taşıyın. Saatler ve öğretmen dağılımı satırla birlikte gider; yoklama ve notlar korunur.",
                "Ist ein Fach versehentlich in der Lehrverteilung Ihres Lehrstuhls gelandet und wird es von einem anderen Lehrstuhl unterrichtet, verschieben Sie diese Zeile (Fach + Gruppen) in dessen Lehrverteilung. Stunden und Lehrkraftzuteilung gehen mit; Journal und Noten bleiben erhalten.",
            ),
            "Hansı kafedraya köçürülsün?": t(
                "Move to which department?",
                "В какую кафедру перенести?",
                "Hangi bölüme taşınsın?",
                "An welchen Lehrstuhl verschieben?",
            ),
            "Kafedranın yük sətirləri": t(
                "Department workload rows",
                "Строки нагрузки кафедры",
                "Bölümün yük satırları",
                "Lastzeilen des Lehrstuhls",
            ),
            "Köçürüləcək sətri tapın": t(
                "Find the row to move",
                "Найдите строку для переноса",
                "Taşınacak satırı bulun",
                "Zu verschiebende Zeile suchen",
            ),
            "Məs.: fənni Marketinq kafedrası tədris edir": t(
                "E.g. the subject is taught by the Marketing department",
                "Напр.: предмет преподаёт кафедра маркетинга",
                "Ör.: dersi Pazarlama bölümü veriyor",
                "Z. B.: Das Fach unterrichtet der Lehrstuhl Marketing",
            ),
            "Sətir müəllim bölgüsü və saatları ilə köçürülür. Jurnal və qiymətlər saxlanılır. Bu sətirdə saxlanmamış dəyişiklik varsa, əvvəlcə yadda saxlayın.": t(
                "The row moves with its teacher assignments and hours. The journal and grades are kept. If this row has unsaved changes, save them first.",
                "Строка переносится вместе с распределением преподавателей и часами. Журнал и оценки сохраняются. Если в строке есть несохранённые изменения, сначала сохраните их.",
                "Satır öğretmen dağılımı ve saatleriyle taşınır. Yoklama ve notlar korunur. Bu satırda kaydedilmemiş değişiklik varsa önce kaydedin.",
                "Die Zeile wird mit Lehrkraftzuteilung und Stunden verschoben. Journal und Noten bleiben erhalten. Hat diese Zeile ungespeicherte Änderungen, speichern Sie sie zuerst.",
            ),
        },
    },
    "djangojs": {
        "": {
            "%(shown)s / %(total)s sətir göstərilir — köçürmək istədiyinizi seçin.": t(
                "Showing %(shown)s / %(total)s rows — choose the one to move.",
                "Показано %(shown)s / %(total)s строк — выберите строку для переноса.",
                "%(shown)s / %(total)s satır gösteriliyor — taşımak istediğinizi seçin.",
                "%(shown)s / %(total)s Zeilen angezeigt — wählen Sie die zu verschiebende.",
            ),
            "Adsız fənn": t("Untitled subject", "Предмет без названия", "Adsız ders", "Unbenanntes Fach"),
            "Bu kafedranın bölgüsündə köçürülə bilən sətir yoxdur.": t(
                "This department's workload has no rows that can be moved.",
                "В нагрузке этой кафедры нет строк, которые можно перенести.",
                "Bu bölümün yük dağılımında taşınabilecek satır yok.",
                "Die Lehrverteilung dieses Lehrstuhls hat keine verschiebbaren Zeilen.",
            ),
            "Bu kafedranın məktəbindəki ixtisaslar üçün aktiv tədris planı tapılmadı. Fənni aşağıdakı «Fənn (kataloq)» sahəsindən seçin.": t(
                "No active curriculum was found for the specialties of this department's school. Choose the subject in the «Subject (catalogue)» field below.",
                "Для специальностей школы этой кафедры не найден активный учебный план. Выберите предмет в поле «Предмет (каталог)» ниже.",
                "Bu bölümün okulundaki programlar için aktif öğretim planı bulunamadı. Dersi aşağıdaki «Ders (katalog)» alanından seçin.",
                "Für die Fachrichtungen der Schule dieses Lehrstuhls wurde kein aktiver Lehrplan gefunden. Wählen Sie das Fach unten im Feld «Fach (Katalog)».",
            ),
            "Bu köhnə bölgülər silinəcək (qrupsuz bölgünün yerinə yuxarıdakı bölmə bölgüləri yazılır):": t(
                "These old assignments will be removed (the section assignments above replace the group-less ones):",
                "Эти старые распределения будут удалены (распределения без группы заменяются распределениями по разделам выше):",
                "Bu eski dağılımlar silinecek (grupsuz dağılımın yerine yukarıdaki bölüm dağılımları yazılır):",
                "Diese alten Zuteilungen werden entfernt (gruppenlose Zuteilungen werden durch die obigen Abschnittszuteilungen ersetzt):",
            ),
            "Fənni seçin və ya adını yazın.": t(
                "Choose the subject or type its name.",
                "Выберите предмет или введите его название.",
                "Dersi seçin veya adını yazın.",
                "Wählen Sie das Fach oder geben Sie seinen Namen ein.",
            ),
            "Fənnin kreditini yazın — kreditsiz plan sətri saxlanmır.": t(
                "Enter the subject's credits — a plan row without credits is not saved.",
                "Укажите кредиты предмета — строка плана без кредитов не сохраняется.",
                "Dersin kredisini girin — kredisiz plan satırı kaydedilmez.",
                "Geben Sie die Credits des Fachs ein — eine Planzeile ohne Credits wird nicht gespeichert.",
            ),
            "Fənnin rəsmi saatını yazın (5-ci bölmə) — ən azı bir növ.": t(
                "Enter the subject's official hours (section 5) — at least one type.",
                "Укажите официальные часы предмета (раздел 5) — хотя бы один вид.",
                "Dersin resmi saatini girin (5. bölüm) — en az bir tür.",
                "Geben Sie die offiziellen Stunden des Fachs ein (Abschnitt 5) — mindestens eine Art.",
            ),
            "Kartdakı qrupsuz bölgüdən götürülüb — yoxlayın": t(
                "Taken from the card's group-less assignment — please check",
                "Взято из распределения без группы на карточке — проверьте",
                "Karttaki grupsuz dağılımdan alındı — kontrol edin",
                "Aus der gruppenlosen Zuteilung der Karte übernommen — bitte prüfen",
            ),
            "Seçilmiş sətir:": t("Selected row:", "Выбранная строка:", "Seçilen satır:", "Ausgewählte Zeile:"),
            "Tədris planı yüklənir…": t(
                "Loading the curriculum…",
                "Загрузка учебного плана…",
                "Öğretim planı yükleniyor…",
                "Lehrplan wird geladen…",
            ),
            "təklif": t("suggested", "предложено", "öneri", "Vorschlag"),
            "«%s» üzrə sətir tapılmadı. Fənnin adını və ya qrup nömrəsini başqa cür yazın.": t(
                "No rows found for «%s». Try a different subject name or group number.",
                "По запросу «%s» строки не найдены. Попробуйте иначе написать предмет или номер группы.",
                "«%s» için satır bulunamadı. Ders adını veya grup numarasını farklı yazın.",
                "Keine Zeilen für «%s» gefunden. Versuchen Sie einen anderen Fachnamen oder eine andere Gruppennummer.",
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
                    if "%%(" in msgid and "%%(" not in value:
                        value = value.replace("%(", "%%(")  # şablon mətni (bax yuxarıdakı qeyd)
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
