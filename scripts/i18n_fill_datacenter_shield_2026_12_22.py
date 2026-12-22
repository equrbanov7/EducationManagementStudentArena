#!/usr/bin/env python3
"""Data mərkəzi IP-si qaydası (sahib 2026-12-22) — «Sistem tənzimləmələri» açarının iki mətni + tr/de eyni sözlər.

Yalnız yeni msgid-ləri əlavə edir; tr/de-də mənbə ilə eyni qalan 6 qısa mətnin tərcüməsini düzəldir. Təkrar işlətmək təhlükəsizdir.
"""

import json
from pathlib import Path

import polib

BASE = Path(__file__).resolve().parents[1]
LANGS = ("az", "en", "ru", "tr", "de")
CTX = "core.runtime_settings"
TITLE = "Data mərkəzi IP-lərini ilk şübhəli hadisədə blokla"
HELP = (
    "Yandırılanda bulud/hostinq serverlərindən (AWS, Google Cloud, Azure, Hetzner və s.) gələn ünvan "
    "ilk şübhəli sorğuda (kəşfiyyat skanı, zərərli sorğu, «admin» girişi, parol çiləmə) dərhal müvəqqəti "
    "bloklanır. Adi sorğular (məs. VPN ilə daxil olan tələbə) bloklanmır; universitet şəbəkəsi heç vaxt "
    "bloklanmır. Söndürüləndə belə ünvanlar da adi xal qaydası ilə yoxlanır."
)
NEW = {
    TITLE: {
        "en": "Block data-centre IPs on the first suspicious event",
        "ru": "Блокировать IP дата-центров при первом подозрительном событии",
        "tr": "Veri merkezi IP'lerini ilk şüpheli olayda engelle",
        "de": "Rechenzentrums-IPs beim ersten verdächtigen Ereignis sperren",
    },
    HELP: {
        "en": "When on, an address from cloud/hosting servers (AWS, Google Cloud, Azure, Hetzner, etc.) is "
        "temporarily blocked at once on its first suspicious request (reconnaissance scan, malicious request, "
        "«admin» sign-in, password spraying). Ordinary requests (e.g. a student connecting via VPN) are not "
        "blocked; the university network is never blocked. When off, such addresses follow the usual points rule.",
        "ru": "Если включено, адрес с облачных/хостинговых серверов (AWS, Google Cloud, Azure, Hetzner и др.) "
        "сразу временно блокируется при первом подозрительном запросе (разведывательное сканирование, вредоносный "
        "запрос, вход как «admin», перебор паролей). Обычные запросы (например, студент через VPN) не блокируются; "
        "сеть университета никогда не блокируется. Если выключено, такие адреса проверяются по обычному правилу баллов.",
        "tr": "Açıkken bulut/barındırma sunucularından (AWS, Google Cloud, Azure, Hetzner vb.) gelen adres ilk "
        "şüpheli istekte (keşif taraması, zararlı istek, «admin» girişi, parola püskürtme) hemen geçici olarak "
        "engellenir. Normal istekler (ör. VPN ile bağlanan öğrenci) engellenmez; üniversite ağı asla engellenmez. "
        "Kapalıyken bu adresler de olağan puan kuralıyla denetlenir.",
        "de": "Wenn aktiviert, wird eine Adresse von Cloud-/Hosting-Servern (AWS, Google Cloud, Azure, Hetzner usw.) "
        "beim ersten verdächtigen Request (Erkundungsscan, schädlicher Request, «admin»-Anmeldung, Passwort-Spraying) "
        "sofort vorübergehend gesperrt. Normale Requests (z. B. Studierende über VPN) werden nicht gesperrt; das "
        "Universitätsnetz wird nie gesperrt. Wenn deaktiviert, gilt für solche Adressen die übliche Punkteregel.",
    },
}
FIX = {
    "tr": {
        ("monitoring.ipblocks", "+{count} daha"): "+{count} tane daha",
        ("monitoring.ipblocks", "24 saat"): "Son 24 saat",
        ("monitoring.ipblocks", "Alıcı: {person}"): "Gönderilen kişi: {person}",
        ("monitoring.ipblocks", "Sıfırla"): "Temizle",
        ("accounts.rim.modal", "Sıfırla"): "Sıfırlamayı yap",
    },
    "de": {("monitoring.ipblocks", "Aktiv"): "Aktiv (gesperrt)"},
}


def quote(text):
    return json.dumps(text, ensure_ascii=False)


def fill():
    counts = {}
    for lang in LANGS:
        path = BASE / "locale" / lang / "LC_MESSAGES" / "django.po"
        po = polib.pofile(path)
        changed = 0
        for (ctx, msgid), value in FIX.get(lang, {}).items():
            entry = po.find(msgid, msgctxt=ctx)
            if entry is not None and entry.msgstr == msgid:
                entry.msgstr = value
                changed += 1
        if changed:
            po.save(str(path))
        existing = {(e.msgctxt or "", e.msgid) for e in polib.pofile(path) if not e.obsolete}
        blocks = []
        for msgid, translations in NEW.items():
            if (CTX, msgid) in existing:
                continue
            value = msgid if lang == "az" else translations[lang]
            blocks.append(
                "\n".join(["msgctxt " + quote(CTX), "msgid " + quote(msgid), "msgstr " + quote(value)]) + "\n"
            )
        if blocks:
            with path.open("a", encoding="utf-8") as handle:
                handle.write("\n" + "\n".join(blocks))
        counts[lang] = {"added": len(blocks), "fixed": changed}
    print(json.dumps(counts, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    fill()
