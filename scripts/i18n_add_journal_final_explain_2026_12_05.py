#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-05: jurnalın «Yekun qiymət» tabı (q/b sayı, fənnə görə seminar / lab adı, «niyə bu bal?»
dialoqu).

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_journal_final_explain_2026_12_05.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_X = "registrar.journal_explain"
_J = "registrar.journal"

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (_J, "BURAXILAN"): ("MISSED", "ПРОПУЩЕНО", "DEVAMSIZLIK", "FEHLZEITEN"),
    (_J, "üzrsüz q/b sayı"): (
        "unexcused absences (count)",
        "число неуважительных пропусков",
        "mazeretsiz devamsızlık sayısı",
        "Anzahl unentschuldigter Fehltage",
    ),
    (_X, "Balın izahı — klikləyin"): (
        "Score explanation — click",
        "Расшифровка балла — нажмите",
        "Puan açıklaması — tıklayın",
        "Punkteerklärung — klicken",
    ),
    (_X, "Balın izahı"): ("Score explanation", "Расшифровка балла", "Puan açıklaması", "Punkteerklärung"),
    (
        _X,
        "Seminar / Laboratoriya = seminar ortasının yarısı + laboratoriya ortasının yarısı (5 + 5); balı olmayan növ 0 "
        "sayılır.",
    ): (
        "Seminar / Lab = half of the seminar average + half of the lab average (5 + 5); a type without marks counts as 0.",
        "Семинар / Лаборатория = половина среднего по семинарам + половина среднего по лабораторным (5 + 5); вид без "
        "оценок считается 0.",
        "Seminer / Laboratuvar = seminer ortalamasının yarısı + laboratuvar ortalamasının yarısı (5 + 5); notu olmayan "
        "tür 0 sayılır.",
        "Seminar / Labor = halber Seminardurchschnitt + halber Labordurchschnitt (5 + 5); eine Art ohne Noten zählt 0.",
    ),
    (_X, "Buraxılan = üzrsüz q/b sayı (1 q/b = 2 saatlıq dərs); buraxılış həddi saatla hesablanır."): (
        "Missed = number of unexcused absences (1 absence = a 2-hour class); the admission limit is counted in hours.",
        "Пропущено = число неуважительных пропусков (1 пропуск = 2-часовое занятие); допуск считается в часах.",
        "Devamsızlık = mazeretsiz devamsızlık sayısı (1 devamsızlık = 2 saatlik ders); sınav sınırı saatle hesaplanır.",
        "Fehlzeiten = Anzahl unentschuldigter Fehltage (1 Fehltag = 2-stündige Stunde); die Zulassungsgrenze wird in "
        "Stunden berechnet.",
    ),
    (_X, "Tələbənin sətrinə klikləyin — balın necə yığıldığı tarixləri ilə açılır."): (
        "Click a student's row to see how the score was built up, with dates.",
        "Нажмите на строку студента — откроется, как сложился балл, с датами.",
        "Öğrencinin satırına tıklayın — puanın nasıl oluştuğu tarihleriyle açılır.",
        "Klicken Sie auf die Zeile eines Studierenden — die Zusammensetzung der Punkte wird mit Daten angezeigt.",
    ),
    (_X, "Giriş balı = davamiyyət + %(act)s + Midterm; tam ədədə yuvarlaqlaşdırılır (tavan"): (
        "Pre-exam score = attendance + %(act)s + Midterm; rounded to a whole number (cap",
        "Допуск. балл = посещаемость + %(act)s + Midterm; округляется до целого (максимум",
        "Sınav öncesi puan = devam + %(act)s + Ara sınav; tam sayıya yuvarlanır (tavan",
        "Vorprüfungspunkte = Anwesenheit + %(act)s + Midterm; auf ganze Zahl gerundet (Obergrenze",
    ),
    (_X, "Giriş balı = davamiyyət + %(act)s + Midterm + sərbəst iş; tam ədədə yuvarlaqlaşdırılır (tavan"): (
        "Pre-exam score = attendance + %(act)s + Midterm + independent work; rounded to a whole number (cap",
        "Допуск. балл = посещаемость + %(act)s + Midterm + самостоятельная работа; округляется до целого (максимум",
        "Sınav öncesi puan = devam + %(act)s + Ara sınav + bağımsız çalışma; tam sayıya yuvarlanır (tavan",
        "Vorprüfungspunkte = Anwesenheit + %(act)s + Midterm + Selbststudium; auf ganze Zahl gerundet (Obergrenze",
    ),
    (_X, "Davamiyyət"): ("Attendance", "Посещаемость", "Devam", "Anwesenheit"),
    (_X, "Midterm"): ("Midterm exam", "Промежуточный экзамен (Midterm)", "Ara sınav", "Zwischenprüfung (Midterm)"),
    (_X, "Sərbəst iş"): ("Independent work", "Самостоятельная работа", "Bağımsız çalışma", "Selbststudium"),
    (_X, "İmtahana qədər bal"): ("Pre-exam score", "Балл до экзамена", "Sınav öncesi puan", "Punkte vor der Prüfung"),
    (_X, "tavan %(cap)s ilə kəsilir"): (
        "capped at %(cap)s",
        "ограничено максимумом %(cap)s",
        "%(cap)s tavanıyla sınırlanır",
        "auf %(cap)s begrenzt",
    ),
    (_X, "tam ədədə yuvarlaqlaşdırılır"): (
        "rounded to a whole number",
        "округляется до целого",
        "tam sayıya yuvarlanır",
        "auf ganze Zahl gerundet",
    ),
    (_X, "Plan: %(plan)s saat · buraxılan (üzrsüz): %(hours)s saat = %(qb)s q/b"): (
        "Plan: %(plan)s h · missed (unexcused): %(hours)s h = %(qb)s absences",
        "План: %(plan)s ч · пропущено (неуважительно): %(hours)s ч = %(qb)s пропусков",
        "Plan: %(plan)s saat · kaçırılan (mazeretsiz): %(hours)s saat = %(qb)s devamsızlık",
        "Plan: %(plan)s Std. · versäumt (unentschuldigt): %(hours)s Std. = %(qb)s Fehltage",
    ),
    (_X, "hədd %(pct)s%% = %(allowed)s saat"): (
        "limit %(pct)s%% = %(allowed)s h",
        "лимит %(pct)s%% = %(allowed)s ч",
        "sınır %%%(pct)s = %(allowed)s saat",
        "Grenze %(pct)s%% = %(allowed)s Std.",
    ),
    (_X, "Buraxılan saat həddi keçib — davamiyyət 0, tələbə imtahana buraxılmır."): (
        "The absence limit is exceeded — attendance is 0 and the student is not admitted to the exam.",
        "Лимит пропусков превышен — посещаемость 0, студент не допускается к экзамену.",
        "Devamsızlık sınırı aşıldı — devam 0, öğrenci sınava alınmaz.",
        "Fehlzeitengrenze überschritten — Anwesenheit 0, keine Prüfungszulassung.",
    ),
    (_X, "Plan saatı məlum deyil — davamiyyət tam 10 sayılır."): (
        "Planned hours are unknown — attendance counts as a full 10.",
        "Плановые часы неизвестны — посещаемость считается полной (10).",
        "Plan saati bilinmiyor — devam tam 10 sayılır.",
        "Planstunden unbekannt — Anwesenheit zählt voll mit 10.",
    ),
    (_X, "Rəsmi istisna (idmançı): hədd buraxılışı dayandırmır."): (
        "Official exemption (athlete): the limit does not block admission.",
        "Официальное исключение (спортсмен): лимит не блокирует допуск.",
        "Resmi muafiyet (sporcu): sınır sınava girişi engellemez.",
        "Offizielle Ausnahme (Sportler): die Grenze verhindert die Zulassung nicht.",
    ),
    (_X, "yazılmayıb"): ("not entered", "не выставлено", "girilmedi", "nicht eingetragen"),
    (_X, "Midterm balı yazılmayıb — 0."): (
        "No Midterm score entered — 0.",
        "Балл Midterm не выставлен — 0.",
        "Ara sınav puanı girilmedi — 0.",
        "Keine Midterm-Punkte eingetragen — 0.",
    ),
    (
        _X,
        "Müəllimin «Fərdi yaradıcılıq işi» tabında yazdığı bal: %(score)s / 10 (%(date)s). Seminar / laboratoriya "
        "balları bu fəndə sayılmır.",
    ): (
        "Score entered by the teacher on the “Individual creative work” tab: %(score)s / 10 (%(date)s). Seminar / lab "
        "marks do not count in this subject.",
        "Балл, выставленный преподавателем во вкладке «Индивидуальная творческая работа»: %(score)s / 10 (%(date)s). "
        "Баллы семинаров / лабораторных в этой дисциплине не учитываются.",
        "Öğretmenin «Bireysel yaratıcı çalışma» sekmesinde girdiği puan: %(score)s / 10 (%(date)s). Seminer / "
        "laboratuvar notları bu derste sayılmaz.",
        "Von der Lehrkraft im Reiter „Individuelle kreative Arbeit“ eingetragene Punkte: %(score)s / 10 (%(date)s). "
        "Seminar- / Labornoten zählen in diesem Fach nicht.",
    ),
    (_X, "«Fərdi yaradıcılıq işi» balı yazılmayıb — 0."): (
        "No “Individual creative work” score entered — 0.",
        "Балл «Индивидуальная творческая работа» не выставлен — 0.",
        "«Bireysel yaratıcı çalışma» puanı girilmedi — 0.",
        "Keine Punkte für „Individuelle kreative Arbeit“ eingetragen — 0.",
    ),
    (_X, "bal yoxdur"): ("no marks", "нет оценок", "not yok", "keine Noten"),
    (
        _X,
        "Fəndə seminar və laboratoriya var: hər növün ortasının yarısı toplanır (5 + 5); balı olmayan növ 0 sayılır.",
    ): (
        "The subject has seminars and labs: half of each type's average is added (5 + 5); a type without marks counts "
        "as 0.",
        "В дисциплине есть семинары и лабораторные: складывается половина среднего каждого вида (5 + 5); вид без "
        "оценок считается 0.",
        "Derste seminer ve laboratuvar var: her türün ortalamasının yarısı toplanır (5 + 5); notu olmayan tür 0 sayılır.",
        "Das Fach hat Seminare und Labore: je die Hälfte des Durchschnitts wird addiert (5 + 5); eine Art ohne Noten "
        "zählt 0.",
    ),
    (
        _X,
        "Minimum iki qiymət qaydası: tələbənin %(n)s qiyməti var — çatışmayan qiymət 0 sayılır, cəm %(d)s-yə bölünür.",
    ): (
        "Minimum-two-marks rule: the student has %(n)s mark(s) — the missing mark counts as 0 and the sum is divided "
        "by %(d)s.",
        "Правило минимум двух оценок: у студента %(n)s оценка — недостающая считается 0, сумма делится на %(d)s.",
        "En az iki not kuralı: öğrencinin %(n)s notu var — eksik not 0 sayılır, toplam %(d)s'ye bölünür.",
        "Regel „mindestens zwei Noten“: der/die Studierende hat %(n)s Note(n) — die fehlende zählt 0, die Summe wird "
        "durch %(d)s geteilt.",
    ),
    (_X, "%(n)s qiymətin ədədi ortası (tavan 10)."): (
        "Average of %(n)s marks (cap 10).",
        "Среднее из %(n)s оценок (максимум 10).",
        "%(n)s notun aritmetik ortalaması (tavan 10).",
        "Durchschnitt aus %(n)s Noten (Obergrenze 10).",
    ),
    (_X, "Bal yoxdur — 0."): ("No marks — 0.", "Оценок нет — 0.", "Not yok — 0.", "Keine Noten — 0."),
    (_X, "Dərslər üzrə qeydlər"): (
        "Entries by class",
        "Записи по занятиям",
        "Derslere göre kayıtlar",
        "Einträge je Stunde",
    ),
    (_X, "Tarix"): ("Date", "Дата", "Tarih", "Datum"),
    (_X, "Dərs"): ("Class", "Занятие", "Ders", "Stunde"),
    (_X, "Saat"): ("Hours", "Часы", "Ders saati", "Std."),
    (_X, "Qeyd"): ("Entry", "Отметка", "Kayıt", "Eintrag"),
    (_X, "Bal"): ("Score", "Балл", "Puan", "Punkte"),
    (_X, "Bu jurnalda: %(qb)s q/b xanası · qayıb limitinə sayılan: %(hours)s saat."): (
        "In this journal: %(qb)s absence cells · counted towards the absence limit: %(hours)s h.",
        "В этом журнале: %(qb)s ячеек пропусков · учитывается в лимите: %(hours)s ч.",
        "Bu jurnalda: %(qb)s devamsızlık hücresi · devamsızlık sınırına sayılan: %(hours)s saat.",
        "In diesem Journal: %(qb)s Fehltag-Zellen · auf die Fehlzeitengrenze angerechnet: %(hours)s Std.",
    ),
    (_X, "Bu jurnalda tələbəyə hələ qeyd yazılmayıb."): (
        "No entries for this student in this journal yet.",
        "В этом журнале у студента пока нет отметок.",
        "Bu jurnalda öğrenci için henüz kayıt yok.",
        "In diesem Journal gibt es noch keine Einträge für diese Person.",
    ),
}


def main():
    # Mövcud girişlər yenidən sarınmasın (paralel sessiyalarla konflikt olmasın) — yeni girişlər faylın SONUNA yazılır.
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        po = polib.pofile(path)
        existing = {(e.msgctxt, e.msgid) for e in po}
        chunks = []
        for (ctx, msgid), (en, ru, tr, de) in STRINGS.items():
            if (ctx, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            entry = polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr)
            if "%(" in msgid:
                entry.flags.append("python-format")
            chunks.append(entry.__unicode__(wrapwidth=78))
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(chunks))
        subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
