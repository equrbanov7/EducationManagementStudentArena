#!/usr/bin/env python3
"""Təhlükəsizlik auditi 2026-12-12: «Dəyişikliklərə nəzarət» bölməsi, ``oversight.view`` açarı, reyestr ixracı auditi,
kilidli q/b-li dərsin saatı — yalnız yeni msgid-lər. Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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


C = "accounts.change_oversight"

ENTRIES = {
    "django": {
        C: {
            "Bal başqa istifadəçinin adından baxış rejimində yazılıb.": t(
                "The mark was written while viewing as another user.",
                "Оценка записана в режиме просмотра от имени другого пользователя.",
                "Not, başka bir kullanıcı adına görüntüleme modunda yazıldı.",
                "Die Note wurde im Modus „Als anderer Benutzer ansehen“ eingetragen.",
            ),
            "Bir gündə çoxlu jurnal": t(
                "Many journals in one day",
                "Много журналов за день",
                "Bir günde çok sayıda defter",
                "Viele Journale an einem Tag",
            ),
            "Bir saatda çoxlu düzəliş": t(
                "Many corrections in one hour",
                "Много исправлений за час",
                "Bir saatte çok sayıda düzeltme",
                "Viele Korrekturen in einer Stunde",
            ),
            "Bir şəxs bir gündə %(n)s və ya daha çox jurnalda yazılmış xananı dəyişib.": t(
                "One person changed recorded cells in %(n)s or more journals in one day.",
                "Один человек за день изменил записанные ячейки в %(n)s или более журналах.",
                "Bir kişi bir günde %(n)s veya daha fazla defterde kayıtlı hücreyi değiştirdi.",
                "Eine Person hat an einem Tag eingetragene Zellen in %(n)s oder mehr Journalen geändert.",
            ),
            "Bir şəxs bir saat ərzində %(n)s və ya daha çox yazılmış xananı dəyişib.": t(
                "One person changed %(n)s or more recorded cells within one hour.",
                "Один человек в течение часа изменил %(n)s или более записанных ячеек.",
                "Bir kişi bir saat içinde %(n)s veya daha fazla kayıtlı hücreyi değiştirdi.",
                "Eine Person hat innerhalb einer Stunde %(n)s oder mehr eingetragene Zellen geändert.",
            ),
            "Bu aralıqda tapıntı yoxdur.": t(
                "No findings in this period.",
                "За этот период ничего не найдено.",
                "Bu aralıkta bulgu yok.",
                "Keine Befunde in diesem Zeitraum.",
            ),
            "Bu bölməyə baxmaq üçün «Dəyişikliklərə nəzarət» icazəsi lazımdır.": t(
                "Viewing this section requires the “Change oversight” permission.",
                "Для просмотра этого раздела нужно разрешение «Контроль изменений».",
                "Bu bölümü görmek için «Değişiklik denetimi» izni gerekir.",
                "Für diesen Bereich ist die Berechtigung „Änderungsaufsicht“ erforderlich.",
            ),
            "Fənn": t("Subject", "Предмет", "Ders", "Fach"),
            "Gecə və ya bazar günü": t(
                "At night or on Sunday", "Ночью или в воскресенье", "Gece veya pazar günü", "Nachts oder am Sonntag"
            ),
            "Hamısı": t("All", "Все", "Tümü", "Alle"),
            "Jurnalda yazılmış qiymət, davamiyyət və imtahan balı dəyişikliklərində diqqət tələb edən hallar. Siyahı yalnız məlumat üçündür: hər tapıntı pozuntu demək deyil — jurnala keçib səbəbinə baxın. Ən çox %(days)s günlük aralıq.": t(
                "Cases that need attention among changes to recorded marks, attendance and exam scores. The list is for information only: a finding is not necessarily a violation — open the journal and check the reason. Up to %(days)s days at a time.",
                "Случаи, требующие внимания, среди изменений записанных оценок, посещаемости и экзаменационных баллов. Список носит информационный характер: находка не обязательно нарушение — откройте журнал и проверьте причину. Не более %(days)s дней за раз.",
                "Kayıtlı not, devam ve sınav puanı değişikliklerinde dikkat gerektiren durumlar. Liste yalnızca bilgi içindir: her bulgu ihlal anlamına gelmez — deftere geçip nedenine bakın. En fazla %(days)s günlük aralık.",
                "Auffällige Fälle bei Änderungen eingetragener Noten, Anwesenheiten und Prüfungspunkte. Die Liste dient nur der Information: Ein Befund ist nicht unbedingt ein Verstoß — öffnen Sie das Journal und prüfen Sie den Grund. Höchstens %(days)s Tage auf einmal.",
            ),
            "Jurnallar": t("Journals", "Журналы", "Defterler", "Journale"),
            "Keçid həddini aşan dəyişiklik": t(
                "Change across the pass mark",
                "Изменение через проходной порог",
                "Geçme sınırını aşan değişiklik",
                "Änderung über die Bestehensgrenze",
            ),
            "Kilidli xananı dəyişmə cəhdləri": t(
                "Attempts to change locked cells",
                "Попытки изменить закрытые ячейки",
                "Kilitli hücreyi değiştirme denemeleri",
                "Versuche, gesperrte Zellen zu ändern",
            ),
            "Kim": t("Who", "Кто", "Yapan", "Wer"),
            "Növ": t("Type", "Вид", "Tür", "Art"),
            "Qayda": t("Rule", "Правило", "Kural", "Regel"),
            "Qeyd": t("Note", "Примечание", "Not", "Hinweis"),
            "RİM-in kilidli xanaları səbəb göstərərək dəyişməsi — hamısı göstərilir.": t(
                "Locked cells changed by the Digital Development Centre with a stated reason — all are shown.",
                "Изменения закрытых ячеек Центром цифрового развития с указанием причины — показываются все.",
                "Dijital Gelişim Merkezi'nin kilitli hücreleri gerekçe göstererek değiştirmesi — tümü gösterilir.",
                "Vom Zentrum für digitale Entwicklung mit Begründung geänderte gesperrte Zellen — alle werden angezeigt.",
            ),
            "Sistem bir gündə %(n)s və ya daha çox kilidli xana dəyişikliyini rədd edib.": t(
                "The system refused %(n)s or more changes to locked cells in one day.",
                "Система за день отклонила %(n)s или более изменений закрытых ячеек.",
                "Sistem bir günde %(n)s veya daha fazla kilitli hücre değişikliğini reddetti.",
                "Das System hat an einem Tag %(n)s oder mehr Änderungen an gesperrten Zellen abgelehnt.",
            ),
            "Tapıntı: %(n)s": t("Findings: %(n)s", "Найдено: %(n)s", "Bulgu: %(n)s", "Befunde: %(n)s"),
            "Tarixdən": t("From", "С", "Başlangıç", "Von"),
            "Tarixədək": t("To", "По", "Bitiş", "Bis"),
            "Tələbə": t("Student", "Студент", "Öğrenci", "Studierende"),
            "Vaxt": t("Time", "Время", "Zaman", "Zeit"),
            "Xana": t("Cells", "Ячейки", "Hücre", "Zellen"),
            "Yazılmış xana %(late)s:00–%(early)s:00 arası və ya bazar günü dəyişdirilib.": t(
                "A recorded cell was changed between %(late)s:00 and %(early)s:00 or on a Sunday.",
                "Записанная ячейка изменена между %(late)s:00 и %(early)s:00 или в воскресенье.",
                "Kayıtlı hücre %(late)s:00–%(early)s:00 arasında veya pazar günü değiştirildi.",
                "Eine eingetragene Zelle wurde zwischen %(late)s:00 und %(early)s:00 oder an einem Sonntag geändert.",
            ),
            "Yekun imtahan balı keçid həddindən aşağıdan yuxarıya qaldırılıb.": t(
                "The final exam score was raised from below the pass mark to above it.",
                "Балл итогового экзамена поднят с уровня ниже проходного порога до уровня выше него.",
                "Final sınav puanı geçme sınırının altından üstüne çıkarıldı.",
                "Die Abschlussprüfungspunkte wurden von unter auf über die Bestehensgrenze angehoben.",
            ),
            "hədd": t("threshold", "порог", "sınır", "Grenze"),
            "sənədsiz": t("no document", "без документа", "belgesiz", "ohne Nachweis"),
            "«Başqasının adından» yazılmış bal": t(
                "Mark written while viewing as someone else",
                "Оценка, записанная от имени другого",
                "Başkası adına yazılmış not",
                "Als anderer Benutzer eingetragene Note",
            ),
            "«Data bərpası» ilə kilidli xana": t(
                "Locked cell changed via “Data restore”",
                "Закрытая ячейка, изменённая через «Восстановление данных»",
                "«Veri geri yükleme» ile kilitli hücre",
                "Über „Datenwiederherstellung“ geänderte gesperrte Zelle",
            ),
            "İlk daxiletmədən sonrakı hər dəyişiklik: düzəliş, apellyasiya, 15 dəqiqə, güzəşt.": t(
                "Every change after the first entry: correction, appeal, 15 minutes, concession.",
                "Каждое изменение после первого ввода: исправление, апелляция, 15 минут, льгота.",
                "İlk girişten sonraki her değişiklik: düzeltme, itiraz, 15 dakika, ayrıcalık.",
                "Jede Änderung nach der Ersteingabe: Korrektur, Widerspruch, 15 Minuten, Vergünstigung.",
            ),
            "İmtahan balında dəyişiklik": t(
                "Exam score change",
                "Изменение экзаменационного балла",
                "Sınav puanında değişiklik",
                "Änderung der Prüfungspunkte",
            ),
            "Əslində:": t("Actually:", "На самом деле:", "Aslında:", "Tatsächlich:"),
            "Əvvəl → sonra": t("Before → after", "До → после", "Önce → sonra", "Vorher → nachher"),
        },
        "accounts.student_registry": {
            "Tələbə reyestrinin ixracı": t(
                "Student registry export",
                "Экспорт реестра студентов",
                "Öğrenci sicilinin dışa aktarımı",
                "Export des Studierendenregisters",
            ),
        },
        "organizations.permission.label": {
            "Dəyişikliklərə nəzarət: bal, davamiyyət və imtahan balı dəyişikliklərində qeyri-adi hallar (yalnız baxış)": t(
                "Change oversight: unusual changes to marks, attendance and exam scores (view only)",
                "Контроль изменений: необычные изменения оценок, посещаемости и экзаменационных баллов (только просмотр)",
                "Değişiklik denetimi: not, devam ve sınav puanı değişikliklerinde olağandışı durumlar (yalnızca görüntüleme)",
                "Änderungsaufsicht: ungewöhnliche Änderungen an Noten, Anwesenheit und Prüfungspunkten (nur ansehen)",
            ),
        },
        "profile.section": {
            "Dəyişikliklərə nəzarət": t(
                "Change oversight", "Контроль изменений", "Değişiklik denetimi", "Änderungsaufsicht"
            ),
        },
        "registrar.journal_full_edit": {
            "Bu dərsdə artıq dəyişdirilə bilməyən q/b, i/e və ya bal var — dərsi silmək, tarixini, növünü və ya saatını dəyişmək olmaz. Dəyişiklik üçün RİM-ə müraciət edib təqdimat yazın.": t(
                "This lesson already has absences, attendance or marks that can no longer be changed — the lesson cannot be deleted, and its date, type or hours cannot be changed. To make a change, apply to the Digital Development Centre with a written request.",
                "В этом занятии уже есть пропуски, посещения или оценки, которые больше нельзя изменить, — занятие нельзя удалить, а его дату, вид или часы — изменить. Для изменения обратитесь в Центр цифрового развития с письменным представлением.",
                "Bu derste artık değiştirilemeyen devamsızlık, devam veya not var — ders silinemez; tarihi, türü veya saati değiştirilemez. Değişiklik için yazılı talep ile Dijital Gelişim Merkezi'ne başvurun.",
                "Diese Stunde enthält bereits Fehlzeiten, Anwesenheiten oder Noten, die nicht mehr geändert werden können — die Stunde kann nicht gelöscht und Datum, Art oder Stundenzahl können nicht geändert werden. Wenden Sie sich für eine Änderung mit einem schriftlichen Antrag an das Zentrum für digitale Entwicklung.",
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
