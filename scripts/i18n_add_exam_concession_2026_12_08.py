#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: «İmtahan balının daxil edilməsi» — «Güzəşt» (midterm + yekun imtahan).

``django`` kataloquna beş dildə (az/en/ru/tr/de) əlavə edir. İdempotent: artıq olan (kontekst, msgid) toxunulmur.
AZ msgstr = msgid; yeganə istisna ``registrar.exam_score_entry_kind`` / "Concession" → «Güzəşt».
Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur, sonra ``msgfmt --check-format``.
İstifadə:  python scripts/i18n_add_exam_concession_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_CTX = "registrar.exam_score_entry"

#: (domen, kontekst, msgid) → (az, en, ru, tr, de); az=None → msgid
STRINGS = {
    ("django", "registrar.exam_score_entry_kind", "Concession"): (
        "Güzəşt",
        "Concession",
        "Льготные баллы",
        "Tolerans puanı",
        "Kulanzpunkte",
    ),
    # ── Servis (apps/registrar/exam_score_concession.py) ──
    ("django", _CTX, "RİM rəhbəri"): (None, "Head of RIM", "Руководитель РИМ", "RİM başkanı", "Leitung RIM"),
    ("django", _CTX, "İmtahan Mərkəzinin əməkdaşı"): (
        None,
        "Exam Center staff member",
        "Сотрудник Экзаменационного центра",
        "Sınav Merkezi personeli",
        "Mitarbeiter des Prüfungszentrums",
    ),
    ("django", _CTX, "İmtahan Mərkəzinin rəhbəri"): (
        None,
        "Head of the Exam Center",
        "Руководитель Экзаменационного центра",
        "Sınav Merkezi başkanı",
        "Leitung des Prüfungszentrums",
    ),
    ("django", _CTX, "Qərarı verən şəxs siyahıdan seçilməlidir."): (
        None,
        "The decision maker must be chosen from the list.",
        "Лицо, принявшее решение, нужно выбрать из списка.",
        "Kararı veren kişi listeden seçilmelidir.",
        "Die entscheidende Person muss aus der Liste gewählt werden.",
    ),
    ("django", _CTX, "Ən çox %(n)s bal güzəşt verilə bilər."): (
        None,
        "At most %(n)s concession points can be given.",
        "Можно начислить не более %(n)s льготных баллов.",
        "En fazla %(n)s tolerans puanı verilebilir.",
        "Es können höchstens %(n)s Kulanzpunkte vergeben werden.",
    ),
    ("django", _CTX, "Güzəşt 1 və ya daha böyük tam ədəd olmalıdır."): (
        None,
        "The concession must be a whole number of 1 or more.",
        "Льготные баллы должны быть целым числом не меньше 1.",
        "Tolerans puanı 1 veya daha büyük bir tam sayı olmalıdır.",
        "Die Kulanzpunkte müssen eine ganze Zahl ab 1 sein.",
    ),
    ("django", _CTX, "Güzəşti yalnız İmtahan Mərkəzinin rəhbəri / əməkdaşı və RİM rəhbəri verə bilər."): (
        None,
        "Only the head / staff of the Exam Center and the head of RIM can give a concession.",
        "Льготные баллы может начислять только руководитель / сотрудник Экзаменационного центра и руководитель РИМ.",
        "Tolerans puanını yalnızca Sınav Merkezi başkanı / personeli ve RİM başkanı verebilir.",
        "Kulanzpunkte dürfen nur Leitung / Mitarbeiter des Prüfungszentrums und die Leitung RIM vergeben.",
    ),
    ("django", _CTX, "Güzəşt qərarının sənədi yüklənməlidir."): (
        None,
        "The concession decision document must be uploaded.",
        "Необходимо загрузить документ о решении.",
        "Tolerans kararının belgesi yüklenmelidir.",
        "Das Dokument zur Kulanzentscheidung muss hochgeladen werden.",
    ),
    ("django", _CTX, "Bu tələbəyə artıq güzəşt verilib — dəyişmək üçün əvvəl onu ləğv edin."): (
        None,
        "This student already has a concession — revoke it first to change it.",
        "Этому студенту уже начислены льготные баллы — чтобы изменить, сначала отмените их.",
        "Bu öğrenciye zaten tolerans puanı verildi — değiştirmek için önce iptal edin.",
        "Dieser Student hat bereits Kulanzpunkte — zum Ändern zuerst widerrufen.",
    ),
    ("django", _CTX, "Güzəşt yalnız yazılmış bala verilir — əvvəlcə balı daxil edin."): (
        None,
        "A concession can only be added to a recorded score — enter the score first.",
        "Льготные баллы добавляются только к внесённому баллу — сначала внесите балл.",
        "Tolerans puanı yalnızca girilmiş bir puana eklenir — önce puanı girin.",
        "Kulanzpunkte gibt es nur zu einer erfassten Punktzahl — zuerst die Punktzahl eintragen.",
    ),
    ("django", _CTX, "Güzəştin ləğvi üçün qeyd (səbəb) yazılmalıdır."): (
        None,
        "A note (reason) is required to revoke the concession.",
        "Для отмены льготных баллов нужно указать причину.",
        "Tolerans puanını iptal etmek için bir not (gerekçe) yazılmalıdır.",
        "Für den Widerruf der Kulanzpunkte ist eine Notiz (Grund) erforderlich.",
    ),
    ("django", _CTX, "Bu tələbənin qüvvədə olan güzəşti yoxdur."): (
        None,
        "This student has no active concession.",
        "У этого студента нет действующих льготных баллов.",
        "Bu öğrencinin geçerli bir tolerans puanı yok.",
        "Dieser Student hat keine gültigen Kulanzpunkte.",
    ),
    ("django", _CTX, "Güzəşt verilib — əvvəl güzəşti ləğv edin."): (
        None,
        "A concession has been given — revoke it first.",
        "Начислены льготные баллы — сначала отмените их.",
        "Tolerans puanı verildi — önce onu iptal edin.",
        "Kulanzpunkte wurden vergeben — zuerst widerrufen.",
    ),
    ("django", _CTX, "Bal güzəştdən sonra başqa yolla dəyişdirilib — güzəşt avtomatik ləğv edilə bilməz."): (
        None,
        "The score was changed another way after the concession — the concession can't be revoked automatically.",
        "После начисления льготных баллов балл был изменён другим способом — автоматическая отмена невозможна.",
        "Puan, toleranstan sonra başka bir yolla değiştirildi — tolerans otomatik olarak iptal edilemez.",
        "Die Punktzahl wurde nach der Kulanz auf anderem Weg geändert — die Kulanz kann nicht automatisch "
        "widerrufen werden.",
    ),
    ("django", _CTX, "Güzəşt yazıla bilmədi — bir az sonra yenidən cəhd edin."): (
        None,
        "The concession could not be saved — please try again shortly.",
        "Не удалось сохранить льготные баллы — попробуйте ещё раз чуть позже.",
        "Tolerans puanı kaydedilemedi — biraz sonra tekrar deneyin.",
        "Die Kulanzpunkte konnten nicht gespeichert werden — bitte gleich erneut versuchen.",
    ),
    ("django", _CTX, "qərar"): (None, "decision", "решение", "karar", "Entscheidung"),
    # ── Görünüş (apps/accounts/views/exam_score_concession.py) ──
    ("django", _CTX, "Tələbə bu açılışda tapılmadı."): (
        None,
        "The student was not found in this offering.",
        "Студент не найден в этом курсе.",
        "Öğrenci bu derste bulunamadı.",
        "Der Student wurde in diesem Kurs nicht gefunden.",
    ),
    ("django", _CTX, "Güzəşt verildi"): (
        None,
        "Concession given",
        "Льготные баллы начислены",
        "Tolerans puanı verildi",
        "Kulanzpunkte vergeben",
    ),
    ("django", _CTX, "Güzəşt ləğv edildi"): (
        None,
        "Concession revoked",
        "Льготные баллы отменены",
        "Tolerans puanı iptal edildi",
        "Kulanzpunkte widerrufen",
    ),
    # ── Şablonlar (_roster.html, _concession_dialog.html, _concession_body.html) ──
    ("django", _CTX, "Güzəşt"): (None, "Concession", "Льготные баллы", "Tolerans puanı", "Kulanzpunkte"),
    ("django", _CTX, "Güzəşt ver"): (
        None,
        "Give concession",
        "Начислить льготные баллы",
        "Tolerans puanı ver",
        "Kulanzpunkte vergeben",
    ),
    ("django", _CTX, "Güzəşti ləğv et"): (
        None,
        "Revoke concession",
        "Отменить льготные баллы",
        "Tolerans puanını iptal et",
        "Kulanzpunkte widerrufen",
    ),
    ("django", _CTX, "Güzəşt mövcud bala əlavə olunur; yekun bal 100-ü keçə bilməz. Qərarın sənədi məcburidir."): (
        None,
        "The concession is added to the existing score; the final total cannot exceed 100. "
        "The decision document is required.",
        "Льготные баллы добавляются к имеющемуся баллу; итог не может превышать 100. " "Документ о решении обязателен.",
        "Tolerans puanı mevcut puana eklenir; nihai toplam 100'ü geçemez. Karar belgesi zorunludur.",
        "Die Kulanzpunkte werden zur vorhandenen Punktzahl addiert; das Endergebnis darf 100 nicht übersteigen. "
        "Das Entscheidungsdokument ist Pflicht.",
    ),
    ("django", _CTX, "Güzəşti təsdiq et"): (
        None,
        "Confirm concession",
        "Подтвердить льготные баллы",
        "Tolerans puanını onayla",
        "Kulanzpunkte bestätigen",
    ),
    ("django", _CTX, "Güzəşt geri alınır — bal güzəştdən əvvəlki vəziyyətə qayıdır. Səbəbi qeyd edin."): (
        None,
        "The concession is withdrawn — the score returns to its value before the concession. Note the reason.",
        "Льготные баллы отменяются — балл возвращается к значению до начисления. Укажите причину.",
        "Tolerans puanı geri alınır — puan tolerans öncesi değerine döner. Gerekçeyi yazın.",
        "Die Kulanzpunkte werden zurückgenommen — die Punktzahl kehrt auf den Stand davor zurück. " "Grund angeben.",
    ),
    ("django", _CTX, "Midterm"): (None, "Midterm", "Промежуточный экзамен", "Ara sınav", "Zwischenprüfung"),
    ("django", _CTX, "İmtahan"): (None, "Exam", "Экзамен", "Sınav", "Prüfung"),
    ("django", _CTX, "Ləğvin səbəbi (qeyd)"): (
        None,
        "Reason for revoking (note)",
        "Причина отмены (примечание)",
        "İptal gerekçesi (not)",
        "Grund des Widerrufs (Notiz)",
    ),
    ("django", _CTX, "Güzəşt (bal)"): (
        None,
        "Concession (points)",
        "Льготные баллы (количество)",
        "Tolerans puanı (puan)",
        "Kulanzpunkte (Anzahl)",
    ),
    ("django", _CTX, "Kim daxil edib / kimin qərarı ilə"): (
        None,
        "Entered by / decided by",
        "Кто внёс / по чьему решению",
        "Kim girdi / kimin kararıyla",
        "Erfasst von / Entscheidung von",
    ),
    ("django", _CTX, "Qərarın sənədi (PDF / şəkil)"): (
        None,
        "Decision document (PDF / image)",
        "Документ о решении (PDF / изображение)",
        "Karar belgesi (PDF / görsel)",
        "Entscheidungsdokument (PDF / Bild)",
    ),
    ("django", _CTX, "Ən çox %(mb)s MB."): (
        None,
        "At most %(mb)s MB.",
        "Не более %(mb)s МБ.",
        "En fazla %(mb)s MB.",
        "Höchstens %(mb)s MB.",
    ),
    ("django", _CTX, "Qeyd (istəyə bağlı)"): (
        None,
        "Note (optional)",
        "Примечание (необязательно)",
        "Not (isteğe bağlı)",
        "Notiz (optional)",
    ),
}


def _quote(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    """Kataloqun sonuna mətn kimi əlavə edir (polib bütün faylı yenidən sardığı üçün işlədilmir)."""
    for domain in ("django",):
        for index, lang in enumerate(LOCALES):
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            with open(path, encoding="utf-8") as handle:
                text = handle.read()
            chunks = []
            for (dom, ctx, msgid), translations in STRINGS.items():
                head = f"msgctxt {_quote(ctx)}\nmsgid {_quote(msgid)}\n"
                if dom != domain or head in text:
                    continue
                msgstr = translations[index] or msgid
                chunks.append(f"\n{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
