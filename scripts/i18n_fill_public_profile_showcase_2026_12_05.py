#!/usr/bin/env python3
"""Açıq profil «Kurslar / Sertifikatlar / Məqalələr» + nümunə sertifikat (sahib 2026-12-05) — yalnız yeni msgid-lər.

Mövcud tərcümələrə toxunmur; təkrar işlətmək təhlükəsizdir.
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
        "accounts.public_profile": {
            "Kurslar": t("Courses", "Курсы", "Verdiği kurslar", "Kurse"),
            "Hamısı kataloqda": t("All in the catalogue", "Все в каталоге", "Tümü katalogda", "Alle im Katalog"),
            "mövzu": t("topics", "тем", "konu", "Themen"),
            "Sertifikatlı kursu bitirən tələbə QR kodla yoxlanılan rəsmi sertifikat alır.": t(
                "Students who complete a certified course receive an official certificate verifiable by QR code.",
                "Студент, завершивший сертифицированный курс, получает официальный сертификат, проверяемый по QR-коду.",
                "Sertifikalı kursu tamamlayan öğrenci QR kodla doğrulanabilen resmi sertifika alır.",
                "Wer einen zertifizierten Kurs abschließt, erhält ein offizielles, per QR-Code prüfbares Zertifikat.",
            ),
            "Nümunəyə bax": t("See a sample", "Посмотреть образец", "Örneğe bak", "Muster ansehen"),
            "Sertifikatlar": t("Certificates", "Сертификаты", "Sertifikalar", "Zertifikate"),
            "Kurs sertifikatı nümunəsi": t(
                "Sample course certificate",
                "Образец сертификата курса",
                "Kurs sertifikası örneği",
                "Muster-Kurszertifikat",
            ),
            "Yoxlanılır": t("Verifiable", "Проверяемый", "Doğrulanabilir", "Prüfbar"),
            "Hələ sertifikat yoxdur. Profilinizdə «Akademik fəaliyyət» → «Sertifikat» əlavə edib faylını yükləyin — burada görünəcək.": t(
                "No certificates yet. Add one under «Academic activity» → «Certificate» in your profile and upload its file — it will appear here.",
                "Сертификатов пока нет. Добавьте их в профиле: «Академическая деятельность» → «Сертификат» и загрузите файл — они появятся здесь.",
                "Henüz sertifika yok. Profilinizde «Akademik faaliyet» → «Sertifika» ekleyip dosyasını yükleyin — burada görünecek.",
                "Noch keine Zertifikate. Fügen Sie im Profil unter «Akademische Tätigkeit» → «Zertifikat» eines hinzu und laden Sie die Datei hoch — es erscheint hier.",
            ),
            "Məqalələr və nəşrlər": t(
                "Articles and publications", "Статьи и публикации", "Makaleler ve yayınlar", "Artikel und Publikationen"
            ),
            "Bu istifadəçi hələ kurs, sertifikat və ya məqalə paylaşmayıb.": t(
                "This user has not shared any courses, certificates or articles yet.",
                "Этот пользователь пока не поделился курсами, сертификатами или статьями.",
                "Bu kullanıcı henüz kurs, sertifika veya makale paylaşmadı.",
                "Diese Person hat noch keine Kurse, Zertifikate oder Artikel geteilt.",
            ),
            "açıq kurs": t("open courses", "открытых курсов", "açık kurs", "offene Kurse"),
            "sertifikat": t("certificates", "сертификатов", "sertifika", "Zertifikate"),
            "Profilinizi zənginləşdirin": t(
                "Enrich your profile", "Дополните свой профиль", "Profilinizi zenginleştirin", "Profil ergänzen"
            ),
            "«Kurslarım»da kursu «Bütün universitet» görünüşü ilə yayımlayın — burada görünəcək.": t(
                "Publish a course in «My courses» with «Whole university» visibility — it will appear here.",
                "Опубликуйте курс в «Мои курсы» с видимостью «Весь университет» — он появится здесь.",
                "«Kurslarım»da kursu «Tüm üniversite» görünürlüğüyle yayımlayın — burada görünecek.",
                "Veröffentlichen Sie einen Kurs unter «Meine Kurse» mit Sichtbarkeit «Ganze Universität» — er erscheint hier.",
            ),
            "Kurslarım": t("My courses", "Мои курсы", "Benim kurslarım", "Meine Kurse"),
            "Sertifikat, məqalə, təhsil və təcrübənizi faylı ilə birgə əlavə edin.": t(
                "Add your certificates, articles, education and experience together with their files.",
                "Добавьте сертификаты, статьи, образование и опыт вместе с файлами.",
                "Sertifika, makale, eğitim ve deneyiminizi dosyasıyla birlikte ekleyin.",
                "Fügen Sie Zertifikate, Artikel, Ausbildung und Erfahrung samt Dateien hinzu.",
            ),
            "Özünüz haqqında qısa məlumat yazın.": t(
                "Write a short note about yourself.",
                "Напишите кратко о себе.",
                "Kendiniz hakkında kısa bir bilgi yazın.",
                "Schreiben Sie ein paar Sätze über sich.",
            ),
        },
        "courses.certificate": {
            "NÜMUNƏ": t("SAMPLE", "ОБРАЗЕЦ", "ÖRNEK", "MUSTER"),
            "Sertifikat nümunəsi": t(
                "Sample certificate", "Образец сертификата", "Sertifika örneği", "Musterzertifikat"
            ),
            "Geri": t("Back", "Назад", "Geri dön", "Zurück"),
            "Veb proqramlaşdırmanın əsasları": t(
                "Web programming fundamentals",
                "Основы веб-программирования",
                "Web programlamanın temelleri",
                "Grundlagen der Webprogrammierung",
            ),
            "Bu, nümunədir. Sertifikatlı kursun yekun imtahanından ən azı %(percent)s nəticə göstərən tələbə belə rəsmi sertifikat alır: PDF yükləyir, çap edir, hər kəs isə QR kodla həqiqiliyini yoxlayır.": t(
                "This is a sample. A student who scores at least %(percent)s in the final exam of a certified course receives an official certificate like this: they download the PDF, print it, and anyone can verify it by QR code.",
                "Это образец. Студент, набравший не менее %(percent)s на итоговом экзамене сертифицированного курса, получает такой официальный сертификат: скачивает PDF, печатает, а любой может проверить его подлинность по QR-коду.",
                "Bu bir örnektir. Sertifikalı kursun final sınavında en az %(percent)s başarı gösteren öğrenci böyle resmi bir sertifika alır: PDF indirir, yazdırır, herkes de QR kodla doğruluğunu kontrol eder.",
                "Dies ist ein Muster. Wer in der Abschlussprüfung eines zertifizierten Kurses mindestens %(percent)s erreicht, erhält ein solches offizielles Zertifikat: als PDF zum Herunterladen und Drucken, prüfbar per QR-Code.",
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
