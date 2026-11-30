#!/usr/bin/env python3
"""Kurslar 2026-12-01 (sahib): fənn seçimi + avtomatik qruplar, «Kimlər görür», «Kurs kataloqu», kart oxu.

Yalnız yeni (msgctxt, msgid) cütlərini 5 dilin ``django.po``-suna əlavə edir (idempotent)."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

T = {
    "courses.create_page": {
        "Bu kurs hansı fənn üçündür?": (
            "Which subject is this course for?",
            "Для какого предмета этот курс?",
            "Bu kurs hangi ders için?",
            "Für welches Fach ist dieser Kurs?",
        ),
        "Fənni seçin": ("Select a subject", "Выберите предмет", "Dersi seçin", "Fach auswählen"),
        "Kursun hansı fənn üçün olduğunu seçin.": (
            "Select the subject this course is for.",
            "Выберите, для какого предмета этот курс.",
            "Kursun hangi ders için olduğunu seçin.",
            "Wählen Sie das Fach, für das dieser Kurs ist.",
        ),
        "Fənni axtar…": ("Search subject…", "Найти предмет…", "Ders ara…", "Fach suchen…"),
        "Yalnız seçilmiş qruplar": (
            "Selected groups only",
            "Только выбранные группы",
            "Yalnızca seçilen gruplar",
            "Nur ausgewählte Gruppen",
        ),
        "Bütün universitet (açıq material)": (
            "Whole university (open material)",
            "Весь университет (открытый материал)",
            "Tüm üniversite (açık materyal)",
            "Gesamte Universität (offenes Material)",
        ),
        "Əlavə olunacaq qruplar:": (
            "Groups to be added:",
            "Будут добавлены группы:",
            "Eklenecek gruplar:",
            "Hinzuzufügende Gruppen:",
        ),
        "Bu fənn üzrə dərs dediyiniz qruplara əlavə olunacaq; kursu yaratdıqdan sonra digər qrupları və ya ayrıca tələbəni üzvlər bölməsindən əlavə edə bilərsiniz.": (
            "The groups you teach this subject to will be added; after creating the course you can add other groups or individual students in the members section.",
            "Будут добавлены группы, в которых вы ведёте этот предмет; после создания курса другие группы или отдельных студентов можно добавить в разделе участников.",
            "Bu dersi verdiğiniz gruplar eklenecek; kursu oluşturduktan sonra diğer grupları veya tek tek öğrencileri üyeler bölümünden ekleyebilirsiniz.",
            "Die Gruppen, die Sie in diesem Fach unterrichten, werden hinzugefügt; nach dem Erstellen können Sie weitere Gruppen oder einzelne Studierende im Mitgliederbereich hinzufügen.",
        ),
        "Kurs bütün universitetə açılsın?": (
            "Open the course to the whole university?",
            "Открыть курс для всего университета?",
            "Kurs tüm üniversiteye açılsın mı?",
            "Kurs für die gesamte Universität öffnen?",
        ),
        "Bu seçimdə bütün universitetdəki hər kəs — digər fakültə tələbələri və müəllimləri də — kursu görə biləcək.": (
            "With this option everyone at the university — including students and teachers of other faculties — will be able to see the course.",
            "При этом варианте курс сможет видеть каждый в университете — в том числе студенты и преподаватели других факультетов.",
            "Bu seçenekte üniversitedeki herkes — diğer fakültelerin öğrencileri ve öğretmenleri de — kursu görebilecek.",
            "Mit dieser Option kann jede Person an der Universität den Kurs sehen — auch Studierende und Lehrende anderer Fakultäten.",
        ),
        "Bəli, hamıya aç": ("Yes, open to everyone", "Да, открыть всем", "Evet, herkese aç", "Ja, für alle öffnen"),
        "Kimlər görür": ("Who can see it", "Кто видит", "Kimler görür", "Wer kann ihn sehen"),
        "Yayımlanandan sonra universitetdəki hər kəs mövzu və resurslara baxa bilər.": (
            "Once published, everyone at the university can view the topics and resources.",
            "После публикации каждый в университете сможет просматривать темы и ресурсы.",
            "Yayımlandıktan sonra üniversitedeki herkes konuları ve kaynakları görüntüleyebilir.",
            "Nach der Veröffentlichung kann jede Person an der Universität Themen und Ressourcen ansehen.",
        ),
        "Kursu yalnız əlavə etdiyiniz qrupların tələbələri görür.": (
            "Only students of the groups you add can see the course.",
            "Курс видят только студенты добавленных вами групп.",
            "Kursu yalnızca eklediğiniz grupların öğrencileri görür.",
            "Nur Studierende der von Ihnen hinzugefügten Gruppen sehen den Kurs.",
        ),
        "Kursa əlavə olunan qruplar: {groups} ({count} tələbə).": (
            "Groups added to the course: {groups} ({count} students).",
            "В курс добавлены группы: {groups} ({count} студентов).",
            "Kursa eklenen gruplar: {groups} ({count} öğrenci).",
            "Zum Kurs hinzugefügte Gruppen: {groups} ({count} Studierende).",
        ),
    },
    "courses.list": {
        "Kursu aç": ("Open course", "Открыть курс", "Kursa git", "Kurs öffnen"),
        "Bütün universitetə açıqdır": (
            "Open to the whole university",
            "Открыт для всего университета",
            "Tüm üniversiteye açık",
            "Für die gesamte Universität offen",
        ),
        "Hamıya açıq": ("Open to all", "Открыт всем", "Herkese açık", "Für alle offen"),
    },
    "courses.catalog": {
        "Kurs kataloqu": ("Course catalogue", "Каталог курсов", "Kurs kataloğu", "Kurskatalog"),
        "Hamısı": ("All", "Все", "Tümü", "Alle"),
        "Hamıya açıq kurslar": (
            "Courses open to all",
            "Курсы, открытые всем",
            "Herkese açık kurslar",
            "Für alle offene Kurse",
        ),
        "Mənim əhatəm": ("My area", "Моя зона", "Sorumluluk alanım", "Mein Bereich"),
        "Mənim kurslarım": ("My courses", "Мои курсы", "Kurslarım", "Meine Kurse"),
        "Axtarış": ("Search", "Поиск", "Arama", "Suche"),
        "Kurs adı, təsviri, fənn və ya müəllim": (
            "Course name, description, subject or teacher",
            "Название, описание курса, предмет или преподаватель",
            "Kurs adı, açıklaması, ders veya öğretmen",
            "Kursname, Beschreibung, Fach oder Lehrperson",
        ),
        "Göstər": ("Show", "Показать", "Göster", "Anzeigen"),
        "Kafedra": ("Department", "Кафедра", "Bölüm", "Lehrstuhl"),
        "Bütün kafedralar": ("All departments", "Все кафедры", "Tüm bölümler", "Alle Lehrstühle"),
        "Fənn": ("Subject", "Предмет", "Ders", "Fach"),
        "Bütün fənlər": ("All subjects", "Все предметы", "Tüm dersler", "Alle Fächer"),
        "Sıralama": ("Sort", "Сортировка", "Sırala", "Sortierung"),
        "Son yenilənən": ("Recently updated", "Недавно обновлённые", "Son güncellenen", "Zuletzt aktualisiert"),
        "Ən yenisi əvvəl": ("Newest first", "Сначала новые", "En yeni önce", "Neueste zuerst"),
        "Ada görə (A–Z)": ("By name (A–Z)", "По названию (А–Я)", "Ada göre (A–Z)", "Nach Name (A–Z)"),
        "Ən çox tələbə": ("Most students", "Больше всего студентов", "En çok öğrenci", "Meiste Studierende"),
        "Görünən kurslar": ("Visible courses", "Видимые курсы", "Görünen kurslar", "Sichtbare Kurse"),
        "Hamıya açıq": ("Open to all", "Открыты всем", "Herkese açık", "Für alle offen"),
        "bütün universitet görür": (
            "the whole university sees them",
            "видит весь университет",
            "tüm üniversite görür",
            "die ganze Universität sieht sie",
        ),
        "yayımlanmış": ("published", "опубликованные", "yayınlanmış", "veröffentlicht"),
        "Nəticə: %(n)s kurs": (
            "Result: %(n)s courses",
            "Результат: %(n)s курсов",
            "Sonuç: %(n)s kurs",
            "Ergebnis: %(n)s Kurse",
        ),
        "Universitetin yayımlanmış kursları: hamıya açıq materiallar və bütün struktur bölmələrin kursları. Yalnız baxış.": (
            "Published courses of the university: open materials and courses of all units. View only.",
            "Опубликованные курсы университета: открытые материалы и курсы всех подразделений. Только просмотр.",
            "Üniversitenin yayımlanmış kursları: herkese açık materyaller ve tüm birimlerin kursları. Yalnızca görüntüleme.",
            "Veröffentlichte Kurse der Universität: offene Materialien und Kurse aller Einheiten. Nur Ansicht.",
        ),
        "Hamıya açıq kurslar və əhatənizdəki (kafedra / məktəb) yayımlanmış kurslar. Yalnız baxış.": (
            "Courses open to all and published courses in your area (department / school). View only.",
            "Курсы, открытые всем, и опубликованные курсы вашей зоны (кафедра / школа). Только просмотр.",
            "Herkese açık kurslar ve sorumluluk alanınızdaki (bölüm / okul) yayımlanmış kurslar. Yalnızca görüntüleme.",
            "Für alle offene Kurse und veröffentlichte Kurse Ihres Bereichs (Lehrstuhl / Schule). Nur Ansicht.",
        ),
        "Müəllimlərin bütün universitetə açdığı kurslar və öz yayımlanmış kurslarınız.": (
            "Courses teachers have opened to the whole university, and your own published courses.",
            "Курсы, открытые преподавателями для всего университета, и ваши опубликованные курсы.",
            "Öğretmenlerin tüm üniversiteye açtığı kurslar ve kendi yayımlanmış kurslarınız.",
            "Von Lehrenden für die gesamte Universität geöffnete Kurse und Ihre eigenen veröffentlichten Kurse.",
        ),
        "Kurslar": ("Courses", "Курсы", "Kurs listesi", "Kurse"),
        "Filtrə uyğun kurs tapılmadı": (
            "No courses match the filter",
            "Курсы по фильтру не найдены",
            "Filtreye uyan kurs bulunamadı",
            "Keine Kurse passen zum Filter",
        ),
        "Axtarışı qısaldın və ya «Sıfırla» ilə bütün kurslara qayıdın.": (
            "Shorten the search or use «Reset» to return to all courses.",
            "Сократите запрос или нажмите «Сбросить», чтобы вернуться ко всем курсам.",
            "Aramayı kısaltın veya «Sıfırla» ile tüm kurslara dönün.",
            "Kürzen Sie die Suche oder kehren Sie mit «Zurücksetzen» zu allen Kursen zurück.",
        ),
        "Hələ görünən kurs yoxdur": (
            "No visible courses yet",
            "Пока нет видимых курсов",
            "Henüz görünen kurs yok",
            "Noch keine sichtbaren Kurse",
        ),
        "Müəllim kursu yayımlayıb «Bütün universitet» seçəndə o burada görünür.": (
            "A course appears here once its teacher publishes it and chooses «Whole university».",
            "Курс появится здесь, когда преподаватель опубликует его и выберет «Весь университет».",
            "Öğretmen kursu yayımlayıp «Tüm üniversite» seçtiğinde burada görünür.",
            "Ein Kurs erscheint hier, sobald die Lehrperson ihn veröffentlicht und «Gesamte Universität» wählt.",
        ),
        "Resurs": ("Resources", "Ресурсы", "Kaynak", "Ressourcen"),
    },
    "registrar.subject_merge": {
        "Kurslar (Kurslarım)": (
            "Courses (My courses)",
            "Курсы (Мои курсы)",
            "Kurslar (Kurslarım bölümü)",
            "Kurse (Meine Kurse)",
        ),
    },
    "organizations.permission.label": {
        "Yayımlanmış kurslara nəzarət baxışı (öz əhatəsi üzrə, yalnız oxu)": (
            "Oversight view of published courses (own area, read-only)",
            "Контрольный просмотр опубликованных курсов (в своей зоне, только чтение)",
            "Yayımlanmış kurslara denetim görünümü (kendi alanı, yalnızca okuma)",
            "Aufsichtsansicht veröffentlichter Kurse (eigener Bereich, nur lesen)",
        ),
    },
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for i, lang in enumerate(LANGS):
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for ctx, entries in T.items():
            for msgid, tr in entries.items():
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
