#!/usr/bin/env python3
"""«Tələbə balları» ekranı (sahib 2026-12-13, PR #715): 25% şansı, təkrar imtahanın apellyasiyası, alt qrup balı.

Yalnız yeni msgid-lər; mövcud tərcümələrə toxunmur, təkrar işlətmək təhlükəsizdir. Yazma məntiqi
``i18n_fill_owner_decisions_2026_12_12.fill`` ilə eynidir (``%`` olan mətnə ``python-format`` bayrağı).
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
        "registrar.exam_appeal_notify": {
            "Müəllim": t("Teacher", "Преподаватель", "Öğretmen", "Lehrkraft"),
            "Müəllim %(teacher)s, «%(subject)s» imtahanında tələbə %(student)s-nin apellyasiyasında balı %(old)s → %(new)s %(direction)s.": t(
                "Teacher %(teacher)s %(direction)s the score in the appeal of student %(student)s in the «%(subject)s» exam: %(old)s → %(new)s.",
                "Преподаватель %(teacher)s в апелляции студента %(student)s по экзамену «%(subject)s» %(direction)s балл: %(old)s → %(new)s.",
                "Öğretmen %(teacher)s, «%(subject)s» sınavında öğrenci %(student)s'in itirazında puanı %(old)s → %(new)s %(direction)s.",
                "Lehrkraft %(teacher)s hat im Einspruch von %(student)s zur Prüfung «%(subject)s» die Punktzahl %(direction)s: %(old)s → %(new)s.",
            ),
            "Təkrar imtahan apellyasiyası — %(subject)s": t(
                "Retake exam appeal — %(subject)s",
                "Апелляция по пересдаче — %(subject)s",
                "Tekrar sınav itirazı — %(subject)s",
                "Einspruch zur Wiederholungsprüfung — %(subject)s",
            ),
            "artırıb": t("raised", "повысил(а)", "artırdı", "erhöht"),
            "azaldıb": t("lowered", "понизил(а)", "düşürdü", "gesenkt"),
        },
        "registrar.exam_score_entry": {
            "Alt qrup balı": t("Subgroup score", "Балл подгруппы", "Alt grup puanı", "Untergruppen-Punktzahl"),
            "Alt qrup «%(g)s» — balın yazıldığı ekrana keçid": t(
                "Subgroup «%(g)s» — go to the screen where the score was entered",
                "Подгруппа «%(g)s» — перейти к экрану, где выставлен балл",
                "Alt grup «%(g)s» — puanın girildiği ekrana git",
                "Untergruppe «%(g)s» — zur Seite, auf der die Punktzahl eingetragen wurde",
            ),
        },
        "registrar.exam_score_retake": {
            "Apellyasiya balı": t("Appeal score", "Балл апелляции", "İtiraz puanı", "Einspruchspunktzahl"),
            "Apellyasiya balı 0 ilə maksimum arasında tam ədəd olmalıdır.": t(
                "The appeal score must be a whole number between 0 and the maximum.",
                "Балл апелляции должен быть целым числом от 0 до максимума.",
                "İtiraz puanı 0 ile azami değer arasında tam sayı olmalıdır.",
                "Die Einspruchspunktzahl muss eine ganze Zahl zwischen 0 und dem Höchstwert sein.",
            ),
            "Apellyasiya düzəlişi üçün səbəbi yazın.": t(
                "Write the reason for the appeal correction.",
                "Укажите причину исправления по апелляции.",
                "İtiraz düzeltmesinin nedenini yazın.",
                "Geben Sie den Grund für die Einspruchskorrektur an.",
            ),
            "Apellyasiya düzəlişini edən müəllim": t(
                "Teacher making the appeal correction",
                "Преподаватель, вносящий исправление по апелляции",
                "İtiraz düzeltmesini yapan öğretmen",
                "Lehrkraft, die die Einspruchskorrektur vornimmt",
            ),
            "Apellyasiya düzəlişini edən müəllimi seçin və ya siyahıda yoxdursa adını, soyadını yazın.": t(
                "Select the teacher making the appeal correction, or type their full name if they are not on the list.",
                "Выберите преподавателя, вносящего исправление по апелляции, или, если его нет в списке, впишите имя и фамилию.",
                "İtiraz düzeltmesini yapan öğretmeni seçin veya listede yoksa adını ve soyadını yazın.",
                "Wählen Sie die Lehrkraft, die die Einspruchskorrektur vornimmt, oder geben Sie Vor- und Nachnamen ein, falls sie nicht in der Liste steht.",
            ),
            "Apellyasiya düzəlişini edən müəllimi seçin.": t(
                "Select the teacher making the appeal correction.",
                "Выберите преподавателя, вносящего исправление по апелляции.",
                "İtiraz düzeltmesini yapan öğretmeni seçin.",
                "Wählen Sie die Lehrkraft, die die Einspruchskorrektur vornimmt.",
            ),
            "Apellyasiya düzəlişini edən müəllimi və balı seçin, səbəbi yazın. Yadda saxlayanda apellyasiya balı əsas götürülür.": t(
                "Select the teacher making the appeal correction and the score, and write the reason. On save, the appeal score is used.",
                "Выберите преподавателя, вносящего исправление по апелляции, и балл, укажите причину. При сохранении учитывается балл апелляции.",
                "İtiraz düzeltmesini yapan öğretmeni ve puanı seçin, nedeni yazın. Kaydedildiğinde itiraz puanı esas alınır.",
                "Wählen Sie die Lehrkraft und die Punktzahl und geben Sie den Grund an. Beim Speichern gilt die Einspruchspunktzahl.",
            ),
            "Müəllimin adı və ya soyadı…": t(
                "Teacher's first or last name…",
                "Имя или фамилия преподавателя…",
                "Öğretmenin adı veya soyadı…",
                "Vor- oder Nachname der Lehrkraft…",
            ),
            "Müəllimin adı, soyadı": t(
                "Teacher's full name",
                "Имя и фамилия преподавателя",
                "Öğretmenin adı, soyadı",
                "Vor- und Nachname der Lehrkraft",
            ),
            "Məs.: Aygün Məmmədova": t(
                "E.g.: Aygün Məmmədova",
                "Напр.: Aygün Məmmədova",
                "Örn.: Aygün Məmmədova",
                "Z. B.: Aygün Məmmədova",
            ),
            "Siyahıda yoxdur — adını, soyadını yazın": t(
                "Not on the list — type the full name",
                "Нет в списке — впишите имя и фамилию",
                "Listede yok — adını ve soyadını yazın",
                "Nicht in der Liste — Vor- und Nachnamen eingeben",
            ),
            "Səbəb (apellyasiya qərarı)": t(
                "Reason (appeal decision)",
                "Причина (решение по апелляции)",
                "Neden (itiraz kararı)",
                "Grund (Einspruchsentscheidung)",
            ),
            "Tapılmadı — aşağıdakı «Siyahıda yoxdur» ilə adı yazın": t(
                "Not found — use «Not on the list» below to type the name",
                "Не найдено — впишите имя через «Нет в списке» ниже",
                "Bulunamadı — aşağıdaki «Listede yok» ile adı yazın",
                "Nicht gefunden — Namen unten über «Nicht in der Liste» eingeben",
            ),
            "Təkrar imtahanın apellyasiyası": t(
                "Retake exam appeal",
                "Апелляция по пересдаче",
                "Tekrar sınavın itirazı",
                "Einspruch zur Wiederholungsprüfung",
            ),
            "Təsdiq et": t("Confirm", "Подтвердить", "Onayla", "Bestätigen"),
            "Verilmiş 25%% şansı": t(
                "Granted 25%% chance",
                "Предоставленный шанс 25%%",
                "Verilen %%25 hakkı",
                "Gewährte 25%%-Chance",
            ),
            "düzəliş:": t("correction:", "исправление:", "düzeltme:", "Korrektur:"),
            "icazə sənədi": t("permission document", "разрешающий документ", "izin belgesi", "Genehmigungsdokument"),
            "istəyə bağlı": t("optional", "необязательно", "isteğe bağlı", "optional"),
            "Ödəniş çeki (PDF / şəkil, 10 MB)": t(
                "Payment receipt (PDF / image, 10 MB)",
                "Квитанция об оплате (PDF / изображение, 10 МБ)",
                "Ödeme makbuzu (PDF / görsel, 10 MB)",
                "Zahlungsbeleg (PDF / Bild, 10 MB)",
            ),
            "ödəniş çeki": t("payment receipt", "квитанция об оплате", "ödeme makbuzu", "Zahlungsbeleg"),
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
                    if "%" in msgid:
                        lines.append("#, python-format")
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
