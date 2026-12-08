#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-09: «Sistem tənzimləmələri» → «Kurslar» → kurslarda sertifikat verilməsi açarı.

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
İstifadə:  python scripts/i18n_add_course_cert_switch_2026_12_09.py
"""

import os
import subprocess

import polib

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_S = "core.runtime_settings"

#: (kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    (_S, "Kurslar"): ("Courses", "Курсы", "Kurs ayarları", "Kurse"),  # tr: «Kurslar» eyni söz olardı (identity borcu)
    (_S, "Kurslarda sertifikat verilməsi"): (
        "Certificates in courses",
        "Выдача сертификатов в курсах",
        "Kurslarda sertifika verilmesi",
        "Zertifikate in Kursen",
    ),
    (
        _S,
        "Söndürüləndə kurslarda yeni sertifikat verilmir, «Sertifikat proqramına qoşul» düyməsi, kurs "
        "kartlarındakı sertifikat nişanları, kursun «Sertifikat» tabı və «Sertifikatlarım» hamıdan gizlənir. "
        "Kursların sertifikat ayarları və verilmiş sertifikatlar silinmir — yandıranda geri qayıdır. Verilmiş "
        "sertifikatın QR yoxlama səhifəsi həmişə işləyir.",
    ): (
        "When off, courses issue no new certificates, and the «Join the certificate programme» button, certificate "
        "badges on course cards, the course «Certificate» tab and «My certificates» are hidden from everyone. Course "
        "certificate settings and issued certificates are not deleted — they come back when switched on. The QR "
        "verification page of an issued certificate always works.",
        "Если выключено, в курсах не выдаются новые сертификаты, а кнопка «Присоединиться к сертификационной "
        "программе», значки сертификата на карточках курсов, вкладка курса «Сертификат» и «Мои сертификаты» "
        "скрыты от всех. Настройки сертификатов курсов и выданные сертификаты не удаляются — при включении всё "
        "возвращается. Страница QR-проверки выданного сертификата работает всегда.",
        "Kapatıldığında kurslarda yeni sertifika verilmez; «Sertifika programına katıl» düğmesi, kurs kartlarındaki "
        "sertifika rozetleri, kursun «Sertifika» sekmesi ve «Sertifikalarım» herkesten gizlenir. Kursların sertifika "
        "ayarları ve verilmiş sertifikalar silinmez — açıldığında geri gelir. Verilmiş sertifikanın QR doğrulama "
        "sayfası her zaman çalışır.",
        "Ausgeschaltet stellen Kurse keine neuen Zertifikate aus; die Schaltfläche «Am Zertifikatsprogramm "
        "teilnehmen», Zertifikatsabzeichen auf Kurskarten, der Kurs-Tab «Zertifikat» und «Meine Zertifikate» sind "
        "für alle ausgeblendet. Zertifikatseinstellungen der Kurse und ausgestellte Zertifikate werden nicht "
        "gelöscht — beim Einschalten ist alles wieder da. Die QR-Prüfseite eines ausgestellten Zertifikats "
        "funktioniert immer.",
    ),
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
