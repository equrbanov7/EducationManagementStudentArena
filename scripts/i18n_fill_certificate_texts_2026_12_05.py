#!/usr/bin/env python3
"""Sertifikat mətnləri redaktoru + rəsmi WCU sertifikatı + /yoxla/ sertifikat kartı (sahib 2026-12-05).

Yalnız yeni msgid-lər əlavə olunur; mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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
        "courses.certificate.texts": {
            "Qısa ad (WCU)": t("Short name (WCU)", "Краткое имя (WCU)", "Kısa ad (WCU)", "Kurzname (WCU)"),
            "Təşkilatın adı": t("Organisation name", "Название организации", "Kurum adı", "Name der Organisation"),
            "Başlıq": t("Title", "Заголовок", "Başlık metni", "Titel"),
            "Alt başlıq": t("Subtitle", "Подзаголовок", "Alt başlık metni", "Untertitel"),
            "Giriş cümləsi": t("Opening line", "Вводная фраза", "Giriş cümlesi", "Einleitungssatz"),
            "Əsas mətn": t("Main text", "Основной текст", "Ana metin", "Haupttext"),
            "İxtisas sözü": t(
                "Credential label", "Подпись квалификации", "Uzmanlık etiketi", "Bezeichnung der Qualifikation"
            ),
            "Tarix imzası": t("Date caption", "Подпись даты", "Tarih etiketi", "Datumsbeschriftung"),
            "Müəllim imzası": t(
                "Teacher caption", "Подпись преподавателя", "Öğretmen etiketi", "Beschriftung Lehrkraft"
            ),
            "İkinci imza — ad": t(
                "Second signature — name",
                "Вторая подпись — имя",
                "İkinci imza — ad soyad",
                "Zweite Unterschrift — Name",
            ),
            "İkinci imza — vəzifə": t(
                "Second signature — position",
                "Вторая подпись — должность",
                "İkinci imza — unvan",
                "Zweite Unterschrift — Funktion",
            ),
            "Möhürdəki söz": t("Word on the seal", "Слово на печати", "Mühürdeki kelime", "Wort im Siegel"),
            "QR üstündəki yazı": t(
                "Caption above the QR", "Надпись над QR", "QR üstündeki yazı metni", "Text über dem QR-Code"
            ),
            "Başlıq hissəsi": t("Header", "Шапка", "Başlık bölümü", "Kopfbereich"),
            "İmzalar, möhür və QR": t(
                "Signatures, seal and QR",
                "Подписи, печать и QR",
                "İmzalar, mühür ve QR",
                "Unterschriften, Siegel und QR",
            ),
            "Sertifikat mətnləri": t(
                "Certificate texts", "Тексты сертификата", "Sertifika metinleri", "Zertifikatstexte"
            ),
            "Defolt mətnlər bərpa olundu.": t(
                "Default texts restored.",
                "Тексты по умолчанию восстановлены.",
                "Varsayılan metinler geri yüklendi.",
                "Standardtexte wiederhergestellt.",
            ),
            "Sertifikat mətnləri yadda saxlanıldı. Yeni sertifikatlar bu mətnlə veriləcək.": t(
                "Certificate texts saved. New certificates will be issued with this text.",
                "Тексты сертификата сохранены. Новые сертификаты будут выдаваться с этим текстом.",
                "Sertifika metinleri kaydedildi. Yeni sertifikalar bu metinle verilecek.",
                "Zertifikatstexte gespeichert. Neue Zertifikate werden mit diesem Text ausgestellt.",
            ),
            "Sertifikatın üzərindəki yazıları burada dəyişin — önizləmədə dərhal görünür. Saxlanan mətn yalnız bundan sonra veriləcək sertifikatlara tətbiq olunur; verilmiş sertifikatlar dəyişmir.": t(
                "Change the wording on the certificate here — the preview updates instantly. Saved text applies only to certificates issued from now on; issued certificates do not change.",
                "Измените надписи сертификата здесь — превью обновляется сразу. Сохранённый текст применяется только к сертификатам, выданным после этого; выданные не меняются.",
                "Sertifikanın üzerindeki yazıları burada değiştirin — önizlemede hemen görünür. Kaydedilen metin yalnızca bundan sonra verilecek sertifikalara uygulanır; verilmiş sertifikalar değişmez.",
                "Ändern Sie hier die Texte auf dem Zertifikat — die Vorschau aktualisiert sich sofort. Gespeicherter Text gilt nur für künftig ausgestellte Zertifikate; bereits ausgestellte bleiben unverändert.",
            ),
            "Nümunə səhifəsi": t("Sample page", "Страница образца", "Örnek sayfası", "Musterseite"),
            "Nümunə PDF": t("Sample PDF", "PDF-образец", "Örnek PDF", "Muster-PDF"),
            "Bəzi sahələr çox uzundur — qırmızı ilə işarələnənləri qısaldın.": t(
                "Some fields are too long — shorten the ones marked in red.",
                "Некоторые поля слишком длинные — сократите отмеченные красным.",
                "Bazı alanlar çok uzun — kırmızıyla işaretlenenleri kısaltın.",
                "Einige Felder sind zu lang — kürzen Sie die rot markierten.",
            ),
            "{course} — kursun adı, {score} — imtahan nəticəsi; sertifikatda avtomatik dolur.": t(
                "{course} — course name, {score} — exam result; filled in automatically on the certificate.",
                "{course} — название курса, {score} — результат экзамена; подставляются в сертификат автоматически.",
                "{course} — kurs adı, {score} — sınav sonucu; sertifikada otomatik doldurulur.",
                "{course} — Kursname, {score} — Prüfungsergebnis; werden auf dem Zertifikat automatisch eingesetzt.",
            ),
            "Ən çox %(n)s simvol.": t(
                "At most %(n)s characters.",
                "Не более %(n)s символов.",
                "En fazla %(n)s karakter.",
                "Höchstens %(n)s Zeichen.",
            ),
            "Yadda saxla": t("Save", "Сохранить", "Kaydet", "Speichern"),
            "Defolt mətnləri bərpa et": t(
                "Restore default texts",
                "Восстановить тексты по умолчанию",
                "Varsayılan metinleri geri yükle",
                "Standardtexte wiederherstellen",
            ),
            "Önizləmə": t("Preview", "Предпросмотр", "Önizleme", "Vorschau"),
            "Canlı önizləmə": t("Live preview", "Живой предпросмотр", "Canlı önizleme", "Live-Vorschau"),
        },
        "courses.certificate": {
            "Mətnləri redaktə et": t("Edit texts", "Редактировать тексты", "Metinleri düzenle", "Texte bearbeiten"),
            "Nümunə PDF": t("Sample PDF", "PDF-образец", "Örnek PDF", "Muster-PDF"),
            "Sertifikatın mətnlərini redaktə et": t(
                "Edit certificate texts",
                "Редактировать тексты сертификата",
                "Sertifika metinlerini düzenle",
                "Zertifikatstexte bearbeiten",
            ),
            "başlıq, WCU, imzalar; bütün sertifikatlı kurslar üçün ortaqdır.": t(
                "title, WCU, signatures; shared by all certified courses.",
                "заголовок, WCU, подписи; общие для всех сертифицированных курсов.",
                "başlık, WCU, imzalar; tüm sertifikalı kurslar için ortaktır.",
                "Titel, WCU, Unterschriften; für alle zertifizierten Kurse gemeinsam.",
            ),
        },
        "verification.public": {
            "Sertifikat həqiqidir": t(
                "The certificate is genuine", "Сертификат подлинный", "Sertifika gerçektir", "Das Zertifikat ist echt"
            ),
            "Sertifikat ləğv edilib": t(
                "The certificate has been revoked",
                "Сертификат аннулирован",
                "Sertifika iptal edildi",
                "Das Zertifikat wurde widerrufen",
            ),
            "Sertifikatın məlumatları": t(
                "Certificate details", "Данные сертификата", "Sertifika bilgileri", "Angaben zum Zertifikat"
            ),
            "Məxfilik üçün soyad qısaldılıb.": t(
                "The surname is shortened for privacy.",
                "Фамилия сокращена ради конфиденциальности.",
                "Gizlilik için soyadı kısaltıldı.",
                "Der Nachname ist aus Datenschutzgründen gekürzt.",
            ),
            "Kurs": t("Course", "Курс", "Kurs adı", "Lehrgang"),
            "Nəticə": t("Result", "Результат", "Sonuç", "Ergebnis"),
            "İstiqamət": t("Track", "Направление", "Alan", "Fachrichtung"),
            "Həqiqiliyindən necə əmin olmaq olar?": t(
                "How can you be sure it is genuine?",
                "Как убедиться в подлинности?",
                "Gerçek olduğundan nasıl emin olunur?",
                "Wie können Sie sicher sein, dass es echt ist?",
            ),
            "Ünvanı yoxlayın.": t(
                "Check the address.", "Проверьте адрес.", "Adresi kontrol edin.", "Prüfen Sie die Adresse."
            ),
            'Brauzerin ünvan sətrində <code class="dv-host">%(host)s</code> olmalıdır. Başqa ünvanda açılan «yoxlama» səhifəsinə etibar etməyin.': t(
                'The browser address bar must show <code class="dv-host">%(host)s</code>. Do not trust a “verification” page opened at any other address.',
                'В адресной строке браузера должно быть <code class="dv-host">%(host)s</code>. Не доверяйте странице «проверки» на другом адресе.',
                'Tarayıcının adres çubuğunda <code class="dv-host">%(host)s</code> olmalıdır. Başka adreste açılan «doğrulama» sayfasına güvenmeyin.',
                'In der Adressleiste muss <code class="dv-host">%(host)s</code> stehen. Vertrauen Sie keiner „Prüfseite“ unter einer anderen Adresse.',
            ),
            "Məlumatları tutuşdurun.": t(
                "Compare the details.", "Сверьте данные.", "Bilgileri karşılaştırın.", "Vergleichen Sie die Angaben."
            ),
            "Sənəddəki ad, başlıq, kurs, nəticə, tarix və yoxlama kodu yuxarıdakılarla eyni olmalıdır.": t(
                "The name, title, course, result, date and verification code on the document must match the ones above.",
                "Имя, заголовок, курс, результат, дата и код проверки в документе должны совпадать с указанными выше.",
                "Belgedeki ad, başlık, kurs, sonuç, tarih ve doğrulama kodu yukarıdakilerle aynı olmalıdır.",
                "Name, Titel, Kurs, Ergebnis, Datum und Prüfcode auf dem Dokument müssen mit den Angaben oben übereinstimmen.",
            ),
            "PDF faylı yoxlayın — ən etibarlı yol.": t(
                "Check the PDF file — the most reliable way.",
                "Проверьте PDF-файл — самый надёжный способ.",
                "PDF dosyasını kontrol edin — en güvenilir yol.",
                "Prüfen Sie die PDF-Datei — der zuverlässigste Weg.",
            ),
            "Faylın bir hərfi belə dəyişdirilibsə, sistem bunu dərhal görür.": t(
                "If even a single letter of the file was changed, the system detects it at once.",
                "Если в файле изменена хотя бы одна буква, система сразу это обнаружит.",
                "Dosyanın tek bir harfi bile değiştirildiyse sistem bunu hemen fark eder.",
                "Wurde auch nur ein Buchstabe der Datei geändert, erkennt das System es sofort.",
            ),
            "Rəqəmsal iz (SHA-256) — özünüz yoxlamaq üçün": t(
                "Digital fingerprint (SHA-256) — to check it yourself",
                "Цифровой отпечаток (SHA-256) — для самостоятельной проверки",
                "Dijital iz (SHA-256) — kendiniz kontrol etmek için",
                "Digitaler Fingerabdruck (SHA-256) — zur eigenen Prüfung",
            ),
            "Kompüterinizdə faylın SHA-256 həşini hesablayın (macOS/Linux: shasum -a 256 fayl.pdf, Windows: certutil -hashfile fayl.pdf SHA256) — nəticə bu izlə eyni olmalıdır.": t(
                "Compute the file's SHA-256 hash on your computer (macOS/Linux: shasum -a 256 file.pdf, Windows: certutil -hashfile file.pdf SHA256) — the result must equal this fingerprint.",
                "Вычислите SHA-256 файла на своём компьютере (macOS/Linux: shasum -a 256 file.pdf, Windows: certutil -hashfile file.pdf SHA256) — результат должен совпасть с этим отпечатком.",
                "Bilgisayarınızda dosyanın SHA-256 özetini hesaplayın (macOS/Linux: shasum -a 256 dosya.pdf, Windows: certutil -hashfile dosya.pdf SHA256) — sonuç bu izle aynı olmalıdır.",
                "Berechnen Sie den SHA-256-Hash der Datei auf Ihrem Computer (macOS/Linux: shasum -a 256 datei.pdf, Windows: certutil -hashfile datei.pdf SHA256) — das Ergebnis muss mit diesem Fingerabdruck übereinstimmen.",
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
