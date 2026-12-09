/* ═══════════════════════════════════════════════════════════════════════════
   Jurnal — «TƏQVİM PLANI — MÖVZULAR» paneli açılıb-bağlanan sidebar (sahib 2026-12-10)
   ───────────────────────────────────────────────────────────────────────────
   `[data-jd-topics-toggle]` kliki `[data-jd-topics-split]`-ə `.is-topics-collapsed`
   qoyur/götürür; vəziyyət istifadəçiyə görə localStorage-da saxlanılır (açar
   `data-jd-topics-store`). Defolt: açıq. Görünüş journal_topics_sidebar.css-dədir.
   En dəyişəndən sonra `resize` hadisəsi göndərilir — üfüqi scroll oxları
   (sticky_hscroll.js) və yapışqan başlıq (journal_sticky_head.js) yenidən ölçür.
   AJAX-safe: EMSReady (idempotent) + EMSDelegate. CSP: inline kod yoxdur.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
    "use strict";

    var SPLIT = "[data-jd-topics-split]";
    var TOGGLE = "[data-jd-topics-toggle]";
    var COLLAPSED = "is-topics-collapsed";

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
        apply(split, collapsed);
        writeState(split.dataset.jdTopicsStore, collapsed);
        notifyResize();
    });
})();
