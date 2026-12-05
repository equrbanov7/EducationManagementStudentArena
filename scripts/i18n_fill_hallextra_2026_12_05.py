#!/usr/bin/env python3
"""Zala / nəzarət otağına toplu əlavə vaxt (Sahib 2026-12-05) — yalnız yeni msgid-lər.

Zal monitorunda «Yalnız bu tələbə / Bütün zal» seçimi, başlıqda «Zala əlavə vaxt» dialoqu, müəllimin «Nəzarət
otağı»nda «+ vaxt» və «Hamısına əlavə vaxt», toplu nəticənin xülasə mesajı. Mövcud tərcümələrə toxunmur; təkrar
işlətmək təhlükəsizdir (artıq olan ``(context, msgid)`` ötürülür).
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "exams.time_extension"


def t(en, ru, tr, de):
    return dict(zip(LANGS[1:], (en, ru, tr, de)))


def quote(text):
    return json.dumps(text, ensure_ascii=False)


ENTRIES = {
    "django": {
        CTX: {
            # ── services/attempt_time_extension.py + session_time_extension.py ──
            "Tələbə imtahandan uzaqlaşdırılıb — əlavə vaxt verilmir.": t(
                "The student has been removed from the exam — no extra time is given.",
                "Студент отстранён от экзамена — дополнительное время не выдаётся.",
                "Öğrenci sınavdan uzaklaştırıldı — ek süre verilmez.",
                "Der Student wurde von der Prüfung ausgeschlossen — keine zusätzliche Zeit.",
            ),
            "bitirib": t("finished", "завершил", "bitirdi", "abgeschlossen"),
            "vaxtı bitib": t("time is over", "время истекло", "süresi doldu", "Zeit abgelaufen"),
            "vaxt limiti yoxdur": t("no time limit", "нет ограничения времени", "süre sınırı yok", "kein Zeitlimit"),
            "120 dəq hədd": t("120 min limit", "лимит 120 мин", "120 dk sınırı", "120-Min.-Grenze"),
            "uzaqlaşdırılıb": t("removed", "отстранён", "uzaklaştırıldı", "ausgeschlossen"),
            "zal monitorunda": t("in the hall monitor", "в мониторе зала", "salon monitöründe", "im Saalmonitor"),
            "%(count)d tələbəyə %(minutes)d dəqiqə əlavə vaxt verildi.": t(
                "%(count)d students were given %(minutes)d minutes of extra time.",
                "%(count)d студентам добавлено %(minutes)d мин. дополнительного времени.",
                "%(count)d öğrenciye %(minutes)d dakika ek süre verildi.",
                "%(count)d Studierenden wurden %(minutes)d Minuten zusätzliche Zeit gegeben.",
            ),
            "%(count)d tələbəyə verilmədi (%(reasons)s).": t(
                "%(count)d students were not given it (%(reasons)s).",
                "%(count)d студентам не добавлено (%(reasons)s).",
                "%(count)d öğrenciye verilmedi (%(reasons)s).",
                "%(count)d Studierenden nicht gegeben (%(reasons)s).",
            ),
            # ── views/exam_center/extra_time.py ──
            "Zalda davam edən imtahanda olan tələbə yoxdur.": t(
                "No student in the hall is currently taking an exam.",
                "В зале нет студентов, сдающих экзамен в данный момент.",
                "Salonda şu anda sınavı devam eden öğrenci yok.",
                "Im Saal schreibt derzeit kein Student eine Prüfung.",
            ),
            # ── views/teacher/supervision/room_time.py ──
            "Bu tələbə imtahan zalındadır — əlavə vaxt zal monitorundan (nəzarətçi) verilir.": t(
                "This student is in the exam hall — extra time is given from the hall monitor (invigilator).",
                "Этот студент в экзаменационном зале — дополнительное время выдаётся из монитора зала (наблюдатель).",
                "Bu öğrenci sınav salonunda — ek süre salon monitöründen (gözetmen) verilir.",
                "Dieser Student ist im Prüfungssaal — zusätzliche Zeit wird über den Saalmonitor (Aufsicht) vergeben.",
            ),
            "Tələbəyə %(added)d dəqiqə əlavə olundu (cəmi əlavə: %(total)d dəq).": t(
                "%(added)d minutes added for the student (total extra: %(total)d min).",
                "Студенту добавлено %(added)d мин. (всего дополнительно: %(total)d мин.).",
                "Öğrenciye %(added)d dakika eklendi (toplam ek: %(total)d dk).",
                "Dem Studenten wurden %(added)d Minuten hinzugefügt (insgesamt zusätzlich: %(total)d Min.).",
            ),
            "İmtahanda davam edən tələbə yoxdur.": t(
                "No student is currently taking the exam.",
                "Сейчас никто не сдаёт экзамен.",
                "Şu anda sınavı devam eden öğrenci yok.",
                "Derzeit schreibt niemand die Prüfung.",
            ),
            # ── templates: _snapshot_modal.html (zal / oturum monitoru) ──
            "Zaldakı %(count)s aktiv tələbəyə %(minutes)s dəqiqə əlavə vaxt verilsin? "
            "Hər birinin qalan vaxtının üstünə gələcək.": t(
                "Give %(minutes)s minutes of extra time to the %(count)s active students in the hall? "
                "It is added on top of each one's remaining time.",
                "Добавить %(minutes)s мин. дополнительного времени %(count)s активным студентам в зале? "
                "Время добавится к оставшемуся у каждого.",
                "Salondaki %(count)s aktif öğrenciye %(minutes)s dakika ek süre verilsin mi? "
                "Her birinin kalan süresinin üstüne eklenecek.",
                "Den %(count)s aktiven Studierenden im Saal %(minutes)s Minuten zusätzliche Zeit geben? "
                "Sie wird zur Restzeit jedes Einzelnen addiert.",
            ),
            "Zaldakı bütün aktiv tələbələrə %(minutes)s dəqiqə əlavə vaxt verilsin? "
            "Hər birinin qalan vaxtının üstünə gələcək.": t(
                "Give %(minutes)s minutes of extra time to all active students in the hall? "
                "It is added on top of each one's remaining time.",
                "Добавить %(minutes)s мин. дополнительного времени всем активным студентам в зале? "
                "Время добавится к оставшемуся у каждого.",
                "Salondaki tüm aktif öğrencilere %(minutes)s dakika ek süre verilsin mi? "
                "Her birinin kalan süresinin üstüne eklenecek.",
                "Allen aktiven Studierenden im Saal %(minutes)s Minuten zusätzliche Zeit geben? "
                "Sie wird zur Restzeit jedes Einzelnen addiert.",
            ),
            "Kimə": t("To whom", "Кому", "Kime", "An wen"),
            "Yalnız bu tələbə": t(
                "Only this student", "Только этот студент", "Yalnızca bu öğrenci", "Nur dieser Student"
            ),
            "Bütün zal (aktiv imtahanda olanlar)": t(
                "Whole hall (those taking an exam)",
                "Весь зал (сдающие экзамен)",
                "Tüm salon (sınavı devam edenler)",
                "Ganzer Saal (alle in einer laufenden Prüfung)",
            ),
            "Hazırda aktiv imtahanda: %(count)s tələbə": t(
                "Currently taking an exam: %(count)s students",
                "Сейчас сдают экзамен: %(count)s студентов",
                "Şu anda sınavda: %(count)s öğrenci",
                "Derzeit in der Prüfung: %(count)s Studierende",
            ),
            "Zalda hazırda davam edən imtahanda olan tələbə yoxdur.": t(
                "No student in the hall is currently taking an exam.",
                "Сейчас в зале нет студентов, сдающих экзамен.",
                "Salonda şu anda sınavı devam eden öğrenci yok.",
                "Im Saal schreibt derzeit kein Student eine Prüfung.",
            ),
            "Zala əlavə vaxt": t(
                "Extra time for the hall", "Доп. время для зала", "Salona ek süre", "Zusatzzeit für den Saal"
            ),
            "Məs.: zalda internet 10 dəqiqə kəsildi": t(
                "E.g.: the internet in the hall was down for 10 minutes",
                "Напр.: в зале 10 минут не было интернета",
                "Örn.: salonda internet 10 dakika kesildi",
                "Z. B.: Im Saal war das Internet 10 Minuten weg",
            ),
            "Hər aktiv tələbənin qalan vaxtının üstünə gəlir; ekranlarında dərhal görünür. İmtahanı bitirmiş və ya "
            "cəmi 120 dəqiqə həddini keçəcək tələbələrə verilmir.": t(
                "It is added on top of every active student's remaining time and shows on their screens at once. "
                "Students who have finished or would exceed the 120-minute total limit do not get it.",
                "Добавляется к оставшемуся времени каждого активного студента и сразу видно на их экранах. "
                "Не выдаётся завершившим экзамен и тем, у кого будет превышен общий лимит 120 минут.",
                "Her aktif öğrencinin kalan süresinin üstüne eklenir ve ekranlarında hemen görünür. Sınavı bitirmiş "
                "veya toplam 120 dakika sınırını aşacak öğrencilere verilmez.",
                "Wird zur Restzeit jedes aktiven Studierenden addiert und erscheint sofort auf dem Bildschirm. "
                "Wer fertig ist oder das Gesamtlimit von 120 Minuten überschreiten würde, erhält sie nicht.",
            ),
            "Geri": t("Back", "Назад", "Geri dön", "Zurück"),
            "Davam et": t("Continue", "Продолжить", "Devam et", "Weiter"),
            "Təsdiq et — əlavə vaxt ver": t(
                "Confirm — give extra time",
                "Подтвердить — добавить время",
                "Onayla — ek süre ver",
                "Bestätigen — Zusatzzeit geben",
            ),
            # ── templates: teacher «Nəzarət otağı» ──
            "Hamısına əlavə vaxt": t(
                "Extra time for everyone", "Доп. время всем", "Herkese ek süre", "Zusatzzeit für alle"
            ),
            "+ vaxt": t("+ time", "+ время", "+ süre", "+ Zeit"),
            "Tələbəyə əlavə vaxt": t(
                "Extra time for the student", "Доп. время студенту", "Öğrenciye ek süre", "Zusatzzeit für den Studenten"
            ),
            "İmtahanda olan hamıya əlavə vaxt": t(
                "Extra time for everyone taking the exam",
                "Доп. время всем, кто сдаёт экзамен",
                "Sınavdaki herkese ek süre",
                "Zusatzzeit für alle in der Prüfung",
            ),
            "Hazırda davam edən imtahanda olan tələbə yoxdur.": t(
                "No student is currently taking the exam.",
                "Сейчас никто не сдаёт экзамен.",
                "Şu anda sınavı devam eden öğrenci yok.",
                "Derzeit schreibt niemand die Prüfung.",
            ),
            "İmtahanda olan %(count)s tələbəyə %(minutes)s dəqiqə əlavə vaxt verilsin? "
            "Hər birinin qalan vaxtının üstünə gələcək.": t(
                "Give %(minutes)s minutes of extra time to the %(count)s students taking the exam? "
                "It is added on top of each one's remaining time.",
                "Добавить %(minutes)s мин. дополнительного времени %(count)s студентам, сдающим экзамен? "
                "Время добавится к оставшемуся у каждого.",
                "Sınavdaki %(count)s öğrenciye %(minutes)s dakika ek süre verilsin mi? "
                "Her birinin kalan süresinin üstüne eklenecek.",
                "Den %(count)s Studierenden in der Prüfung %(minutes)s Minuten zusätzliche Zeit geben? "
                "Sie wird zur Restzeit jedes Einzelnen addiert.",
            ),
            "İmtahanda olan bütün tələbələrə %(minutes)s dəqiqə əlavə vaxt verilsin? "
            "Hər birinin qalan vaxtının üstünə gələcək.": t(
                "Give %(minutes)s minutes of extra time to all students taking the exam? "
                "It is added on top of each one's remaining time.",
                "Добавить %(minutes)s мин. дополнительного времени всем студентам, сдающим экзамен? "
                "Время добавится к оставшемуся у каждого.",
                "Sınavdaki tüm öğrencilere %(minutes)s dakika ek süre verilsin mi? "
                "Her birinin kalan süresinin üstüne eklenecek.",
                "Allen Studierenden in der Prüfung %(minutes)s Minuten zusätzliche Zeit geben? "
                "Sie wird zur Restzeit jedes Einzelnen addiert.",
            ),
            "Bir dəfəyə 1–60 dəqiqə əlavə etmək olar.": t(
                "You can add 1–60 minutes at a time.",
                "За один раз можно добавить 1–60 минут.",
                "Tek seferde 1–60 dakika eklenebilir.",
                "Pro Vorgang können 1–60 Minuten hinzugefügt werden.",
            ),
            "Vaxt tələbənin qalan vaxtının üstünə gəlir və ekranında dərhal görünür. Cəmi 120 dəqiqədən çox "
            "verilmir; zalda (imtahan mərkəzində) yazanlara əlavə vaxt zal monitorundan verilir.": t(
                "The time is added on top of the student's remaining time and shows on their screen at once. "
                "No more than 120 minutes in total; students writing in the exam hall get extra time from the hall "
                "monitor.",
                "Время добавляется к оставшемуся у студента и сразу видно на его экране. Всего не более 120 минут; "
                "пишущим в экзаменационном зале время добавляют из монитора зала.",
                "Süre öğrencinin kalan süresinin üstüne eklenir ve ekranında hemen görünür. Toplam 120 dakikadan "
                "fazla verilmez; sınav salonunda yazanlara ek süre salon monitöründen verilir.",
                "Die Zeit wird zur Restzeit addiert und erscheint sofort auf dem Bildschirm. Insgesamt höchstens "
                "120 Minuten; wer im Prüfungssaal schreibt, erhält Zusatzzeit über den Saalmonitor.",
            ),
            # Mövcud ola bilər (ötürülür) — 2026-11-17 blokunun sətirləri dialoqlarda təkrar işlədilir.
            "Dəqiqə": t("Minutes", "Минуты", "Dakika", "Minuten"),
            "Tez seçim": t("Quick pick", "Быстрый выбор", "Hızlı seçim", "Schnellauswahl"),
            "Səbəb (məcburi)": t("Reason (required)", "Причина (обязательно)", "Neden (zorunlu)", "Grund (Pflicht)"),
            "Əlavə vaxt ver": t("Give extra time", "Добавить время", "Ek süre ver", "Zusatzzeit geben"),
            "Əlavə vaxtın səbəbini yazın.": t(
                "Enter the reason for the extra time.",
                "Укажите причину дополнительного времени.",
                "Ek sürenin nedenini yazın.",
                "Geben Sie den Grund für die Zusatzzeit an.",
            ),
            "Dəqiqə sayını rəqəmlə yazın.": t(
                "Enter the number of minutes as a number.",
                "Укажите количество минут числом.",
                "Dakika sayısını rakamla yazın.",
                "Geben Sie die Minutenzahl als Zahl ein.",
            ),
            "Artıq verilib: +%(minutes)s dəq": t(
                "Already given: +%(minutes)s min",
                "Уже выдано: +%(minutes)s мин",
                "Zaten verildi: +%(minutes)s dk",
                "Bereits gegeben: +%(minutes)s Min.",
            ),
            "Bu tələbəyə %(minutes)s dəqiqə əlavə vaxt verilsin? Yalnız onun vaxtı uzanacaq, digər tələbələrə "
            "toxunulmur.": t(
                "Give this student %(minutes)s minutes of extra time? Only their time is extended; other students "
                "are not affected.",
                "Добавить этому студенту %(minutes)s мин. дополнительного времени? Продлится только его время, "
                "других студентов это не касается.",
                "Bu öğrenciye %(minutes)s dakika ek süre verilsin mi? Yalnızca onun süresi uzar, diğer öğrenciler "
                "etkilenmez.",
                "Diesem Studenten %(minutes)s Minuten zusätzliche Zeit geben? Nur seine Zeit wird verlängert, andere "
                "Studierende sind nicht betroffen.",
            ),
            "Məs.: kompüter dondu, tələbə 7 dəqiqə itirdi": t(
                "E.g.: the computer froze, the student lost 7 minutes",
                "Напр.: компьютер завис, студент потерял 7 минут",
                "Örn.: bilgisayar dondu, öğrenci 7 dakika kaybetti",
                "Z. B.: Der Computer ist eingefroren, der Student hat 7 Minuten verloren",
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
