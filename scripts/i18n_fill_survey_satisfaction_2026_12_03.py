#!/usr/bin/env python3
"""Məmnuniyyət sorğusu (sahib 2026-12-03): cədvəl sualı, məxfi açar, gündəlik iştirak, qrup bölgüsü — yalnız yeni msgid-lər.

``surveys.breakdown``, ``surveys.builder``, ``surveys.choice``, ``surveys.export``, ``surveys.form`` və
``surveys.respond`` kontekstləri. Mövcud tərcümələrə toxunmur; yeni sətirlər faylın SONUNA əlavə olunur;
təkrar işlətmək təhlükəsizdir.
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
        "surveys.breakdown": {
            "Bölgü": t("Breakdown", "Разбивка", "Dağılım", "Aufschlüsselung"),
            "Fakültə üzrə bölgü": t(
                "Breakdown by faculty",
                "Разбивка по факультетам",
                "Fakülteye göre dağılım",
                "Aufschlüsselung nach Fakultät",
            ),
            (
                "Hər sualın altında nəticə seçilmiş «Bölgü» üzrə (standart — ixtisas və kurs) bölünür. "
                "Anonimlik həddindən (k) az cavablı xana «<k» kimi gizlidir."
            ): t(
                "Under each question the result is split by the selected “Breakdown” (default — programme and "
                "year). A cell with fewer responses than the anonymity threshold (k) is hidden and shown as “<k”.",
                "Под каждым вопросом результат разбивается по выбранной «Разбивке» (по умолчанию — специальность "
                "и курс). Ячейка с числом ответов меньше порога анонимности (k) скрыта и показана как «<k».",
                "Her sorunun altında sonuç seçilen “Dağılım”a (varsayılan — program ve sınıf) göre bölünür. "
                "Yanıt sayısı anonimlik eşiğinin (k) altında olan hücre “<k” olarak gizlenir.",
                "Unter jeder Frage wird das Ergebnis nach der gewählten „Aufschlüsselung“ (Standard — Studiengang "
                "und Studienjahr) aufgeteilt. Eine Zelle mit weniger Antworten als der Anonymitätsschwelle (k) "
                "wird als „<k“ ausgeblendet.",
            ),
            "Naməlum fakültə": t(
                "Unknown faculty", "Неизвестный факультет", "Bilinmeyen fakülte", "Unbekannte Fakultät"
            ),
            "Naməlum qrup": t("Unknown group", "Неизвестная группа", "Bilinmeyen grup", "Unbekannte Gruppe"),
            "Qrup": t("Group", "Группа", "Grup", "Gruppe"),
            "Qrup üzrə bölgü": t(
                "Breakdown by group",
                "Разбивка по группам",
                "Gruba göre dağılım",
                "Aufschlüsselung nach Gruppe",
            ),
            "İxtisas + kurs": t(
                "Programme + year",
                "Специальность + курс",
                "Program + sınıf",
                "Studiengang + Studienjahr",
            ),
        },
        "surveys.builder": {
            "Cədvəl suallarında: «1) 5 · 2) 4 …» — meyarın nömrəsi və balı; «—» = «İstifadə etmirəm».": t(
                "In table questions: “1) 5 · 2) 4 …” — criterion number and score; “—” = “I don't use it”.",
                "В табличных вопросах: «1) 5 · 2) 4 …» — номер критерия и балл; «—» = «Не пользуюсь».",
                "Tablo sorularında: “1) 5 · 2) 4 …” — ölçüt numarası ve puan; “—” = “Kullanmıyorum”.",
                "Bei Tabellenfragen: „1) 5 · 2) 4 …“ — Nummer des Kriteriums und Punktzahl; „—“ = „Nutze ich nicht“.",
            ),
            "%(n)s cavabın sahibi müəyyən edilmir (möhür qoşulmazdan əvvəl verilib).": t(
                "The owner of %(n)s responses cannot be determined (submitted before the seal was attached).",
                "Владелец %(n)s ответов не определяется (отправлены до подключения печати).",
                "%(n)s yanıtın sahibi belirlenemiyor (mühür eklenmeden önce verilmiş).",
                "Der Urheber von %(n)s Antworten lässt sich nicht bestimmen (vor dem Anbringen des Siegels abgegeben).",
            ),
            "Ad, soyad": t("First and last name", "Имя, фамилия", "Ad ve soyad", "Vor- und Nachname"),
            "Auditoriya: %(n)s": t(
                "Audience: %(n)s",
                "Аудитория: %(n)s",
                "Hedef kitle: %(n)s",
                "Zielgruppe: %(n)s",
            ),
            (
                "Bu bölmə yalnız sizin hesabınızda görünür. Digər istifadəçilər sorğunu anonim görür və bu "
                "bölmənin varlığından xəbərsizdir."
            ): t(
                "This section is visible only in your account. Other users see the survey as anonymous and are "
                "unaware that this section exists.",
                "Этот раздел виден только в вашей учётной записи. Остальные пользователи видят опрос анонимным "
                "и не знают о существовании этого раздела.",
                "Bu bölüm yalnızca sizin hesabınızda görünür. Diğer kullanıcılar anketi anonim görür ve bu "
                "bölümün varlığından haberdar değildir.",
                "Dieser Bereich ist nur in Ihrem Konto sichtbar. Andere Nutzer sehen die Umfrage anonym und wissen "
                "nichts von der Existenz dieses Bereichs.",
            ),
            (
                "Bu sorğuda «Məxfi açar» qoşulmayıb — cavabların sahibi saxlanılmayıb, yalnız iştirakçı siyahısı "
                "görünür."
            ): t(
                "The “Confidential key” is not attached to this survey — response owners were not stored; only the "
                "list of participants is shown.",
                "В этом опросе не подключён «Конфиденциальный ключ» — владельцы ответов не сохранялись, виден "
                "только список участников.",
                "Bu ankette “Gizli anahtar” eklenmemiş — yanıt sahipleri saklanmamış, yalnızca katılımcı listesi "
                "görünür.",
                "In dieser Umfrage ist kein „Vertraulicher Schlüssel“ angebracht — die Urheber der Antworten "
                "wurden nicht gespeichert, nur die Teilnehmerliste ist sichtbar.",
            ),
            "Cavablar və sahibləri (%(n)s)": t(
                "Responses and their owners (%(n)s)",
                "Ответы и их владельцы (%(n)s)",
                "Yanıtlar ve sahipleri (%(n)s)",
                "Antworten und ihre Urheber (%(n)s)",
            ),
            "Cəmi": t("Total", "Всего", "Toplam", "Gesamt"),
            "Gizlilik keçidi": t(
                "Privacy switch",
                "Переключатель конфиденциальности",
                "Gizlilik düğmesi",
                "Datenschutzschalter",
            ),
            "Gün": t("Day", "День", "Günü", "Tag"),
            "Gündəlik iştirak": t("Daily participation", "Ежедневное участие", "Günlük katılım", "Tägliche Teilnahme"),
            "Hələ dolduran yoxdur.": t(
                "No one has filled it in yet.",
                "Пока никто не заполнил.",
                "Henüz dolduran yok.",
                "Noch hat niemand teilgenommen.",
            ),
            "Həmin gün dolduran": t(
                "Filled in that day",
                "Заполнили в этот день",
                "O gün dolduran",
                "An diesem Tag ausgefüllt",
            ),
            "Hər meyar: 1–5 bal": t(
                "Each criterion: 1–5 points",
                "Каждый критерий: 1–5 баллов",
                "Her ölçüt: 1–5 puan",
                "Jedes Kriterium: 1–5 Punkte",
            ),
            "Hər meyar: 1–5 bal + «İstifadə etmirəm»": t(
                "Each criterion: 1–5 points + “I don't use it”",
                "Каждый критерий: 1–5 баллов + «Не пользуюсь»",
                "Her ölçüt: 1–5 puan + “Kullanmıyorum”",
                "Jedes Kriterium: 1–5 Punkte + „Nutze ich nicht“",
            ),
            "Meyar": t("Criterion", "Критерий", "Ölçüt", "Kriterium"),
            "Meyar %(n)s": t("Criterion %(n)s", "Критерий %(n)s", "Ölçüt %(n)s", "Kriterium %(n)s"),
            "Meyarlar üzrə nəticə": t(
                "Results by criterion",
                "Результаты по критериям",
                "Ölçütlere göre sonuç",
                "Ergebnis nach Kriterien",
            ),
            "Meyarlar — hər sətirdə bir (hər biri 1–5 bal ilə qiymətləndirilir)": t(
                "Criteria — one per line (each is rated 1–5 points)",
                "Критерии — по одному в строке (каждый оценивается по шкале 1–5 баллов)",
                "Ölçütler — her satırda bir tane (her biri 1–5 puanla değerlendirilir)",
                "Kriterien — eines pro Zeile (jedes wird mit 1–5 Punkten bewertet)",
            ),
            "Meyarların sayı və sırası dəyişmir — yalnız yazı düzəlişi.": t(
                "The number and order of criteria do not change — text corrections only.",
                "Число и порядок критериев не меняются — только правка текста.",
                "Ölçütlerin sayısı ve sırası değişmez — yalnızca yazım düzeltmesi.",
                "Anzahl und Reihenfolge der Kriterien ändern sich nicht — nur Textkorrekturen.",
            ),
            "Məxfi açar (yalnız siz görürsünüz)": t(
                "Confidential key (only you can see it)",
                "Конфиденциальный ключ (видите только вы)",
                "Gizli anahtar (yalnızca siz görürsünüz)",
                "Vertraulicher Schlüssel (nur für Sie sichtbar)",
            ),
            "Naməlum": t("Unknown", "Неизвестно", "Bilinmiyor", "Unbekannt"),
            "Qrup / ixtisas": t(
                "Group / programme", "Группа / специальность", "Grup / program", "Gruppe / Studiengang"
            ),
            "Respondent": t("Survey respondent", "Респондент", "Yanıtlayan", "Befragte(r)"),
            "Sorğunu dolduranlar (%(n)s)": t(
                "Survey respondents (%(n)s)",
                "Заполнившие опрос (%(n)s)",
                "Anketi dolduranlar (%(n)s)",
                "Umfrageteilnehmer (%(n)s)",
            ),
            "Tarix": t("Date", "Дата", "Tarih", "Datum"),
            "bu gün": t("today", "сегодня", "bugün", "heute"),
            "buferdə": t(
                "in buffer (pending batch)",
                "в буфере (ожидает пакета)",
                "tamponda (bekleyen grup)",
                "im Puffer (ausstehender Stapel)",
            ),
            (
                "hamıya anonim görünür; «Nəticələr»də gizlilik keçidi ilə cavabı kimin verdiyini yalnız siz "
                "aça bilərsiniz."
            ): t(
                "visible to everyone anonymously; in “Results” only you can use the privacy switch to reveal who "
                "gave a response.",
                "виден всем анонимно; в разделе «Результаты» только вы можете переключателем конфиденциальности "
                "открыть, кто дал ответ.",
                "herkese anonim görünür; “Sonuçlar”da yanıtı kimin verdiğini yalnızca siz gizlilik düğmesiyle "
                "açabilirsiniz.",
                "für alle anonym sichtbar; in den „Ergebnissen“ können nur Sie mit dem Datenschutzschalter "
                "aufdecken, wer geantwortet hat.",
            ),
            "k-dan az cavab — gizlidir": t(
                "fewer than k responses — hidden",
                "меньше k ответов — скрыто",
                "k'dan az yanıt — gizli",
                "weniger als k Antworten — verborgen",
            ),
            "«İstifadə etmirəm» variantı": t(
                "“I don't use it” option",
                "вариант «Не пользуюсь»",
                "“Kullanmıyorum” seçeneği",
                "Option „Nutze ich nicht“",
            ),
            "Ümumi orta (bütün meyarlar)": t(
                "Overall average (all criteria)",
                "Общее среднее (все критерии)",
                "Genel ortalama (tüm ölçütler)",
                "Gesamtdurchschnitt (alle Kriterien)",
            ),
            "İştirak oranı": t("Participation rate", "Доля участия", "Katılım oranı", "Teilnahmequote"),
            "Şəxsi görünüş — yalnız siz": t(
                "Private view — only you",
                "Личный вид — только вы",
                "Özel görünüm — yalnızca siz",
                "Private Ansicht — nur Sie",
            ),
        },
        "surveys.choice": {
            "Cədvəl sualı (meyarlar × 1–5)": t(
                "Matrix question (criteria × 1–5)",
                "Табличный вопрос (критерии × 1–5)",
                "Tablo sorusu (ölçütler × 1–5)",
                "Matrixfrage (Kriterien × 1–5)",
            ),
        },
        "surveys.export": {
            "Fakültə üzrə": t("By faculty", "По факультетам", "Fakülteye göre", "Nach Fakultät"),
            "Qrup üzrə": t("By group", "По группам", "Gruba göre", "Nach Gruppe"),
        },
        "surveys.form": {
            "Hər meyar üzrə bir cavab seçin.": t(
                "Select one answer for each criterion.",
                "Выберите один ответ по каждому критерию.",
                "Her ölçüt için bir yanıt seçin.",
                "Wählen Sie für jedes Kriterium eine Antwort aus.",
            ),
        },
        "surveys.respond": {
            (
                "Cavabınız anonim göstərilir: nəticələrə baxan əməkdaşlar adınızı görmür, nəticələr yalnız ümumiləşdirilmiş "
                "şəkildə təhlil olunur. Fakültə, ixtisas, kurs və qrup məlumatınız profilinizdən avtomatik götürülür. "
                "Təhlükəsizlik məqsədilə istisna hallarda cavabın sahibi müəyyən edilə bilər."
            ): t(
                "Your answer is shown anonymously: staff who view the results do not see your name, and results are analysed "
                "only in aggregate. Your faculty, programme, year and group are taken automatically from your profile. For "
                "security reasons, the author of an answer may be identified in exceptional cases.",
                "Ваш ответ отображается анонимно: сотрудники, просматривающие результаты, не видят вашего имени, результаты "
                "анализируются только в обобщённом виде. Факультет, специальность, курс и группа берутся из вашего профиля "
                "автоматически. В целях безопасности в исключительных случаях автор ответа может быть установлен.",
                "Cevabınız anonim gösterilir: sonuçları görüntüleyen personel adınızı görmez, sonuçlar yalnızca toplu olarak "
                "analiz edilir. Fakülte, bölüm, sınıf ve grup bilgileriniz profilinizden otomatik olarak alınır. Güvenlik "
                "amacıyla istisnai durumlarda cevabın sahibi belirlenebilir.",
                "Ihre Antwort wird anonym angezeigt: Mitarbeitende, die die Ergebnisse einsehen, sehen Ihren Namen nicht, die "
                "Ergebnisse werden nur zusammengefasst ausgewertet. Fakultät, Studiengang, Studienjahr und Gruppe werden "
                "automatisch aus Ihrem Profil übernommen. Aus Sicherheitsgründen kann in Ausnahmefällen die Person hinter "
                "einer Antwort festgestellt werden.",
            ),
            (
                "Cavablarınız məxfidir: nəticələrə baxan əməkdaşlar adınızı görmür, nəticələr yalnız "
                "ümumiləşdirilmiş şəkildə göstərilir. Fakültə, ixtisas, kurs və qrup məlumatınız profilinizdən "
                "avtomatik götürülür. Təhlükəsizlik məqsədilə cavabın sahibi yalnız sistem rəhbərliyi üçün "
                "müəyyən edilə bilər."
            ): t(
                "Your answers are confidential: staff members viewing the results do not see your name, and results "
                "are shown only in aggregated form. Your faculty, programme, year and group are taken "
                "automatically from your profile. For security purposes, the owner of a response can be "
                "determined only by the system administration.",
                "Ваши ответы конфиденциальны: сотрудники, просматривающие результаты, не видят вашего имени, "
                "результаты показываются только в обобщённом виде. Сведения о факультете, специальности, курсе и "
                "группе берутся из вашего профиля автоматически. В целях безопасности владельца ответа может "
                "определить только руководство системы.",
                "Yanıtlarınız gizlidir: sonuçlara bakan çalışanlar adınızı görmez, sonuçlar yalnızca özet halinde "
                "gösterilir. Fakülte, program, sınıf ve grup bilgileriniz profilinizden otomatik alınır. Güvenlik "
                "amacıyla yanıtın sahibi yalnızca sistem yönetimi tarafından belirlenebilir.",
                "Ihre Antworten sind vertraulich: Mitarbeitende, die die Ergebnisse einsehen, sehen Ihren Namen "
                "nicht; die Ergebnisse werden nur zusammengefasst angezeigt. Fakultät, Studiengang, Studienjahr "
                "und Gruppe werden automatisch aus Ihrem Profil übernommen. Aus Sicherheitsgründen kann der "
                "Urheber einer Antwort nur von der Systemleitung ermittelt werden.",
            ),
            "Hər meyar üzrə bir cavab seçin.": t(
                "Select one answer for each criterion.",
                "Выберите один ответ по каждому критерию.",
                "Her ölçüt için bir yanıt seçin.",
                "Wählen Sie für jedes Kriterium eine Antwort aus.",
            ),
            "Məxfi sorğu": t("Confidential survey", "Конфиденциальный опрос", "Gizli anket", "Vertrauliche Umfrage"),
            "Qiymətləndirmə meyarı": t(
                "Rating criterion", "Критерий оценки", "Değerlendirme ölçütü", "Bewertungskriterium"
            ),
            "İstifadə etmirəm": t("I don't use it", "Не пользуюсь", "Kullanmıyorum", "Nutze ich nicht"),
            "ən aşağı": t("lowest", "наименьшая", "en düşük", "niedrigste"),
            "ən yüksək": t("highest", "наивысшая", "en yüksek", "höchste"),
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
