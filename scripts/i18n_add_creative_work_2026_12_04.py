#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-04: «Fərdi yaradıcılıq işi» (dizayn fənləri: davamiyyət 10 + midterm 30 + yaradıcılıq 10).

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid (``AZ`` lüğətindəkilər istisna). İdempotent.
İstifadə:  python scripts/i18n_add_creative_work_2026_12_04.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_A = "accounts.creative_work_subjects"
_R = "registrar.creative_work"
_CW = "Fərdi yaradıcılıq işi"

#: AZ msgstr msgid-dən fərqli olanlar (msgid ingiliscədir).
AZ = {("registrar.component_kind", "Individual creative work"): _CW}

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("profile.section", "Fərdi yaradıcılıq işi fənləri"): (
        "Individual creative work subjects",
        "Дисциплины с индивидуальной творческой работой",
        "Bireysel yaratıcı çalışma dersleri",
        "Fächer mit individueller kreativer Arbeit",
    ),
    ("profile.subjects", "Fərdi yaradıcılıq işi olan fənlər"): (
        "Subjects with individual creative work",
        "Дисциплины с индивидуальной творческой работой",
        "Bireysel yaratıcı çalışması olan dersler",
        "Fächer mit individueller kreativer Arbeit",
    ),
    ("registrar.component_kind", "Individual creative work"): (
        "Individual creative work",
        "Индивидуальная творческая работа",
        "Bireysel yaratıcı çalışma",
        "Individuelle kreative Arbeit",
    ),
    ("core.runtime_settings", "«Fərdi yaradıcılıq işi»: davamiyyət 10 + midterm 30 + fərdi yaradıcılıq işi 10"): (
        "“Individual creative work”: attendance 10 + midterm 30 + individual creative work 10",
        "«Индивидуальная творческая работа»: посещаемость 10 + мидтерм 30 + индивидуальная творческая работа 10",
        "«Bireysel yaratıcı çalışma»: devam 10 + ara sınav 30 + bireysel yaratıcı çalışma 10",
        "„Individuelle kreative Arbeit“: Anwesenheit 10 + Midterm 30 + individuelle kreative Arbeit 10",
    ),
    (
        "core.runtime_settings",
        "Yandırılanda «Fərdi yaradıcılıq işi fənləri» siyahısındakı fənlərin jurnalında «Fərdi yaradıcılıq işi» tabı "
        "açılır: müəllim hər tələbəyə 0–10 bal yazır. Bu fənlərdə imtahana qədər bal = davamiyyət 10 + midterm 30 + "
        "fərdi yaradıcılıq işi 10; seminar / laboratoriya balları giriş balına düşmür. Siyahını «Fərdi yaradıcılıq işi "
        "fənləri» səhifəsində dəyişin. Söndürüləndə bütün fənlər adi qayda ilə hesablanır, yazılmış ballar silinmir. "
        "Yalnız 2026/2027 və sonrakı semestrlərə aiddir.",
    ): (
        "When on, journals of the subjects on the “Individual creative work subjects” list get an “Individual creative "
        "work” tab: the teacher enters 0–10 points per student. In these subjects the pre-exam score = attendance 10 + "
        "midterm 30 + individual creative work 10; seminar / lab marks do not count towards it. Change the list on the "
        "“Individual creative work subjects” page. When off, all subjects use the usual rule; entered scores are kept. "
        "Applies only to 2026/2027 and later semesters.",
        "Если включено, в журналах дисциплин из списка «Дисциплины с индивидуальной творческой работой» появляется "
        "вкладка «Индивидуальная творческая работа»: преподаватель ставит каждому студенту 0–10 баллов. В этих "
        "дисциплинах балл до экзамена = посещаемость 10 + мидтерм 30 + индивидуальная творческая работа 10; оценки "
        "семинаров / лабораторных не учитываются. Список меняется на странице «Дисциплины с индивидуальной творческой "
        "работой». Если выключено, все дисциплины считаются по обычному правилу, внесённые баллы сохраняются. "
        "Действует только для семестров 2026/2027 и позже.",
        "Açıkken «Bireysel yaratıcı çalışma dersleri» listesindeki derslerin defterinde «Bireysel yaratıcı çalışma» "
        "sekmesi açılır: öğretmen her öğrenciye 0–10 puan girer. Bu derslerde sınav öncesi puan = devam 10 + ara sınav "
        "30 + bireysel yaratıcı çalışma 10; seminer / laboratuvar notları hesaba katılmaz. Listeyi «Bireysel yaratıcı "
        "çalışma dersleri» sayfasında değiştirin. Kapalıyken tüm dersler olağan kurala göre hesaplanır, girilen puanlar "
        "silinmez. Yalnızca 2026/2027 ve sonraki dönemler için geçerlidir.",
        "Wenn aktiv, erhalten die Journale der Fächer auf der Liste „Fächer mit individueller kreativer Arbeit“ einen "
        "Reiter „Individuelle kreative Arbeit“: Die Lehrkraft vergibt pro Studierendem 0–10 Punkte. In diesen Fächern "
        "gilt: Punkte vor der Prüfung = Anwesenheit 10 + Midterm 30 + individuelle kreative Arbeit 10; Seminar- / "
        "Laborpunkte zählen nicht. Die Liste wird auf der Seite „Fächer mit individueller kreativer Arbeit“ geändert. "
        "Wenn inaktiv, gilt für alle Fächer die übliche Regel; eingetragene Punkte bleiben erhalten. Gilt nur ab "
        "Semestern 2026/2027.",
    ),
    # ── RİM bölməsi ──
    (_A, "Arxivdə"): ("Archived", "В архиве", "Arşivde", "Archiviert"),
    (_A, "Açarı «Sistem tənzimləmələri»ndə dəyişin"): (
        "Change the switch in “System settings”",
        "Переключатель — в «Системных настройках»",
        "Anahtarı «Sistem ayarları»nda değiştirin",
        "Schalter in den „Systemeinstellungen“ ändern",
    ),
    (_A, "Bu bölmə yalnız RİM rəhbəri üçündür."): (
        "This section is only for the head of the RIM.",
        "Этот раздел доступен только руководителю РИМ.",
        "Bu bölüm yalnızca RİM başkanı içindir.",
        "Dieser Bereich ist nur für die RIM-Leitung.",
    ),
    (
        _A,
        "Bu fənlərdə imtahana qədər bal = davamiyyət 10 + midterm 30 + fərdi yaradıcılıq işi 10. Müəllim balı jurnalın "
        "«Fərdi yaradıcılıq işi» tabında yazır.",
    ): (
        "In these subjects the pre-exam score = attendance 10 + midterm 30 + individual creative work 10. The teacher "
        "enters the score on the journal's “Individual creative work” tab.",
        "В этих дисциплинах балл до экзамена = посещаемость 10 + мидтерм 30 + индивидуальная творческая работа 10. "
        "Преподаватель ставит балл во вкладке журнала «Индивидуальная творческая работа».",
        "Bu derslerde sınav öncesi puan = devam 10 + ara sınav 30 + bireysel yaratıcı çalışma 10. Öğretmen puanı "
        "defterin «Bireysel yaratıcı çalışma» sekmesine girer.",
        "In diesen Fächern gilt: Punkte vor der Prüfung = Anwesenheit 10 + Midterm 30 + individuelle kreative Arbeit "
        "10. Die Lehrkraft trägt die Punkte im Journal-Reiter „Individuelle kreative Arbeit“ ein.",
    ),
    (_A, "Bu fənn artıq siyahıdadır."): (
        "This subject is already on the list.",
        "Эта дисциплина уже в списке.",
        "Bu ders zaten listede.",
        "Dieses Fach steht bereits auf der Liste.",
    ),
    (_A, "Bu fənn siyahıda deyil."): (
        "This subject is not on the list.",
        "Этой дисциплины нет в списке.",
        "Bu ders listede değil.",
        "Dieses Fach steht nicht auf der Liste.",
    ),
    (_A, "Bu əməl yalnız RİM rəhbəri üçündür."): (
        "This action is only for the head of the RIM.",
        "Это действие доступно только руководителю РИМ.",
        "Bu işlem yalnızca RİM başkanı içindir.",
        "Diese Aktion ist nur für die RIM-Leitung.",
    ),
    (_A, "Fənn"): ("Subject", "Дисциплина", "Ders", "Fach"),
    (_A, "Fənn kataloqda tapılmadı və ya aktiv deyil."): (
        "Subject not found in the catalogue or inactive.",
        "Дисциплина не найдена в каталоге или неактивна.",
        "Ders katalogda bulunamadı veya aktif değil.",
        "Fach nicht im Katalog gefunden oder inaktiv.",
    ),
    (_A, "Fənn siyahıdan çıxarılsın?"): (
        "Remove the subject from the list?",
        "Убрать дисциплину из списка?",
        "Ders listeden çıkarılsın mı?",
        "Fach von der Liste entfernen?",
    ),
    (_A, "Fənn siyahıya əlavə olunsun?"): (
        "Add the subject to the list?",
        "Добавить дисциплину в список?",
        "Ders listeye eklensin mi?",
        "Fach zur Liste hinzufügen?",
    ),
    (_A, "Fənn əlavə et"): ("Add subject", "Добавить дисциплину", "Ders ekle", "Fach hinzufügen"),
    (_A, "Fənnin adı və ya kodu üzrə axtar"): (
        "Search by subject name or code",
        "Поиск по названию или коду дисциплины",
        "Ders adı veya koduna göre ara",
        "Nach Fachname oder -code suchen",
    ),
    (_A, "Fərdi yaradıcılıq işi fənləri"): (
        "Individual creative work subjects",
        "Дисциплины с индивидуальной творческой работой",
        "Bireysel yaratıcı çalışma dersleri",
        "Fächer mit individueller kreativer Arbeit",
    ),
    (_A, "Heç bir fəndə fərdi yaradıcılıq işi yoxdur. Yuxarıdan fənn əlavə edin."): (
        "No subject has individual creative work. Add a subject above.",
        "Ни в одной дисциплине нет индивидуальной творческой работы. Добавьте дисциплину выше.",
        "Hiçbir derste bireysel yaratıcı çalışma yok. Yukarıdan ders ekleyin.",
        "Kein Fach hat individuelle kreative Arbeit. Fügen Sie oben ein Fach hinzu.",
    ),
    (_A, "Kafedra"): ("Department", "Кафедра", "Bölüm", "Lehrstuhl"),
    (_A, "Kod"): ("Code", "Код", "Ders kodu", "Code"),
    (_A, "Naməlum əməl."): ("Unknown action.", "Неизвестное действие.", "Bilinmeyen işlem.", "Unbekannte Aktion."),
    (_A, "Qayda aktivdir."): ("The rule is on.", "Правило включено.", "Kural etkin.", "Die Regel ist aktiv."),
    (_A, "Qayda söndürülüb — bütün fənlər adi qayda ilə hesablanır."): (
        "The rule is off — all subjects use the usual rule.",
        "Правило выключено — все дисциплины считаются по обычному правилу.",
        "Kural kapalı — tüm dersler olağan kurala göre hesaplanır.",
        "Die Regel ist inaktiv — für alle Fächer gilt die übliche Regel.",
    ),
    (
        _A,
        "Qayda yalnız 2026/2027 və sonrakı semestrlərə aiddir. Fənn çıxarılanda yazılmış ballar silinmir, fənn adi "
        "qaydaya qayıdır.",
    ): (
        "The rule applies only to 2026/2027 and later semesters. When a subject is removed, entered scores are kept "
        "and the subject returns to the usual rule.",
        "Правило действует только для семестров 2026/2027 и позже. При удалении дисциплины внесённые баллы "
        "сохраняются, дисциплина возвращается к обычному правилу.",
        "Kural yalnızca 2026/2027 ve sonraki dönemler için geçerlidir. Ders çıkarıldığında girilen puanlar silinmez, "
        "ders olağan kurala döner.",
        "Die Regel gilt nur ab Semestern 2026/2027. Wird ein Fach entfernt, bleiben eingetragene Punkte erhalten und "
        "das Fach kehrt zur üblichen Regel zurück.",
    ),
    (_A, "Siyahı boşdur"): ("The list is empty", "Список пуст", "Liste boş", "Die Liste ist leer"),
    (_A, "Siyahıda %(n)s fənn."): (
        "%(n)s subject(s) on the list.",
        "В списке дисциплин: %(n)s.",
        "Listede %(n)s ders.",
        "%(n)s Fach/Fächer auf der Liste.",
    ),
    (_A, "Siyahıda çox fənn var."): (
        "The list has too many subjects.",
        "В списке слишком много дисциплин.",
        "Listede çok fazla ders var.",
        "Die Liste enthält zu viele Fächer.",
    ),
    (_A, "Siyahıdakı %(n)s fənn bu təşkilatın kataloqunda görünmür."): (
        "%(n)s subject(s) on the list are not in this organisation's catalogue.",
        "Дисциплин из списка, которых нет в каталоге этой организации: %(n)s.",
        "Listedeki %(n)s ders bu kurumun kataloğunda görünmüyor.",
        "%(n)s Fach/Fächer der Liste sind nicht im Katalog dieser Organisation.",
    ),
    (_A, "Uyğun fənn tapılmadı."): (
        "No matching subject found.",
        "Подходящая дисциплина не найдена.",
        "Uygun ders bulunamadı.",
        "Kein passendes Fach gefunden.",
    ),
    (_A, "artıq siyahıdadır"): ("already on the list", "уже в списке", "zaten listede", "bereits auf der Liste"),
    (_A, "«%(name)s» fənni adi qaydaya qayıdacaq. Yazılmış fərdi yaradıcılıq işi balları silinmir."): (
        "“%(name)s” will return to the usual rule. Entered individual creative work scores are kept.",
        "Дисциплина «%(name)s» вернётся к обычному правилу. Внесённые баллы за творческую работу сохраняются.",
        "«%(name)s» dersi olağan kurala dönecek. Girilen bireysel yaratıcı çalışma puanları silinmez.",
        "„%(name)s“ kehrt zur üblichen Regel zurück. Eingetragene Punkte für kreative Arbeit bleiben erhalten.",
    ),
    (
        _A,
        "«%(name)s» fənninin jurnalında «Fərdi yaradıcılıq işi» açılacaq; giriş balı = davamiyyət 10 + midterm 30 + "
        "fərdi yaradıcılıq işi 10.",
    ): (
        "The journal of “%(name)s” will get “Individual creative work”; pre-exam score = attendance 10 + midterm 30 + "
        "individual creative work 10.",
        "В журнале дисциплины «%(name)s» появится «Индивидуальная творческая работа»; балл до экзамена = "
        "посещаемость 10 + мидтерм 30 + индивидуальная творческая работа 10.",
        "«%(name)s» dersinin defterinde «Bireysel yaratıcı çalışma» açılacak; sınav öncesi puan = devam 10 + ara "
        "sınav 30 + bireysel yaratıcı çalışma 10.",
        "Im Journal von „%(name)s“ erscheint „Individuelle kreative Arbeit“; Punkte vor der Prüfung = Anwesenheit "
        "10 + Midterm 30 + individuelle kreative Arbeit 10.",
    ),
    (_A, "«%(name)s» siyahıdan çıxarıldı."): (
        "“%(name)s” removed from the list.",
        "«%(name)s» убрана из списка.",
        "«%(name)s» listeden çıkarıldı.",
        "„%(name)s“ wurde von der Liste entfernt.",
    ),
    (_A, "«%(name)s» siyahıya əlavə olundu."): (
        "“%(name)s” added to the list.",
        "«%(name)s» добавлена в список.",
        "«%(name)s» listeye eklendi.",
        "„%(name)s“ wurde zur Liste hinzugefügt.",
    ),
    (_A, "Çıxar"): ("Remove", "Убрать", "Çıkar", "Entfernen"),
    (_A, "Əlavə et"): ("Add", "Добавить", "Ekle", "Hinzufügen"),
    (_A, "Əməl"): ("Action", "Действие", "İşlem", "Aktion"),
    (_A, "Əməl alınmadı. Bir azdan yenidən cəhd edin."): (
        "The action failed. Please try again shortly.",
        "Действие не выполнено. Повторите попытку чуть позже.",
        "İşlem başarısız. Biraz sonra tekrar deneyin.",
        "Die Aktion ist fehlgeschlagen. Bitte versuchen Sie es gleich noch einmal.",
    ),
    # ── Jurnal ──
    (_R, "%(name)s — fərdi yaradıcılıq işi balı"): (
        "%(name)s — individual creative work score",
        "%(name)s — балл за индивидуальную творческую работу",
        "%(name)s — bireysel yaratıcı çalışma puanı",
        "%(name)s — Punkte für individuelle kreative Arbeit",
    ),
    (
        _R,
        "Bu fəndə imtahana qədər bal = davamiyyət 10 + midterm 30 + fərdi yaradıcılıq işi 10. Seminar / laboratoriya "
        "balları giriş balına düşmür.",
    ): (
        "In this subject the pre-exam score = attendance 10 + midterm 30 + individual creative work 10. Seminar / lab "
        "marks do not count towards it.",
        "В этой дисциплине балл до экзамена = посещаемость 10 + мидтерм 30 + индивидуальная творческая работа 10. "
        "Оценки семинаров / лабораторных не учитываются.",
        "Bu derste sınav öncesi puan = devam 10 + ara sınav 30 + bireysel yaratıcı çalışma 10. Seminer / laboratuvar "
        "notları hesaba katılmaz.",
        "In diesem Fach gilt: Punkte vor der Prüfung = Anwesenheit 10 + Midterm 30 + individuelle kreative Arbeit 10. "
        "Seminar- / Laborpunkte zählen nicht.",
    ),
    (_R, "Davamiyyət"): ("Attendance", "Посещаемость", "Devam", "Anwesenheit"),
    (_R, "FƏRDİ YARADICILIQ İŞİ"): (
        "INDIVIDUAL CREATIVE WORK",
        "ИНДИВИДУАЛЬНАЯ ТВОРЧЕСКАЯ РАБОТА",
        "BİREYSEL YARATICI ÇALIŞMA",
        "INDIVIDUELLE KREATIVE ARBEIT",
    ),
    (_R, _CW): (
        "Individual creative work",
        "Индивидуальная творческая работа",
        "Bireysel yaratıcı çalışma",
        "Individuelle kreative Arbeit",
    ),
    (_R, "Fərdi yaradıcılıq işi balları yadda saxlanıldı (%(n)s xana)."): (
        "Individual creative work scores saved (%(n)s cells).",
        "Баллы за индивидуальную творческую работу сохранены (ячеек: %(n)s).",
        "Bireysel yaratıcı çalışma puanları kaydedildi (%(n)s hücre).",
        "Punkte für individuelle kreative Arbeit gespeichert (%(n)s Zellen).",
    ),
    (
        _R,
        "Giriş balı = davamiyyət (10) + Midterm (30) + fərdi yaradıcılıq işi (10); tam ədədə yuvarlaqlaşdırılır (tavan",
    ): (
        "Pre-exam score = attendance (10) + Midterm (30) + individual creative work (10); rounded to a whole number (cap",
        "Балл допуска = посещаемость (10) + мидтерм (30) + индивидуальная творческая работа (10); округляется до "
        "целого (максимум",
        "Giriş puanı = devam (10) + ara sınav (30) + bireysel yaratıcı çalışma (10); tam sayıya yuvarlanır (tavan",
        "Zulassungspunkte = Anwesenheit (10) + Midterm (30) + individuelle kreative Arbeit (10); auf eine ganze Zahl "
        "gerundet (Obergrenze",
    ),
    (_R, "Jurnalda tələbə yoxdur."): (
        "There are no students in the journal.",
        "В журнале нет студентов.",
        "Defterde öğrenci yok.",
        "Im Journal sind keine Studierenden.",
    ),
    (_R, "Midterm"): ("Mid-term", "Мидтерм", "Ara sınav", "Zwischenprüfung"),
    (
        _R,
        "Müəllimin jurnalın «Fərdi yaradıcılıq işi» tabında yazdığı bal (0–10); seminar / laboratoriya balları bu fəndə "
        "giriş balına düşmür.",
    ): (
        "The score (0–10) the teacher enters on the journal's “Individual creative work” tab; seminar / lab marks do "
        "not count in this subject.",
        "Балл (0–10), который преподаватель ставит во вкладке журнала «Индивидуальная творческая работа»; оценки "
        "семинаров / лабораторных в этой дисциплине не учитываются.",
        "Öğretmenin defterin «Bireysel yaratıcı çalışma» sekmesine girdiği puan (0–10); seminer / laboratuvar notları "
        "bu derste hesaba katılmaz.",
        "Die Punkte (0–10), die die Lehrkraft im Journal-Reiter „Individuelle kreative Arbeit“ einträgt; Seminar- / "
        "Laborpunkte zählen in diesem Fach nicht.",
    ),
    (_R, "Orta"): ("Average", "Среднее", "Ortalama", "Durchschnitt"),
    (_R, "Yadda saxla"): ("Save", "Сохранить", "Kaydet", "Speichern"),
    (_R, "Yazılan bal %(w)s ərzində dəyişdirilə bilər, sonra kilidlənir (dəyişiklik yalnız sənədli düzəlişlə)."): (
        "An entered score can be changed within %(w)s, then it is locked (changes only via a documented correction).",
        "Внесённый балл можно изменить в течение %(w)s, затем он блокируется (изменение — только документированной "
        "правкой).",
        "Girilen puan %(w)s içinde değiştirilebilir, sonra kilitlenir (değişiklik yalnızca belgeli düzeltmeyle).",
        "Ein eingetragener Wert kann innerhalb von %(w)s geändert werden, danach wird er gesperrt (Änderung nur per "
        "dokumentierter Korrektur).",
    ),
    (_R, "Yazılıb: %(n)s / %(total)s"): (
        "Entered: %(n)s / %(total)s",
        "Внесено: %(n)s / %(total)s",
        "Girildi: %(n)s / %(total)s",
        "Eingetragen: %(n)s / %(total)s",
    ),
}


def main():
    # Mövcud girişlər yenidən sarınmasın (paralel sessiyalarla konflikt olmasın) — yeni girişlər faylın SONUNA yazılır.
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        po = polib.pofile(path)
        existing = {(e.msgctxt, e.msgid) for e in po}
        chunks = []
        for (ctx, msgid), (en, ru, tr, de) in STRINGS.items():
            if (ctx, msgid) in existing:
                continue
            msgstr = {"az": AZ.get((ctx, msgid), msgid), "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            entry = polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr)
            if "%(" in msgid:
                entry.flags.append("python-format")
            chunks.append(entry.__unicode__(wrapwidth=78))
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(chunks))
        subprocess.check_call(["msgfmt", "-o", path[:-3] + ".mo", path])
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
