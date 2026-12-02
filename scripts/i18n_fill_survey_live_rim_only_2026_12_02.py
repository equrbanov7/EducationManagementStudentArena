#!/usr/bin/env python3
"""Bitməmiş sorğunun nəticəsi yalnız RİM rəhbərinə (sahib 2026-12-02 axşam) — yalnız yeni msgid-lər.

``surveys.results`` (dövr seçimi, canlı qeyd, davam edən sorğular bloku) və ``surveys.builder`` (qıfıl qeydi).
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


ENTRIES = {
    "django": {
        "surveys.results": {
            "%(label)s — davam edir (canlı nəticə)": t(
                "%(label)s — in progress (live results)",
                "%(label)s — продолжается (текущие результаты)",
                "%(label)s — devam ediyor (canlı sonuçlar)",
                "%(label)s — läuft (laufende Ergebnisse)",
            ),
            "Bütün dövrlər (davam edən daxil)": t(
                "All periods (including the ongoing one)",
                "Все периоды (включая текущий)",
                "Tüm dönemler (devam eden dahil)",
                "Alle Zeiträume (einschließlich des laufenden)",
            ),
            "Davam edən kampaniya — %(label)s (canlı nəticə)": t(
                "Ongoing campaign — %(label)s (live results)",
                "Текущая кампания — %(label)s (текущие результаты)",
                "Devam eden kampanya — %(label)s (canlı sonuçlar)",
                "Laufende Kampagne — %(label)s (laufende Ergebnisse)",
            ),
            "davam edir · canlı nəticə": t(
                "in progress · live results",
                "продолжается · текущие результаты",
                "devam ediyor · canlı sonuçlar",
                "läuft · laufende Ergebnisse",
            ),
            (
                "Kampaniya davam edir — rəqəmlər dəyişə bilər. Bitməmiş kampaniyanın nəticəsini yalnız RİM rəhbəri "
                "görür; digər istifadəçilər üçün nəticə kampaniya bağlanandan sonra açılır. Cavab sayları dəqiq deyil, "
                "aralıqla göstərilir (məs. «10+»)."
            ): t(
                "The campaign is still running — figures may change. Only the head of the Digital Development Centre "
                "sees results of an unfinished campaign; for other users results open after the campaign closes. "
                "Response counts are not exact and are shown as ranges (e.g. “10+”).",
                "Кампания продолжается — цифры могут измениться. Результаты незавершённой кампании видит только "
                "руководитель Центра цифрового развития; для остальных пользователей они откроются после закрытия "
                "кампании. Число ответов показывается не точно, а диапазоном (напр. «10+»).",
                "Kampanya devam ediyor — rakamlar değişebilir. Bitmemiş kampanyanın sonuçlarını yalnızca Dijital "
                "Gelişim Merkezi başkanı görür; diğer kullanıcılar için sonuçlar kampanya kapandıktan sonra açılır. "
                "Yanıt sayıları kesin değildir, aralıkla gösterilir (ör. «10+»).",
                "Die Kampagne läuft noch — die Zahlen können sich ändern. Ergebnisse einer laufenden Kampagne sieht "
                "nur die Leitung des Zentrums für digitale Entwicklung; für andere Nutzer werden sie nach Abschluss "
                "der Kampagne freigegeben. Antwortzahlen sind nicht exakt und werden als Bereich angezeigt (z. B. „10+“).",
            ),
            "Davam edən sorğular — canlı nəticə": t(
                "Ongoing surveys — live results",
                "Текущие опросы — текущие результаты",
                "Devam eden anketler — canlı sonuçlar",
                "Laufende Umfragen — laufende Ergebnisse",
            ),
            "yalnız RİM rəhbəri": t(
                "head of DDC only",
                "только руководитель ЦЦР",
                "yalnızca DGM başkanı",
                "nur Leitung des ZDE",
            ),
            "Bu sorğular hələ bitməyib — nəticələri digər istifadəçilər üçün sorğu bağlanana qədər gizlidir.": t(
                "These surveys have not finished yet — their results stay hidden from other users until they close.",
                "Эти опросы ещё не завершены — для остальных пользователей их результаты скрыты до закрытия.",
                "Bu anketler henüz bitmedi — sonuçları diğer kullanıcılardan anket kapanana kadar gizlidir.",
                "Diese Umfragen sind noch nicht beendet — ihre Ergebnisse bleiben für andere Nutzer bis zum Abschluss verborgen.",
            ),
            "bağlanır: %(date)s": t(
                "closes: %(date)s",
                "закрывается: %(date)s",
                "kapanış: %(date)s",
                "endet: %(date)s",
            ),
            "Canlı nəticəyə bax": t(
                "View live results",
                "Смотреть текущие результаты",
                "Canlı sonuçları gör",
                "Laufende Ergebnisse ansehen",
            ),
        },
        "surveys.builder": {
            "Sorğu hələ bitməyib — nəticələr sorğu bağlandıqdan sonra görünəcək.": t(
                "The survey has not finished yet — results will appear after it closes.",
                "Опрос ещё не завершён — результаты появятся после его закрытия.",
                "Anket henüz bitmedi — sonuçlar anket kapandıktan sonra görünecek.",
                "Die Umfrage ist noch nicht beendet — die Ergebnisse erscheinen nach ihrem Abschluss.",
            ),
            "Bitməmiş sorğunun nəticəsini yalnız RİM rəhbəri görür. İndi yalnız iştirak göstərilir.": t(
                "Only the head of the Digital Development Centre sees results of an unfinished survey. Only participation is shown for now.",
                "Результаты незавершённого опроса видит только руководитель Центра цифрового развития. Сейчас показывается только участие.",
                "Bitmemiş anketin sonuçlarını yalnızca Dijital Gelişim Merkezi başkanı görür. Şimdilik yalnızca katılım gösterilir.",
                "Ergebnisse einer laufenden Umfrage sieht nur die Leitung des Zentrums für digitale Entwicklung. Derzeit wird nur die Teilnahme angezeigt.",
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
