#!/usr/bin/env python3
"""Qırmızı xanaların izahı («niyə yazılmayıb, nə etməli») — tərcümələr (2026-12-25). Təkrar işə salmaq təhlükəsizdir."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "registrar.journal_unwritten"
# msgid: (en, ru, tr, de)
ENTRIES = {
    "Səbəbi yazıb yenidən yadda saxlayın.": (
        "Enter the reason and save again.",
        "Укажите причину и сохраните ещё раз.",
        "Gerekçeyi yazıp yeniden kaydedin.",
        "Geben Sie die Begründung ein und speichern Sie erneut.",
    ),
    "Xanada görünən qeyd düzgündürsə, heç nə etmək lazım deyil. Düzgün deyilsə, qeydi yenidən yazın; xana bağlıdırsa, RİM-ə müraciət göndərin.": (
        "If the entry shown in the cell is correct, you do not need to do anything. If it is not, enter it again; if the cell is locked, send a request to RİM.",
        "Если отметка в ячейке верна, ничего делать не нужно. Если нет, внесите её заново; если ячейка закрыта, отправьте обращение в RİM.",
        "Hücrede görünen kayıt doğruysa bir şey yapmanız gerekmez. Doğru değilse yeniden yazın; hücre kilitliyse RİM'e başvuru gönderin.",
        "Ist der angezeigte Eintrag richtig, müssen Sie nichts tun. Andernfalls tragen Sie ihn erneut ein; ist die Zelle gesperrt, senden Sie eine Anfrage an RİM.",
    ),
    "Səhifəni bağlamayın: qeyd avtomatik yenidən göndəriləcək.": (
        "Do not close the page: the entry will be sent again automatically.",
        "Не закрывайте страницу: отметка будет отправлена повторно автоматически.",
        "Sayfayı kapatmayın: kayıt otomatik olarak yeniden gönderilecek.",
        "Schließen Sie die Seite nicht: Der Eintrag wird automatisch erneut gesendet.",
    ),
    "Qeydi dəyişmək lazımdırsa, RİM-ə müraciət göndərin.": (
        "If the entry needs to be changed, send a request to RİM.",
        "Если отметку нужно изменить, отправьте обращение в RİM.",
        "Kaydın değiştirilmesi gerekiyorsa RİM'e başvuru gönderin.",
        "Muss der Eintrag geändert werden, senden Sie eine Anfrage an RİM.",
    ),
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


if __name__ == "__main__":
    main()
