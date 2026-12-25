/* Jurnal bir yerdən yazılır (sahib 2026-12-25) — server: apps/registrar/journal_sheet.py.

   Eyni müəllim jurnalı başqa yerdə (başqa kompüter, telefon, brauzer) açıb orada yazıbsa, bu KÖHNƏ səhifənin yazısı
   409 `moved` ilə rədd olunur. Avtomatik yazı (journal_grid_autosave.js) və seyf (journal_unsent.js) bunu
   `jd:autosave-refused` (detail.code === "moved") hadisəsi ilə bildirir; burada səhifə örtülür, `.jd-page` inert olur
   (daha heç nə yazılmasın) və «Burada davam et» səhifəni təzə məlumatla açır. Müəllim oxumasa da səhifə bir neçə
   saniyəyə özü yenilənir — açıq pəncərə və ya göndərilməmiş forma (dərs pəncərəsi, kurs işi) yoxdursa.
   Bu səhifədə yazılan xanalar itmir: seyfdədir, yeniləndikdən sonra ekrana qayıdır və özü göndərilir.
   Markup + mətn: registrar/partials/_jd_sheet_moved.html. CSP: inline yoxdur. */
(function () {
    "use strict";

    if (window.EMSJournalSheetMoved) return;

    var RELOAD_MS = 8000;
    var RECHECK_MS = 2000;
    var state = { shown: false, timer: 0 };

    function box() {
        return document.querySelector("[data-jd-sheet-moved]");
    }

    // Göndərilməmiş forma və ya açıq pəncərə — avtomatik yenilənmə onu silməsin (müəllim düyməni özü basır).
    function busy() {
        var guard = window.EMSJournalFormGuard;
        if (guard && guard.dirty()) return true;
        if (document.documentElement.classList.contains("ems-modal-open")) return true;
        return Array.prototype.some.call(document.querySelectorAll(".jd-modal, [aria-modal='true'], dialog[open]"), function (el) {
            return !el.closest("[hidden]") && !el.closest("[data-jd-sheet-moved], .jd-idle");
        });
    }

    function auto() {
        if (!state.shown) return;
        if (busy()) {
            state.timer = window.setTimeout(auto, RECHECK_MS);
            return;
        }
        api.reload();
    }

    function show() {
        var el = box();
        if (!el || state.shown) return;
        state.shown = true;
        el.hidden = false;
        document.documentElement.classList.add("jd-sheet-moved-locked");
        Array.prototype.forEach.call(document.querySelectorAll(".jd-page"), function (page) {
            page.inert = true; // klaviatura ilə də yazılmasın
        });
        var button = el.querySelector("[data-jd-sheet-moved-reload]");
        if (button) button.focus({ preventScroll: true });
        state.timer = window.setTimeout(auto, RELOAD_MS);
    }

    var api = {
        state: state,
        show: show,
        reload: function () {
            window.location.reload();
        },
    };
    window.EMSJournalSheetMoved = api;

    // Forma hadisəsi `document`ə qalxır; seyf birbaşa `document`də verir. Dinləyici bir dəfə qoşulur (AJAX-safe).
    document.addEventListener("jd:autosave-refused", function (event) {
        if (event.detail && event.detail.code === "moved") show();
    });
    document.addEventListener("click", function (event) {
        var button = event.target && event.target.closest ? event.target.closest("[data-jd-sheet-moved-reload]") : null;
        if (!button) return;
        button.disabled = true;
        window.clearTimeout(state.timer);
        api.reload();
    });
})();
