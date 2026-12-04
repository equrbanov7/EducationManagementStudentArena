#!/usr/bin/env python3
"""İmtahan oflayn bitirmə (sahib 2026-12-05, «internet gedəndə yazdığı itməsin») — yalnız yeni msgid-lər.

Take-exam səhifəsi: daha aydın «bağlantı yoxdur» bannerı, «bərpa olundu» təsdiqi və «Bitir»/vaxt bitəndə
bağlantı olmayanda görünən panel (#examOfflineFinish, take_exam/offline_finish.js). Mətnlər `django`
domenindədir (script_data.py pgettext + partials/_take_exam_offline_finish.html {% trans %}).
Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "exams.template.take_exam"


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "django": {
        CTX: {
            (
                "İnternet bağlantısı yoxdur. Yazmağa davam edin — cavablarınız bu kompüterdə saxlanılır və "
                "bağlantı bərpa olunan kimi avtomatik göndəriləcək. Səhifəni bağlamayın və yeniləməyin."
            ): t(
                "No internet connection. Keep writing — your answers are kept on this computer and will be sent "
                "automatically as soon as the connection is back. Do not close or refresh the page.",
                "Нет подключения к интернету. Продолжайте писать — ваши ответы сохраняются на этом компьютере и "
                "будут отправлены автоматически, как только связь восстановится. Не закрывайте и не обновляйте "
                "страницу.",
                "İnternet bağlantısı yok. Yazmaya devam edin — cevaplarınız bu bilgisayarda saklanıyor ve bağlantı "
                "geri gelir gelmez otomatik olarak gönderilecek. Sayfayı kapatmayın ve yenilemeyin.",
                "Keine Internetverbindung. Schreiben Sie weiter — Ihre Antworten werden auf diesem Computer "
                "gespeichert und automatisch gesendet, sobald die Verbindung zurück ist. Seite nicht schließen "
                "oder neu laden.",
            ),
            "Bağlantı bərpa olundu — cavablarınız serverə yazıldı.": t(
                "Connection restored — your answers have been saved on the server.",
                "Связь восстановлена — ваши ответы сохранены на сервере.",
                "Bağlantı yeniden kuruldu — cevaplarınız sunucuya kaydedildi.",
                "Verbindung wiederhergestellt — Ihre Antworten wurden auf dem Server gespeichert.",
            ),
            "İnternet bağlantısı yoxdur": t(
                "No internet connection",
                "Нет подключения к интернету",
                "İnternet bağlantısı yok",
                "Keine Internetverbindung",
            ),
            "İmtahan vaxtı bitdi": t(
                "Exam time is over",
                "Время экзамена истекло",
                "Sınav süresi doldu",
                "Die Prüfungszeit ist abgelaufen",
            ),
            "Cavablar göndərilir…": t(
                "Sending your answers…",
                "Ответы отправляются…",
                "Cevaplar gönderiliyor…",
                "Antworten werden gesendet…",
            ),
            "Bağlantı gözlənilir. Növbəti cəhd: %(seconds)s saniyə sonra.": t(
                "Waiting for the connection. Next attempt in %(seconds)s seconds.",
                "Ожидание связи. Следующая попытка через %(seconds)s с.",
                "Bağlantı bekleniyor. Sonraki deneme %(seconds)s saniye sonra.",
                "Warte auf Verbindung. Nächster Versuch in %(seconds)s Sekunden.",
            ),
            "Server hələ cavab vermir. Növbəti cəhd: %(seconds)s saniyə sonra.": t(
                "The server is not responding yet. Next attempt in %(seconds)s seconds.",
                "Сервер пока не отвечает. Следующая попытка через %(seconds)s с.",
                "Sunucu henüz yanıt vermiyor. Sonraki deneme %(seconds)s saniye sonra.",
                "Der Server antwortet noch nicht. Nächster Versuch in %(seconds)s Sekunden.",
            ),
            "Cavablar qəbul edilmədi": t(
                "Answers were not accepted",
                "Ответы не приняты",
                "Cevaplar kabul edilmedi",
                "Antworten wurden nicht angenommen",
            ),
            "Cavablarınız vaxt bitdikdən sonra qəbul edilə bilmədi. Zəhmət olmasa, nəzarətçiyə xəbər verin.": t(
                "Your answers could not be accepted after the time limit. Please tell the invigilator.",
                "Ваши ответы не удалось принять после окончания времени. Пожалуйста, сообщите наблюдателю.",
                "Cevaplarınız süre dolduktan sonra kabul edilemedi. Lütfen gözetmene haber verin.",
                "Ihre Antworten konnten nach Ablauf der Zeit nicht angenommen werden. Bitte informieren Sie die "
                "Aufsicht.",
            ),
            (
                "Cavablarınız bu kompüterdə saxlanılıb. Səhifəni bağlamayın və yeniləməyin — bağlantı bərpa "
                "olunan kimi cavablar avtomatik göndəriləcək."
            ): t(
                "Your answers are saved on this computer. Do not close or refresh the page — they will be sent "
                "automatically as soon as the connection is back.",
                "Ваши ответы сохранены на этом компьютере. Не закрывайте и не обновляйте страницу — ответы будут "
                "отправлены автоматически, как только связь восстановится.",
                "Cevaplarınız bu bilgisayarda kaydedildi. Sayfayı kapatmayın ve yenilemeyin — bağlantı geri gelir "
                "gelmez cevaplar otomatik olarak gönderilecek.",
                "Ihre Antworten sind auf diesem Computer gespeichert. Seite nicht schließen oder neu laden — sie "
                "werden automatisch gesendet, sobald die Verbindung zurück ist.",
            ),
            "İndi yenidən cəhd et": t(
                "Try again now", "Повторить сейчас", "Şimdi tekrar dene", "Jetzt erneut versuchen"
            ),
            "Tamam": t("OK", "ОК", "Anladım", "OK"),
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
