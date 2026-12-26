#!/usr/bin/env python3
"""Yolka: RİM rəhbəri uyğunsuz arzunu gizlədir (2026-12-26) — en, ru, tr, de.

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "labs.yolka": {
        "Hamıdan gizlət": ("Hide from everyone", "Скрыть от всех", "Herkesten gizle", "Für alle ausblenden"),
        "Yenidən göstər": ("Show again", "Показать снова", "Yeniden göster", "Wieder anzeigen"),
        "Gizlədilib: bunu yalnız siz və yazan görür.": (
            "Hidden: only you and the author see it.",
            "Скрыто: видите только вы и автор.",
            "Gizlendi: bunu yalnızca siz ve yazan görür.",
            "Ausgeblendet: Das sehen nur Sie und die verfassende Person.",
        ),
        "Bu arzu əvvəlki qayda ilə yazılıb: hamıya göstərilmir.": (
            "This wish was written under the earlier rule: it is not shown to everyone.",
            "Это желание написано по прежнему правилу: всем оно не показывается.",
            "Bu dilek önceki kurala göre yazıldı: herkese gösterilmez.",
            "Dieser Wunsch wurde nach der früheren Regel geschrieben: Er wird nicht allen angezeigt.",
        ),
        "RİM rəhbəri arzunuzu ümumi siyahıdan gizlədib: onu yalnız siz və o görür.": (
            "The head of the Digital Development Centre has hidden your wish from the shared list: only you and they can see it.",
            "Руководитель Центра цифрового развития скрыл ваше желание из общего списка: его видите только вы и руководитель.",
            "Dijital Gelişim Merkezi başkanı dileğinizi ortak listeden gizledi: onu yalnızca siz ve başkan görür.",
            "Die Leitung des Zentrums für digitale Entwicklung hat Ihren Wunsch aus der gemeinsamen Liste ausgeblendet: Ihn sehen nur Sie und die Leitung.",
        ),
        "Arzunu yalnız RİM rəhbəri gizlədə bilər.": (
            "Only the head of the Digital Development Centre can hide a wish.",
            "Скрыть желание может только руководитель Центра цифрового развития.",
            "Dileği yalnızca Dijital Gelişim Merkezi başkanı gizleyebilir.",
            "Nur die Leitung des Zentrums für digitale Entwicklung kann einen Wunsch ausblenden.",
        ),
        "Bu arzu artıq yolkada yoxdur.": (
            "This wish is no longer on the tree.",
            "Этого желания на ёлке уже нет.",
            "Bu dilek artık ağaçta yok.",
            "Dieser Wunsch hängt nicht mehr am Baum.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
