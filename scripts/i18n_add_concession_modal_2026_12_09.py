#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: «Güzəşt» xanası və dialoqu (bal yadda saxlanmayıbsa mesaj, səbəb, ad soyad, Word).

Sahib (prod): «Güzəşt xanası «—», klik heç nə etmir» + dialoqa «Güzəşt səbəbi», şəxsin adı / soyadı, Word sənədi,
«kim yükləyib»; + tam səhifə düymələri. ``django`` kataloquna (``registrar.exam_score_entry``) beş dildə əlavə edir; AZ msgstr = msgid.
İdempotent.
İstifadə:  python scripts/i18n_add_concession_modal_2026_12_09.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_C = "registrar.exam_score_entry"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _C, "Sənəd PDF, Word (.doc, .docx) və ya şəkil faylı olmalıdır."): (
        "The document must be a PDF, Word (.doc, .docx) or image file.",
        "Документ должен быть файлом PDF, Word (.doc, .docx) или изображением.",
        "Belge PDF, Word (.doc, .docx) veya görsel dosyası olmalıdır.",
        "Das Dokument muss eine PDF-, Word- (.doc, .docx) oder Bilddatei sein.",
    ),
    ("django", _C, "Güzəştin səbəbi yazılmalıdır."): (
        "Enter the reason for the concession.",
        "Укажите причину льготы.",
        "Muafiyet (ek puan) gerekçesi yazılmalıdır.",
        "Bitte den Grund für die Kulanz angeben.",
    ),
    ("django", _C, "Qərarı verən şəxsi siyahıdan seçin və ya adını və soyadını yazın."): (
        "Select the decision maker from the list or type their first and last name.",
        "Выберите лицо, принявшее решение, из списка или введите его имя и фамилию.",
        "Kararı veren kişiyi listeden seçin veya adını ve soyadını yazın.",
        "Wählen Sie die entscheidende Person aus der Liste oder geben Sie Vor- und Nachnamen ein.",
    ),
    ("django", _C, "Güzəşt edən şəxsin adı və soyadı yazılmalıdır."): (
        "Enter the first and last name of the person granting the concession.",
        "Введите имя и фамилию лица, предоставившего льготу.",
        "Ek puanı veren kişinin adı ve soyadı yazılmalıdır.",
        "Vor- und Nachname der gewährenden Person sind anzugeben.",
    ),
    ("django", _C, "Güzəşt edən şəxsin adı çox uzundur."): (
        "The granting person's name is too long.",
        "Имя лица, предоставившего льготу, слишком длинное.",
        "Ek puanı veren kişinin adı çok uzun.",
        "Der Name der gewährenden Person ist zu lang.",
    ),
    (
        "django",
        _C,
        "Güzəşt yalnız yadda saxlanmış bala verilir — əvvəlcə imtahan balını yadda saxlayın, sonra güzəşt verin.",
    ): (
        "A concession can only be added to a saved score — save the exam score first, then grant the concession.",
        "Льгота добавляется только к сохранённому баллу — сначала сохраните балл за экзамен, затем дайте льготу.",
        "Ek puan yalnızca kaydedilmiş nota verilir — önce sınav notunu kaydedin, sonra ek puan verin.",
        "Kulanz gibt es nur auf eine gespeicherte Punktzahl — erst die Prüfungspunkte speichern, dann gewähren.",
    ),
    ("django", _C, "səbəb"): ("reason", "причина", "gerekçe", "Grund"),
    ("django", _C, "yükləyən"): ("uploaded by", "загрузил", "yükleyen", "hochgeladen von"),
    ("django", _C, "Sənəd %(mb)s MB-dan böyük ola bilməz."): (
        "The document cannot be larger than %(mb)s MB.",
        "Документ не может быть больше %(mb)s МБ.",
        "Belge %(mb)s MB'tan büyük olamaz.",
        "Das Dokument darf höchstens %(mb)s MB groß sein.",
    ),
    (
        "django",
        _C,
        "Bitmiş dövrün balı kilidlidir — güzəşti yalnız RİM rəhbəri düzəliş rejimində verə / ləğv edə bilər.",
    ): (
        "Scores of a finished period are locked — only the head of the registrar's office can grant / revoke a "
        "concession in correction mode.",
        "Баллы завершённого периода заблокированы — дать / отменить льготу может только руководитель РИМ в режиме "
        "исправления.",
        "Biten dönemin notları kilitlidir — ek puanı yalnızca RİM başkanı düzeltme modunda verebilir / iptal edebilir.",
        "Punkte eines abgeschlossenen Zeitraums sind gesperrt — nur die RİM-Leitung kann im Korrekturmodus Kulanz "
        "gewähren / zurücknehmen.",
    ),
    ("django", _C, "Bu sətirdə yadda saxlanmamış bal var — güzəşt yadda saxlanmış bala əlavə olunur."): (
        "This row has an unsaved score — the concession is added to the saved score.",
        "В этой строке есть несохранённый балл — льгота добавляется к сохранённому баллу.",
        "Bu satırda kaydedilmemiş not var — ek puan kaydedilmiş nota eklenir.",
        "Diese Zeile hat ungespeicherte Punkte — die Kulanz wird auf die gespeicherte Punktzahl angerechnet.",
    ),
    ("django", _C, "Siyahıda yoxdur — adı yanda yazın"): (
        "Not in the list — type the name alongside",
        "Нет в списке — впишите имя рядом",
        "Listede yok — adı yan tarafa yazın",
        "Nicht in der Liste — Namen daneben eingeben",
    ),
    ("django", _C, "Güzəşt edən şəxs (ad, soyad)"): (
        "Granted by (first name, last name)",
        "Кто предоставил (имя, фамилия)",
        "Ek puanı veren kişi (ad, soyad)",
        "Gewährt von (Vorname, Nachname)",
    ),
    ("django", _C, "Siyahıda yoxdursa: ad soyad"): (
        "If not in the list: first and last name",
        "Если нет в списке: имя фамилия",
        "Listede yoksa: ad soyad",
        "Falls nicht in der Liste: Vor- und Nachname",
    ),
    ("django", _C, "Güzəşt səbəbi"): (
        "Reason for the concession",
        "Причина льготы",
        "Ek puan gerekçesi",
        "Grund der Kulanz",
    ),
    ("django", _C, "Qərarın sənədi (PDF / Word / şəkil)"): (
        "Decision document (PDF / Word / image)",
        "Документ решения (PDF / Word / изображение)",
        "Karar belgesi (PDF / Word / görsel)",
        "Entscheidungsdokument (PDF / Word / Bild)",
    ),
    ("django", _C, "PDF, Word (.doc, .docx) və ya şəkil, ən çox %(mb)s MB."): (
        "PDF, Word (.doc, .docx) or image, up to %(mb)s MB.",
        "PDF, Word (.doc, .docx) или изображение, не более %(mb)s МБ.",
        "PDF, Word (.doc, .docx) veya görsel, en fazla %(mb)s MB.",
        "PDF, Word (.doc, .docx) oder Bild, höchstens %(mb)s MB.",
    ),
    ("django", _C, "Yükləyən: %(who)s — ad və vaxt avtomatik qeyd olunur."): (
        "Uploaded by: %(who)s — name and time are recorded automatically.",
        "Загружает: %(who)s — имя и время записываются автоматически.",
        "Yükleyen: %(who)s — ad ve zaman otomatik kaydedilir.",
        "Hochgeladen von: %(who)s — Name und Zeit werden automatisch erfasst.",
    ),
    ("django", _C, "Güzəşt üçün əvvəlcə balı yadda saxlayın"): (
        "Save the score first to grant a concession",
        "Чтобы дать льготу, сначала сохраните балл",
        "Ek puan için önce notu kaydedin",
        "Für eine Kulanz zuerst die Punktzahl speichern",
    ),
    (
        "django",
        _C,
        "Güzəşt yadda saxlanmış bala əlavə olunur; yekun bal 100-ü keçə bilməz. Səbəb və qərarın sənədi məcburidir.",
    ): (
        "The concession is added to the saved score; the final score cannot exceed 100. A reason and the decision "
        "document are required.",
        "Льгота добавляется к сохранённому баллу; итог не может превышать 100. Причина и документ решения обязательны.",
        "Ek puan kaydedilmiş nota eklenir; nihai not 100'ü geçemez. Gerekçe ve karar belgesi zorunludur.",
        "Die Kulanz wird auf die gespeicherte Punktzahl angerechnet; das Endergebnis darf 100 nicht überschreiten. "
        "Grund und Entscheidungsdokument sind Pflicht.",
    ),
    # Tam səhifə (yeni tabda, menyusuz) — eyni gün, eyni ekran.
    ("django", _C, "Yeni tabda tam ekranda aç"): (
        "Open full screen in a new tab",
        "Открыть на весь экран в новой вкладке",
        "Yeni sekmede tam ekran aç",
        "In neuem Tab im Vollbild öffnen",
    ),
    ("django", _C, "Menyunu göstər"): ("Show menu", "Показать меню", "Menüyü göster", "Menü anzeigen"),
}


def _quote(text) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _entry(ctx, msgid, msgstr) -> str:
    """Kataloqun sonuna XAM mətn kimi əlavə olunur — ``polib.save`` bütün faylı yenidən sarıyır (böyük diff)."""
    flags = "#, python-format\n" if "%(" in msgid else ""
    return f"\n{flags}msgctxt {_quote(ctx)}\nmsgid {_quote(msgid)}\nmsgstr {_quote(msgstr)}\n"


def main():
    for domain in ("django",):
        for lang in LOCALES:
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            existing = {(e.msgctxt, e.msgid) for e in polib.pofile(path)}
            chunks = []
            for (dom, ctx, msgid), (en, ru, tr, de) in STRINGS.items():
                if dom != domain or (ctx, msgid) in existing:
                    continue
                msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
                chunks.append(_entry(ctx, msgid, msgstr))
            if chunks:
                with open(path, "a", encoding="utf-8") as handle:
                    handle.write("".join(chunks))
            subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
