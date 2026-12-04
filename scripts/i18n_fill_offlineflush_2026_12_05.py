#!/usr/bin/env python3
"""Oflayn təhvil (Sahib 2026-12-05): gec cavabların qəbul / imtina mətnləri — yalnız yeni msgid-lər.

Mənbə: ``apps/exams/services/offline_late_flush.py`` (``refusal_message`` / ``synced_message``, kontekst
``exams.offline_flush``). Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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


ENTRIES = {
    "django": {
        "exams.offline_flush": {
            "İmtahan vaxtı bitəndən çox sonra göndərildiyi üçün bu cavablar nəticəyə əlavə edilmədi. "
            "Cavablarınız imtahan mərkəzi üçün saxlanıldı — nəzarətçiyə müraciət edin.": t(
                "These answers were sent long after the exam time ended, so they were not added to the result. "
                "Your answers have been saved for the exam centre — please contact the proctor.",
                "Эти ответы были отправлены намного позже окончания времени экзамена, поэтому не добавлены к "
                "результату. Ваши ответы сохранены для экзаменационного центра — обратитесь к наблюдателю.",
                "Bu cevaplar sınav süresi bittikten çok sonra gönderildiği için sonuca eklenmedi. "
                "Cevaplarınız sınav merkezi için saklandı — gözetmene başvurun.",
                "Diese Antworten wurden lange nach Ende der Prüfungszeit gesendet und daher nicht zum Ergebnis "
                "hinzugefügt. Ihre Antworten wurden für das Prüfungszentrum gespeichert — wenden Sie sich an die "
                "Aufsicht.",
            ),
            "İmtahan artıq təhvil verilib — sonradan göndərilən cavablar nəticəyə əlavə edilmədi.": t(
                "The exam has already been submitted — answers sent afterwards were not added to the result.",
                "Экзамен уже сдан — ответы, отправленные позже, не добавлены к результату.",
                "Sınav zaten teslim edildi — sonradan gönderilen cevaplar sonuca eklenmedi.",
                "Die Prüfung wurde bereits abgegeben — später gesendete Antworten wurden nicht zum Ergebnis "
                "hinzugefügt.",
            ),
            "Bu imtahan nəzarətçi tərəfindən dayandırılıb və ya nəticəsi ləğv edilib — cavablar qəbul edilmədi.": t(
                "This exam was stopped by the proctor or its result was annulled — the answers were not accepted.",
                "Этот экзамен остановлен наблюдателем или его результат аннулирован — ответы не приняты.",
                "Bu sınav gözetmen tarafından durduruldu veya sonucu iptal edildi — cevaplar kabul edilmedi.",
                "Diese Prüfung wurde von der Aufsicht beendet oder ihr Ergebnis annulliert — die Antworten wurden "
                "nicht angenommen.",
            ),
            "Cavablarınız artıq yoxlanılıb — sonradan göndərilən cavablar qəbul edilmədi. "
            "Nəzarətçiyə müraciət edin.": t(
                "Your answers have already been graded — answers sent afterwards were not accepted. "
                "Please contact the proctor.",
                "Ваши ответы уже проверены — ответы, отправленные позже, не приняты. Обратитесь к наблюдателю.",
                "Cevaplarınız zaten değerlendirildi — sonradan gönderilen cevaplar kabul edilmedi. "
                "Gözetmene başvurun.",
                "Ihre Antworten wurden bereits bewertet — später gesendete Antworten wurden nicht angenommen. "
                "Wenden Sie sich an die Aufsicht.",
            ),
            "Bu cavablar imtahanın son yazıldığı səhifədən gəlmədiyi üçün qəbul edilmədi. "
            "Cavablarınız imtahan mərkəzi üçün saxlanıldı — nəzarətçiyə müraciət edin.": t(
                "These answers were not accepted because they did not come from the page where the exam was last "
                "written. Your answers have been saved for the exam centre — please contact the proctor.",
                "Эти ответы не приняты, так как они пришли не со страницы, на которой экзамен писался последним. "
                "Ваши ответы сохранены для экзаменационного центра — обратитесь к наблюдателю.",
                "Bu cevaplar sınavın en son yazıldığı sayfadan gelmediği için kabul edilmedi. "
                "Cevaplarınız sınav merkezi için saklandı — gözetmene başvurun.",
                "Diese Antworten wurden nicht angenommen, weil sie nicht von der Seite kamen, auf der die Prüfung "
                "zuletzt geschrieben wurde. Ihre Antworten wurden für das Prüfungszentrum gespeichert — wenden Sie "
                "sich an die Aufsicht.",
            ),
            "Sonradan göndərilən cavablar qəbul edilmədi. Cavablarınız imtahan mərkəzi üçün saxlanıldı — "
            "nəzarətçiyə müraciət edin.": t(
                "Answers sent afterwards were not accepted. Your answers have been saved for the exam centre — "
                "please contact the proctor.",
                "Ответы, отправленные позже, не приняты. Ваши ответы сохранены для экзаменационного центра — "
                "обратитесь к наблюдателю.",
                "Sonradan gönderilen cevaplar kabul edilmedi. Cevaplarınız sınav merkezi için saklandı — "
                "gözetmene başvurun.",
                "Später gesendete Antworten wurden nicht angenommen. Ihre Antworten wurden für das Prüfungszentrum "
                "gespeichert — wenden Sie sich an die Aufsicht.",
            ),
            "Əlaqə bərpa olundu — cavablarınız qəbul edildi.": t(
                "Connection restored — your answers have been accepted.",
                "Соединение восстановлено — ваши ответы приняты.",
                "Bağlantı yeniden kuruldu — cevaplarınız kabul edildi.",
                "Verbindung wiederhergestellt — Ihre Antworten wurden angenommen.",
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
