/* ═══════════════════════════════════════════════════════════════════════════
   Jurnal — «TƏQVİM PLANI — MÖVZULAR» paneli açılıb-bağlanan sidebar (sahib 2026-12-10)
   ───────────────────────────────────────────────────────────────────────────
   `[data-jd-topics-toggle]` kliki `[data-jd-topics-split]`-ə `.is-topics-collapsed`
   qoyur/götürür; vəziyyət istifadəçiyə görə localStorage-da saxlanılır (açar
   `data-jd-topics-store`). Defolt: açıq. Görünüş journal_topics_sidebar.css-dədir.
   En dəyişəndən sonra `resize` hadisəsi göndərilir — üfüqi scroll oxları
   (sticky_hscroll.js) və yapışqan başlıq (journal_sticky_head.js) yenidən ölçür.
   Klikdə keçid yumşaqdır (sahib 2026-12-15): hərəkət vaxtı `.is-topics-moving` qoyulur, bitəndə
   götürülür. Səhifə açılışında, dar ekranda və «hərəkəti azalt» seçimində keçid yoxdur.
   AJAX-safe: EMSReady (idempotent) + EMSDelegate. CSP: inline kod yoxdur.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    "use strict";

    var SPLIT = "[data-jd-topics-split]";
    var TOGGLE = "[data-jd-topics-toggle]";
    var COLLAPSED = "is-topics-collapsed";
    var MOVING = "is-topics-moving";
    var MOVE_MS = 300; // CSS keçidi .28s + ehtiyat

    function readState(key) {
        try {
            return window.localStorage.getItem(key) === "1";
        } catch (e) {
            return false;
        }
    }

    function writeState(key, collapsed) {
        try {
            if (collapsed) {
                window.localStorage.setItem(key, "1");
            } else {
                window.localStorage.removeItem(key);
            }
        } catch (e) {
            /* localStorage bağlıdır (gizli rejim) — vəziyyət yalnız bu səhifədə qalır. */
        }
    }

    function apply(split, collapsed) {
        split.classList.toggle(COLLAPSED, collapsed);
        var btn = split.querySelector(TOGGLE);
        if (!btn) {
            return;
        }
        var label = collapsed ? btn.dataset.labelExpand : btn.dataset.labelCollapse;
        btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
        if (label) {
            btn.setAttribute("aria-label", label);
            btn.setAttribute("title", label);
        }
    }

    function matches(query) {
        return typeof window.matchMedia === "function" && window.matchMedia(query).matches;
    }

    function slide(split, collapsed) {
        if (!matches("(min-width: 1101px)") || matches("(prefers-reduced-motion: reduce)")) {
            apply(split, collapsed);
            notifyResize();
            return;
        }
        window.clearTimeout(split.jdTopicsTimer);
        split.classList.add(MOVING);
        void split.offsetWidth; // başlanğıc vəziyyət çəkilsin — gizli siyahıdan keçid buradan başlayır
        apply(split, collapsed);
        split.jdTopicsTimer = window.setTimeout(function () {
            split.classList.remove(MOVING);
            notifyResize();
        }, MOVE_MS);
    }

    function notifyResize() {
        window.requestAnimationFrame(function () {
            window.dispatchEvent(new Event("resize"));
        });
    }

    window.EMSReady(function () {
        document.querySelectorAll(SPLIT).forEach(function (split) {
            var store = split.dataset.jdTopicsStore;
            if (!store || split.dataset.jdTopicsReady === "1") {
                return;
            }
            split.dataset.jdTopicsReady = "1";
            if (readState(store)) {
                apply(split, true);
                notifyResize();
            }
        });
    });

    window.EMSDelegate.on("click", TOGGLE, function (event, btn) {
        var split = btn.closest(SPLIT);
        if (!split) {
            return;
        }
        event.preventDefault();
        var collapsed = !split.classList.contains(COLLAPSED);
        slide(split, collapsed);
        writeState(split.dataset.jdTopicsStore, collapsed);
    });
})();
