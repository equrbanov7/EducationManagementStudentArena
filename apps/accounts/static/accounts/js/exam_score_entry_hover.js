/*
 * exam_score_entry_hover.js — bal ekranının cədvəl sətirlərində hover vurğusu (sahib 2026-12-13, 9-cu tələb).
 *
 * NİYƏ JS? Hover əvvəl saf CSS `:hover` idi, amma Chromium-da sticky ad sütunu + `background-color` keçidi ilə
 * sürətli siçan hərəkətində / scroll-da `:hover` boyanması İLİŞİB qalırdı: sol sticky th təzələnir, sağ sürüşən
 * td-lər köhnə boyama ilə qalır (eyni anda bir neçə sətir mavi — sahibin skrinşotu). Həll: TƏK delegated dinləyici,
 * eyni anda MAKSİMUM 1 sətirdə `is-row-hover` sinfi; yeni sətrə keçəndə əvvəlki HƏMİŞƏ təmizlənir, cədvəldən
 * çıxanda / scroll-da / pəncərə blur-da hamısı təmizlənir. Fokus vurğusu (`:focus-within`) AYRICA CSS-dədir —
 * hover ilə qarışmır.
 *
 * CSP: inline yoxdur. AJAX-safe: dinləyicilər `document`/`window`-a BİR dəfə bağlanır (idempotent `window` bayrağı);
 * sətirlər `data-ese-row` ilə delegasiya olunur, ona görə panel SPA ilə dəyişəndə yenidən bağlamaq lazım deyil.
 */
(function (window, document) {
    "use strict";

    if (window.__emsEseHoverBound) {
        return;
    }
    window.__emsEseHoverBound = true;

    var current = null;

    function clear() {
        if (current) {
            current.classList.remove("is-row-hover");
            current = null;
        }
    }

    function set(row) {
        if (row === current) {
            return;
        }
        clear(); // invariant: eyni anda ən çox 1 vurğulanmış sətir
        if (row) {
            row.classList.add("is-row-hover");
            current = row;
        }
    }

    // Siçan hara gəlirsə (bubbling `pointerover`): bal ekranının bir sətridirsə onu vurğula; sətirdən kənardırsa
    // (və ya başqa yerdədirsə) təmizlə. `pointerover` yeni elementə girəndə işə düşür — «mouseleave itdi» problemi
    // yaranmır, çünki hər hərəkətdə cari sətir yenidən hesablanır.
    document.addEventListener(
        "pointerover",
        function (event) {
            var target = event.target;
            if (!target || !target.closest) {
                clear();
                return;
            }
            var row = target.closest("[data-ese-row]");
            if (row && target.closest("[data-ese-root]")) {
                set(row);
            } else {
                clear();
            }
        },
        true
    );

    // Scroll (üfüqi/şaquli) hover-i desinxron edə bilər — hər scroll-da təmizlə (capture: konteyner scroll-u da tutur).
    document.addEventListener("scroll", clear, true);
    // Pəncərə fokusu gedəndə (tab dəyişmə və s.) ilişib qalmasın.
    window.addEventListener("blur", clear);
})(window, document);
