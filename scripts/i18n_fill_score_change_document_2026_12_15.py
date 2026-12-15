#!/usr/bin/env python3
"""İmtahan balının daxil edilməsi: sənəd könüllü (sahib 2026-12-15) — yalnız yeni msgid-lər, təkrar işlətmək olar."""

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
        "core.runtime_settings": {
            "İmtahan balının daxil edilməsində güzəşt və düzəliş üçün sənəd məcburidir": t(
                "A document is mandatory for concessions and corrections in exam score entry",
                "При вводе экзаменационных баллов документ обязателен для льготы и исправления",
                "Sınav puanı girişinde ayrıcalık ve düzeltme için belge zorunludur",
                "Bei der Eingabe von Prüfungspunkten ist für Nachlass und Korrektur ein Dokument Pflicht",
            ),
            "Yandırılıbsa güzəşt, RİM təqdimatı ilə düzəliş və bitmiş dövrün balları sənəd yüklənmədən yadda saxlanılmır. Söndürüləndə sənəd sahəsi qalır, amma istəyə bağlıdır. Güzəşt edən şəxsin adı, səbəb və qeyd hər iki halda məcburidir.": t(
                "When on, concessions, RİM corrections and scores of a finished period cannot be saved without an uploaded document. When off, the document field stays but is optional. The name of the person granting the concession, the reason and the note are mandatory in both cases.",
                "Если включено, льготы, исправления по представлению RİM и баллы завершённого периода не сохраняются без загруженного документа. Если выключено, поле документа остаётся, но необязательно. Имя предоставившего льготу, причина и примечание обязательны в обоих случаях.",
                "Açıksa ayrıcalık, RİM düzeltmesi ve bitmiş dönem puanları belge yüklenmeden kaydedilmez. Kapalıysa belge alanı kalır, ancak isteğe bağlıdır. Ayrıcalığı verenin adı, neden ve not her iki durumda da zorunludur.",
                "Wenn aktiviert, können Nachlässe, RİM-Korrekturen und Punkte eines abgeschlossenen Zeitraums nicht ohne hochgeladenes Dokument gespeichert werden. Wenn deaktiviert, bleibt das Dokumentfeld, ist aber optional. Name der gewährenden Person, Grund und Notiz sind in beiden Fällen Pflicht.",
            ),
        },
        "registrar.exam_score_import": {
            "Yazılmış bal dəyişir — səbəb və qeyd tələb olunur.": t(
                "A saved score changes — a reason and a note are required.",
                "Изменяется сохранённый балл — требуются причина и примечание.",
                "Kaydedilmiş puan değişiyor — neden ve not gerekir.",
                "Eine gespeicherte Punktzahl ändert sich — Grund und Notiz sind erforderlich.",
            ),
        },
        "registrar.exam_score_entry": {
            "Bitmiş dövrdə hər yazı üçün səbəb və qeyd məcburidir.": t(
                "In a finished period every entry needs a reason and a note.",
                "В завершённом периоде для каждой записи обязательны причина и примечание.",
                "Bitmiş dönemde her kayıt için neden ve not zorunludur.",
                "In einem abgeschlossenen Zeitraum sind für jeden Eintrag Grund und Notiz Pflicht.",
            ),
            "Təsdiqdən %(w)s keçib — bal yalnız apellyasiya və ya RİM rəhbərinin düzəlişi ilə dəyişdirilə bilər.": t(
                "%(w)s have passed since confirmation — the score can only be changed through an appeal or a correction by the head of RİM.",
                "После подтверждения прошло %(w)s — балл можно изменить только по апелляции или исправлением руководителя RİM.",
                "Onaydan sonra %(w)s geçti — puan yalnızca itirazla veya RİM başkanının düzeltmesiyle değiştirilebilir.",
                "Seit der Bestätigung sind %(w)s vergangen — die Punktzahl kann nur per Einspruch oder durch eine Korrektur der RİM-Leitung geändert werden.",
            ),
            "Bu dövr %(days)s gündən çox əvvəl bağlanıb — köhnə nəticəni köçürmək üçün səbəb və qeyd məcburidir, sənəd istəyə bağlıdır.": t(
                "This period closed more than %(days)s days ago — a reason and a note are mandatory to transfer an old result, a document is optional.",
                "Этот период закрыт более %(days)s дн. назад — для переноса старого результата обязательны причина и примечание, документ необязателен.",
                "Bu dönem %(days)s günden daha önce kapandı — eski sonucu aktarmak için neden ve not zorunlu, belge isteğe bağlıdır.",
                "Dieser Zeitraum wurde vor mehr als %(days)s Tagen geschlossen — zum Übertragen eines alten Ergebnisses sind Grund und Notiz Pflicht, ein Dokument ist optional.",
            ),
            "Bitmiş dövrün düzəliş rejimi — hər yazı (ilk daxiletmə də) üçün səbəb və qeyd məcburidir, sənəd istəyə bağlıdır; hamısı audit olunur.": t(
                "Correction mode for a finished period — every entry (including the first) needs a reason and a note, a document is optional; everything is audited.",
                "Режим исправления завершённого периода — для каждой записи (включая первую) обязательны причина и примечание, документ необязателен; всё фиксируется в аудите.",
                "Bitmiş dönem düzeltme modu — her kayıt (ilk giriş dahil) için neden ve not zorunlu, belge isteğe bağlıdır; tümü denetlenir.",
                "Korrekturmodus für einen abgeschlossenen Zeitraum — für jeden Eintrag (auch den ersten) sind Grund und Notiz Pflicht, ein Dokument ist optional; alles wird protokolliert.",
            ),
            "RİM təqdimatı ilə düzəliş — səbəb və qeyd məcburidir, sənəd istəyə bağlıdır; hamısı audit olunur.": t(
                "RİM correction — a reason and a note are mandatory, a document is optional; everything is audited.",
                "Исправление по представлению RİM — причина и примечание обязательны, документ необязателен; всё фиксируется в аудите.",
                "RİM düzeltmesi — neden ve not zorunlu, belge isteğe bağlıdır; tümü denetlenir.",
                "RİM-Korrektur — Grund und Notiz sind Pflicht, ein Dokument ist optional; alles wird protokolliert.",
            ),
            "Faylda artıq yazılmış balı dəyişən sətirlər var — səbəb və qeyd tələb olunur, sənəd istəyə bağlıdır.": t(
                "The file has rows that change saved scores — a reason and a note are required, a document is optional.",
                "В файле есть строки, меняющие сохранённые баллы — требуются причина и примечание, документ необязателен.",
                "Dosyada kaydedilmiş puanı değiştiren satırlar var — neden ve not gerekir, belge isteğe bağlıdır.",
                "Die Datei enthält Zeilen, die gespeicherte Punkte ändern — Grund und Notiz sind erforderlich, ein Dokument ist optional.",
            ),
            "Bitmiş dövrün balları — hər yazı üçün səbəb və qeyd məcburidir, sənəd istəyə bağlıdır; hamısı audit olunur.": t(
                "Scores of a finished period — every entry needs a reason and a note, a document is optional; everything is audited.",
                "Баллы завершённого периода — для каждой записи обязательны причина и примечание, документ необязателен; всё фиксируется в аудите.",
                "Bitmiş dönem puanları — her kayıt için neden ve not zorunlu, belge isteğe bağlıdır; tümü denetlenir.",
                "Punkte eines abgeschlossenen Zeitraums — für jeden Eintrag sind Grund und Notiz Pflicht, ein Dokument ist optional; alles wird protokolliert.",
            ),
            "Bu dövr %(days)s gündən çox əvvəl bağlanıb: boş balı səbəb və qeydlə yazmaq olar, sənəd istəyə bağlıdır. Yazılmış balı dəyişmək yalnız RİM rəhbəri tərəfindən düzəliş rejimində mümkündür.": t(
                "This period closed more than %(days)s days ago: an empty score can be entered with a reason and a note, a document is optional. Only the head of RİM can change a saved score, in correction mode.",
                "Этот период закрыт более %(days)s дн. назад: пустой балл можно внести с причиной и примечанием, документ необязателен. Изменить сохранённый балл может только руководитель RİM в режиме исправления.",
                "Bu dönem %(days)s günden daha önce kapandı: boş puan neden ve notla girilebilir, belge isteğe bağlıdır. Kaydedilmiş puanı yalnızca RİM başkanı düzeltme modunda değiştirebilir.",
                "Dieser Zeitraum wurde vor mehr als %(days)s Tagen geschlossen: Eine leere Punktzahl kann mit Grund und Notiz eingetragen werden, ein Dokument ist optional. Eine gespeicherte Punktzahl kann nur die RİM-Leitung im Korrekturmodus ändern.",
            ),
            "Boş balı yazmaq olar (%(days)s gündən köhnə dövrdə səbəb və qeyd məcburidir); yazılmış balı dəyişmək yalnız RİM rəhbəri tərəfindən düzəliş rejimində mümkündür.": t(
                "An empty score can be entered (a reason and a note are mandatory for periods older than %(days)s days); only the head of RİM can change a saved score, in correction mode.",
                "Пустой балл можно внести (для периодов старше %(days)s дн. обязательны причина и примечание); изменить сохранённый балл может только руководитель RİM в режиме исправления.",
                "Boş puan girilebilir (%(days)s günden eski dönemde neden ve not zorunludur); kaydedilmiş puanı yalnızca RİM başkanı düzeltme modunda değiştirebilir.",
                "Eine leere Punktzahl kann eingetragen werden (bei Zeiträumen älter als %(days)s Tage sind Grund und Notiz Pflicht); eine gespeicherte Punktzahl kann nur die RİM-Leitung im Korrekturmodus ändern.",
            ),
            "Dəyişdirilən bal üçün səbəb və qeyd tələb olunur.": t(
                "A changed score needs a reason and a note.",
                "Для изменённого балла требуются причина и примечание.",
                "Değiştirilen puan için neden ve not gerekir.",
                "Für eine geänderte Punktzahl sind Grund und Notiz erforderlich.",
            ),
            "RİM təqdimatı rejimi: «Yekun» ballar açıldı. Yadda saxlayanda səbəb və qeyd məcburidir, sənəd istəyə bağlıdır.": t(
                "RİM correction mode: “Final” scores are unlocked. A reason and a note are mandatory when saving, a document is optional.",
                "Режим представления RİM: «Итоговые» баллы открыты. При сохранении обязательны причина и примечание, документ необязателен.",
                "RİM düzeltme modu: «Nihai» puanlar açıldı. Kaydederken neden ve not zorunlu, belge isteğe bağlıdır.",
                "RİM-Korrekturmodus: „Endgültige“ Punkte sind entsperrt. Beim Speichern sind Grund und Notiz Pflicht, ein Dokument ist optional.",
            ),
            "Ballar sistemə yazılsın? Yeni ballar sərbəst yazılır; dəyişdirilən ballar səbəb və qeyd ilə audit olunur.": t(
                "Write the scores to the system? New scores are entered freely; changed scores are audited with a reason and a note.",
                "Записать баллы в систему? Новые баллы вносятся свободно; изменённые фиксируются в аудите с причиной и примечанием.",
                "Puanlar sisteme yazılsın mı? Yeni puanlar serbestçe girilir; değiştirilen puanlar neden ve notla denetlenir.",
                "Punkte ins System schreiben? Neue Punkte werden frei eingetragen; geänderte werden mit Grund und Notiz protokolliert.",
            ),
            "Bal indi yalnız «Apellyasiya» və ya RİM təqdimatı rejimində dəyişdirilə bilər — rejimi seçib balı yenidən daxil edin.": t(
                "The score can now be changed only in “Appeal” or RİM correction mode — choose the mode and enter the score again.",
                "Теперь балл можно изменить только в режиме «Апелляция» или представления RİM — выберите режим и введите балл заново.",
                "Puan artık yalnızca «İtiraz» veya RİM düzeltme modunda değiştirilebilir — modu seçip puanı yeniden girin.",
                "Die Punktzahl kann jetzt nur im Modus „Einspruch“ oder RİM-Korrektur geändert werden — wählen Sie den Modus und geben Sie die Punktzahl erneut ein.",
            ),
            "Təsdiqdən sonra %(w)s ərzində balı dəyişə bilərsiniz; sonra yalnız apellyasiya və ya RİM rəhbərinin təqdimatı ilə.": t(
                "You can change the score within %(w)s after confirmation; after that only through an appeal or a submission by the head of RİM.",
                "Балл можно изменить в течение %(w)s после подтверждения; затем только по апелляции или представлению руководителя RİM.",
                "Onaydan sonra %(w)s içinde puanı değiştirebilirsiniz; sonrasında yalnızca itirazla veya RİM başkanının sunumuyla.",
                "Sie können die Punktzahl innerhalb von %(w)s nach der Bestätigung ändern; danach nur per Einspruch oder auf Vorlage der RİM-Leitung.",
            ),
            "Güzəşt yadda saxlanmış bala əlavə olunur; yekun bal 100-ü keçə bilməz. Ad, soyad və səbəb məcburidir, sənəd istəyə bağlıdır.": t(
                "The concession is added to the saved score; the final score cannot exceed 100. First name, last name and reason are mandatory, a document is optional.",
                "Льгота добавляется к сохранённому баллу; итоговый балл не может превышать 100. Имя, фамилия и причина обязательны, документ необязателен.",
                "Ayrıcalık kaydedilmiş puana eklenir; nihai puan 100'ü geçemez. Ad, soyad ve neden zorunlu, belge isteğe bağlıdır.",
                "Der Nachlass wird zur gespeicherten Punktzahl addiert; die Endpunktzahl darf 100 nicht überschreiten. Vorname, Nachname und Grund sind Pflicht, ein Dokument ist optional.",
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
