#!/usr/bin/env python3
"""Kursun «Sahə»si + «Sertifikat» / «Sahə» süzgəcləri (2026-12-05): yalnız yeni msgid-ləri əlavə edir.

Mövcud tərcümələrə toxunmur; təkrar işlədiləndə heç nə dəyişmir.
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


NOT_SET = t("Not selected", "Не выбрано", "Seçilmedi", "Nicht ausgewählt")
FILTERS = {
    "Sertifikat": t("Certificate", "Сертификат", "Sertifika", "Zertifikat"),
    "Bütün kurslar": t("All courses", "Все курсы", "Tüm kurslar", "Alle Kurse"),
    "Yalnız sertifikatlı": t("Certified only", "Только с сертификатом", "Yalnızca sertifikalı", "Nur mit Zertifikat"),
    "Sertifikatsız": t("Without certificate", "Без сертификата", "Sertifikasız", "Ohne Zertifikat"),
    "Sahə": t("Field", "Область", "Alan", "Fachgebiet"),
    "Bütün sahələr": t("All fields", "Все области", "Tüm alanlar", "Alle Fachgebiete"),
    "Seçilməyib": NOT_SET,
}
ENTRIES = {
    "django": {
        "courses.area": {
            "İnformasiya texnologiyaları və proqramlaşdırma": t(
                "Information technology and programming",
                "Информационные технологии и программирование",
                "Bilgi teknolojileri ve programlama",
                "Informationstechnologie und Programmierung",
            ),
            "Süni intellekt və verilənlər": t(
                "Artificial intelligence and data",
                "Искусственный интеллект и данные",
                "Yapay zekâ ve veri",
                "Künstliche Intelligenz und Daten",
            ),
            "Kibertəhlükəsizlik": t("Cybersecurity", "Кибербезопасность", "Siber güvenlik", "Cybersicherheit"),
            "Şəbəkə və sistemlər": t(
                "Networks and systems", "Сети и системы", "Ağlar ve sistemler", "Netzwerke und Systeme"
            ),
            "Mühəndislik və texnologiya": t(
                "Engineering and technology",
                "Инженерия и технологии",
                "Mühendislik ve teknoloji",
                "Ingenieurwesen und Technik",
            ),
            "Riyaziyyat və təbiət elmləri": t(
                "Mathematics and natural sciences",
                "Математика и естественные науки",
                "Matematik ve doğa bilimleri",
                "Mathematik und Naturwissenschaften",
            ),
            "İqtisadiyyat və biznes": t(
                "Economics and business", "Экономика и бизнес", "Ekonomi ve işletme", "Wirtschaft und Business"
            ),
            "Hüquq": t("Law", "Право", "Hukuk", "Recht"),
            "Pedaqogika və təhsil": t(
                "Pedagogy and education", "Педагогика и образование", "Pedagoji ve eğitim", "Pädagogik und Bildung"
            ),
            "Dillər və filologiya": t(
                "Languages and philology", "Языки и филология", "Diller ve filoloji", "Sprachen und Philologie"
            ),
            "Humanitar və sosial elmlər": t(
                "Humanities and social sciences",
                "Гуманитарные и социальные науки",
                "Beşeri ve sosyal bilimler",
                "Geistes- und Sozialwissenschaften",
            ),
            "Səhiyyə və tibb": t(
                "Health and medicine", "Здравоохранение и медицина", "Sağlık ve tıp", "Gesundheit und Medizin"
            ),
            "İncəsənət və dizayn": t("Arts and design", "Искусство и дизайн", "Sanat ve tasarım", "Kunst und Design"),
            "Şəxsi inkişaf və bacarıqlar": t(
                "Personal development and skills",
                "Личностное развитие и навыки",
                "Kişisel gelişim ve beceriler",
                "Persönliche Entwicklung und Kompetenzen",
            ),
            "Digər": t("Other", "Другое", "Diğer", "Sonstiges"),
            "Kursun sahəsi": t("Course field", "Область курса", "Kursun alanı", "Fachgebiet des Kurses"),
            "Seçilməyib": NOT_SET,
            "Kurs hansı sahəyə aiddir (məs. İT, süni intellekt, pedaqogika, dil). Kurs siyahısında və kataloqda bu sahəyə görə axtarmaq olur.": t(
                "Which field the course belongs to (e.g. IT, artificial intelligence, pedagogy, languages). Course lists and the catalog can be filtered by this field.",
                "К какой области относится курс (например, ИТ, искусственный интеллект, педагогика, языки). В списке курсов и в каталоге можно искать по этой области.",
                "Kursun hangi alana ait olduğu (ör. BT, yapay zekâ, pedagoji, dil). Kurs listesinde ve katalogda bu alana göre arama yapılabilir.",
                "Zu welchem Fachgebiet der Kurs gehört (z. B. IT, künstliche Intelligenz, Pädagogik, Sprachen). Kursliste und Katalog lassen sich danach filtern.",
            ),
        },
        "courses.list": dict(FILTERS),
        "courses.catalog": {
            **FILTERS,
            "yeni pəncərədə açılır": t(
                "opens in a new tab", "откроется в новой вкладке", "yeni sekmede açılır", "öffnet in neuem Tab"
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
                    lines = ["#, python-format"] if "%s" in msgid else []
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
