#!/usr/bin/env python3
"""«Giriş statistikası» (sahib 2026-12-19): yalnız yeni msgid-ləri əlavə edir, mövcud tərcümələrə toxunmur."""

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
            "Giriş statistikası": t(
                "Sign-in statistics", "Статистика входов", "Giriş istatistikleri", "Anmeldestatistik"
            )
        },
        "accounts.login_stats": {
            "Ad, soyad və ya istifadəçi adı": t(
                "First name, last name or username",
                "Имя, фамилия или логин",
                "Ad, soyad veya kullanıcı adı",
                "Vorname, Nachname oder Benutzername",
            ),
            "Brauzer": t("Browser", "Браузер", "Tarayıcı", "Browser"),
            "Brauzerin tam sətri (User-Agent)": t(
                "Full browser string (User-Agent)",
                "Полная строка браузера (User-Agent)",
                "Tarayıcının tam satırı (User-Agent)",
                "Vollständige Browserkennung (User-Agent)",
            ),
            "Bu bölmə yalnız RİM rəhbəri və superadmin üçündür.": t(
                "This section is only for the RİM head and superadmin.",
                "Этот раздел доступен только руководителю RİM и суперадмину.",
                "Bu bölüm yalnızca RİM başkanı ve süper yönetici içindir.",
                "Dieser Bereich ist nur für die RİM-Leitung und Superadmins.",
            ),
            "Cihaz": t("Device", "Устройство", "Aygıt", "Gerät"),
            "Digər": t("Other", "Другое", "Diğer", "Sonstige"),
            "Excel-ə ixrac": t("Export to Excel", "Экспорт в Excel", "Excel'e aktar", "Nach Excel exportieren"),
            "Fayl ilk %(n)s sətirlə məhdudlaşdırılıb — süzgəcləri daraldıb yenidən yükləyin.": t(
                "The file is limited to the first %(n)s rows — narrow the filters and download again.",
                "Файл ограничен первыми %(n)s строками — сузьте фильтры и скачайте снова.",
                "Dosya ilk %(n)s satırla sınırlandı — filtreleri daraltıp yeniden indirin.",
                "Die Datei ist auf die ersten %(n)s Zeilen begrenzt — Filter eingrenzen und erneut herunterladen.",
            ),
            "Fərqli IP": t("Distinct IPs", "Разных IP", "Farklı IP", "Verschiedene IPs"),
            "Giriş": t("Sign-in", "Вход", "Oturum açma", "Anmeldung"),
            "Giriş sayı": t("Sign-ins", "Входов", "Giriş sayısı", "Anmeldungen"),
            "Giriş statistikasının ixracı": t(
                "Sign-in statistics export",
                "Экспорт статистики входов",
                "Giriş istatistiklerinin dışa aktarımı",
                "Export der Anmeldestatistik",
            ),
            "Hadisə": t("Event", "Событие", "Olay", "Ereignis"),
            "Hamısı": t("All", "Все", "Tümü", "Alle"),
            "IP ünvanı": t("IP address", "IP-адрес", "IP adresi", "IP-Adresse"),
            "Kompüter": t("Computer", "Компьютер", "Bilgisayar", "Computer"),
            "Kənar (internet)": t(
                "Outside (internet)", "Внешняя сеть (интернет)", "Dış (internet)", "Extern (Internet)"
            ),
            "Mobil (telefon / planşet)": t(
                "Mobile (phone / tablet)",
                "Мобильное (телефон / планшет)",
                "Mobil (telefon / tablet)",
                "Mobil (Telefon / Tablet)",
            ),
            "Mobil cihaz": t("Mobile device", "Мобильные устройства", "Mobil aygıt", "Mobilgerät"),
            "Müəllim": t("Teacher", "Преподаватель", "Öğretmen", "Lehrkraft"),
            "Naməlum": t("Unknown", "Неизвестно", "Bilinmiyor", "Unbekannt"),
            "Növ / rol": t("Type / role", "Тип / роль", "Tür / rol", "Typ / Rolle"),
            "Nəticə: %(n)s qeyd": t(
                "Result: %(n)s records", "Результат: %(n)s записей", "Sonuç: %(n)s kayıt", "Ergebnis: %(n)s Einträge"
            ),
            "Rol": t("Role", "Роль", "Kullanıcı rolü", "Rolle"),
            "Sistem / cihaz": t("System / device", "Система / устройство", "Sistem / aygıt", "System / Gerät"),
            "Sistemə hər giriş və çıxış vaxt, istifadəçi, IP ünvanı, şəbəkə (universitet daxili / kənar), brauzer, əməliyyat sistemi və cihazla burada görünür. İstifadəçinin adına və ya IP-yə basın — siyahı onun izinə süzülür.": t(
                "Every sign-in and sign-out appears here with time, user, IP address, network (on campus / outside), browser, operating system and device. Click a user's name or an IP to filter the list to that trail.",
                "Здесь видны все входы и выходы: время, пользователь, IP-адрес, сеть (внутри университета / внешняя), браузер, операционная система и устройство. Нажмите на имя пользователя или IP — список отфильтруется по этому следу.",
                "Sisteme her giriş ve çıkış burada zaman, kullanıcı, IP adresi, ağ (üniversite içi / dış), tarayıcı, işletim sistemi ve cihazla görünür. Kullanıcının adına veya IP'ye tıklayın — liste onun izine göre süzülür.",
                "Jede An- und Abmeldung erscheint hier mit Zeit, Benutzer, IP-Adresse, Netz (Campus / extern), Browser, Betriebssystem und Gerät. Klicken Sie auf einen Namen oder eine IP, um die Liste auf diese Spur zu filtern.",
            ),
            "Süzgəcə uyğun giriş qeydi yoxdur": t(
                "No sign-in records match the filters",
                "Нет записей о входе по фильтрам",
                "Filtrelere uyan giriş kaydı yok",
                "Keine Anmeldungen passen zu den Filtern",
            ),
            "Tarix aralığını genişləndirin və ya «Sıfırla» basın.": t(
                "Widen the date range or press “Reset”.",
                "Расширьте период или нажмите «Сбросить».",
                "Tarih aralığını genişletin veya «Sıfırla»ya basın.",
                "Zeitraum erweitern oder „Zurücksetzen“ drücken.",
            ),
            "Tarixdən": t("From", "С даты", "Başlangıç", "Von"),
            "Tarixədək": t("To", "По дату", "Bitiş", "Bis"),
            "Tələbə": t("Student", "Студент", "Öğrenci", "Studierende"),
            "Universitet daxili": t("On campus", "Внутри университета", "Üniversite içi", "Campus-intern"),
            "Vaxt": t("Time", "Время", "Zaman", "Zeit"),
            "Yer (şəbəkə)": t("Location (network)", "Место (сеть)", "Konum (ağ)", "Ort (Netz)"),
            "hesab": t("accounts", "учётн. записей", "hesap", "Konten"),
            "məs. 10.1.2 və ya tam IP": t(
                "e.g. 10.1.2 or a full IP",
                "напр. 10.1.2 или полный IP",
                "örn. 10.1.2 veya tam IP",
                "z. B. 10.1.2 oder vollständige IP",
            ),
            "Çıxış": t("Sign-out", "Выход", "Çıkış", "Abmeldung"),
            "Çıxış sayı": t("Sign-outs", "Выходов", "Çıkış sayısı", "Abmeldungen"),
            "İnzibati əməkdaş": t(
                "Administrative staff", "Административный сотрудник", "İdari personel", "Verwaltungspersonal"
            ),
            "İstifadəçi": t("User", "Пользователь", "Kullanıcı", "Benutzer"),
            "İstifadəçi adı": t("Username", "Логин", "Kullanıcı adı", "Benutzername"),
            "İstifadəçi növü": t("User type", "Тип пользователя", "Kullanıcı türü", "Benutzertyp"),
            "Əməliyyat sistemi": t("Operating system", "Операционная система", "İşletim sistemi", "Betriebssystem"),
            "Ən çox daxil olan istifadəçilər": t(
                "Most frequent users",
                "Чаще всего входящие пользователи",
                "En sık giriş yapan kullanıcılar",
                "Häufigste Benutzer",
            ),
            "Ən çox giriş olan IP-lər": t(
                "IPs with the most sign-ins",
                "IP с наибольшим числом входов",
                "En çok giriş yapılan IP'ler",
                "IPs mit den meisten Anmeldungen",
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
                    lines += ["msgid " + quote(msgid), "msgstr " + quote(value)]
                    blocks.append("\n".join(lines) + "\n")
            if blocks:
                with path.open("a", encoding="utf-8") as handle:
                    handle.write("\n" + "\n".join(blocks))
            counts[f"{domain}/{lang}"] = len(blocks)
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
