#!/usr/bin/env python3
"""Kurs statistikası + «Bəyən» (sahib 2026-12-02): baxış / bəyənmə sayları, statistika səhifələri.

Yalnız yeni (msgctxt, msgid) cütlərini 5 dilin ``django.po``-suna əlavə edir (idempotent)."""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")

# msgid → (en, ru, tr, de)
T = {
    "courses.analytics": {
        "%(label)s: %(viewers)s baxan, %(views)s baxış": (
            "%(label)s: %(viewers)s viewers, %(views)s views",
            "%(label)s: %(viewers)s зрителей, %(views)s просмотров",
            "%(label)s: %(viewers)s görüntüleyen, %(views)s görüntüleme",
            "%(label)s: %(viewers)s Betrachtende, %(views)s Aufrufe",
        ),
        "%(opened)s / %(total)s tələbə": (
            "%(opened)s / %(total)s students",
            "%(opened)s / %(total)s студентов",
            "%(opened)s / %(total)s öğrenci",
            "%(opened)s / %(total)s Studierende",
        ),
        "Axtarış": ("Search", "Поиск", "Arama", "Suche"),
        "Açan": ("Opened", "Открыли", "Açan", "Geöffnet"),
        "Açanlar": ("Opened", "Открывшие", "Açanlar", "Geöffnet"),
        "Açma faizi": ("Open rate", "Доля открывших", "Açma oranı", "Öffnungsquote"),
        "Açmayanlar": ("Not opened", "Не открывшие", "Açmayanlar", "Nicht geöffnet"),
        "Baxan": ("Viewers", "Зрители", "Görüntüleyen", "Betrachtende"),
        "Baxış": ("Views", "Просмотры", "Görüntüleme", "Aufrufe"),
        "Baxış göstəriciləri: %(period)s; bəyənmə — bütün vaxt": (
            "View metrics: %(period)s; likes — all time",
            "Показатели просмотров: %(period)s; лайки — за всё время",
            "Görüntüleme göstergeleri: %(period)s; beğeniler — tüm zamanlar",
            "Aufrufkennzahlen: %(period)s; Likes — gesamter Zeitraum",
        ),
        "Başqasının adından baxışda bəyənmək olmaz.": (
            "You cannot like while viewing as another person.",
            "Нельзя ставить лайк в режиме просмотра от имени другого пользователя.",
            "Başkası adına görüntülerken beğenemezsiniz.",
            "In der Ansicht als andere Person kann nicht geliked werden.",
        ),
        "Bu dövrdə baxış yoxdur.": (
            "No views in this period.",
            "За этот период просмотров нет.",
            "Bu dönemde görüntüleme yok.",
            "Keine Aufrufe in diesem Zeitraum.",
        ),
        "Bu dövrdə hələ baxış qeydə alınmayıb.": (
            "No views have been recorded in this period yet.",
            "За этот период просмотры ещё не зафиксированы.",
            "Bu dönemde henüz görüntüleme kaydedilmedi.",
            "In diesem Zeitraum wurden noch keine Aufrufe erfasst.",
        ),
        "Bu kursun statistikasına baxmaq icazəniz yoxdur.": (
            "You are not allowed to view this course's statistics.",
            "У вас нет доступа к статистике этого курса.",
            "Bu kursun istatistiklerini görüntüleme izniniz yok.",
            "Sie dürfen die Statistik dieses Kurses nicht ansehen.",
        ),
        "Bu süzgəcə uyğun tələbə yoxdur": (
            "No students match this filter",
            "Нет студентов по этому фильтру",
            "Bu filtreye uyan öğrenci yok",
            "Keine Studierenden für diesen Filter",
        ),
        "Bu süzgəcə uyğun yayımlanmış kurs yoxdur": (
            "No published courses match this filter",
            "Нет опубликованных курсов по этому фильтру",
            "Bu filtreye uyan yayımlanmış kurs yok",
            "Keine veröffentlichten Kurse für diesen Filter",
        ),
        "Bütün kafedralar": ("All departments", "Все кафедры", "Tüm bölümler", "Alle Lehrstühle"),
        "Bütün kurslarınızın baxış, bəyənmə və tələbələrin açma göstəriciləri bir yerdə.": (
            "Views, likes and student open rates of all your courses in one place.",
            "Просмотры, лайки и доля открывших студентов по всем вашим курсам в одном месте.",
            "Tüm kurslarınızın görüntüleme, beğeni ve öğrenci açma göstergeleri tek yerde.",
            "Aufrufe, Likes und Öffnungsquoten der Studierenden aller Ihrer Kurse an einem Ort.",
        ),
        "Bütün statuslar": ("All statuses", "Все статусы", "Tüm durumlar", "Alle Status"),
        "Bütün vaxt": ("All time", "За всё время", "Tüm zamanlar", "Gesamter Zeitraum"),
        "Bəyən": ("Like", "Нравится", "Beğen", "Gefällt mir"),
        "Bəyəndiniz": ("Liked", "Вам нравится", "Beğendiniz", "Gefällt Ihnen"),
        "Bəyənmə": ("Likes", "Лайки", "Beğeni", "Likes"),
        "Bəyənmə yadda saxlanmadı. Yenidən cəhd edin.": (
            "The like was not saved. Please try again.",
            "Лайк не сохранён. Попробуйте ещё раз.",
            "Beğeni kaydedilmedi. Tekrar deneyin.",
            "Das Like wurde nicht gespeichert. Bitte erneut versuchen.",
        ),
        "CSV ixracı": ("Export CSV", "Экспорт CSV", "CSV dışa aktar", "CSV-Export"),
        "Cədvəl kimi göstər": ("Show as table", "Показать таблицей", "Tablo olarak göster", "Als Tabelle anzeigen"),
        "Dövr": ("Period", "Период", "Dönem", "Zeitraum"),
        "Dövrü və ya kafedranı dəyişin, ya da «Sıfırla» ilə bütün kurslara qayıdın.": (
            "Change the period or department, or return to all courses with «Reset».",
            "Измените период или кафедру либо вернитесь ко всем курсам кнопкой «Сбросить».",
            "Dönemi veya bölümü değiştirin ya da «Sıfırla» ile tüm kurslara dönün.",
            "Ändern Sie Zeitraum oder Lehrstuhl oder kehren Sie mit «Zurücksetzen» zu allen Kursen zurück.",
        ),
        "Görünüş": ("View", "Вид", "Görünüm", "Ansicht"),
        "Göstəriləcək kurs yoxdur": (
            "No courses to show",
            "Нет курсов для отображения",
            "Gösterilecek kurs yok",
            "Keine Kurse anzuzeigen",
        ),
        "Hamısı": ("All", "Все", "Tümü", "Alle"),
        "Hamıya açıq": ("Open to all", "Открыт для всех", "Herkese açık", "Für alle offen"),
        "Kafedra": ("Department", "Кафедра", "Bölüm", "Lehrstuhl"),
        "Kafedralar üzrə": ("By department", "По кафедрам", "Bölümlere göre", "Nach Lehrstuhl"),
        "Kafedrasız": ("No department", "Без кафедры", "Bölümsüz", "Ohne Lehrstuhl"),
        "Kimlər görür": ("Who can see it", "Кто видит", "Kimler görür", "Wer kann ihn sehen"),
        "Kurs": ("Course", "Курс", "Kurs", "Kurs"),
        "Kurs adı, fənn və ya müəllim": (
            "Course title, subject or teacher",
            "Название курса, предмет или преподаватель",
            "Kurs adı, ders veya öğretmen",
            "Kurstitel, Fach oder Lehrperson",
        ),
        "Kurs statistikası": ("Course statistics", "Статистика курсов", "Kurs istatistikleri", "Kursstatistik"),
        "Kurs yaradıb yayımlayandan sonra kimin baxdığı və bəyəndiyi burada görünəcək.": (
            "Once you create and publish a course, its views and likes will appear here.",
            "После создания и публикации курса здесь появятся его просмотры и лайки.",
            "Bir kurs oluşturup yayımladıktan sonra görüntüleme ve beğeniler burada görünecek.",
            "Sobald Sie einen Kurs erstellen und veröffentlichen, erscheinen hier Aufrufe und Likes.",
        ),
        "Kursa kim, nə qədər baxır: unikal baxanlar, ziyarətlər, bəyənmələr və tələbələrin kursu açma faizi.": (
            "Who views the course and how much: unique viewers, visits, likes and the share of students who opened it.",
            "Кто и сколько смотрит курс: уникальные зрители, посещения, лайки и доля студентов, открывших курс.",
            "Kursu kim, ne kadar görüntülüyor: tekil görüntüleyenler, ziyaretler, beğeniler ve kursu açan öğrenci oranı.",
            "Wer den Kurs wie oft ansieht: eindeutige Betrachtende, Besuche, Likes und Anteil der Studierenden, die ihn geöffnet haben.",
        ),
        "Kursda hələ tələbə yoxdur": (
            "The course has no students yet",
            "В курсе пока нет студентов",
            "Kursta henüz öğrenci yok",
            "Der Kurs hat noch keine Studierenden",
        ),
        "Kurslar": ("Courses", "Курсы", "Kurslar", "Kurse"),
        "Kurslar: %(n)s": ("Courses: %(n)s", "Курсов: %(n)s", "Kurslar: %(n)s", "Kurse: %(n)s"),
        "Kursu açan unikal istifadəçilər": (
            "Unique users who opened the course",
            "Уникальные пользователи, открывшие курс",
            "Kursu açan tekil kullanıcılar",
            "Eindeutige Personen, die den Kurs geöffnet haben",
        ),
        "Müəllim": ("Teacher", "Преподаватель", "Öğretmen", "Lehrperson"),
        "Müəllimlər reytinqi": (
            "Teacher ranking",
            "Рейтинг преподавателей",
            "Öğretmen sıralaması",
            "Rangliste der Lehrenden",
        ),
        "Mənim kurslarım": ("My courses", "Мои курсы", "Kurslarım", "Meine Kurse"),
        "Naviqasiya": ("Breadcrumb", "Навигация", "Gezinme", "Navigation"),
        "Nəticə: %(n)s kurs": (
            "Results: %(n)s courses",
            "Найдено курсов: %(n)s",
            "Sonuç: %(n)s kurs",
            "Ergebnis: %(n)s Kurse",
        ),
        "Qrup": ("Group", "Группа", "Grup", "Gruppe"),
        "Qrup əlavə edəndə tələbələrin kursu açma faizi burada görünəcək.": (
            "Once you add groups, the share of students who opened the course will appear here.",
            "После добавления групп здесь появится доля студентов, открывших курс.",
            "Grup eklediğinizde kursu açan öğrenci oranı burada görünecek.",
            "Sobald Sie Gruppen hinzufügen, erscheint hier der Anteil der Studierenden, die den Kurs geöffnet haben.",
        ),
        "Qruplar üzrə": ("By group", "По группам", "Gruplara göre", "Nach Gruppe"),
        "Qrupsuz": ("No group", "Без группы", "Grupsuz", "Ohne Gruppe"),
        "Son 1 il": ("Last year", "Последний год", "Son 1 yıl", "Letztes Jahr"),
        "Son 30 gün": ("Last 30 days", "Последние 30 дней", "Son 30 gün", "Letzte 30 Tage"),
        "Son 7 gün": ("Last 7 days", "Последние 7 дней", "Son 7 gün", "Letzte 7 Tage"),
        "Son 90 gün": ("Last 90 days", "Последние 90 дней", "Son 90 gün", "Letzte 90 Tage"),
        "Son açılış": ("Last opened", "Последнее открытие", "Son açılış", "Zuletzt geöffnet"),
        "Son baxış": ("Last view", "Последний просмотр", "Son görüntüleme", "Letzter Aufruf"),
        "Son baxış: %(when)s": (
            "Last view: %(when)s",
            "Последний просмотр: %(when)s",
            "Son görüntüleme: %(when)s",
            "Letzter Aufruf: %(when)s",
        ),
        "Statistika": ("Statistics", "Статистика", "İstatistikler", "Statistik"),
        "Status": ("Status", "Статус", "Durum", "Status"),
        "Tarix": ("Date", "Дата", "Tarih", "Datum"),
        "Tələbə": ("Students", "Студенты", "Öğrenci", "Studierende"),
        "Tələbə süzgəci": ("Student filter", "Фильтр студентов", "Öğrenci filtresi", "Studierendenfilter"),
        "Tələbələr": ("Students", "Студенты", "Öğrenciler", "Studierende"),
        "Tələbələrin açması": (
            "Students opened",
            "Открыли студенты",
            "Öğrencilerin açması",
            "Von Studierenden geöffnet",
        ),
        "Unikal baxan": ("Unique viewers", "Уникальные зрители", "Tekil görüntüleyen", "Eindeutige Betrachtende"),
        "Unikal baxanlar": ("Unique viewers", "Уникальные зрители", "Tekil görüntüleyenler", "Eindeutige Betrachtende"),
        "Universitetin yayımlanmış kursları: kimin nə qədər baxdığı, bəyənmələr və tələbələrin kursları açma faizi.": (
            "The university's published courses: how much they are viewed, likes and the share of students who opened them.",
            "Опубликованные курсы университета: просмотры, лайки и доля студентов, открывших курсы.",
            "Üniversitenin yayımlanmış kursları: görüntülemeler, beğeniler ve kursları açan öğrenci oranı.",
            "Veröffentlichte Kurse der Universität: Aufrufe, Likes und Anteil der Studierenden, die sie geöffnet haben.",
        ),
        "Yalnız kursun müəllimləri görür. Ziyarət seçilmiş dövr üzrədir, «Son açılış» bütün vaxt üzrə.": (
            "Visible to the course's teachers only. Visits are for the selected period, «Last opened» is all time.",
            "Видят только преподаватели курса. Посещения — за выбранный период, «Последнее открытие» — за всё время.",
            "Yalnızca kursun öğretmenleri görür. Ziyaretler seçilen döneme, «Son açılış» tüm zamanlara aittir.",
            "Nur für die Lehrenden des Kurses sichtbar. Besuche gelten für den gewählten Zeitraum, «Zuletzt geöffnet» für den gesamten Zeitraum.",
        ),
        "Yalnız qruplar": ("Groups only", "Только группы", "Yalnızca gruplar", "Nur Gruppen"),
        "Ziyarət": ("Visits", "Посещения", "Ziyaret", "Besuche"),
        "açmayıb": ("not opened", "не открывал(а)", "açmadı", "nicht geöffnet"),
        "baxan": ("viewers", "зрителей", "görüntüleyen", "Betrachtende"),
        "baxan, sonra bəyənmə üzrə": (
            "by viewers, then likes",
            "по зрителям, затем по лайкам",
            "görüntüleyen, sonra beğeniye göre",
            "nach Betrachtenden, dann Likes",
        ),
        "bütün vaxt": ("all time", "за всё время", "tüm zamanlar", "gesamter Zeitraum"),
        "bəyənmə": ("likes", "лайков", "beğeni", "Likes"),
        "gündəlik": ("daily", "по дням", "günlük", "täglich"),
        "həftəlik": ("weekly", "по неделям", "haftalık", "wöchentlich"),
        "kurs imtahanına girən tələbə": (
            "students who took a course exam",
            "студенты, сдававшие экзамен курса",
            "kurs sınavına giren öğrenci",
            "Studierende mit Kursprüfung",
        ),
        "ziyarət sayı": ("number of visits", "число посещений", "ziyaret sayısı", "Anzahl der Besuche"),
        "«Baxan» kurslar üzrə cəmdir — bir nəfər iki kursa baxıbsa iki dəfə sayılır.": (
            "«Viewers» is summed per course — a person who viewed two courses is counted twice.",
            "«Зрители» суммируются по курсам — человек, открывший два курса, учитывается дважды.",
            "«Görüntüleyen» kurslara göre toplanır — iki kursu açan kişi iki kez sayılır.",
            "«Betrachtende» werden je Kurs summiert — wer zwei Kurse geöffnet hat, zählt doppelt.",
        ),
        "Öz kursunuzu bəyənə bilməzsiniz.": (
            "You cannot like your own course.",
            "Нельзя поставить лайк своему курсу.",
            "Kendi kursunuzu beğenemezsiniz.",
            "Sie können Ihren eigenen Kurs nicht liken.",
        ),
        "Üzv olmayan baxan: %(n)s": (
            "Non-member viewers: %(n)s",
            "Зрителей не из курса: %(n)s",
            "Üye olmayan görüntüleyen: %(n)s",
            "Betrachtende ohne Mitgliedschaft: %(n)s",
        ),
        "İmtahan iştirakı": ("Exam participation", "Участие в экзаменах", "Sınav katılımı", "Prüfungsteilnahme"),
        "Şəxs səviyyəli məlumat (kim baxıb) yalnız kursun müəllimlərinə görünür; burada ümumi göstəricilər var.": (
            "Person-level data (who viewed) is visible only to the course's teachers; aggregate metrics are shown here.",
            "Данные по людям (кто смотрел) видят только преподаватели курса; здесь — общие показатели.",
            "Kişi bazlı veriler (kim görüntüledi) yalnızca kursun öğretmenlerine görünür; burada genel göstergeler var.",
            "Personenbezogene Daten (wer angesehen hat) sehen nur die Lehrenden des Kurses; hier stehen Gesamtkennzahlen.",
        ),
        "Əhatəmdəki kurslar": (
            "Courses in my area",
            "Курсы в моей зоне",
            "Alanımdaki kurslar",
            "Kurse in meinem Bereich",
        ),
        "Əhatənizdəki (kafedra / məktəb) yayımlanmış kursların baxış və bəyənmə göstəriciləri.": (
            "Views and likes of published courses in your area (department / school).",
            "Просмотры и лайки опубликованных курсов в вашей зоне (кафедра / школа).",
            "Alanınızdaki (bölüm / okul) yayımlanmış kursların görüntüleme ve beğeni göstergeleri.",
            "Aufrufe und Likes veröffentlichter Kurse in Ihrem Bereich (Lehrstuhl / Schule).",
        ),
        "ən yüksək: %(peak)s": ("peak: %(peak)s", "максимум: %(peak)s", "en yüksek: %(peak)s", "Höchstwert: %(peak)s"),
    },
    "courses.catalog": {
        "Ən çox baxılan": ("Most viewed", "Самые просматриваемые", "En çok görüntülenen", "Am häufigsten angesehen"),
        "Ən çox bəyənilən": ("Most liked", "Больше всего лайков", "En çok beğenilen", "Am meisten geliked"),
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
