#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-07: sorğunun «Tam hesabat»ı (RİM) — dəqiq saylar, açıq cavablar, rəngli vərəqlər.

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_survey_full_report_2026_12_07.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_B = "surveys.breakdown"
_E = "surveys.export"
_U = "surveys.builder"

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (_U, "Tam hesabat — dəqiq rəqəmlər (Excel)"): (
        "Full report — exact figures (Excel)",
        "Полный отчёт — точные цифры (Excel)",
        "Tam rapor — kesin rakamlar (Excel)",
        "Vollständiger Bericht — genaue Zahlen (Excel)",
    ),
    (_E, "Dəqiq saylar və faizlər (RİM hesabatı); k-dan az cavablı xana «<k» kimi gizlidir."): (
        "Exact counts and percentages (QA head report); cells with fewer than k answers are hidden as «<k».",
        "Точные числа и проценты (отчёт руководителя ОКО); ячейки с ответами меньше k скрыты как «<k».",
        "Kesin sayılar ve yüzdeler (KGB raporu); k'dan az cevaplı hücre «<k» olarak gizlidir.",
        "Genaue Anzahlen und Prozente (QM-Bericht); Zellen mit weniger als k Antworten sind als «<k» verborgen.",
    ),
    (_E, "gizli (%(k)s-dan az cavab)"): (
        "hidden (fewer than %(k)s answers)",
        "скрыто (меньше %(k)s ответов)",
        "gizli (%(k)s'dan az cevap)",
        "verborgen (weniger als %(k)s Antworten)",
    ),
    (_E, "Hədəf auditoriya (nəfər)"): (
        "Target audience (people)",
        "Целевая аудитория (чел.)",
        "Hedef kitle (kişi)",
        "Zielgruppe (Personen)",
    ),
    (_E, "Sorğunu dolduran (nəfər)"): (
        "Completed the survey (people)",
        "Заполнили опрос (чел.)",
        "Anketi dolduran (kişi)",
        "Umfrage ausgefüllt (Personen)",
    ),
    (_E, "dolduran / hədəf"): ("completed / target", "заполнили / цель", "dolduran / hedef", "ausgefüllt / Ziel"),
    (_E, "Nəticəyə düşən cavab"): (
        "Answers in the results",
        "Ответов в результатах",
        "Sonuçlara giren cevap",
        "Antworten im Ergebnis",
    ),
    (_E, "anonim sorğuda cavablar ≥ k-lıq partiyalarla köçür — dolduranla fərq bufer növbəsidir"): (
        "in an anonymous survey answers move in batches of ≥ k — the difference from completions is the buffer queue",
        "в анонимном опросе ответы переносятся партиями ≥ k — разница с заполнившими — это очередь буфера",
        "anonim ankette cevaplar ≥ k'lık partilerle aktarılır — doldurandan fark tampon kuyruğudur",
        "in einer anonymen Umfrage werden Antworten in Gruppen ≥ k übertragen — die Differenz ist die Pufferwarteschlange",
    ),
    (_E, "%(q)s — orta"): ("%(q)s — average", "%(q)s — среднее", "%(q)s — ortalama", "%(q)s — Durchschnitt"),
    (_E, "tövsiyə edən (9–10): %(p)s nəfər · tənqidçi (0–6): %(d)s nəfər"): (
        "promoters (9–10): %(p)s people · detractors (0–6): %(d)s people",
        "промоутеры (9–10): %(p)s чел. · критики (0–6): %(d)s чел.",
        "tavsiye eden (9–10): %(p)s kişi · eleştiren (0–6): %(d)s kişi",
        "Promotoren (9–10): %(p)s Personen · Kritiker (0–6): %(d)s Personen",
    ),
    (_E, "%(q)s — NPS"): ("%(q)s — NPS score", "%(q)s — индекс NPS", "%(q)s — NPS puanı", "%(q)s — NPS-Wert"),
    (_E, "Göstərici"): ("Indicator", "Показатель", "Gösterge", "Kennzahl"),
    (_E, "Bölmələr üzrə indeks (meyarların orta balı) — yüksəkdən aşağıya"): (
        "Index by section (average of criteria) — highest to lowest",
        "Индекс по разделам (средний балл критериев) — по убыванию",
        "Bölümlere göre endeks (kriterlerin ortalaması) — yüksekten düşüğe",
        "Index je Abschnitt (Durchschnitt der Kriterien) — absteigend",
    ),
    (_E, "Bölmə"): ("Section", "Раздел", "Bölüm", "Abschnitt"),
    (_E, "Orta (1–5)"): ("Average (1–5)", "Среднее (1–5)", "Ortalama (1–5)", "Durchschnitt (1–5)"),
    (_E, "4–5 bal payı"): ("Share of 4–5", "Доля 4–5", "4–5 payı", "Anteil 4–5"),
    (_E, "1–2 bal payı"): ("Share of 1–2", "Доля 1–2", "1–2 payı", "Anteil 1–2"),
    (_E, "Verilən bal sayı"): ("Scores given", "Выставлено баллов", "Verilen puan sayısı", "Vergebene Punkte"),
    (_E, "Ən zəif 8 meyar"): (
        "8 weakest criteria",
        "8 самых слабых критериев",
        "En zayıf 8 kriter",
        "8 schwächste Kriterien",
    ),
    (_E, "Ən güclü 8 meyar"): (
        "8 strongest criteria",
        "8 самых сильных критериев",
        "En güçlü 8 kriter",
        "8 stärkste Kriterien",
    ),
    (_E, "1–2 bal"): ("Scores 1–2", "Баллы 1–2", "1–2 puan", "Punkte 1–2"),
    (_E, "4–5 bal"): ("Scores 4–5", "Баллы 4–5", "4–5 puan", "Punkte 4–5"),
    (_E, "Meyar"): ("Criterion", "Критерий", "Kriter", "Kriterium"),
    (_E, "İstifadə etmirəm (say)"): (
        "Not used (count)",
        "Не пользуюсь (число)",
        "Kullanmıyorum (sayı)",
        "Nicht genutzt (Anzahl)",
    ),
    (_E, "Xülasə"): ("Summary", "Сводка", "Özet", "Übersicht"),
    (_E, "Tövsiyə edən (9–10)"): ("Promoters (9–10)", "Промоутеры (9–10)", "Tavsiye eden (9–10)", "Promotoren (9–10)"),
    (_E, "Neytral (7–8)"): ("Passives (7–8)", "Нейтральные (7–8)", "Nötr (7–8)", "Passive (7–8)"),
    (_E, "Tənqidçi (0–6)"): ("Detractors (0–6)", "Критики (0–6)", "Eleştiren (0–6)", "Kritiker (0–6)"),
    (_E, "(çox seçim — faiz cavab verənlərə görədir)"): (
        "(multiple choice — percentage of respondents)",
        "(множественный выбор — процент от ответивших)",
        "(çoklu seçim — yüzde cevaplayanlara göre)",
        "(Mehrfachauswahl — Prozent der Antwortenden)",
    ),
    (_E, "Suallar"): ("Questions", "Вопросы", "Sorular", "Fragen"),
    (_E, "Suallar üzrə cavablar — hər variantı neçə nəfər seçib"): (
        "Answers by question — how many people chose each option",
        "Ответы по вопросам — сколько человек выбрали каждый вариант",
        "Sorulara göre cevaplar — her seçeneği kaç kişi seçti",
        "Antworten je Frage — wie viele Personen jede Option gewählt haben",
    ),
    (_E, "Faiz = variantı seçən / suala cavab verən. Cədvəl sualları «Meyarlar» vərəqindədir."): (
        "Percentage = chose the option / answered the question. Grid questions are on the «Criteria» sheet.",
        "Процент = выбрали вариант / ответили на вопрос. Табличные вопросы — на листе «Критерии».",
        "Yüzde = seçeneği seçen / soruyu cevaplayan. Tablo soruları «Kriterler» sayfasındadır.",
        "Prozent = Option gewählt / Frage beantwortet. Matrixfragen stehen im Blatt «Kriterien».",
    ),
    (_E, "Say (nəfər)"): ("Count (people)", "Число (чел.)", "Sayı (kişi)", "Anzahl (Personen)"),
    (_E, "Faiz"): ("Percentage", "Процент", "Yüzde", "Prozent"),
    (_E, "Cavab verən"): ("Answered", "Ответили", "Cevaplayan", "Beantwortet"),
    (_E, "İstifadə etmirəm — say"): (
        "Not used — count",
        "Не пользуюсь — число",
        "Kullanmıyorum — sayı",
        "Nicht genutzt — Anzahl",
    ),
    (_E, "İstifadə etmirəm — %"): ("Not used — %", "Не пользуюсь — %", "Kullanmıyorum — %", "Nicht genutzt — %"),
    (_E, "Bal verən"): ("Scored", "Поставили балл", "Puan veren", "Bewertet"),
    (_E, "Meyarlar"): ("Criteria", "Критерии", "Kriterler", "Kriterien"),
    (_E, "Cədvəl sualları — hər meyar üzrə 1–5 bal: say və faiz"): (
        "Grid questions — scores 1–5 per criterion: count and percentage",
        "Табличные вопросы — баллы 1–5 по каждому критерию: число и процент",
        "Tablo soruları — her kriter için 1–5 puan: sayı ve yüzde",
        "Matrixfragen — Punkte 1–5 je Kriterium: Anzahl und Prozent",
    ),
    (_E, "Faiz 1–5 bal verənlər arasındadır; «İstifadə etmirəm» payı həmin meyara cavab verənlərin hamısına görə."): (
        "Percentages are among those who scored 1–5; the «Not used» share is of everyone who answered that criterion.",
        "Проценты — среди поставивших 1–5; доля «Не пользуюсь» — от всех ответивших на критерий.",
        "Yüzdeler 1–5 puan verenler arasındadır; «Kullanmıyorum» payı o kritere cevap verenlerin hepsine göredir.",
        "Prozente beziehen sich auf die mit 1–5 Bewertenden; der Anteil «Nicht genutzt» auf alle Antworten zum Kriterium.",
    ),
    (_E, "Cavab verən (nəfər)"): (
        "Answered (people)",
        "Ответили (чел.)",
        "Cevaplayan (kişi)",
        "Beantwortet (Personen)",
    ),
    (_E, "Bölmələr"): ("Sections", "Разделы", "Bölümler", "Abschnitte"),
    (_E, "Bölmə indeksi — bölmənin bütün meyarlarının balları birlikdə"): (
        "Section index — all criteria scores of the section together",
        "Индекс раздела — баллы всех критериев раздела вместе",
        "Bölüm endeksi — bölümün tüm kriter puanları birlikte",
        "Abschnittsindex — alle Kriterienpunkte des Abschnitts zusammen",
    ),
    (_E, "Bal sayı = bölmədəki bütün meyarlar üzrə verilən balların cəmi (bir nəfər bir neçə bal verir)."): (
        "Score count = all scores given across the section's criteria (one person gives several).",
        "Число баллов = все баллы по критериям раздела (один человек ставит несколько).",
        "Puan sayısı = bölümdeki tüm kriterlere verilen puanların toplamı (bir kişi birkaç puan verir).",
        "Punktzahl = alle in den Kriterien des Abschnitts vergebenen Punkte (eine Person vergibt mehrere).",
    ),
    (_E, "%(q)s — mövzular (avtomatik təhlil)"): (
        "%(q)s — topics (automatic analysis)",
        "%(q)s — темы (автоматический анализ)",
        "%(q)s — konular (otomatik analiz)",
        "%(q)s — Themen (automatische Analyse)",
    ),
    (_E, "Mövzu"): ("Topic", "Тема", "Konu", "Thema"),
    (_E, "Əsas ton"): ("Main tone", "Основной тон", "Ana ton", "Grundton"),
    (_E, "Açar sözlər"): ("Keywords", "Ключевые слова", "Anahtar kelimeler", "Schlüsselwörter"),
    (_E, "%(q)s — %(n)s nəfər yazıb"): (
        "%(q)s — %(n)s people wrote",
        "%(q)s — написали %(n)s чел.",
        "%(q)s — %(n)s kişi yazdı",
        "%(q)s — %(n)s Personen haben geschrieben",
    ),
    (_E, "Açıq cavablar — hamısı"): (
        "Open answers — all",
        "Открытые ответы — все",
        "Açık cevaplar — tümü",
        "Offene Antworten — alle",
    ),
    (_E, "Kimliksiz; sıra göndəriş vaxtı ilə bağlı deyil. Mətn olduğu kimi saxlanıb."): (
        "Without identity; the order is not tied to submission time. Text is kept as written.",
        "Без личности; порядок не связан со временем отправки. Текст сохранён как есть.",
        "Kimliksiz; sıra gönderim zamanına bağlı değil. Metin olduğu gibi korunmuştur.",
        "Ohne Identität; die Reihenfolge hängt nicht vom Absendezeitpunkt ab. Text unverändert.",
    ),
    (_E, "Hədəf (nəfər)"): ("Target (people)", "Цель (чел.)", "Hedef (kişi)", "Ziel (Personen)"),
    (_E, "Dolduran (nəfər)"): ("Completed (people)", "Заполнили (чел.)", "Dolduran (kişi)", "Ausgefüllt (Personen)"),
    (_E, "İştirak — hədəf auditoriya və dolduranlar (dəqiq say)"): (
        "Participation — target audience and completions (exact count)",
        "Участие — целевая аудитория и заполнившие (точное число)",
        "Katılım — hedef kitle ve dolduranlar (kesin sayı)",
        "Teilnahme — Zielgruppe und Ausgefüllte (genaue Anzahl)",
    ),
    (_E, "Fakültə, ixtisas, kurs, tədris bölməsi və ixtisas × kurs üzrə; qəbzdən, cavabın məzmunu oxunmur."): (
        "By faculty, programme, year, teaching section and programme × year; from receipts, answer content is not read.",
        "По факультету, специальности, курсу, сектору и специальности × курсу; по квитанциям, содержание ответов не читается.",
        "Fakülte, program, sınıf, öğretim bölümü ve program × sınıf bazında; makbuzdan, cevap içeriği okunmaz.",
        "Nach Fakultät, Studiengang, Jahr, Abteilung und Studiengang × Jahr; aus Belegen, Antwortinhalte werden nicht gelesen.",
    ),
    (_E, "Sətir = qrup, sütun = sual / meyar, xana = orta bal; «<k» — az cavab."): (
        "Row = group, column = question / criterion, cell = average; «<k» — too few answers.",
        "Строка = группа, столбец = вопрос / критерий, ячейка = средний балл; «<k» — мало ответов.",
        "Satır = grup, sütun = soru / kriter, hücre = ortalama; «<k» — az cevap.",
        "Zeile = Gruppe, Spalte = Frage / Kriterium, Zelle = Durchschnitt; «<k» — zu wenige Antworten.",
    ),
    (_E, "say"): ("count", "число", "sayı", "Anzahl"),
    (_E, "Paylanma — %(dim)s: hər variantı neçə nəfər seçib (say və faiz)"): (
        "Distribution — %(dim)s: how many people chose each option (count and percentage)",
        "Распределение — %(dim)s: сколько человек выбрали каждый вариант (число и процент)",
        "Dağılım — %(dim)s: her seçeneği kaç kişi seçti (sayı ve yüzde)",
        "Verteilung — %(dim)s: wie viele Personen jede Option gewählt haben (Anzahl und Prozent)",
    ),
    (_E, "Faiz = qrupda variantı seçən / qrupda suala cavab verən; «<k» — qrupda az cavab (gizli)."): (
        "Percentage = chose the option in the group / answered in the group; «<k» — too few answers (hidden).",
        "Процент = выбрали вариант в группе / ответили в группе; «<k» — мало ответов (скрыто).",
        "Yüzde = grupta seçeneği seçen / grupta cevaplayan; «<k» — grupta az cevap (gizli).",
        "Prozent = in der Gruppe gewählt / in der Gruppe beantwortet; «<k» — zu wenige Antworten (verborgen).",
    ),
    (
        _E,
        "WCU E-Universitet · %(when)s · %(state)s · dəqiq saylar, kimliksiz; anonimlik həddi k = %(k)s (k-dan az cavablı xana gizlidir)",
    ): (
        "WCU E-University · %(when)s · %(state)s · exact counts, no identities; anonymity threshold k = %(k)s (cells with fewer than k answers are hidden)",
        "WCU E-Университет · %(when)s · %(state)s · точные числа, без личностей; порог анонимности k = %(k)s (ячейки с ответами меньше k скрыты)",
        "WCU E-Üniversite · %(when)s · %(state)s · kesin sayılar, kimliksiz; anonimlik eşiği k = %(k)s (k'dan az cevaplı hücre gizlidir)",
        "WCU E-Universität · %(when)s · %(state)s · genaue Anzahlen, ohne Identität; Anonymitätsschwelle k = %(k)s (Zellen mit weniger als k Antworten sind verborgen)",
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
