/* Dərs modalının «SAAT» seçimi — yalnız 1, 2 və «Passiv · 1/2» (sahib 2026-11-15).
 *
 * 3 / 4 (və «Passiv · 3/4») variantları şablonda GİZLİ qalır (`data-jd-hours-legacy`): yeni dərsdə görünmür, server də
 * yeni / saatı dəyişən dərsdə 1..2 qəbul edir (journal_activation.MAX_LESSON_HOURS). Mövcud 3–4 saatlıq dərs
 * redaktə olunanda (journal_grid_lesson_modal.js dəyəri artıq seçib) yalnız HƏMİN variant görünür — müəllim saatı
 * dəyişməsə server onu yoxlamır, mövzu / tip düzəlişi xətasız keçir.
 *
 * Qoşulma: `jd:lesson-modal-open` (detail = redaktə datası, yeni dərsdə null) — document-də, bir dəfə; CSP/AJAX-safe.
 */
(function () {
    "use strict";

    var MODAL = "[data-jd-lesson-modal]";
    var DEFAULT_HOURS = "2";

    /** Gizli köhnə variant yalnız öz dərsinin redaktəsində görünür; yeni dərsdə seçili qalıbsa `fallback`-a qayıdır. */
    function syncSelect(select, attribute, editing, fallback) {
        if (!select) return;
        var current = select.value;
        Array.prototype.forEach.call(select.querySelectorAll("option[" + attribute + "]"), function (option) {
            var show = editing && option.value === current;
            if (option.hidden === show) option.hidden = !show;
        });
        var selected = select.options[select.selectedIndex];
        if (!editing && selected && selected.hasAttribute(attribute) && fallback) {
            select.value = fallback;
            select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        if (window.EMSBootstrapSelect && typeof window.EMSBootstrapSelect.refresh === "function") {
            window.EMSBootstrapSelect.refresh(select);
        }
    }

    function sync(event) {
        var modal = event.target;
        if (!modal || !modal.matches || !modal.matches(MODAL)) return;
        var editing = Boolean(event.detail);
        syncSelect(modal.querySelector("[data-jd-lesson-hours]"), "data-jd-hours-legacy", editing, DEFAULT_HOURS);
        // «DƏRS TİPİ» (sahib 2026-12-24): fənndə olmayan növ (`data-jd-kind-legacy`) yeni dərsdə seçilmir.
        var kind = modal.querySelector("select[data-jd-lesson-kind]");
        var own = kind && kind.querySelector("option:not([data-jd-kind-legacy])");
        syncSelect(kind, "data-jd-kind-legacy", editing, own ? own.value : "");
    }

    function bind() {
        document.addEventListener("jd:lesson-modal-open", sync);
    }

    if (window.EMSReady && typeof window.EMSReady.once === "function") {
        window.EMSReady.once("jd-lesson-hours", bind);
    } else {
        bind();
    }
})();
