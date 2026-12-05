#!/usr/bin/env python3
"""Fənnin rəsmi saatı + passiv avto-doldurma + təkrar plan sətri (sahib 2026-12-05) — yalnız yeni msgid-lər.

Mövcud tərcümələrə toxunmur; yeni sətirlər faylın SONUNA əlavə olunur; təkrar işlətmək təhlükəsizdir.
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


LECTURE = t("Lecture", "Лекция", "Ders (teori)", "Vorlesung")
SEMINAR = t("Seminars", "Семинар", "Seminer", "Seminarstunden")
LAB = t("Laboratory", "Лабораторная", "Laboratuvar", "Labor")

ENTRIES = {
    "django": {
        "workload.official_hours": {
            "Mühazirə": LECTURE,
            "Seminar": SEMINAR,
            "Laboratoriya": LAB,
            "Fənnin rəsmi saatını yazın (bir qrup üçün mühazirə, seminar, laboratoriya) — bu hissə məcburidir.": t(
                "Enter the subject's official hours (lecture, seminar, laboratory for one group) — this part is required.",
                "Укажите официальные часы предмета (лекция, семинар, лабораторная на одну группу) — это обязательно.",
                "Dersin resmi saatini girin (bir grup için teori, seminer, laboratuvar) — bu kısım zorunludur.",
                "Geben Sie die offiziellen Stunden des Fachs ein (Vorlesung, Seminar, Labor je Gruppe) — Pflichtangabe.",
            ),
            "%(kind)s: müəllimin jurnal saatı (%(plan)s) fənnin rəsmi saatından (%(official)s) çox ola bilməz.": t(
                "%(kind)s: the teacher's journal hours (%(plan)s) cannot exceed the subject's official hours (%(official)s).",
                "%(kind)s: часы преподавателя в журнале (%(plan)s) не могут превышать официальные часы предмета (%(official)s).",
                "%(kind)s: öğretmenin defter saati (%(plan)s) dersin resmi saatini (%(official)s) aşamaz.",
                "%(kind)s: Die Journalstunden der Lehrkraft (%(plan)s) dürfen die offiziellen Stunden (%(official)s) nicht übersteigen.",
            ),
        },
        "workload.plan_row_duplicates": {
            "patok (%(n)s qrup)": t(
                "joint lecture (%(n)s groups)",
                "поток (%(n)s групп)",
                "ortak ders (%(n)s grup)",
                "gemeinsame Vorlesung (%(n)s Gruppen)",
            ),
            "Bu qrupun bu fənn üzrə plan sətri artıq var (başqa kafedrada və ya bu sənəddə). Yenə də əlavə edilsin?": t(
                "This group already has a plan row for this subject (in another department or in this document). Add anyway?",
                "У этой группы уже есть строка плана по этому предмету (на другой кафедре или в этом документе). Всё равно добавить?",
                "Bu grubun bu ders için zaten bir plan satırı var (başka bölümde veya bu belgede). Yine de eklensin mi?",
                "Diese Gruppe hat für dieses Fach bereits eine Planzeile (an einem anderen Lehrstuhl oder in diesem Dokument). Trotzdem hinzufügen?",
            ),
        },
        "registrar.passive_autofill": {
            "Passiv saat (avtomatik)": t(
                "Passive hours (automatic)",
                "Пассивные часы (автоматически)",
                "Pasif saat (otomatik)",
                "Passive Stunden (automatisch)",
            ),
        },
        "core.runtime_settings": {
            "Passiv saatın avtomatik doldurulması": t(
                "Automatic filling of passive hours",
                "Автоматическое заполнение пассивных часов",
                "Pasif saatlerin otomatik doldurulması",
                "Automatisches Auffüllen passiver Stunden",
            ),
            "Yandırılıbsa müəllim jurnalda öz yük saatını yazıb bitirəndə fənnin rəsmi saatına qədər qalan hissə «Passiv» dərslərlə avtomatik doldurulur: semestrin əvvəlindən, bayram və qeyri-iş günləri keçilməklə, müəllimin və qrupun boş saatlarına, həftədə 2–3 dərs. Söndürüləndə yeni doldurma olmur, yaradılmış passiv dərslər qalır.": t(
                "When on, once the teacher has entered their own load hours in the journal, the rest up to the subject's official hours is filled automatically with “Passive” lessons: from the start of the semester, skipping holidays and non-working days, in free time slots of both the teacher and the group, 2–3 lessons a week. When off, no new filling happens; passive lessons already created remain.",
                "Если включено, после того как преподаватель внёс в журнал свои часы нагрузки, остаток до официальных часов предмета автоматически заполняется «пассивными» занятиями: с начала семестра, без праздников и нерабочих дней, в свободное время преподавателя и группы, 2–3 занятия в неделю. Если выключено, новое заполнение не выполняется, созданные пассивные занятия остаются.",
                "Açıksa öğretmen kendi yük saatlerini deftere girdikten sonra dersin resmi saatine kadar kalan kısım otomatik olarak «Pasif» derslerle doldurulur: dönem başından itibaren, bayram ve tatil günleri atlanarak, öğretmenin ve grubun boş saatlerine, haftada 2–3 ders. Kapalıyken yeni doldurma yapılmaz, oluşturulmuş pasif dersler kalır.",
                "Wenn aktiviert, wird nach Eintragung der eigenen Lehrstunden der Rest bis zu den offiziellen Stunden des Fachs automatisch mit „passiven“ Stunden gefüllt: ab Semesterbeginn, ohne Feiertage und arbeitsfreie Tage, in freien Zeiten von Lehrkraft und Gruppe, 2–3 pro Woche. Wenn deaktiviert, erfolgt keine neue Auffüllung; bereits erstellte passive Stunden bleiben.",
            ),
        },
        "accounts.workload": {
            "Müəllimin jurnal saatı": t(
                "Teacher's journal hours",
                "Часы преподавателя в журнале",
                "Öğretmenin defter saati",
                "Journalstunden der Lehrkraft",
            ),
            "Müəllimin jurnalda yazacağı və yükünə düşən saat. Plan — bir axın və ya bir qrup üçün saat. Cəmi = plan × say, avtomatik hesablanır; lazım olsa əl ilə dəyişin.": t(
                "Hours the teacher will enter in the journal and that count towards their load. Plan — hours for one stream or one group. Total = plan × count, calculated automatically; change it manually if needed.",
                "Часы, которые преподаватель внесёт в журнал и которые идут в его нагрузку. План — часы на один поток или одну группу. Итого = план × количество, считается автоматически; при необходимости измените вручную.",
                "Öğretmenin deftere gireceği ve yüküne sayılan saat. Plan — bir akış veya bir grup için saat. Toplam = plan × sayı, otomatik hesaplanır; gerekirse elle değiştirin.",
                "Stunden, die die Lehrkraft ins Journal einträgt und die zu ihrer Lehrlast zählen. Plan — Stunden je Zug oder Gruppe. Summe = Plan × Anzahl, automatisch berechnet; bei Bedarf manuell ändern.",
            ),
            "Fənnin rəsmi saatı": t(
                "Official hours of the subject",
                "Официальные часы предмета",
                "Dersin resmi saati",
                "Offizielle Stunden des Fachs",
            ),
            "məcburi": t("required", "обязательно", "zorunlu", "Pflicht"),
            "Bir qrup üçün fənnin tədris planındakı saatı (məs. 30 mühazirə + 15 seminar = 45). Müəllim öz saatını jurnalda yazıb bitirəndə qalan hissə «Passiv» dərslərlə avtomatik doldurulur: semestrin əvvəlindən, bayram və qeyri-iş günləri keçilməklə, müəllimin və qrupun boş günlərinə.": t(
                "The subject's hours in the curriculum for one group (e.g. 30 lecture + 15 seminar = 45). Once the teacher has entered their own hours in the journal, the rest is filled automatically with “Passive” lessons: from the start of the semester, skipping holidays and non-working days, on days free for both the teacher and the group.",
                "Часы предмета по учебному плану на одну группу (напр. 30 лекций + 15 семинаров = 45). Когда преподаватель внесёт свои часы в журнал, остаток автоматически заполняется «пассивными» занятиями: с начала семестра, без праздников и нерабочих дней, в свободные дни преподавателя и группы.",
                "Dersin bir grup için öğretim planındaki saati (ör. 30 teori + 15 seminer = 45). Öğretmen kendi saatlerini deftere girdikten sonra kalan kısım otomatik olarak «Pasif» derslerle doldurulur: dönem başından itibaren, bayram ve tatil günleri atlanarak, öğretmenin ve grubun boş günlerine.",
                "Die Stunden des Fachs im Lehrplan für eine Gruppe (z. B. 30 Vorlesung + 15 Seminar = 45). Sobald die Lehrkraft ihre eigenen Stunden im Journal eingetragen hat, wird der Rest automatisch mit „passiven“ Stunden gefüllt: ab Semesterbeginn, ohne Feiertage und arbeitsfreie Tage, an für Lehrkraft und Gruppe freien Tagen.",
            ),
            "Mühazirə": LECTURE,
            "Seminar": SEMINAR,
            "Laboratoriya": LAB,
            # Şablon {% trans %} mətni: «%» kataloqda «%%» kimi saxlanılır.
            "Rəsmi: %%(official)s s · Müəllim: %%(teacher)s s · Passiv (avtomatik): %%(passive)s s": t(
                "Official: %(official)s h · Teacher: %(teacher)s h · Passive (automatic): %(passive)s h",
                "Официально: %(official)s ч · Преподаватель: %(teacher)s ч · Пассивно (авто): %(passive)s ч",
                "Resmi: %(official)s s · Öğretmen: %(teacher)s s · Pasif (otomatik): %(passive)s s",
                "Offiziell: %(official)s Std. · Lehrkraft: %(teacher)s Std. · Passiv (automatisch): %(passive)s Std.",
            ),
            "Rəsmi saat yazılmayıb — yadda saxlamaq üçün ən azı bir növü doldurun.": t(
                "Official hours are not filled in — fill in at least one type to save.",
                "Официальные часы не указаны — чтобы сохранить, заполните хотя бы один вид.",
                "Resmi saat girilmedi — kaydetmek için en az bir türü doldurun.",
                "Offizielle Stunden fehlen — zum Speichern mindestens eine Art ausfüllen.",
            ),
            "%%(kind)s: müəllimin saatı rəsmi saatdan çoxdur.": t(
                "%(kind)s: the teacher's hours exceed the official hours.",
                "%(kind)s: часы преподавателя превышают официальные.",
                "%(kind)s: öğretmenin saati resmi saatten fazla.",
                "%(kind)s: Die Stunden der Lehrkraft übersteigen die offiziellen Stunden.",
            ),
        },
    },
    "djangojs": {
        "": {
            "Plan sətri artıq var": t(
                "Plan row already exists",
                "Строка плана уже есть",
                "Plan satırı zaten var",
                "Planzeile existiert bereits",
            ),
            "Yenə də əlavə et": t("Add anyway", "Всё равно добавить", "Yine de ekle", "Trotzdem hinzufügen"),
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
                    if "%%(" in msgid and "%%(" not in value:
                        value = value.replace("%(", "%%(")  # şablon mətni (bax yuxarıdakı qeyd)
                    lines = []
                    if "%(" in msgid:
                        lines.append("#, javascript-format" if domain == "djangojs" else "#, python-format")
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
