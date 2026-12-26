#!/usr/bin/env python3
"""Elektron möhürün bitmə xatırlatması (2026-12-27) — en, ru, tr, de. Təkrar işlətmək təhlükəsizdir."""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "digital_signatures.reminder": {
        "Universitetin elektron möhürünün müddəti bitib": (
            "The university's electronic seal has expired",
            "Срок действия электронной печати университета истёк",
            "Üniversitenin elektronik mührünün süresi doldu",
            "Das elektronische Siegel der Universität ist abgelaufen",
        ),
        "Universitetin elektron möhürünün müddəti bitir": (
            "The university's electronic seal is about to expire",
            "Срок действия электронной печати университета истекает",
            "Üniversitenin elektronik mührünün süresi dolmak üzere",
            "Das elektronische Siegel der Universität läuft bald ab",
        ),
        "Möhür {date} tarixində bitib. Yeni sənədlərə elektron möhür vurulmur.": (
            "The seal expired on {date}. New documents are not being sealed.",
            "Срок действия печати истёк {date}. Новые документы не заверяются печатью.",
            "Mührün süresi {date} tarihinde doldu. Yeni belgeler mühürlenmiyor.",
            "Das Siegel ist am {date} abgelaufen. Neue Dokumente werden nicht gesiegelt.",
        ),
        "Möhür {date} tarixinədək etibarlıdır ({days} gün qalıb).": (
            "The seal is valid until {date} (days left: {days}).",
            "Печать действительна до {date} (осталось дней: {days}).",
            "Mühür {date} tarihine kadar geçerli (kalan gün: {days}).",
            "Das Siegel ist bis {date} gültig (verbleibende Tage: {days}).",
        ),
        "İmza mərkəzinin öz müddəti də bitir: yeniləmək üçün seyfdəki kök açar lazımdır.": (
            "The signature centre itself is also expiring: the root key kept in the safe is needed to renew it.",
            "Срок действия самого центра подписи тоже истекает: для продления нужен корневой ключ из сейфа.",
            "İmza merkezinin süresi de doluyor: yenilemek için kasadaki kök anahtar gerekli.",
            "Auch die Signaturstelle läuft ab: Zur Erneuerung wird der Stammschlüssel aus dem Tresor benötigt.",
        ),
        "RİM rəhbəri möhürü serverdə yeniləməlidir.": (
            "The head of the digital centre must renew the seal on the server.",
            "Руководитель цифрового центра должен обновить печать на сервере.",
            "Dijital merkez başkanı mührü sunucuda yenilemeli.",
            "Die Leitung des Digitalzentrums muss das Siegel auf dem Server erneuern.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
