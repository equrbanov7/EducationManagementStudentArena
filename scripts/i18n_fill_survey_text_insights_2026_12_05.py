#!/usr/bin/env python3
"""Açıq cavabların avtomatik təhlili (sahib 2026-12-05) — yalnız yeni msgid-lər.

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


_HIDDEN = t("fewer than k — hidden", "меньше k — скрыто", "k'dan az — gizli", "weniger als k — ausgeblendet")

ENTRIES = {
    "django": {
        "surveys.builder": {
            "%(n)s cavab açar sözlərə görə qruplaşdırılıb — təxmini nəticədir, dəqiqləşdirmək üçün cavabların özünə baxın.": t(
                "%(n)s answers grouped by keywords — an approximate result; check the answers themselves for details.",
                "%(n)s ответов сгруппированы по ключевым словам — результат приблизительный, для уточнения смотрите сами ответы.",
                "%(n)s yanıt anahtar kelimelere göre gruplandı — yaklaşık bir sonuçtur, ayrıntı için yanıtların kendisine bakın.",
                "%(n)s Antworten nach Schlüsselwörtern gruppiert — ein ungefähres Ergebnis; Einzelheiten in den Antworten selbst.",
            ),
            "Avtomatik təhlil": t(
                "Automatic analysis", "Автоматический анализ", "Otomatik analiz", "Automatische Analyse"
            ),
            "Açıq cavabların avtomatik təhlili": t(
                "Automatic analysis of open answers",
                "Автоматический анализ открытых ответов",
                "Açık yanıtların otomatik analizi",
                "Automatische Analyse der offenen Antworten",
            ),
            "Bir cavab həm şikayət, həm təklif ola bilər — faizlər üst-üstə düşə bilər.": t(
                "One answer can be both a complaint and a suggestion — percentages may overlap.",
                "Один ответ может быть и жалобой, и предложением — проценты могут пересекаться.",
                "Bir yanıt hem şikâyet hem öneri olabilir — yüzdeler örtüşebilir.",
                "Eine Antwort kann zugleich Beschwerde und Vorschlag sein — Prozentwerte können sich überschneiden.",
            ),
            "Bütün cavablar": t("All answers", "Все ответы", "Tüm yanıtlar", "Alle Antworten"),
            "Cavablar:": t("Answers:", "Ответы:", "Yanıtlar:", "Antworten:"),
            "Cavabın növü": t("Type of answer", "Тип ответа", "Yanıt türü", "Art der Antwort"),
            "Fikir bildirməyib": t("No opinion given", "Без мнения", "Görüş bildirmedi", "Keine Meinung"),
            "Heç bir ümumi mövzuya düşməyən tək-tək fikirlər: %(pct)s%%.": t(
                "Individual opinions not in any common theme: %(pct)s%%.",
                "Единичные мнения вне общих тем: %(pct)s%%.",
                "Hiçbir ortak temaya girmeyen tekil görüşler: %(pct)s%%.",
                "Einzelmeinungen ohne gemeinsames Thema: %(pct)s%%.",
            ),
            "Mövzular (tezlik)": t("Themes (frequency)", "Темы (частота)", "Temalar (sıklık)", "Themen (Häufigkeit)"),
            "Neytral / digər": t("Neutral / other", "Нейтрально / другое", "Nötr / diğer", "Neutral / sonstiges"),
            "Razılıq / tərif": t(
                "Satisfaction / praise", "Удовлетворение / похвала", "Memnuniyet / övgü", "Zufriedenheit / Lob"
            ),
            "Təklif": t("Suggestion", "Предложение", "Öneri", "Vorschlag"),
            "Təkrarlanan mövzu tapılmadı — cavablar çox müxtəlifdir.": t(
                "No recurring theme found — the answers are very diverse.",
                "Повторяющихся тем не найдено — ответы очень разные.",
                "Tekrarlanan tema bulunamadı — yanıtlar çok çeşitli.",
                "Kein wiederkehrendes Thema gefunden — die Antworten sind sehr unterschiedlich.",
            ),
            "fikir bildirməyib («yoxdur», «heç nə»)": t(
                "gave no opinion («none», «nothing»)",
                "без мнения («нет», «ничего»)",
                "görüş bildirmedi («yok», «hiçbir şey»)",
                "ohne Meinung («keine», «nichts»)",
            ),
            "k-dan az cavablı mövzular gizlədilib: %(n)s.": t(
                "Themes with fewer than k answers hidden: %(n)s.",
                "Скрыто тем с числом ответов меньше k: %(n)s.",
                "k'dan az yanıtlı gizlenen temalar: %(n)s.",
                "Ausgeblendete Themen mit weniger als k Antworten: %(n)s.",
            ),
            "k-dan az — gizlidir": _HIDDEN,
            "razılıq": t("satisfaction", "удовлетворение", "memnuniyet", "Zufriedenheit"),
            "təklif": t("suggestion", "предложение", "öneri", "Vorschlag"),
            "Şikayət": t("Complaint", "Жалоба", "Şikâyet", "Beschwerde"),
            "şikayət": t("complaint", "жалоба", "şikâyet", "Beschwerde"),
            "Ən çox bəyənilən:": t(
                "Most appreciated:", "Больше всего нравится:", "En çok beğenilen:", "Am meisten geschätzt:"
            ),
            "Ən çox səslənən mövzular:": t(
                "Most mentioned themes:",
                "Самые частые темы:",
                "En çok dile getirilen temalar:",
                "Am häufigsten genannte Themen:",
            ),
            "Əsas təklif:": t("Main suggestion:", "Главное предложение:", "Ana öneri:", "Hauptvorschlag:"),
            "Əsas şikayət:": t("Main complaint:", "Главная жалоба:", "Ana şikâyet:", "Hauptbeschwerde:"),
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
