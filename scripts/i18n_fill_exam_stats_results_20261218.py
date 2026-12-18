#!/usr/bin/env python3
"""«İmtahan statistikaları» — Midterm / yekun nəticə analitikası (sahib 2026-12-18): yeni UI mətnləri.

Yeni msgid-lər əlavə olunur və ``.mo`` yığılır; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "exams.center.stats.results"

# msgid → (en, ru, tr, de)
ENTRIES = {
    "Test (onlayn)": ("Test (online)", "Тест (онлайн)", "Test (çevrimiçi)", "Test (online)"),
    "Yazılı": ("Written", "Письменный", "Yazılı sınav", "Schriftlich"),
    "Praktiki": ("Practical", "Практический", "Uygulamalı", "Praktisch"),
    "Jurnalda yazılıb": ("Entered in the journal", "Внесено в журнал", "Deftere girildi", "Im Journal eingetragen"),
    "Forma qeyd olunmayıb": ("Form not recorded", "Форма не указана", "Biçim kaydedilmemiş", "Form nicht erfasst"),
    "Fəndən azad": ("Exempt from the subject", "Освобождён от предмета", "Dersten muaf", "Vom Fach befreit"),
    "Bütün formalar": ("All forms", "Все формы", "Tüm biçimler", "Alle Formen"),
    "Bal aralığı": ("Score range", "Диапазон баллов", "Puan aralığı", "Punktebereich"),
    "min": ("from", "мин", "en az", "von"),
    "Minimum bal": ("Minimum score", "Минимальный балл", "Minimum puan", "Mindestpunktzahl"),
    "maks": ("max", "макс", "en çok", "max"),
    "Maksimum bal": ("Maximum score", "Максимальный балл", "Maksimum puan", "Höchstpunktzahl"),
    "Şkala": ("Scale", "Шкала", "Ölçek", "Skala"),
    "Hərf (A–F)": ("Letter (A–F)", "Буква (A–F)", "Harf (A–F)", "Buchstabe (A–F)"),
    "Onlayn imtahan cəhdləri": (
        "Online exam attempts",
        "Онлайн-попытки экзаменов",
        "Çevrimiçi sınav denemeleri",
        "Online-Prüfungsversuche",
    ),
    "Bu forma üzrə onlayn cəhd yoxdur — yazılı və praktiki nəticələr yuxarıdakı «Nəticə analitikası» bölməsindədir.": (
        "No online attempts for this form — written and practical results are in the «Results analytics» section above.",
        "Онлайн-попыток для этой формы нет — письменные и практические результаты в разделе «Аналитика результатов» выше.",
        "Bu biçimde çevrimiçi deneme yok — yazılı ve uygulamalı sonuçlar yukarıdaki «Sonuç analizi» bölümündedir.",
        "Keine Online-Versuche für diese Form — schriftliche und praktische Ergebnisse stehen oben unter «Ergebnisanalyse».",
    ),
    "Yekun nəticələr hazırlanır…": (
        "Final results are being prepared…",
        "Итоговые результаты готовятся…",
        "Final sonuçları hazırlanıyor…",
        "Endergebnisse werden vorbereitet…",
    ),
    "Bəzi dövrlərin yekun nəticələri hələ hazırlanır — rəqəmlər natamam ola bilər.": (
        "Final results for some periods are still being prepared — the figures may be incomplete.",
        "Итоговые результаты некоторых периодов ещё готовятся — цифры могут быть неполными.",
        "Bazı dönemlerin final sonuçları hâlâ hazırlanıyor — rakamlar eksik olabilir.",
        "Die Endergebnisse einiger Zeiträume werden noch vorbereitet — die Zahlen können unvollständig sein.",
    ),
    "Midterm və ya Final tipini seçin — yazılı, praktiki və test nəticələrinin ümumi statistikası burada görünəcək": (
        "Choose the Midterm or Final type — overall statistics for written, practical and test results will appear here",
        "Выберите тип Midterm или Final — здесь появится общая статистика письменных, практических и тестовых результатов",
        "Midterm veya Final türünü seçin — yazılı, uygulamalı ve test sonuçlarının genel istatistiği burada görünecek",
        "Wählen Sie den Typ Midterm oder Final — hier erscheint die Gesamtstatistik der schriftlichen, praktischen und Testergebnisse",
    ),
    "Nəticə analitikasını yükləmək alınmadı. Bir az sonra yenidən cəhd edin.": (
        "Could not load the results analytics. Please try again shortly.",
        "Не удалось загрузить аналитику результатов. Повторите попытку чуть позже.",
        "Sonuç analizi yüklenemedi. Biraz sonra tekrar deneyin.",
        "Die Ergebnisanalyse konnte nicht geladen werden. Bitte versuchen Sie es gleich erneut.",
    ),
    "Məlumat yoxdur": ("No data", "Нет данных", "Veri yok", "Keine Daten"),
    "Seçilmiş filtrlərə uyğun nəticə tapılmadı.": (
        "No results match the selected filters.",
        "По выбранным фильтрам результатов нет.",
        "Seçilen filtrelere uygun sonuç bulunamadı.",
        "Keine Ergebnisse für die gewählten Filter.",
    ),
    "Dövrlər": ("Periods", "Периоды", "Dönemler", "Zeiträume"),
    "Nəticə": ("Results", "Результаты", "Sonuç", "Ergebnisse"),
    "Tələbə": ("Students", "Студенты", "Öğrenci", "Studierende"),
    "nəticə": ("results", "результатов", "sonuç", "Ergebnisse"),
    "tələbə": ("students", "студентов", "öğrenci", "Studierende"),
    "fənn": ("subjects", "предметов", "ders", "Fächer"),
    "qrup": ("groups", "групп", "grup", "Gruppen"),
    "Orta bal": ("Average score", "Средний балл", "Ortalama puan", "Durchschnittspunktzahl"),
    "Median": ("Median value", "Медиана", "Medyan", "Medianwert"),
    "≥ yarı": ("≥ half", "≥ половины", "≥ yarısı", "≥ Hälfte"),
    "0 bal": ("0 points", "0 баллов", "0 puan", "0 Punkte"),
    "Tam bal": ("Full score", "Полный балл", "Tam puan", "Volle Punktzahl"),
    "aralığında": ("in range", "в диапазоне", "aralıkta", "im Bereich"),
    "Say": ("Count", "Количество", "Sayı", "Anzahl"),
    "Orta nəticə": ("Average result", "Средний результат", "Ortalama sonuç", "Durchschnittsergebnis"),
    "Orta imtahan balı": (
        "Average exam score",
        "Средний балл экзамена",
        "Ortalama sınav puanı",
        "Durchschnittliche Prüfungspunktzahl",
    ),
    "Orta yekun bal": (
        "Average total score",
        "Средний итоговый балл",
        "Ortalama toplam puan",
        "Durchschnittliche Gesamtpunktzahl",
    ),
    "Keçib": ("Passed", "Сдали", "Geçti", "Bestanden"),
    "keçib": ("passed", "сдали", "geçti", "bestanden"),
    "kəsilib": ("failed", "не сдали", "kaldı", "nicht bestanden"),
    "Nəticəsiz": ("No result", "Без результата", "Sonuçsuz", "Ohne Ergebnis"),
    "Nəticə analitikası": ("Results analytics", "Аналитика результатов", "Sonuç analizi", "Ergebnisanalyse"),
    "Midterm və final nəticələri reyestrdən hesablanır — yazılı, praktiki (köçürülmüş kağız ballar) və onlayn test birlikdə.": (
        "Midterm and final results are calculated from the registry — written, practical (transferred paper scores) and online tests together.",
        "Результаты Midterm и итогового экзамена считаются по реестру — письменные, практические (перенесённые бумажные баллы) и онлайн-тесты вместе.",
        "Midterm ve final sonuçları kayıttan hesaplanır — yazılı, uygulamalı (aktarılan kâğıt puanlar) ve çevrimiçi test birlikte.",
        "Midterm- und Endergebnisse werden aus dem Register berechnet — schriftlich, praktisch (übertragene Papierpunkte) und Online-Tests zusammen.",
    ),
    "Bal paylanması": ("Score distribution", "Распределение баллов", "Puan dağılımı", "Punkteverteilung"),
    "bal aralıqları üzrə nəticə sayı, forma üzrə": (
        "results per score band, by form",
        "число результатов по интервалам баллов, по формам",
        "puan aralıklarına göre sonuç sayısı, biçime göre",
        "Ergebnisse je Punkteband, nach Form",
    ),
    "Formalar üzrə müqayisə": (
        "Comparison by form",
        "Сравнение по формам",
        "Biçimlere göre karşılaştırma",
        "Vergleich nach Form",
    ),
    "orta nəticə": ("average result", "средний результат", "ortalama sonuç", "Durchschnittsergebnis"),
    "Komponentlər üzrə": ("By component", "По компонентам", "Bileşenlere göre", "Nach Komponente"),
    "Formalar": ("Forms", "Формы", "Biçimler", "Formen"),
    "Forma": ("Form", "Форма", "Biçim", "Form"),
    "Aralıqda": ("In range", "В диапазоне", "Aralıkta", "Im Bereich"),
    "Reytinqlər": ("Rankings", "Рейтинги", "Sıralamalar", "Ranglisten"),
    "Ən yüksək orta bal — fənlər": (
        "Highest average — subjects",
        "Самый высокий средний балл — предметы",
        "En yüksek ortalama — dersler",
        "Höchster Durchschnitt — Fächer",
    ),
    "Ən aşağı orta bal — fənlər": (
        "Lowest average — subjects",
        "Самый низкий средний балл — предметы",
        "En düşük ortalama — dersler",
        "Niedrigster Durchschnitt — Fächer",
    ),
    "Ən yüksək orta bal — müəllimlər": (
        "Highest average — teachers",
        "Самый высокий средний балл — преподаватели",
        "En yüksek ortalama — öğretmenler",
        "Höchster Durchschnitt — Lehrende",
    ),
    "Ən aşağı orta bal — müəllimlər": (
        "Lowest average — teachers",
        "Самый низкий средний балл — преподаватели",
        "En düşük ortalama — öğretmenler",
        "Niedrigster Durchschnitt — Lehrende",
    ),
    "Ən yüksək orta bal — qruplar": (
        "Highest average — groups",
        "Самый высокий средний балл — группы",
        "En yüksek ortalama — gruplar",
        "Höchster Durchschnitt — Gruppen",
    ),
    "Ən aşağı orta bal — qruplar": (
        "Lowest average — groups",
        "Самый низкий средний балл — группы",
        "En düşük ortalama — gruplar",
        "Niedrigster Durchschnitt — Gruppen",
    ),
    "Aralığa ən çox düşən — fənlər": (
        "Most in range — subjects",
        "Больше всего в диапазоне — предметы",
        "Aralıkta en çok — dersler",
        "Am häufigsten im Bereich — Fächer",
    ),
    "Aralığa ən çox düşən — müəllimlər": (
        "Most in range — teachers",
        "Больше всего в диапазоне — преподаватели",
        "Aralıkta en çok — öğretmenler",
        "Am häufigsten im Bereich — Lehrende",
    ),
    "Tələbələr": ("Students", "Студенты", "Öğrenciler", "Studierende"),
    "Qrup": ("Group", "Группа", "Grup", "Gruppe"),
    "Fənn": ("Subject", "Предмет", "Ders", "Fach"),
    "Müəllim": ("Teacher", "Преподаватель", "Öğretmen", "Lehrkraft"),
    "Komponent": ("Component", "Компонент", "Bileşen", "Komponente"),
    "Bal": ("Score", "Балл", "Puan", "Punkte"),
    "Hərf paylanması (A–F)": (
        "Letter distribution (A–F)",
        "Распределение букв (A–F)",
        "Harf dağılımı (A–F)",
        "Buchstabenverteilung (A–F)",
    ),
    "hərfə klik — filtr": (
        "click a letter to filter",
        "нажмите на букву — фильтр",
        "harfe tıkla — filtre",
        "Buchstaben anklicken — Filter",
    ),
    "Formalar üzrə hərflər": ("Letters by form", "Буквы по формам", "Biçimlere göre harfler", "Buchstaben nach Form"),
    "hər formada hərflərin payı": (
        "share of letters in each form",
        "доля букв в каждой форме",
        "her biçimde harflerin payı",
        "Anteil der Buchstaben je Form",
    ),
    "Orta imtahan": ("Average exam", "Средний экзамен", "Ortalama sınav", "Durchschnitt Prüfung"),
    "Orta yekun": ("Average total", "Средний итог", "Ortalama toplam", "Durchschnitt gesamt"),
    "Ən çox A — fənlər": (
        "Most A grades — subjects",
        "Больше всего A — предметы",
        "En çok A — dersler",
        "Meiste A — Fächer",
    ),
    "Ən çox F — fənlər": (
        "Most F grades — subjects",
        "Больше всего F — предметы",
        "En çok F — dersler",
        "Meiste F — Fächer",
    ),
    "Ən çox A — müəllimlər": (
        "Most A grades — teachers",
        "Больше всего A — преподаватели",
        "En çok A — öğretmenler",
        "Meiste A — Lehrende",
    ),
    "Ən çox F — müəllimlər": (
        "Most F grades — teachers",
        "Больше всего F — преподаватели",
        "En çok F — öğretmenler",
        "Meiste F — Lehrende",
    ),
    "Ən yüksək orta yekun — fənlər": (
        "Highest average total — subjects",
        "Самый высокий средний итог — предметы",
        "En yüksek ortalama toplam — dersler",
        "Höchster Gesamtdurchschnitt — Fächer",
    ),
    "Ən aşağı orta yekun — fənlər": (
        "Lowest average total — subjects",
        "Самый низкий средний итог — предметы",
        "En düşük ortalama toplam — dersler",
        "Niedrigster Gesamtdurchschnitt — Fächer",
    ),
    "Formalar orta yekuna görə": (
        "Forms by average total",
        "Формы по среднему итогу",
        "Ortalama toplama göre biçimler",
        "Formen nach Gesamtdurchschnitt",
    ),
    "Giriş": ("Entry", "Допуск", "Giriş puanı", "Zulassung"),
    "İmtahan": ("Exam", "Экзамен", "Sınav", "Prüfung"),
    "Yekun": ("Total", "Итог", "Toplam", "Gesamt"),
    "Hərf": ("Letter", "Буква", "Harf", "Buchstabe"),
}


def main():
    for index, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        known = {(entry.msgctxt, entry.msgid) for entry in polib.pofile(str(path))}
        with path.open("a", encoding="utf-8") as handle:
            for msgid, values in ENTRIES.items():
                if (CTX, msgid) in known:
                    continue
                text = msgid if lang == "az" else values[index - 1]
                quoted = [json.dumps(item, ensure_ascii=False) for item in (CTX, msgid, text)]
                handle.write("\nmsgctxt {}\nmsgid {}\nmsgstr {}\n".format(*quoted))
        polib.pofile(str(path)).save_as_mofile(str(path.with_suffix(".mo")))


if __name__ == "__main__":
    main()
