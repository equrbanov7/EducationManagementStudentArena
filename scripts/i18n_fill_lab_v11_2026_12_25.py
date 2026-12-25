#!/usr/bin/env python3
"""Laboratoriya v11 (2026-12-25): «Materiallar» və təsdiq qaydasının mətnləri; yalnız yeni msgid-lər."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Materiallar": ("Materials", "Материалы", "Materyaller", "Materialien"),
        "Materialları aç": ("Open materials", "Открыть материалы", "Materyalleri aç", "Materialien öffnen"),
        "Təcrübələrə və sərgi zallarına şəkil, mətn, video və fayl əlavə edin. Təsdiqdən sonra hamı görür.": (
            "Add pictures, texts, videos and files to experiments and exhibition halls. Everyone sees them after approval.",
            "Добавляйте к опытам и выставочным залам изображения, тексты, видео и файлы. После утверждения их увидят все.",
            "Deneylere ve sergi salonlarına resim, metin, video ve dosya ekleyin. Onaydan sonra herkes görür.",
            "Fügen Sie Experimenten und Ausstellungssälen Bilder, Texte, Videos und Dateien hinzu. Nach der Freigabe sehen sie alle.",
        ),
        "Bunu kafedra müdiri, dekan və ya RİM təsdiqləyir.": (
            "This is approved by the head of department, the dean or the digital centre.",
            "Это утверждает заведующий кафедрой, декан или цифровой центр.",
            "Bunu bölüm başkanı, dekan veya dijital merkez onaylar.",
            "Dies geben die Lehrstuhlleitung, das Dekanat oder das Digitalzentrum frei.",
        ),
        "Sərgi zalı təsdiq gözləyir": (
            "An exhibition hall is waiting for approval",
            "Выставочный зал ожидает утверждения",
            "Sergi salonu onay bekliyor",
            "Ein Ausstellungssaal wartet auf Freigabe",
        ),
        "Sərgi zalınız təsdiqləndi": (
            "Your exhibition hall has been approved",
            "Ваш выставочный зал утверждён",
            "Sergi salonunuz onaylandı",
            "Ihr Ausstellungssaal wurde freigegeben",
        ),
        "Sərgi əsəri təsdiq gözləyir": (
            "An exhibition work is waiting for approval",
            "Работа для выставки ожидает утверждения",
            "Sergi eseri onay bekliyor",
            "Ein Ausstellungswerk wartet auf Freigabe",
        ),
        "Belə material yoxdur.": (
            "There is no such material.",
            "Такого материала нет.",
            "Böyle bir materyal yok.",
            "Dieses Material gibt es nicht.",
        ),
        "Bu əsərə material əlavə etmək icazəniz yoxdur.": (
            "You are not allowed to add material to this work.",
            "У вас нет права добавлять материалы к этой работе.",
            "Bu esere materyal ekleme izniniz yok.",
            "Sie dürfen diesem Werk kein Material hinzufügen.",
        ),
        "Materialın yerini seçin.": (
            "Choose where the material belongs.",
            "Выберите место для материала.",
            "Materyalin yerini seçin.",
            "Wählen Sie den Ort für das Material.",
        ),
        "Keçid https:// ilə başlamalıdır.": (
            "The link must start with https://.",
            "Ссылка должна начинаться с https://.",
            "Bağlantı https:// ile başlamalıdır.",
            "Der Link muss mit https:// beginnen.",
        ),
        "Materialın adını yazın.": (
            "Enter a name for the material.",
            "Введите название материала.",
            "Materyalin adını yazın.",
            "Geben Sie einen Namen für das Material ein.",
        ),
        "Mətni yazın.": ("Enter the text.", "Введите текст.", "Metni yazın.", "Geben Sie den Text ein."),
        "Fayl seçin.": ("Choose a file.", "Выберите файл.", "Dosya seçin.", "Wählen Sie eine Datei."),
        "Fayl PDF, DOCX, PPTX və ya XLSX olmalıdır.": (
            "The file must be PDF, DOCX, PPTX or XLSX.",
            "Файл должен быть в формате PDF, DOCX, PPTX или XLSX.",
            "Dosya PDF, DOCX, PPTX veya XLSX olmalıdır.",
            "Die Datei muss PDF, DOCX, PPTX oder XLSX sein.",
        ),
        "Material yükləmək icazəniz yoxdur.": (
            "You are not allowed to upload material.",
            "У вас нет права загружать материалы.",
            "Materyal yükleme izniniz yok.",
            "Sie dürfen kein Material hochladen.",
        ),
        "Materialın növünü seçin.": (
            "Choose the type of material.",
            "Выберите тип материала.",
            "Materyalin türünü seçin.",
            "Wählen Sie die Art des Materials.",
        ),
        "Bu yerdə material çoxdur. Əvvəl lazım olmayanı silin.": (
            "There is too much material here. Delete what is not needed first.",
            "Здесь слишком много материалов. Сначала удалите ненужные.",
            "Burada çok fazla materyal var. Önce gereksiz olanları silin.",
            "Hier ist zu viel Material. Löschen Sie zuerst, was nicht gebraucht wird.",
        ),
        "Yoxlanılmamış materialınız çoxdur. Əvvəlkilərin cavabını gözləyin.": (
            "You have too many materials waiting for review. Please wait for the earlier ones.",
            "У вас слишком много непроверенных материалов. Дождитесь ответа по предыдущим.",
            "İncelenmeyi bekleyen çok fazla materyaliniz var. Öncekilerin yanıtını bekleyin.",
            "Sie haben zu viele ungeprüfte Materialien. Warten Sie die Antwort auf die früheren ab.",
        ),
        "Laboratoriya materialı təsdiq gözləyir": (
            "Laboratory material is waiting for approval",
            "Материал лаборатории ожидает утверждения",
            "Laboratuvar materyali onay bekliyor",
            "Labormaterial wartet auf Freigabe",
        ),
        "Materialınız təsdiqləndi": (
            "Your material has been approved",
            "Ваш материал утверждён",
            "Materyaliniz onaylandı",
            "Ihr Material wurde freigegeben",
        ),
        "Materialınız qəbul olunmadı": (
            "Your material was not accepted",
            "Ваш материал не принят",
            "Materyaliniz kabul edilmedi",
            "Ihr Material wurde nicht angenommen",
        ),
    },
    "organizations.permission.label": {
        "Virtual sərgi zalı yaratmaq, laboratoriyaya material yükləmək": (
            "Create virtual exhibition halls and upload laboratory materials",
            "Создавать залы виртуальной выставки и загружать материалы лаборатории",
            "Sanal sergi salonu oluşturma ve laboratuvara materyal yükleme",
            "Virtuelle Ausstellungssäle anlegen und Labormaterial hochladen",
        ),
        "Sərgi əsərini və laboratoriya materialını təsdiqləmək (öz əhatəsində)": (
            "Approve exhibition works and laboratory materials (within own scope)",
            "Утверждать работы выставки и материалы лаборатории (в своей области)",
            "Sergi eserlerini ve laboratuvar materyallerini onaylama (kendi kapsamında)",
            "Ausstellungswerke und Labormaterial freigeben (im eigenen Bereich)",
        ),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(str(path)) if not e.obsolete}
        blocks = []
        for ctx, table in CONTEXTS.items():
            for msgid, tr in table.items():
                if (ctx, msgid) in existing:
                    continue
                value = msgid if lang == "az" else tr[i - 1]
                blocks.append(f"msgctxt {quote(ctx)}\nmsgid {quote(msgid)}\nmsgstr {quote(value)}\n")
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
