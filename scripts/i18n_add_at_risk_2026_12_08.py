#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: «Risk altında olan tələbələr» (q/b limitinə yaxın / keçib, aşağı midterm).

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_at_risk_2026_12_08.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_A = "accounts.at_risk_students"
_S = "core.runtime_settings"
_R = "registrar.at_risk"
_M = "registrar.model.at_risk.meta"

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    # ── Kabinet bölməsi ─────────────────────────────────────────────────────
    ("profile.section", "Risk altında olan tələbələr"): (
        "Students at risk",
        "Студенты в зоне риска",
        "Risk altındaki öğrenciler",
        "Gefährdete Studierende",
    ),
    (_A, "Risk altında olan tələbələr"): (
        "Students at risk",
        "Студенты в зоне риска",
        "Risk altındaki öğrenciler",
        "Gefährdete Studierende",
    ),
    (_A, "Ad, soyad və ya istifadəçi adı"): (
        "First name, last name or username",
        "Имя, фамилия или имя пользователя",
        "Ad, soyad veya kullanıcı adı",
        "Vorname, Nachname oder Benutzername",
    ),
    (_A, "Aşağı midterm"): ("Low midterm", "Низкий мидтерм", "Düşük ara sınav", "Niedrige Zwischenprüfung"),
    (_A, "Bu siyahı tyutor, dekanlıq və tələbə reyestrinə baxa bilən rollar üçündür."): (
        "This list is for tutors, the dean's office and roles that can view the student registry.",
        "Этот список предназначен для тьюторов, деканата и ролей с доступом к реестру студентов.",
        "Bu liste öğretim danışmanları, dekanlık ve öğrenci kaydını görebilen roller içindir.",
        "Diese Liste ist für Tutorinnen und Tutoren, das Dekanat und Rollen mit Zugriff auf das Studierendenregister.",
    ),
    (_A, "Fənn"): ("Subject", "Предмет", "Ders", "Fach"),
    (_A, "Hamısı"): ("All", "Все", "Tümü", "Alle"),
    (_A, "Hazırda risk altında olan tələbə yoxdur"): (
        "No students are at risk right now",
        "Сейчас нет студентов в зоне риска",
        "Şu anda risk altında öğrenci yok",
        "Derzeit sind keine Studierenden gefährdet",
    ),
    (_A, "Midterm"): ("Midterm score", "Мидтерм", "Ara sınav", "Zwischenprüfung"),
    (_A, "Nəticə: %(n)s sətir"): (
        "Result: %(n)s rows",
        "Результат: %(n)s строк",
        "Sonuç: %(n)s satır",
        "Ergebnis: %(n)s Zeilen",
    ),
    (_A, "Q/b / limit"): ("Absences / limit", "Пропуски / лимит", "Devamsızlık / sınır", "Fehlzeiten / Grenze"),
    (_A, "Q/b limiti keçib"): (
        "Absence limit exceeded",
        "Лимит пропусков превышен",
        "Devamsızlık sınırı aşıldı",
        "Fehlzeitengrenze überschritten",
    ),
    (_A, "Q/b limitinə yaxın"): (
        "Close to the absence limit",
        "Близко к лимиту пропусков",
        "Devamsızlık sınırına yakın",
        "Nahe an der Fehlzeitengrenze",
    ),
    (
        _A,
        "Q/b limitinə yaxınlaşan və ya keçən, midterm balı aşağı olan tələbələr — fənn üzrə. Siyahı hər açılışda "
        "yenilənir; tyutor və dekanlıq onu həftədə bir dəfə bildiriş kimi də alır.",
    ): (
        "Students who are close to or over the absence limit, or have a low midterm score — by subject. The list is "
        "refreshed every time it is opened; tutors and the dean's office also receive it as a notification once a week.",
        "Студенты, приблизившиеся к лимиту пропусков или превысившие его, а также с низким баллом за мидтерм — по "
        "предметам. Список обновляется при каждом открытии; тьюторы и деканат раз в неделю получают его и в виде "
        "уведомления.",
        "Devamsızlık sınırına yaklaşan veya aşan ya da ara sınav puanı düşük olan öğrenciler — ders bazında. Liste her "
        "açılışta yenilenir; öğretim danışmanları ve dekanlık bunu haftada bir kez bildirim olarak da alır.",
        "Studierende, die sich der Fehlzeitengrenze nähern oder sie überschritten haben oder eine niedrige "
        "Zwischenprüfungsnote haben — nach Fach. Die Liste wird bei jedem Öffnen aktualisiert; Tutorinnen und Tutoren "
        "sowie das Dekanat erhalten sie zusätzlich einmal pro Woche als Benachrichtigung.",
    ),
    (_A, "Q/b limitinə yaxınlaşan və ya midterm balı aşağı olan tələbə olanda burada görünəcək."): (
        "Students close to the absence limit or with a low midterm score will appear here.",
        "Здесь появятся студенты, приблизившиеся к лимиту пропусков или с низким баллом за мидтерм.",
        "Devamsızlık sınırına yaklaşan veya ara sınav puanı düşük olan öğrenciler burada görünecek.",
        "Studierende nahe der Fehlzeitengrenze oder mit niedriger Zwischenprüfungsnote erscheinen hier.",
    ),
    (_A, "Qrup"): ("Group", "Группа", "Grup", "Gruppe"),
    (_A, "Süzgəcləri dəyişin və ya «Sıfırla» basın."): (
        "Change the filters or press «Reset».",
        "Измените фильтры или нажмите «Сбросить».",
        "Filtreleri değiştirin veya «Sıfırla»ya basın.",
        "Ändern Sie die Filter oder klicken Sie auf «Zurücksetzen».",
    ),
    (_A, "Süzgəcə uyğun tələbə yoxdur"): (
        "No students match the filters",
        "Нет студентов, подходящих под фильтры",
        "Filtrelere uyan öğrenci yok",
        "Keine Studierenden entsprechen den Filtern",
    ),
    (_A, "Səbəb"): ("Reason", "Причина", "Neden", "Grund"),
    (_A, "Tələbə"): ("Student", "Студент", "Öğrenci", "Studierende/r"),
    (_A, "Yalnız sizin əhatənizdəki qrupların tələbələri göstərilir."): (
        "Only students of the groups in your area are shown.",
        "Показаны только студенты групп из вашей зоны ответственности.",
        "Yalnızca sorumluluk alanınızdaki grupların öğrencileri gösterilir.",
        "Es werden nur Studierende der Gruppen in Ihrem Bereich angezeigt.",
    ),
    # ── «Sistem tənzimləmələri» ─────────────────────────────────────────────
    (_S, "Risk altında olan tələbələr"): (
        "Students at risk",
        "Студенты в зоне риска",
        "Risk altındaki öğrenciler",
        "Gefährdete Studierende",
    ),
    (_S, "Risk altında olan tələbələr barədə xəbərdarlıq"): (
        "Warnings about students at risk",
        "Предупреждения о студентах в зоне риска",
        "Risk altındaki öğrenciler hakkında uyarı",
        "Warnungen zu gefährdeten Studierenden",
    ),
    (
        _S,
        "Yandırılıbsa q/b limitinə yaxınlaşan və ya midterm balı aşağı olan tələbəyə fənn üzrə bir dəfə bildiriş "
        "gedir, tyutor və dekanlıq isə həftədə bir dəfə öz tələbələrinin siyahısını alır. Söndürüləndə heç bir "
        "bildiriş getmir, kabinetdəki siyahı isə görünməyə davam edir.",
    ): (
        "When on, a student who is close to the absence limit or has a low midterm score gets one notification per "
        "subject, and tutors and the dean's office get a list of their students once a week. When off, no "
        "notifications are sent, but the list in the cabinet stays visible.",
        "Если включено, студент, приблизившийся к лимиту пропусков или с низким баллом за мидтерм, получает одно "
        "уведомление по предмету, а тьюторы и деканат раз в неделю получают список своих студентов. Если выключено, "
        "уведомления не отправляются, но список в кабинете остаётся.",
        "Açıksa devamsızlık sınırına yaklaşan veya ara sınav puanı düşük olan öğrenciye ders başına bir bildirim "
        "gider, öğretim danışmanları ve dekanlık ise haftada bir kez kendi öğrencilerinin listesini alır. Kapalıysa "
        "bildirim gitmez, kabinetteki liste ise görünmeye devam eder.",
        "Wenn aktiviert, erhalten Studierende nahe der Fehlzeitengrenze oder mit niedriger Zwischenprüfungsnote eine "
        "Benachrichtigung pro Fach, und Tutorinnen und Tutoren sowie das Dekanat erhalten einmal pro Woche eine Liste "
        "ihrer Studierenden. Wenn deaktiviert, werden keine Benachrichtigungen gesendet, die Liste im Kabinett bleibt "
        "aber sichtbar.",
    ),
    (_S, "Q/b limitinə neçə qalanda xəbərdarlıq"): (
        "Warn when this many absences are left before the limit",
        "Предупреждать, когда до лимита пропусков остаётся",
        "Devamsızlık sınırına kaç kala uyarı",
        "Warnen, wenn bis zur Fehlzeitengrenze noch so viele übrig sind",
    ),
    (
        _S,
        "Tələbənin fəndə q/b sayı limitə bu qədər (və ya daha az) qalanda xəbərdarlıq edilir. Məsələn 1: limit 6-dırsa "
        "5 q/b olanda. 0 — yalnız limit dolanda. Limit jurnaldakı kimi hesablanır.",
    ): (
        "A warning is given when the student's absences in a subject are this many (or fewer) below the limit. For "
        "example 1: with a limit of 6, at 5 absences. 0 — only when the limit is reached. The limit is calculated as "
        "in the journal.",
        "Предупреждение выдаётся, когда до лимита пропусков по предмету остаётся столько (или меньше). Например 1: "
        "при лимите 6 — на 5 пропусках. 0 — только когда лимит исчерпан. Лимит считается так же, как в журнале.",
        "Öğrencinin dersteki devamsızlığı sınıra bu kadar (veya daha az) kaldığında uyarı verilir. Örneğin 1: sınır "
        "6 ise 5 devamsızlıkta. 0 — yalnızca sınır dolduğunda. Sınır dergideki gibi hesaplanır.",
        "Eine Warnung erfolgt, wenn die Fehlzeiten in einem Fach so viele (oder weniger) unter der Grenze liegen. "
        "Beispiel 1: bei einer Grenze von 6 ab 5 Fehlzeiten. 0 — nur wenn die Grenze erreicht ist. Die Grenze wird "
        "wie im Journal berechnet.",
    ),
    (_S, "q/b"): ("absences", "пропуски", "devamsızlık", "Fehlzeiten"),
    (_S, "Aşağı midterm balı"): (
        "Low midterm score",
        "Низкий балл за мидтерм",
        "Düşük ara sınav puanı",
        "Niedrige Zwischenprüfungsnote",
    ),
    (
        _S,
        "Midterm balı yazılıbsa və maksimumun bu faizindən azdırsa xəbərdarlıq edilir. Məsələn 40%: 30 ballıq "
        "midtermdə 12-dən az. 0 — midterm balına görə xəbərdarlıq edilmir.",
    ): (
        "A warning is given when a midterm score has been entered and is below this percentage of the maximum. For "
        "example 40%: below 12 on a 30-point midterm. 0 — no warning based on the midterm score.",
        "Предупреждение выдаётся, если балл за мидтерм выставлен и ниже этого процента от максимума. Например 40%: "
        "меньше 12 при мидтерме на 30 баллов. 0 — без предупреждений по мидтерму.",
        "Ara sınav puanı girilmişse ve en yüksek puanın bu yüzdesinden azsa uyarı verilir. Örneğin %40: 30 puanlık "
        "ara sınavda 12'den az. 0 — ara sınav puanına göre uyarı verilmez.",
        "Eine Warnung erfolgt, wenn eine Zwischenprüfungsnote eingetragen ist und unter diesem Prozentsatz des "
        "Maximums liegt. Beispiel 40 %: unter 12 bei einer 30-Punkte-Prüfung. 0 — keine Warnung nach der "
        "Zwischenprüfungsnote.",
    ),
    (_S, "Həftəlik siyahının günü"): (
        "Day of the weekly list",
        "День еженедельного списка",
        "Haftalık listenin günü",
        "Tag der Wochenliste",
    ),
    (
        _S,
        "Tyutor və dekanlıq öz tələbələrinin həftəlik siyahısını bu gün səhər alır. Tələbəyə bildiriş isə həddi "
        "keçdiyi ilk səhər gedir.",
    ): (
        "Tutors and the dean's office receive the weekly list of their students on the morning of this day. A student "
        "is notified on the first morning after reaching the threshold.",
        "Тьюторы и деканат получают еженедельный список своих студентов утром этого дня. Студент получает "
        "уведомление в первое утро после достижения порога.",
        "Öğretim danışmanları ve dekanlık kendi öğrencilerinin haftalık listesini bu günün sabahı alır. Öğrenciye "
        "bildirim ise eşiği geçtiği ilk sabah gider.",
        "Tutorinnen und Tutoren sowie das Dekanat erhalten die Wochenliste ihrer Studierenden am Morgen dieses Tages. "
        "Studierende werden am ersten Morgen nach Erreichen der Schwelle benachrichtigt.",
    ),
    (_S, "Bazar ertəsi"): ("Monday", "Понедельник", "Pazartesi", "Montag"),
    (_S, "Çərşənbə axşamı"): ("Tuesday", "Вторник", "Salı", "Dienstag"),
    (_S, "Çərşənbə"): ("Wednesday", "Среда", "Çarşamba", "Mittwoch"),
    (_S, "Cümə axşamı"): ("Thursday", "Четверг", "Perşembe", "Donnerstag"),
    (_S, "Cümə"): ("Friday", "Пятница", "Cuma", "Freitag"),
    (_S, "Şənbə"): ("Saturday", "Суббота", "Cumartesi", "Samstag"),
    (_S, "Bazar"): ("Sunday", "Воскресенье", "Pazar", "Sonntag"),
    # ── Bildirişlər ─────────────────────────────────────────────────────────
    (_R, "Q/b limitinə yaxın"): (
        "Close to the absence limit",
        "Близко к лимиту пропусков",
        "Devamsızlık sınırına yakın",
        "Nahe an der Fehlzeitengrenze",
    ),
    (_R, "Q/b limiti keçib"): (
        "Absence limit exceeded",
        "Лимит пропусков превышен",
        "Devamsızlık sınırı aşıldı",
        "Fehlzeitengrenze überschritten",
    ),
    (_R, "Aşağı midterm"): ("Low midterm", "Низкий мидтерм", "Düşük ara sınav", "Niedrige Zwischenprüfung"),
    (_R, "Midterm balınız aşağıdır"): (
        "Your midterm score is low",
        "У вас низкий балл за мидтерм",
        "Ara sınav puanınız düşük",
        "Ihre Zwischenprüfungsnote ist niedrig",
    ),
    (
        _R,
        "%(subject)s fənnindən midterm balınız aşağıdır: %(score)s. Qalan dərslərdə fəal olun, sualınız varsa "
        "müəlliminizlə danışın.",
    ): (
        "Your midterm score in %(subject)s is low: %(score)s. Be active in the remaining classes and talk to your "
        "teacher if you have questions.",
        "Ваш балл за мидтерм по предмету %(subject)s низкий: %(score)s. Будьте активны на оставшихся занятиях, а если "
        "есть вопросы — поговорите с преподавателем.",
        "%(subject)s dersinden ara sınav puanınız düşük: %(score)s. Kalan derslerde aktif olun, sorunuz varsa "
        "öğretmeninizle konuşun.",
        "Ihre Zwischenprüfungsnote in %(subject)s ist niedrig: %(score)s. Seien Sie in den restlichen Stunden aktiv "
        "und sprechen Sie bei Fragen mit Ihrer Lehrkraft.",
    ),
    (_R, "Q/b limitini keçmisiniz"): (
        "You have exceeded the absence limit",
        "Вы превысили лимит пропусков",
        "Devamsızlık sınırını aştınız",
        "Sie haben die Fehlzeitengrenze überschritten",
    ),
    (
        _R,
        "%(subject)s fənnindən q/b limitini keçmisiniz (%(count)s/%(limit)s). Bu fəndən imtahana buraxılmırsınız. "
        "Sualınız varsa tyutorunuza müraciət edin.",
    ): (
        "You have exceeded the absence limit in %(subject)s (%(count)s/%(limit)s). You are not admitted to the exam "
        "in this subject. If you have questions, contact your tutor.",
        "Вы превысили лимит пропусков по предмету %(subject)s (%(count)s/%(limit)s). Вы не допускаетесь к экзамену по "
        "этому предмету. Если есть вопросы, обратитесь к тьютору.",
        "%(subject)s dersinde devamsızlık sınırını aştınız (%(count)s/%(limit)s). Bu dersin sınavına "
        "alınmıyorsunuz. Sorunuz varsa öğretim danışmanınıza başvurun.",
        "Sie haben die Fehlzeitengrenze in %(subject)s überschritten (%(count)s/%(limit)s). Sie werden zur Prüfung in "
        "diesem Fach nicht zugelassen. Wenden Sie sich bei Fragen an Ihre Tutorin oder Ihren Tutor.",
    ),
    (_R, "Q/b limitinə az qalıb"): (
        "You are close to the absence limit",
        "Вы близки к лимиту пропусков",
        "Devamsızlık sınırına az kaldı",
        "Sie sind nahe an der Fehlzeitengrenze",
    ),
    (
        _R,
        "%(subject)s fənnindən q/b limitinə %(left)s qalıb (%(count)s/%(limit)s). Limiti keçsəniz, bu fəndən imtahana "
        "buraxılmayacaqsınız.",
    ): (
        "In %(subject)s you have %(left)s absence(s) left before the limit (%(count)s/%(limit)s). If you exceed the "
        "limit, you will not be admitted to the exam in this subject.",
        "По предмету %(subject)s до лимита пропусков осталось %(left)s (%(count)s/%(limit)s). Если превысите лимит, "
        "вас не допустят к экзамену по этому предмету.",
        "%(subject)s dersinde devamsızlık sınırına %(left)s kaldı (%(count)s/%(limit)s). Sınırı aşarsanız bu dersin "
        "sınavına alınmayacaksınız.",
        "In %(subject)s bleiben Ihnen bis zur Fehlzeitengrenze noch %(left)s (%(count)s/%(limit)s). Wenn Sie die "
        "Grenze überschreiten, werden Sie zur Prüfung in diesem Fach nicht zugelassen.",
    ),
    (_R, "Q/b limiti dolub"): (
        "The absence limit is reached",
        "Лимит пропусков исчерпан",
        "Devamsızlık sınırı doldu",
        "Die Fehlzeitengrenze ist erreicht",
    ),
    (
        _R,
        "%(subject)s fənnindən q/b limiti dolub (%(count)s/%(limit)s). Daha bir q/b olsa, bu fəndən imtahana "
        "buraxılmayacaqsınız.",
    ): (
        "You have reached the absence limit in %(subject)s (%(count)s/%(limit)s). One more absence and you will not "
        "be admitted to the exam in this subject.",
        "По предмету %(subject)s лимит пропусков исчерпан (%(count)s/%(limit)s). Ещё один пропуск — и вас не допустят "
        "к экзамену по этому предмету.",
        "%(subject)s dersinde devamsızlık sınırı doldu (%(count)s/%(limit)s). Bir devamsızlık daha olursa bu dersin "
        "sınavına alınmayacaksınız.",
        "In %(subject)s ist die Fehlzeitengrenze erreicht (%(count)s/%(limit)s). Bei einer weiteren Fehlzeit werden "
        "Sie zur Prüfung in diesem Fach nicht zugelassen.",
    ),
    (_R, "q/b limiti keçib (%(qb)s)"): (
        "absence limit exceeded (%(qb)s)",
        "лимит пропусков превышен (%(qb)s)",
        "devamsızlık sınırı aşıldı (%(qb)s)",
        "Fehlzeitengrenze überschritten (%(qb)s)",
    ),
    (_R, "q/b limitinə yaxın (%(qb)s)"): (
        "close to the absence limit (%(qb)s)",
        "близко к лимиту пропусков (%(qb)s)",
        "devamsızlık sınırına yakın (%(qb)s)",
        "nahe an der Fehlzeitengrenze (%(qb)s)",
    ),
    (_R, "aşağı midterm (%(score)s)"): (
        "low midterm (%(score)s)",
        "низкий мидтерм (%(score)s)",
        "düşük ara sınav (%(score)s)",
        "niedrige Zwischenprüfung (%(score)s)",
    ),
    (_R, "Risk altında olan tələbələr: %(count)s"): (
        "Students at risk: %(count)s",
        "Студенты в зоне риска: %(count)s",
        "Risk altındaki öğrenciler: %(count)s",
        "Gefährdete Studierende: %(count)s",
    ),
    (
        _R,
        "Bu həftə sizin %(count)s tələbəniz risk altındadır: q/b limitinə yaxındır və ya onu keçib, ya da midterm "
        "balı aşağıdır.",
    ): (
        "This week %(count)s of your students are at risk: close to or over the absence limit, or with a low midterm "
        "score.",
        "На этой неделе %(count)s ваших студентов в зоне риска: близки к лимиту пропусков или превысили его, либо "
        "имеют низкий балл за мидтерм.",
        "Bu hafta %(count)s öğrenciniz risk altında: devamsızlık sınırına yakın veya sınırı aşmış ya da ara sınav "
        "puanı düşük.",
        "Diese Woche sind %(count)s Ihrer Studierenden gefährdet: nahe an oder über der Fehlzeitengrenze oder mit "
        "niedriger Zwischenprüfungsnote.",
    ),
    (_R, "… və daha %(more)s sətir — tam siyahı kabinetdədir."): (
        "… and %(more)s more rows — the full list is in your cabinet.",
        "… и ещё %(more)s строк — полный список в кабинете.",
        "… ve %(more)s satır daha — tam liste kabinettedir.",
        "… und %(more)s weitere Zeilen — die vollständige Liste finden Sie im Kabinett.",
    ),
    # ── Model ───────────────────────────────────────────────────────────────
    (_M, "risk xəbərdarlığı"): ("at-risk warning", "предупреждение о риске", "risk uyarısı", "Risikowarnung"),
    (_M, "risk xəbərdarlıqları"): ("at-risk warnings", "предупреждения о риске", "risk uyarıları", "Risikowarnungen"),
}


def main():
    """Yazılar faylın SONUNA əlavə olunur — polib ``save()`` bütün kataloqu yenidən sarıyır (minlərlə sətir fərq)."""
    for lang in LOCALES:
        path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", "django.po")
        po = polib.pofile(path)
        existing = {(e.msgctxt, e.msgid) for e in po}
        chunks = []
        for (ctx, msgid), (en, ru, tr, de) in STRINGS.items():
            if (ctx, msgid) in existing:
                continue
            msgstr = {"az": msgid, "en": en, "ru": ru, "tr": tr, "de": de}[lang]
            flags = ["python-format"] if "%(" in msgid else []
            chunks.append(str(polib.POEntry(msgctxt=ctx, msgid=msgid, msgstr=msgstr, flags=flags)))
        if chunks:
            with open(path, "a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(chunks))
            subprocess.run(["msgfmt", "--check-format", "-o", path[:-2] + "mo", path], check=True)
        print(f"django/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
