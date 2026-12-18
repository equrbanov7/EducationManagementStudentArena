#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-18: «Fənn təhvili» təsdiq pəncərəsində saat + yük bloku.

Sahib: «fənnin neçə saat olduğu, bölünəndə neçə saat, müəllimin yükü nə qədər artacaq, yük bölgüsünə keçid».
``django`` kataloquna (``accounts.handover``) beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_handover_hours_2026_12_18.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_H = "accounts.handover"

#: msgid → (en, ru, tr, de)
STRINGS = {
    "Praktiki məşğələ": ("Practical session", "Практическое занятие", "Uygulama dersi", "Praktische Übung"),
    "Fənnin saatı (bir qrup)": (
        "Subject hours (one group)",
        "Часы предмета (одна группа)",
        "Ders saati (bir grup)",
        "Fachstunden (eine Gruppe)",
    ),
    "Bu jurnalın yükü (bölünmə ilə)": (
        "This journal's load (with splits)",
        "Нагрузка журнала (с делением)",
        "Bu defterin yükü (bölünmeyle)",
        "Last dieses Journals (mit Teilung)",
    ),
    "saat": ("h", "ч", "sa.", "Std."),
    "Cəmi": ("Total", "Итого", "Toplam", "Gesamt"),
    "Yükdə kim aparır": (
        "Who teaches it in the load",
        "Кто ведёт по нагрузке",
        "Yükte kim veriyor",
        "Wer es laut Last lehrt",
    ),
    "Vakant": ("Vacant", "Вакансия", "Boş kadro", "Unbesetzt"),
    "bölünməyib": ("not assigned", "не распределено", "dağıtılmadı", "nicht verteilt"),
    "patok": ("joint lecture", "поток", "ortak ders", "Sammelvorlesung"),
    "Yeni müəllim bu jurnalda": (
        "New teacher in this journal",
        "Новый преподаватель в журнале",
        "Yeni öğretmen bu defterde",
        "Neue Lehrkraft in diesem Journal",
    ),
    "Yeni müəllimin illik yükü": (
        "New teacher's annual load",
        "Годовая нагрузка нового преподавателя",
        "Yeni öğretmenin yıllık yükü",
        "Jahreslast der neuen Lehrkraft",
    ),
    "Köhnə müəllimin illik yükü": (
        "Previous teacher's annual load",
        "Годовая нагрузка прежнего преподавателя",
        "Önceki öğretmenin yıllık yükü",
        "Jahreslast der bisherigen Lehrkraft",
    ),
    "Vakant saatdan çıxır": (
        "Taken from vacant hours",
        "Снимается с вакантных часов",
        "Boş saatlerden düşülür",
        "Aus vakanten Stunden",
    ),
    "norma": ("norm", "норма", "norm", "Norm"),
    "normadan artıq": ("over the norm", "сверх нормы", "normun üzerinde", "über der Norm"),
    "Yükün necə dəyişəcəyini görmək üçün yeni müəllimi seçin.": (
        "Pick the new teacher to see how the load changes.",
        "Выберите нового преподавателя, чтобы увидеть изменение нагрузки.",
        "Yükün nasıl değişeceğini görmek için yeni öğretmeni seçin.",
        "Wählen Sie die neue Lehrkraft, um die Laständerung zu sehen.",
    ),
    "Yük bölgüsündə aç": (
        "Open in load distribution",
        "Открыть в распределении нагрузки",
        "Yük dağılımında aç",
        "In der Lastverteilung öffnen",
    ),
    "Yük sətri (redaktə icazəniz yoxdur)": (
        "Load row (you cannot edit it)",
        "Строка нагрузки (нет права редактирования)",
        "Yük satırı (düzenleme yetkiniz yok)",
        "Lastzeile (keine Bearbeitungsrechte)",
    ),
    "Təhvil yalnız jurnalı köçürür; «sonra» rəqəmi bu pay yükdə də yeni müəllimə keçəndə olacaq cəmdir. "
    "Yükü «Yük bölgüsü»ndə dəyişin.": (
        "The handover moves only the journal; the “after” figure is the total once this share also moves to the new "
        "teacher in the load. Change the load in “Load distribution”.",
        "Передача переносит только журнал; «после» — итог, когда эта доля перейдёт новому преподавателю и в нагрузке. "
        "Нагрузку меняйте в «Распределении нагрузки».",
        "Devir yalnızca defteri taşır; «sonra» rakamı bu pay yükte de yeni öğretmene geçtiğinde oluşacak toplamdır. "
        "Yükü «Yük dağılımı»nda değiştirin.",
        "Die Übergabe verschiebt nur das Journal; „danach“ ist die Summe, wenn dieser Anteil auch in der Last zur neuen "
        "Lehrkraft wechselt. Ändern Sie die Last in der „Lastverteilung“.",
    ),
    "Yükdə sətir yoxdur": ("No load row", "Нет строки нагрузки", "Yükte satır yok", "Keine Lastzeile"),
    "Saatlar hesablanır…": (
        "Calculating hours…",
        "Считаем часы…",
        "Saatler hesaplanıyor…",
        "Stunden werden berechnet…",
    ),
    "Saatları yükləmək alınmadı.": (
        "Could not load the hours.",
        "Не удалось загрузить часы.",
        "Saatler yüklenemedi.",
        "Stunden konnten nicht geladen werden.",
    ),
    "Bu fənn üçün «Yük bölgüsü»ndə sətir tapılmadı — saat və yük proqnozu yoxdur. Kafedra yükü daxil etməlidir.": (
        "No row for this subject in “Load distribution” — no hours or load forecast. The chair must enter the load.",
        "Для этого предмета нет строки в «Распределении нагрузки» — часов и прогноза нет. Кафедра должна внести нагрузку.",
        "Bu ders için «Yük dağılımı»nda satır yok — saat ve yük tahmini yok. Bölüm yükü girmelidir.",
        "Für dieses Fach gibt es keine Zeile in der „Lastverteilung“ — keine Stunden und keine Prognose. Der Lehrstuhl "
        "muss die Last eintragen.",
    ),
    "Tədris planında: %(plan)s; yükdə: %(load)s. Yükdə səhv varsa «Yük bölgüsü»ndə düzəldin.": (
        "Curriculum: %(plan)s; load: %(load)s. If the load is wrong, fix it in “Load distribution”.",
        "Учебный план: %(plan)s; нагрузка: %(load)s. Если в нагрузке ошибка, исправьте её в «Распределении нагрузки».",
        "Öğretim planı: %(plan)s; yük: %(load)s. Yük hatalıysa «Yük dağılımı»nda düzeltin.",
        "Lehrplan: %(plan)s; Last: %(load)s. Ist die Last falsch, korrigieren Sie sie in der „Lastverteilung“.",
    ),
    "Rəsmi saat: %(official)s; jurnalda keçiləcək plan: %(plan)s (fərqi «Passiv» dərslər doldurur).": (
        "Official hours: %(official)s; journal plan: %(plan)s (the gap is filled by “Passive” lessons).",
        "Официальные часы: %(official)s; план журнала: %(plan)s (разницу заполняют «пассивные» занятия).",
        "Resmî saat: %(official)s; defter planı: %(plan)s (fark «Pasif» derslerle dolar).",
        "Offizielle Stunden: %(official)s; Journalplan: %(plan)s (die Differenz füllen „passive“ Stunden).",
    ),
    "%(kind)s: yükdə bu qrup üçün plandan çox saat bölünüb — təkrar sətir və ya səhv bölgü ola bilər.": (
        "%(kind)s: more hours are assigned for this group than planned — possibly a duplicate row or a wrong split.",
        "%(kind)s: для этой группы распределено больше часов, чем по плану — возможно, дубль строки или ошибка.",
        "%(kind)s: bu grup için plandan fazla saat dağıtılmış — tekrar satır veya hatalı dağılım olabilir.",
        "%(kind)s: für diese Gruppe sind mehr Stunden verteilt als geplant — evtl. doppelte Zeile oder falsche Teilung.",
    ),
    "Patok: mühazirə %(groups)s ilə ortaqdır — yükdə bir dəfə sayılır.": (
        "Joint lecture with %(groups)s — counted once in the load.",
        "Поток: лекция общая с %(groups)s — в нагрузке считается один раз.",
        "Ortak ders: %(groups)s ile birlikte — yükte bir kez sayılır.",
        "Sammelvorlesung mit %(groups)s — in der Last einmal gezählt.",
    ),
    "%(kind)s: %(hours)d saatlıq bölgünün hansı qrupa aid olduğu yükdə aydın yazılmayıb.": (
        "%(kind)s: the load does not say which group %(hours)d assigned hours belong to.",
        "%(kind)s: в нагрузке не указано, к какой группе относятся %(hours)d ч.",
        "%(kind)s: yükte %(hours)d saatlik dağılımın hangi gruba ait olduğu belirtilmemiş.",
        "%(kind)s: In der Last ist nicht angegeben, zu welcher Gruppe %(hours)d verteilte Stunden gehören.",
    ),
    "%(kind)s: jurnalda %(journal)s aparır, yükdə isə %(load)s.": (
        "%(kind)s: the journal is held by %(journal)s, the load says %(load)s.",
        "%(kind)s: в журнале ведёт %(journal)s, а по нагрузке — %(load)s.",
        "%(kind)s: defterde %(journal)s, yükte ise %(load)s.",
        "%(kind)s: im Journal führt %(journal)s, laut Last %(load)s.",
    ),
    "vakant": ("vacant", "вакансия", "boş kadro", "unbesetzt"),
    "Saat və dərs yükü": (
        "Hours and teaching load",
        "Часы и учебная нагрузка",
        "Saatler ve ders yükü",
        "Stunden und Lehrlast",
    ),
}


def _quote(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    """Girişlər faylın SONUNA mətn kimi əlavə olunur — ``polib.save`` bütün kataloqu yenidən sardığı üçün (böyük diff,
    paralel sessiyalarla konflikt) yalnız mövcudluq yoxlamasına polib işlədilir."""
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        existing = {(e.msgctxt, e.msgid) for e in polib.pofile(path)}
        chunks = []
        for msgid, (en, ru, tr, de) in STRINGS.items():
            if (_H, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            flag = "#, python-format\n" if "%(" in msgid else ""
            chunks.append(f"\n{flag}msgctxt {_quote(_H)}\nmsgid {_quote(msgid)}\nmsgstr {_quote(msgstr)}\n")
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("".join(chunks))
        subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
