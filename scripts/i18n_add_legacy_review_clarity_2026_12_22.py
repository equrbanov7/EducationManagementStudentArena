#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-22: «Köçürülmüş nəticələrin dəqiqləşdirilməsi» aydınlığı.

Yeni başlıqlar («Köhnə sistemdəki bal» / «İndiki sistemdəki bal»), izah bloku, iki görünüş
(«Əsas iş siyahısı» / «Arayış üçün»), «Niyə burada» cümlələri və «Avtomatik təsdiqlənib».
``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_legacy_review_clarity_2026_12_22.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_A = "accounts.legacy_review"
_R = "registrar.legacy_grade_review"

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (_A, "Arayış üçün"): ("For reference", "Для справки", "Bilgi için", "Zur Information"),
    (_A, "Bu səhifədə nə etməli?"): (
        "What to do on this page?",
        "Что делать на этой странице?",
        "Bu sayfada ne yapmalı?",
        "Was ist auf dieser Seite zu tun?",
    ),
    (
        _A,
        "Bu sətirlər heç bir indiki tələbə qeydiyyatına bağlanmayıb və indiki ballara təsir etmir — yalnız arayış "
        "üçün göstərilir. Onların qrupu və fənni olmadığından struktur, fənn, müəllim və semestr süzgəcləri burada "
        "nəticə vermir; köhnə ID ilə axtarın.",
    ): (
        "These rows are not linked to any current student enrolment and do not affect current scores — they are "
        "shown for reference only. They have no group or subject, so the structure, subject, teacher and semester "
        "filters do not apply here; search by the old ID.",
        "Эти строки не привязаны ни к одной текущей записи студента и не влияют на текущие баллы — они показаны "
        "только для справки. У них нет группы и предмета, поэтому фильтры по структуре, предмету, преподавателю и "
        "семестру здесь не действуют; ищите по старому ID.",
        "Bu satırlar hiçbir güncel öğrenci kaydına bağlı değildir ve güncel puanları etkilemez — yalnızca bilgi "
        "için gösterilir. Grupları ve dersleri olmadığından yapı, ders, öğretmen ve dönem filtreleri burada sonuç "
        "vermez; eski kimlik ile arayın.",
        "Diese Zeilen sind mit keiner aktuellen Einschreibung verknüpft und beeinflussen keine aktuellen Noten — "
        "sie werden nur zur Information angezeigt. Sie haben keine Gruppe und kein Fach, daher greifen die Filter "
        "für Struktur, Fach, Lehrkraft und Semester hier nicht; suchen Sie nach der alten ID.",
    ),
    (_A, "Giriş"): ("Entry", "Допуск", "Giriş puanı", "Zulassung"),
    (_A, "Görünüş"): ("View", "Вид", "Görünüm", "Ansicht"),
    (_A, "Köhnə sistemdəki bal"): (
        "Score in the old system",
        "Балл в старой системе",
        "Eski sistemdeki puan",
        "Note im alten System",
    ),
    (
        _A,
        "Köhnə sistemdən köçürülmüş imtahan nəticələrindən yoxlanmalı olanlar burada toplanır. Köhnə sistemdəki "
        "dəyər heç vaxt silinmir və üzərindən yazılmır.",
    ): (
        "Exam results transferred from the old system that need checking are collected here. The value from the "
        "old system is never deleted or overwritten.",
        "Здесь собраны перенесённые из старой системы результаты экзаменов, которые нужно проверить. Значение из "
        "старой системы никогда не удаляется и не перезаписывается.",
        "Eski sistemden aktarılan ve kontrol edilmesi gereken sınav sonuçları burada toplanır. Eski sistemdeki "
        "değer asla silinmez ve üzerine yazılmaz.",
        "Hier werden aus dem alten System übernommene Prüfungsergebnisse gesammelt, die geprüft werden müssen. "
        "Der Wert aus dem alten System wird nie gelöscht oder überschrieben.",
    ),
    (_A, "Təkrar imtahan"): ("Resit", "Пересдача", "Bütünleme", "Wiederholungsprüfung"),
    (_A, "Yekun"): ("Final", "Итог", "Sonuç", "Endnote"),
    (_A, "indiki sistemdə bal yoxdur"): (
        "no score in the current system",
        "в текущей системе балла нет",
        "güncel sistemde puan yok",
        "keine Note im aktuellen System",
    ),
    (
        _A,
        "«Köhnə sistemdəki bal» — köhnə sistemdən olduğu kimi gətirilmiş ballar: giriş, imtahan, təkrar imtahan və "
        "yekun.",
    ): (
        "“Score in the old system” — scores brought over from the old system as they were: entry, exam, resit and "
        "final.",
        "«Балл в старой системе» — баллы, перенесённые из старой системы как есть: допуск, экзамен, пересдача и "
        "итог.",
        "“Eski sistemdeki puan” — eski sistemden olduğu gibi getirilen puanlar: giriş, sınav, bütünleme ve sonuç.",
        "„Note im alten System“ — unverändert aus dem alten System übernommene Noten: Zulassung, Prüfung, "
        "Wiederholungsprüfung und Endnote.",
    ),
    (_A, "«Niyə burada» — sətrin niyə yoxlamaya düşdüyü, sətrin öz rəqəmləri ilə."): (
        "“Why it is here” — why the row needs checking, in terms of its own numbers.",
        "«Почему здесь» — почему строка попала на проверку, с её собственными цифрами.",
        "“Neden burada” — satırın neden kontrole düştüğü, satırın kendi rakamlarıyla.",
        "„Warum hier“ — warum die Zeile geprüft werden muss, mit ihren eigenen Zahlen.",
    ),
    (
        _A,
        "«İndiki sistemdəki bal» — həmin tələbənin bu fənn üzrə hazırda sistemdə saxlanan imtahan balı.",
    ): (
        "“Score in the current system” — the exam score currently stored in the system for this student in this "
        "subject.",
        "«Балл в текущей системе» — экзаменационный балл этого студента по предмету, который сейчас хранится в "
        "системе.",
        "“Güncel sistemdeki puan” — bu öğrencinin bu dersteki, şu anda sistemde kayıtlı sınav puanı.",
        "„Note im aktuellen System“ — die derzeit im System gespeicherte Prüfungsnote dieser Person in diesem " "Fach.",
    ),
    (_A, "İmtahan"): ("Exam", "Экзамен", "Sınav", "Prüfung"),
    (
        _A,
        "İndiki bal doğrudursa — «Təsdiqlə». Səhvdirsə — «Düzəlt» (təsdiqedici sənədlə). Əmin deyilsinizsə — "
        "«Mübahisəli».",
    ): (
        "If the current score is correct — “Confirm”. If it is wrong — “Correct” (with a supporting document). "
        "If you are not sure — “Disputed”.",
        "Если текущий балл верен — «Подтвердить». Если неверен — «Исправить» (с подтверждающим документом). Если "
        "не уверены — «Спорно».",
        "Güncel puan doğruysa — “Onayla”. Yanlışsa — “Düzelt” (destekleyici belgeyle). Emin değilseniz — "
        "“Tartışmalı”.",
        "Ist die aktuelle Note richtig — „Bestätigen“. Ist sie falsch — „Korrigieren“ (mit Nachweis). Wenn Sie "
        "unsicher sind — „Strittig“.",
    ),
    (_A, "İndiki sistemdəki bal"): (
        "Score in the current system",
        "Балл в текущей системе",
        "Güncel sistemdeki puan",
        "Note im aktuellen System",
    ),
    (_A, "Əsas iş siyahısı"): ("Main work list", "Основной рабочий список", "Ana iş listesi", "Hauptarbeitsliste"),
    (_R, "Avtomatik təsdiqlənib"): (
        "Confirmed automatically",
        "Подтверждено автоматически",
        "Otomatik onaylandı",
        "Automatisch bestätigt",
    ),
    (
        _R,
        "Köhnə sistemdə %(what)s %(value)s — 50-dən yüksəkdir, amma bu fənnin 100 ballıq şkalada olub-olmadığı "
        "bilinmir.",
    ): (
        "In the old system the %(what)s is %(value)s — above 50, but it is not known whether this subject used a "
        "100-point scale.",
        "В старой системе %(what)s — %(value)s: выше 50, но неизвестно, использовалась ли для этого предмета "
        "100-балльная шкала.",
        "Eski sistemde %(what)s %(value)s — 50'nin üzerinde, ancak bu dersin 100 puanlık ölçekte olup olmadığı "
        "bilinmiyor.",
        "Im alten System beträgt die %(what)s %(value)s — über 50, aber es ist unbekannt, ob dieses Fach eine "
        "100-Punkte-Skala hatte.",
    ),
    (_R, "Köhnə sistemdə %(what)s %(value)s — icazə verilən %(bounds)s aralığından kənardır."): (
        "In the old system the %(what)s is %(value)s — outside the allowed %(bounds)s range.",
        "В старой системе %(what)s — %(value)s: вне допустимого диапазона %(bounds)s.",
        "Eski sistemde %(what)s %(value)s — izin verilen %(bounds)s aralığının dışında.",
        "Im alten System beträgt die %(what)s %(value)s — außerhalb des zulässigen Bereichs %(bounds)s.",
    ),
    (_R, "Köhnə sistemdə bu xana üçün bir-birinə zidd bir neçə dəyər var — kağız jurnalla tutuşdurun."): (
        "The old system has several conflicting values for this cell — compare with the paper journal.",
        "В старой системе для этой ячейки есть несколько противоречащих значений — сверьте с бумажным журналом.",
        "Eski sistemde bu hücre için birbiriyle çelişen birkaç değer var — kâğıt defterle karşılaştırın.",
        "Im alten System gibt es für diese Zelle mehrere widersprüchliche Werte — mit dem Papierjournal abgleichen.",
    ),
    (_R, "Köhnə sistemdə imtahan balı %(old)s, indiki sistemdə %(live)s — fərqlidir."): (
        "Exam score is %(old)s in the old system and %(live)s in the current system — they differ.",
        "Экзаменационный балл в старой системе %(old)s, в текущей %(live)s — они различаются.",
        "Sınav puanı eski sistemde %(old)s, güncel sistemde %(live)s — farklı.",
        "Prüfungsnote im alten System %(old)s, im aktuellen System %(live)s — sie weichen ab.",
    ),
    (_R, "Köhnə sətir heç bir indiki tələbə qeydiyyatına bağlanmayıb — indiki ballara təsir etmir."): (
        "The old row is not linked to any current student enrolment — it does not affect current scores.",
        "Старая строка не привязана ни к одной текущей записи студента — на текущие баллы не влияет.",
        "Eski satır hiçbir güncel öğrenci kaydına bağlı değil — güncel puanları etkilemez.",
        "Die alte Zeile ist mit keiner aktuellen Einschreibung verknüpft — sie beeinflusst keine aktuellen Noten.",
    ),
    (_R, "Köhnə və indiki sistemdə imtahan balı fərqli idi; baxış zamanı uyğunlaşdırılıb (indi %(live)s)."): (
        "The exam score differed between the old and current system; it was aligned during review (now %(live)s).",
        "Экзаменационный балл в старой и текущей системе различался; при проверке он приведён в соответствие "
        "(сейчас %(live)s).",
        "Sınav puanı eski ve güncel sistemde farklıydı; inceleme sırasında eşitlendi (şimdi %(live)s).",
        "Die Prüfungsnote wich zwischen altem und aktuellem System ab; bei der Prüfung angeglichen (jetzt %(live)s).",
    ),
    (_R, "Tələbənin köhnə jurnaldakı qrupu indiki qrupu ilə üst-üstə düşmür — indiki ballara təsir etmir."): (
        "The student's group in the old journal does not match the current group — it does not affect current "
        "scores.",
        "Группа студента в старом журнале не совпадает с текущей — на текущие баллы не влияет.",
        "Öğrencinin eski defterdeki grubu güncel grubuyla örtüşmüyor — güncel puanları etkilemez.",
        "Die Gruppe im alten Journal stimmt nicht mit der aktuellen Gruppe überein — keine Auswirkung auf aktuelle "
        "Noten.",
    ),
    (_R, "giriş balı"): ("entry score", "балл допуска", "giriş puanı", "Zulassungsnote"),
    (_R, "imtahan balı"): ("exam score", "экзаменационный балл", "sınav puanı", "Prüfungsnote"),
    (_R, "təkrar imtahan balı"): ("resit score", "балл пересдачи", "bütünleme puanı", "Wiederholungsnote"),
    (_R, "yekun bal"): ("final score", "итоговый балл", "sonuç puanı", "Endnote"),
}


def main():
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        po = polib.pofile(path)
        existing = {(e.msgctxt, e.msgid) for e in po}
        added = 0
        for (ctx, msgid), (en, ru, tr, de) in STRINGS.items():
            if (ctx, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            flags = ["python-format"] if "%(" in msgid else []
            po.append(polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr, flags=flags))
            added += 1
        po.save(path)
        subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{added}")


if __name__ == "__main__":
    main()
