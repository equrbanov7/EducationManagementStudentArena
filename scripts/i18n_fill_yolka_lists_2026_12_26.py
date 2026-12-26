#!/usr/bin/env python3
"""Yolka otağı: sağ panelin yığılması, «Oyuncaq asanlar» və «Arzular» pəncərələri (2026-12-26) — en, ru, tr, de.

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "labs.yolka": {
        "Oyuncaq asanlar": ("Who hung ornaments", "Кто повесил игрушки", "Süs asanlar", "Wer Schmuck aufgehängt hat"),
        "Buraya köçür": ("Move here", "Перевесить сюда", "Buraya taşı", "Hierher hängen"),
        "Oyuncağın yeri": ("Ornament position", "Место игрушки", "Süsün yeri", "Platz des Schmucks"),
        "Oyuncağınızın yeri dəyişdi.": (
            "Your ornament has moved.",
            "Игрушка перевешена.",
            "Süsünüzün yeri değişti.",
            "Ihr Schmuck hängt jetzt woanders.",
        ),
        "Oyuncağınız yolkadadır. Yerini dəyişmək üçün onu tutub başqa budağa sürüşdürün — özü yadda qalır.": (
            "Your ornament is on the tree. To move it, drag it to another branch: it saves by itself.",
            "Ваша игрушка на ёлке. Чтобы перевесить, перетащите её на другую ветку: сохранится само.",
            "Süsünüz ağaçta. Yerini değiştirmek için onu tutup başka bir dala sürükleyin: kendiliğinden kaydedilir.",
            "Ihr Schmuck hängt am Baum. Ziehen Sie ihn auf einen anderen Zweig: Das wird automatisch gespeichert.",
        ),
        "Paneli gizlət": ("Hide panel", "Скрыть панель", "Paneli gizle", "Leiste ausblenden"),
        "Paneli aç": ("Show panel", "Показать панель", "Paneli göster", "Leiste einblenden"),
        "Ad qeyd olunmayıb": ("No name given", "Имя не указано", "Ad belirtilmemiş", "Kein Name angegeben"),
        "Yolkada hələ oyuncaq yoxdur.": (
            "There are no ornaments on the tree yet.",
            "На ёлке пока нет игрушек.",
            "Ağaçta henüz süs yok.",
            "Am Baum hängt noch kein Schmuck.",
        ),
        "Bu adla oyuncaq asan tapılmadı.": (
            "Nobody with this name has hung an ornament.",
            "С таким именем игрушку никто не вешал.",
            "Bu adla süs asan bulunamadı.",
            "Unter diesem Namen wurde kein Schmuck gefunden.",
        ),
        "{count} nəfər tapıldı": ("{count} found", "Найдено: {count}", "{count} kişi bulundu", "{count} gefunden"),
        "Yolkada göstər": ("Show on the tree", "Показать на ёлке", "Ağaçta göster", "Am Baum zeigen"),
        "Yüklənir…": ("Loading…", "Загрузка…", "Yükleniyor…", "Wird geladen…"),
        "Ad və ya soyad yazın": (
            "Type a first or last name",
            "Введите имя или фамилию",
            "Ad veya soyad yazın",
            "Vor- oder Nachnamen eingeben",
        ),
        "Daha çox göstər": ("Show more", "Показать ещё", "Daha fazla göster", "Mehr anzeigen"),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
