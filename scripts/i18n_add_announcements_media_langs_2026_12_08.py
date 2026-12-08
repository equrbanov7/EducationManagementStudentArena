#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: «Elanlar» — şəbəkə görünüşü, elan şəkli, çoxdilli elan.

``django`` kataloquna (``announcements.cabinet`` / ``announcements.manage``) beş dildə əlavə edir;
AZ msgstr = msgid. İdempotent. Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_announcements_media_langs_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_CAB = "announcements.cabinet"
_MAN = "announcements.manage"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _CAB, "Görünüş"): ("View", "Вид", "Görünüm", "Ansicht"),
    ("django", _CAB, "Kartlar"): ("Cards", "Карточки", "Kart görünümü", "Karten"),
    ("django", _CAB, "Siyahı"): ("List", "Список", "Liste", "Liste"),
    ("django", _MAN, "Dillər"): ("Languages", "Языки", "Diller", "Sprachen"),
    ("django", _MAN, "Şəkil"): ("Image", "Изображение", "Görsel", "Bild"),
    ("django", _MAN, "Şəkil seçilməyib"): (
        "No image selected",
        "Изображение не выбрано",
        "Görsel seçilmedi",
        "Kein Bild ausgewählt",
    ),
    ("django", _MAN, "Şəkil yüklə"): ("Upload image", "Загрузить изображение", "Görsel yükle", "Bild hochladen"),
    ("django", _MAN, "Şəkli dəyiş"): ("Change image", "Заменить изображение", "Görseli değiştir", "Bild ändern"),
    ("django", _MAN, "Şəkli sil"): ("Remove image", "Удалить изображение", "Görseli kaldır", "Bild entfernen"),
    ("django", _MAN, "Fayl şəkil kimi oxunmadı."): (
        "The file could not be read as an image.",
        "Файл не удалось прочитать как изображение.",
        "Dosya görsel olarak okunamadı.",
        "Die Datei konnte nicht als Bild gelesen werden.",
    ),
    ("django", _MAN, "Şəkil JPG, PNG və ya WEBP formatında olmalıdır."): (
        "The image must be in JPG, PNG or WEBP format.",
        "Изображение должно быть в формате JPG, PNG или WEBP.",
        "Görsel JPG, PNG veya WEBP biçiminde olmalıdır.",
        "Das Bild muss im Format JPG, PNG oder WEBP vorliegen.",
    ),
    ("django", _MAN, "Şəklin həcmi %(mb)s MB-dan çox olmamalıdır."): (
        "The image must not exceed %(mb)s MB.",
        "Размер изображения не должен превышать %(mb)s МБ.",
        "Görselin boyutu %(mb)s MB'ı geçmemelidir.",
        "Das Bild darf höchstens %(mb)s MB groß sein.",
    ),
    ("django", _MAN, "Şəklin ölçüsü çox böyükdür."): (
        "The image dimensions are too large.",
        "Размеры изображения слишком велики.",
        "Görselin çözünürlüğü çok büyük.",
        "Die Bildabmessungen sind zu groß.",
    ),
    (
        "django",
        _MAN,
        "JPG, PNG və ya WEBP · %(mb)s MB-a qədər · ən yaxşı nisbət 16:9 (məs. 1600×900). "
        "Şəkil avtomatik kiçildilir, metadata silinir.",
    ): (
        "JPG, PNG or WEBP · up to %(mb)s MB · best ratio 16:9 (e.g. 1600×900). "
        "The image is resized automatically and its metadata removed.",
        "JPG, PNG или WEBP · до %(mb)s МБ · лучшее соотношение 16:9 (напр. 1600×900). "
        "Изображение уменьшается автоматически, метаданные удаляются.",
        "JPG, PNG veya WEBP · en fazla %(mb)s MB · en iyi oran 16:9 (örn. 1600×900). "
        "Görsel otomatik küçültülür, meta veriler silinir.",
        "JPG, PNG oder WEBP · bis %(mb)s MB · ideales Format 16:9 (z. B. 1600×900). "
        "Das Bild wird automatisch verkleinert, Metadaten werden entfernt.",
    ),
    ("django", _MAN, "«%(lang)s» dili seçilib — həmin dildə başlıq yazın (ən azı 3 simvol)."): (
        "«%(lang)s» is selected — enter a title in that language (at least 3 characters).",
        "Выбран язык «%(lang)s» — введите заголовок на этом языке (не менее 3 символов).",
        "«%(lang)s» dili seçildi — bu dilde bir başlık yazın (en az 3 karakter).",
        "«%(lang)s» ist ausgewählt — geben Sie einen Titel in dieser Sprache ein (mindestens 3 Zeichen).",
    ),
    (
        "django",
        _MAN,
        "Əsas mətn Azərbaycan dilindədir. Əlavə dil seçin və tərcüməni yazın — istifadəçi saytı həmin "
        "dildə açanda elan o dildə görünəcək.",
    ): (
        "The main text is in Azerbaijani. Choose an extra language and add the translation — users who "
        "open the site in that language will see the announcement in it.",
        "Основной текст — на азербайджанском. Выберите дополнительный язык и добавьте перевод — "
        "пользователи, открывшие сайт на этом языке, увидят объявление на нём.",
        "Ana metin Azerbaycan Türkçesidir. Ek bir dil seçip çeviriyi yazın — siteyi o dilde açan "
        "kullanıcılar duyuruyu o dilde görür.",
        "Der Haupttext ist auf Aserbaidschanisch. Wählen Sie eine weitere Sprache und ergänzen Sie die "
        "Übersetzung — wer die Seite in dieser Sprache öffnet, sieht die Ankündigung darin.",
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
                msgstr = msgid if lang == "az" else translations[index - 1]
                flag = "#, python-format\n" if "%(" in msgid else ""
                chunks.append(f"\n{flag}{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
