#!/usr/bin/env python3
"""EMSArena i18n — 2026-12-08: canlı oyunun «×4 və ya sıfır» güc rejimi (live_exam.power_modes).

``django`` kataloquna beş dildə əlavə edir; AZ msgstr = msgid. İdempotent.
Polib işlədilmir (bütün faylı yenidən sarır) — mətn kimi sona əlavə olunur.
İstifadə:  python scripts/i18n_add_live_quad_mode_2026_12_08.py
"""

import os
import subprocess

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = ("az", "en", "ru", "tr", "de")
_PM = "live_exam.power_modes"

#: (domen, kontekst, msgid) → (en, ru, tr, de)
STRINGS = {
    ("django", _PM, "×4 və ya sıfır"): ("×4 or zero", "×4 или ноль", "×4 ya da sıfır", "×4 oder null"),
    (
        "django",
        _PM,
        "Növbəti sualda düz cavab ×4 xal gətirir, cavab verməyənin bu oyundakı balı sıfırlanır. "
        "Hər sual üçün yenidən basılır.",
    ): (
        "On the next question a correct answer earns ×4 points, and anyone who does not answer loses their score "
        "in this game. Press again for each question.",
        "В следующем вопросе верный ответ даёт ×4 очков, а у тех, кто не ответил, очки в этой игре обнуляются. "
        "Нажимайте заново для каждого вопроса.",
        "Sonraki soruda doğru yanıt ×4 puan kazandırır, yanıt vermeyenin bu oyundaki puanı sıfırlanır. "
        "Her soru için yeniden basılır.",
        "In der nächsten Frage bringt eine richtige Antwort ×4 Punkte, wer nicht antwortet, verliert seine Punkte "
        "in diesem Spiel. Für jede Frage erneut drücken.",
    ),
    (
        "django",
        _PM,
        "Bir sual üçün aktivləşir: düz cavab ×4 xal gətirir (qismən bal da ×4), səhv cavab adi qayda ilə 0 xaldır, "
        "vaxt bitənə qədər cavab verməyən oyunçunun bu oyundakı ümumi balı isə sıfırlanır (gec qoşulanlara "
        "toxunulmur). ×2 ilə birlikdə basılsa ×4 keçərlidir; bomba ilə birgə işləyir. Sual nəşr olunanda özü sönür.",
    ): (
        "Active for one question: a correct answer earns ×4 points (partial credit ×4 too), a wrong answer scores 0 "
        "as usual, and a player who does not answer before time runs out loses their whole score in this game "
        "(late joiners are not affected). If pressed together with ×2, ×4 applies; it works together with the bomb. "
        "It switches off by itself when the question is published.",
        "Действует на один вопрос: верный ответ даёт ×4 очков (частичный балл тоже ×4), неверный ответ — 0 как "
        "обычно, а у игрока, не ответившего до конца времени, обнуляются все очки в этой игре (опоздавших это не "
        "касается). Если нажато вместе с ×2, действует ×4; работает вместе с бомбой. Отключается сам при "
        "публикации вопроса.",
        "Bir soru için etkinleşir: doğru yanıt ×4 puan kazandırır (kısmi puan da ×4), yanlış yanıt her zamanki "
        "gibi 0 puandır, süre bitene kadar yanıt vermeyen oyuncunun bu oyundaki toplam puanı ise sıfırlanır (geç "
        "katılanlar etkilenmez). ×2 ile birlikte basılırsa ×4 geçerlidir; bomba ile birlikte çalışır. Soru "
        "yayımlandığında kendiliğinden kapanır.",
        "Gilt für eine Frage: Eine richtige Antwort bringt ×4 Punkte (Teilpunkte ebenfalls ×4), eine falsche "
        "Antwort wie üblich 0 Punkte, und wer bis zum Ablauf der Zeit nicht antwortet, verliert alle Punkte in "
        "diesem Spiel (später Beigetretene sind nicht betroffen). Zusammen mit ×2 gilt ×4; funktioniert zusammen "
        "mit der Bombe. Schaltet sich bei Veröffentlichung der Frage selbst ab.",
    ),
    ("django", _PM, "Bu sualda: düz cavab ×4, cavabsız qalan — bal sıfırlanır"): (
        "This question: correct answer ×4, no answer — score reset to zero",
        "В этом вопросе: верный ответ ×4, без ответа — очки обнуляются",
        "Bu soruda: doğru yanıt ×4, yanıtsız kalanın puanı sıfırlanır",
        "Diese Frage: richtige Antwort ×4, keine Antwort — Punkte auf null",
    ),
    ("django", _PM, "düz cavab ×4 xal"): (
        "correct answer ×4 points",
        "верный ответ ×4 очков",
        "doğru yanıt ×4 puan",
        "richtige Antwort ×4 Punkte",
    ),
    ("django", _PM, "1 oyunçu cavab vermədi — balı sıfırlandı"): (
        "1 player did not answer — score reset",
        "1 игрок не ответил — очки обнулены",
        "1 oyuncu yanıt vermedi — puanı sıfırlandı",
        "1 Spieler hat nicht geantwortet — Punkte zurückgesetzt",
    ),
    ("django", _PM, "{count} oyunçu cavab vermədi — balları sıfırlandı"): (
        "{count} players did not answer — scores reset",
        "Игроков без ответа: {count} — очки обнулены",
        "{count} oyuncu yanıt vermedi — puanları sıfırlandı",
        "{count} Spieler haben nicht geantwortet — Punkte zurückgesetzt",
    ),
    ("django", _PM, "Hamı cavab verdi — heç kim sıfırlanmadı"): (
        "Everyone answered — nobody was reset",
        "Ответили все — никто не обнулён",
        "Herkes yanıt verdi — kimse sıfırlanmadı",
        "Alle haben geantwortet — niemand wurde zurückgesetzt",
    ),
    ("django", _PM, "×4 xal!"): ("×4 points!", "×4 очков!", "×4 puan!", "×4 Punkte!"),
    ("django", _PM, "Cavab vermədiniz — balınız sıfırlandı"): (
        "You did not answer — your score was reset",
        "Вы не ответили — ваши очки обнулены",
        "Yanıt vermediniz — puanınız sıfırlandı",
        "Sie haben nicht geantwortet — Ihre Punkte wurden zurückgesetzt",
    ),
    ("django", _PM, "−{points} xal"): ("−{points} points", "−{points} очков", "−{points} puan", "−{points} Punkte"),
}


def _quote(text: str) -> str:
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    """Kataloqun sonuna mətn kimi əlavə edir (polib bütün faylı yenidən sardığı üçün işlədilmir)."""
    for domain in ("django",):
        for index, lang in enumerate(LOCALES):
            path = os.path.join(BASE, "locale", lang, "LC_MESSAGES", f"{domain}.po")
            with open(path, encoding="utf-8") as handle:
                text = handle.read()
            chunks = []
            for (dom, ctx, msgid), translations in STRINGS.items():
                head = f"msgctxt {_quote(ctx)}\nmsgid {_quote(msgid)}\n"
                if dom != domain or head in text:
                    continue
                msgstr = msgid if lang == "az" else translations[index - 1]
                flag = "#, python-format\n" if "%(" in msgid else ""
                chunks.append(f"\n{flag}{head}msgstr {_quote(msgstr)}\n")
            if not text.endswith("\n"):
                text += "\n"
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(text + "".join(chunks))
            subprocess.check_call(["msgfmt", "--check-format", "-o", path[:-3] + ".mo", path])
            print(f"{domain}/{lang}: +{len(chunks)}")


if __name__ == "__main__":
    main()
