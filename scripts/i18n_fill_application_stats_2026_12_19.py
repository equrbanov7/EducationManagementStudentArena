#!/usr/bin/env python3
"""«Müraciət statistikası» + «Statistika» sidebar qrupu (sahib 2026-12-19).

Yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur.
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
        "profile.section": {
            "Müraciət statistikası": t(
                "Application statistics", "Статистика обращений", "Başvuru istatistikleri", "Antragsstatistik"
            ),
        },
        "profile.sidebar": {
            "Statistika": t("Statistics", "Статистика", "İstatistikler", "Statistik"),
        },
        "applications.statistics": {
            "%(n)s gün": t("%(n)s days", "%(n)s дн.", "%(n)s g", "%(n)s Tage"),
            "%(n)s saat": t("%(n)s h", "%(n)s ч", "%(n)s sa", "%(n)s Std."),
            "1 saatdan az": t("Under 1 hour", "Меньше 1 часа", "1 saatten az", "Unter 1 Stunde"),
            "Axtarış": t("Search", "Поиск", "Arama", "Suche"),
            "Açıq": t("Open", "Открытые", "Açık", "Offen"),
            "Bağlı (həll / rədd / ləğv)": t(
                "Closed (resolved / rejected / cancelled)",
                "Закрытые (решено / отклонено / отменено)",
                "Kapalı (çözüldü / reddedildi / iptal)",
                "Geschlossen (gelöst / abgelehnt / storniert)",
            ),
            "Bu bölmə yalnız RİM rəhbəri və superadmin üçündür.": t(
                "This section is only for the RİM head and superadmin.",
                "Этот раздел доступен только руководителю RİM и суперадмину.",
                "Bu bölüm yalnızca RİM başkanı ve süper yönetici içindir.",
                "Dieser Bereich ist nur für die RİM-Leitung und Superadmins.",
            ),
            "Bu süzgəcdə hələ cavab yazılmayıb.": t(
                "No replies have been written for this filter yet.",
                "По этому фильтру ещё нет ответов.",
                "Bu filtrede henüz yanıt yazılmadı.",
                "Für diesen Filter wurden noch keine Antworten geschrieben.",
            ),
            "Bəli": t("Yes", "Да", "Evet", "Ja"),
            "Cavab verilib": t("Answered", "Есть ответ", "Yanıtlandı", "Beantwortet"),
            "Cavab verən və ya təyin olunan şəxs": t(
                "Person who replied or is assigned",
                "Ответивший или назначенный сотрудник",
                "Yanıtlayan veya atanan kişi",
                "Antwortende oder zugewiesene Person",
            ),
            "Cavabsız": t("Unanswered", "Без ответа", "Yanıtsız", "Unbeantwortet"),
            "Cavabsız (heç cavab verilməyib)": t(
                "Unanswered (no reply at all)",
                "Без ответа (ответа ещё не было)",
                "Yanıtsız (hiç yanıt verilmedi)",
                "Unbeantwortet (noch keine Antwort)",
            ),
            "Cavabsız — təyin olunan şəxs üzrə": t(
                "Unanswered — by assignee",
                "Без ответа — по назначенному сотруднику",
                "Yanıtsız — atanan kişiye göre",
                "Unbeantwortet — nach zuständiger Person",
            ),
            "Cavabsız — şöbə üzrə": t(
                "Unanswered — by office",
                "Без ответа — по отделам",
                "Yanıtsız — birime göre",
                "Unbeantwortet — nach Abteilung",
            ),
            "Excel-ə ixrac": t("Export to Excel", "Экспорт в Excel", "Excel'e aktar", "Nach Excel exportieren"),
            "Fakültə": t("Faculty", "Факультет", "Fakülte", "Fakultät"),
            "Fayl ilk %(n)s sətirlə məhdudlaşdırılıb — süzgəcləri daraldıb yenidən yükləyin.": t(
                "The file is limited to the first %(n)s rows — narrow the filters and download again.",
                "Файл ограничен первыми %(n)s строками — сузьте фильтры и скачайте снова.",
                "Dosya ilk %(n)s satırla sınırlandı — filtreleri daraltıp yeniden indirin.",
                "Die Datei ist auf die ersten %(n)s Zeilen begrenzt — Filter eingrenzen und erneut herunterladen.",
            ),
            "Göndərilib": t("Submitted", "Отправлено", "Gönderildi", "Eingereicht"),
            "Göndərən": t("Sender", "Отправитель", "Gönderen", "Absender"),
            "Göndərənin bölməsi": t(
                "Sender's unit", "Подразделение отправителя", "Gönderenin birimi", "Einheit des Absenders"
            ),
            "Göndərənin fakültəsi / kafedrası": t(
                "Sender's faculty / department",
                "Факультет / кафедра отправителя",
                "Gönderenin fakültesi / bölümü",
                "Fakultät / Lehrstuhl des Absenders",
            ),
            "Hamısı": t("All", "Все", "Tümü", "Alle"),
            "Hamısını göstər": t("Show all", "Показать все", "Tümünü göster", "Alle anzeigen"),
            "Həll": t("Resolution", "Решение", "Çözüm", "Erledigung"),
            "Həll / bağlanma": t(
                "Resolved / closed", "Решено / закрыто", "Çözüldü / kapandı", "Erledigt / geschlossen"
            ),
            "Həll müddəti": t("Resolution time", "Срок решения", "Çözüm süresi", "Bearbeitungsdauer"),
            "Həll müddəti (median)": t(
                "Resolution time (median)",
                "Срок решения (медиана)",
                "Çözüm süresi (medyan)",
                "Bearbeitungsdauer (Median)",
            ),
            "Kafedra": t("Department", "Кафедра", "Bölüm", "Lehrstuhl"),
            "Kim göndərib": t("Sent by", "Кто отправил", "Kim gönderdi", "Absendertyp"),
            "Mövzu": t("Subject", "Тема", "Konu", "Betreff"),
            "Müddəti keçib": t("Overdue", "Просрочено", "Süresi geçti", "Überfällig"),
            "Müddəti keçmiş": t("Overdue", "Просроченные", "Süresi geçmiş", "Überfällige"),
            "Müraciət": t("Applications", "Обращения", "Başvuru", "Anträge"),
            "Müraciət növü": t("Application type", "Тип обращения", "Başvuru türü", "Antragsart"),
            "Müraciət statistikasının ixracı": t(
                "Application statistics export",
                "Экспорт статистики обращений",
                "Başvuru istatistiklerinin dışa aktarımı",
                "Export der Antragsstatistik",
            ),
            "Nömrə": t("Number", "Номер", "Numara", "Nummer"),
            "Nömrə, mövzu və ya göndərənin adı": t(
                "Number, subject or sender's name",
                "Номер, тема или имя отправителя",
                "Numara, konu veya gönderenin adı",
                "Nummer, Betreff oder Name des Absenders",
            ),
            "Nəticə: %(n)s müraciət": t(
                "Result: %(n)s applications",
                "Результат: %(n)s обращений",
                "Sonuç: %(n)s başvuru",
                "Ergebnis: %(n)s Anträge",
            ),
            "Son müddət": t("Deadline", "Срок", "Son tarih", "Frist"),
            "Süzgəcə uyğun müraciət yoxdur": t(
                "No applications match the filters",
                "Нет обращений по фильтрам",
                "Filtrelere uyan başvuru yok",
                "Keine Anträge passen zu den Filtern",
            ),
            "Tarix aralığını genişləndirin və ya «Sıfırla» basın.": t(
                "Widen the date range or press “Reset”.",
                "Расширьте период или нажмите «Сбросить».",
                "Tarih aralığını genişletin veya «Sıfırla»ya basın.",
                "Zeitraum erweitern oder „Zurücksetzen“ drücken.",
            ),
            "Tarixdən": t("From", "С даты", "Başlangıç", "Von"),
            "Tarixədək": t("To", "По дату", "Bitiş", "Bis"),
            "Təyin olunan şəxs": t("Assignee", "Назначенный сотрудник", "Atanan kişi", "Zuständige Person"),
            "Təyin olunub:": t("Assigned to:", "Назначено:", "Atanan:", "Zugewiesen an:"),
            "Təşkilatın bütün müraciətləri: nədən gəlir, kim göndərir, hansı şöbədə nə qədər gözləyir, nə vaxt cavab və həll olunur. Kartdakı sətrə basın — siyahı həmin növ, fakültə, şöbə və ya şəxs üzrə süzülür; nömrəyə basın — müraciət açılır.": t(
                "All applications of the organization: what they are about, who sends them, how long they wait in each office, when they are answered and resolved. Click a row in a card to filter the list by that type, faculty, office or person; click a number to open the application.",
                "Все обращения организации: о чём они, кто их отправляет, сколько ждут в каждом отделе, когда получают ответ и решаются. Нажмите на строку в карточке — список отфильтруется по этому типу, факультету, отделу или сотруднику; нажмите на номер — откроется обращение.",
                "Kurumun tüm başvuruları: ne hakkında oldukları, kimin gönderdiği, hangi birimde ne kadar beklediği, ne zaman yanıtlanıp çözüldüğü. Karttaki satıra tıklayın — liste o tür, fakülte, birim veya kişiye göre süzülür; numaraya tıklayın — başvuru açılır.",
                "Alle Anträge der Organisation: worum es geht, wer sie stellt, wie lange sie in welcher Abteilung warten, wann sie beantwortet und erledigt werden. Klicken Sie auf eine Zeile in einer Karte, um die Liste nach Art, Fakultät, Abteilung oder Person zu filtern; ein Klick auf die Nummer öffnet den Antrag.",
            ),
            "Vəziyyət": t("Status", "Статус", "Durum", "Status"),
            "Xeyr": t("No", "Нет", "Hayır", "Nein"),
            "açıq": t("open", "открыто", "açık", "offen"),
            "açıq müraciətə hələ heç kim cavab verməyib.": t(
                "open applications have not been answered by anyone yet.",
                "открытых обращений ещё никто не ответил.",
                "açık başvuruya henüz kimse yanıt vermedi.",
                "offene Anträge wurden noch von niemandem beantwortet.",
            ),
            "açıqların %(n)s%%-i": t(
                "%(n)s%% of open", "%(n)s%% открытых", "açıkların %%%(n)s'i", "%(n)s%% der offenen"
            ),
            "gözləyir:": t("waiting:", "ждут:", "bekliyor:", "wartend:"),
            "həll": t("resolution", "решение", "çözüm", "Erledigung"),
            "müddəti keçmiş": t("overdue", "просрочено", "süresi geçmiş", "überfällig"),
            "vaxtında həll: %(n)s%%": t(
                "resolved on time: %(n)s%%",
                "решено вовремя: %(n)s%%",
                "zamanında çözüm: %%%(n)s",
                "fristgerecht erledigt: %(n)s%%",
            ),
            "İcraçı": t("Handler", "Исполнитель", "Sorumlu", "Bearbeiter"),
            "İlk cavab": t("First reply", "Первый ответ", "İlk yanıt", "Erste Antwort"),
            "İlk cavab (median)": t(
                "First reply (median)", "Первый ответ (медиана)", "İlk yanıt (medyan)", "Erste Antwort (Median)"
            ),
            "İlk cavab müddəti": t(
                "Time to first reply", "Время до первого ответа", "İlk yanıt süresi", "Zeit bis zur ersten Antwort"
            ),
            "Şöbə": t("Office", "Отдел", "Birim", "Abteilung"),
            "Şöbə (hazırda kimdədir)": t(
                "Office (currently handling)",
                "Отдел (у кого сейчас)",
                "Birim (şu anda kimde)",
                "Abteilung (derzeit zuständig)",
            ),
            "Şöbə / icraçı": t("Office / handler", "Отдел / исполнитель", "Birim / sorumlu", "Abteilung / Bearbeiter"),
            "Şöbələr üzrə": t("By office", "По отделам", "Birimlere göre", "Nach Abteilung"),
            "Ən çox cavab verənlər": t(
                "Most active responders",
                "Чаще всего отвечают",
                "En çok yanıt verenler",
                "Am häufigsten antwortend",
            ),
            "Ən çox nədən müraciət gəlib": t(
                "Most frequent application topics",
                "О чём обращаются чаще всего",
                "En çok ne hakkında başvuruldu",
                "Häufigste Antragsthemen",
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
                    lines = ["msgctxt " + quote(context)] if context else []
                    if "%(" in msgid:
                        lines.insert(0, "#, python-format")
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
