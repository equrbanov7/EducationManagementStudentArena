#!/usr/bin/env python3
"""Yolka: arzuları hamı oxuyur, yazanın adı görünmür (2026-12-26) — en, ru, tr, de.

Kataloqa yazan məntiq ``i18n_fill_exam_score_checks_2026_12_24.main``-dədir; təkrar işlətmək təhlükəsizdir.
"""

import i18n_fill_exam_score_checks_2026_12_24 as writer

ENTRIES = {
    "labs.yolka": {
        "Oyuncağınızı və adınızı hamı görür. Arzunuzu da hamı oxuya bilər, amma kimin yazdığı göstərilmir: bunu yalnız RİM rəhbəri görür.": (
            "Everyone sees your ornament and your name. Everyone can also read your wish, but not who wrote it: only the head of the Digital Development Centre sees that.",
            "Вашу игрушку и имя видят все. Желание тоже могут прочитать все, но автор не показывается: его видит только руководитель Центра цифрового развития.",
            "Süsünüzü ve adınızı herkes görür. Dileğinizi de herkes okuyabilir, ancak kimin yazdığı gösterilmez: bunu yalnızca Dijital Gelişim Merkezi başkanı görür.",
            "Ihren Schmuck und Ihren Namen sehen alle. Auch Ihren Wunsch können alle lesen, aber nicht, wer ihn geschrieben hat: Das sieht nur die Leitung des Zentrums für digitale Entwicklung.",
        ),
        "Bu arzunu əvvəl yazmısınız: onu hələ də yalnız siz və RİM rəhbəri oxuyur. Hamı oxusun istəyirsinizsə, mətni dəyişib saxlayın.": (
            "You wrote this wish earlier: only you and the head of the Digital Development Centre can still read it. To let everyone read it, change the text and save.",
            "Это желание вы написали раньше: его по-прежнему читаете только вы и руководитель Центра цифрового развития. Чтобы его увидели все, измените текст и сохраните.",
            "Bu dileği daha önce yazdınız: onu hâlâ yalnızca siz ve Dijital Gelişim Merkezi başkanı okuyor. Herkesin okumasını istiyorsanız metni değiştirip kaydedin.",
            "Diesen Wunsch haben Sie früher geschrieben: Ihn lesen weiterhin nur Sie und die Leitung des Zentrums für digitale Entwicklung. Damit alle ihn lesen können, ändern Sie den Text und speichern Sie.",
        ),
        "Adları yalnız siz görürsünüz, başqaları arzuları adsız oxuyur.": (
            "Only you see the names; others read the wishes without names.",
            "Имена видите только вы, остальные читают желания без имён.",
            "Adları yalnızca siz görürsünüz, diğerleri dilekleri adsız okur.",
            "Nur Sie sehen die Namen, andere lesen die Wünsche ohne Namen.",
        ),
        "Arzunu kimin yazdığı göstərilmir.": (
            "The author of a wish is not shown.",
            "Автор желания не показывается.",
            "Dileği kimin yazdığı gösterilmez.",
            "Wer einen Wunsch geschrieben hat, wird nicht angezeigt.",
        ),
        "Arzunuzu hamı oxuyacaq: nalayiq ifadəni çıxarın.": (
            "Everyone will read your wish: please remove the offensive wording.",
            "Ваше желание прочитают все: уберите непристойное выражение.",
            "Dileğinizi herkes okuyacak: uygunsuz ifadeyi çıkarın.",
            "Alle werden Ihren Wunsch lesen: Bitte entfernen Sie den anstößigen Ausdruck.",
        ),
    },
    "core.runtime_settings": {
        "Laboratoriyadakı yolka otağı və ana səhifədəki kiçik yolka (1 dekabr – 31 yanvar). Hər kəs bir oyuncaq asır; içindəki arzunu hamı adsız oxuyur, kimin yazdığını yalnız RİM rəhbəri görür. Söndürüləndə yolka heç kimdə görünmür, asılmış oyuncaqlar və arzular qalır.": (
            "The tree room in the laboratory and the small tree on the home page (1 December – 31 January). Everyone hangs one ornament; everyone reads the wishes without names, and only the head of the Digital Development Centre sees who wrote them. When switched off, nobody sees the tree; the ornaments and wishes are kept.",
            "Комната с ёлкой в лаборатории и маленькая ёлка на главной странице (1 декабря – 31 января). Каждый вешает одну игрушку; желания все читают без имён, автора видит только руководитель ЦЦР. При отключении ёлку никто не видит, игрушки и желания сохраняются.",
            "Laboratuvardaki ağaç odası ve ana sayfadaki küçük ağaç (1 Aralık – 31 Ocak). Herkes bir süs asar; dilekleri herkes adsız okur, kimin yazdığını yalnızca DGM başkanı görür. Kapatıldığında ağacı kimse görmez, asılan süsler ve dilekler kalır.",
            "Der Baumraum im Labor und der kleine Baum auf der Startseite (1. Dezember – 31. Januar). Jeder hängt einen Schmuck auf; die Wünsche lesen alle ohne Namen, den Verfasser sieht nur die Leitung des Zentrums für digitale Entwicklung. Ausgeschaltet sieht niemand den Baum; Schmuck und Wünsche bleiben erhalten.",
        ),
    },
}

if __name__ == "__main__":
    writer.ENTRIES = ENTRIES
    writer.main()
