#!/usr/bin/env python3
"""«Sərbəst otaq» divarı (2026-12-27): server mətnləri və söndürmə açarı; yalnız yeni msgid-lər sona yazılır."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# kontekst -> {msgid: (en, ru, tr, de)}
CONTEXTS = {
    "labs.science_room": {
        "Deyəsən, sizə indi çətindir. Tək qalmayın: yaxın bir adama deyin, universitetin psixoloquna və ya dekanlığınıza müraciət edin. Təhlükə varsa, dərhal təcili yardım çağırın. Bu yazı divara çıxmadı.": (
            "It seems things are hard for you right now. Do not stay alone with it: tell someone close to you, and contact the university psychologist or your dean's office. If there is danger, call emergency services at once. This text was not put on the wall.",
            "Похоже, вам сейчас тяжело. Не оставайтесь с этим в одиночестве: скажите близкому человеку, обратитесь к психологу университета или в свой деканат. Если есть опасность, сразу вызовите экстренную помощь. Эта надпись не появилась на стене.",
            "Görünüşe göre şu an zor bir dönemdesiniz. Yalnız kalmayın: yakın birine anlatın, üniversitenin psikoloğuna veya dekanlığınıza başvurun. Tehlike varsa hemen acil yardım çağırın. Bu yazı duvara çıkmadı.",
            "Offenbar geht es Ihnen gerade nicht gut. Bleiben Sie damit nicht allein: Sprechen Sie mit einer vertrauten Person, wenden Sie sich an die psychologische Beratung der Universität oder an Ihr Dekanat. Bei Gefahr rufen Sie sofort den Notruf. Dieser Text erschien nicht auf der Wand.",
        ),
        "Yazıda söyüş və ya təhqir var. Başqa sözlərlə yazın.": (
            "The text contains swearing or an insult. Write it in other words.",
            "В тексте есть ругательство или оскорбление. Напишите другими словами.",
            "Yazıda küfür veya hakaret var. Başka sözcüklerle yazın.",
            "Der Text enthält ein Schimpfwort oder eine Beleidigung. Formulieren Sie ihn anders.",
        ),
        "Yazıda insanları milləti, dini və ya cinsinə görə alçaldan söz var.": (
            "The text contains a word that demeans people for their ethnicity, religion or gender.",
            "В тексте есть слово, унижающее людей по национальности, религии или полу.",
            "Yazıda insanları milliyeti, dini veya cinsiyeti nedeniyle aşağılayan bir söz var.",
            "Der Text enthält ein Wort, das Menschen wegen Herkunft, Religion oder Geschlecht herabsetzt.",
        ),
        "Yazıda hədə və ya zorakılığa çağırış var.": (
            "The text contains a threat or a call to violence.",
            "В тексте есть угроза или призыв к насилию.",
            "Yazıda tehdit veya şiddet çağrısı var.",
            "Der Text enthält eine Drohung oder einen Aufruf zur Gewalt.",
        ),
        "Divara keçid (link) yazmaq olmaz.": (
            "Links are not allowed on the wall.",
            "На стене нельзя писать ссылки.",
            "Duvara bağlantı (link) yazılamaz.",
            "Links sind auf der Wand nicht erlaubt.",
        ),
        "Divara telefon, e-poçt və ya hesab adı yazmaq olmaz.": (
            "Phone numbers, email addresses and account names are not allowed on the wall.",
            "На стене нельзя писать телефон, e-mail или имя аккаунта.",
            "Duvara telefon, e-posta veya hesap adı yazılamaz.",
            "Telefonnummern, E-Mail-Adressen und Kontonamen sind auf der Wand nicht erlaubt.",
        ),
        "Yazı FİN və ya kart nömrəsinə oxşayır. Şəxsi məlumat yazmaq olmaz.": (
            "The text looks like an ID code or a card number. Personal data is not allowed.",
            "Текст похож на ФИН или номер карты. Личные данные писать нельзя.",
            "Yazı kimlik kodu (FİN) veya kart numarasına benziyor. Kişisel bilgi yazılamaz.",
            "Der Text sieht wie ein Ausweiscode oder eine Kartennummer aus. Persönliche Daten sind nicht erlaubt.",
        ),
        "Bu yazı artıq divarda yoxdur.": (
            "This text is no longer on the wall.",
            "Этой надписи уже нет на стене.",
            "Bu yazı artık duvarda değil.",
            "Dieser Text ist nicht mehr auf der Wand.",
        ),
        "Bunu yalnız moderator edə bilər.": (
            "Only a moderator can do this.",
            "Это может сделать только модератор.",
            "Bunu yalnızca moderatör yapabilir.",
            "Das kann nur die Moderation tun.",
        ),
        "Sərbəst otaq hazırda bağlıdır.": (
            "The free room is closed at the moment.",
            "Свободная комната сейчас закрыта.",
            "Serbest oda şu anda kapalı.",
            "Der freie Raum ist derzeit geschlossen.",
        ),
        "Belə həftə yoxdur.": (
            "There is no such week.",
            "Такой недели нет.",
            "Böyle bir hafta yok.",
            "Diese Woche gibt es nicht.",
        ),
        "Rəngi və ölçünü siyahıdan seçin.": (
            "Choose the colour and size from the list.",
            "Выберите цвет и размер из списка.",
            "Rengi ve boyutu listeden seçin.",
            "Wählen Sie Farbe und Größe aus der Liste.",
        ),
        "Divarda yer seçin.": (
            "Choose a place on the wall.",
            "Выберите место на стене.",
            "Duvarda bir yer seçin.",
            "Wählen Sie eine Stelle auf der Wand.",
        ),
        "Yazını daxil edin.": ("Enter the text.", "Введите текст.", "Yazıyı girin.", "Geben Sie den Text ein."),
        "Yazı ən çox 80 simvol ola bilər.": (
            "The text can have at most 80 characters.",
            "Текст может содержать не более 80 символов.",
            "Yazı en fazla 80 karakter olabilir.",
            "Der Text darf höchstens 80 Zeichen lang sein.",
        ),
        "Öz yazınızdan şikayət etmək olmur, onu silə bilərsiniz.": (
            "You cannot report your own text, but you can delete it.",
            "На свою надпись нельзя пожаловаться, но её можно удалить.",
            "Kendi yazınızı şikâyet edemezsiniz, ancak silebilirsiniz.",
            "Sie können Ihren eigenen Text nicht melden, aber löschen.",
        ),
        "Bu hərəkətin vəziyyəti artıq dəyişib. Jurnalı yeniləyin.": (
            "The state of this action has already changed. Refresh the log.",
            "Состояние этого действия уже изменилось. Обновите журнал.",
            "Bu hareketin durumu zaten değişti. Günlüğü yenileyin.",
            "Der Status dieser Aktion hat sich bereits geändert. Aktualisieren Sie das Protokoll.",
        ),
        "Bir az tez-tez oldu. Qısa fasilədən sonra davam edin.": (
            "That was a little too often. Continue after a short break.",
            "Слишком часто. Продолжите после небольшой паузы.",
            "Biraz fazla sık oldu. Kısa bir aradan sonra devam edin.",
            "Das war etwas zu oft. Machen Sie nach einer kurzen Pause weiter.",
        ),
    },
    "core.runtime_settings": {
        "Sərgidə «Sərbəst otaq»": (
            "“Free room” in the exhibition",
            "«Свободная комната» в выставке",
            "Sergide «Serbest oda»",
            "„Freier Raum“ in der Ausstellung",
        ),
        "Hamının birlikdə rənglədiyi və yazdığı divar. Yazılar söz süzgəcindən keçib dərhal görünür, hər hərəkətin müəllifi jurnalda qalır. Söndürüləndə otaq heç kimə açılmır; divar və jurnal silinmir.": (
            "A wall that everyone paints and writes on together. Texts pass the word filter and appear at once; the author of every action stays in the log. When switched off, the room opens for no one; the wall and the log are not deleted.",
            "Стена, которую все вместе красят и подписывают. Надписи проходят фильтр слов и сразу видны, автор каждого действия остаётся в журнале. При выключении комната не открывается никому; стена и журнал не удаляются.",
            "Herkesin birlikte boyadığı ve yazdığı duvar. Yazılar sözcük süzgecinden geçip hemen görünür, her hareketin sahibi günlükte kalır. Kapatıldığında oda kimseye açılmaz; duvar ve günlük silinmez.",
            "Eine Wand, die alle gemeinsam bemalen und beschriften. Texte durchlaufen den Wortfilter und erscheinen sofort; wer was getan hat, bleibt im Protokoll. Ausgeschaltet öffnet sich der Raum für niemanden; Wand und Protokoll werden nicht gelöscht.",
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
