/* Jurnal bir yerdən yazılır (sahib 2026-12-25) — server: apps/registrar/journal_sheet.py.

   Eyni müəllim jurnalı başqa yerdə (başqa kompüter, telefon, brauzer) açıb orada yazıbsa, bu KÖHNƏ səhifənin yazısı
   409 `moved` ilə rədd olunur. Avtomatik yazı (journal_grid_autosave.js) və seyf (journal_unsent.js) bunu
   `jd:autosave-refused` (detail.code === "moved") hadisəsi ilə bildirir; burada səhifə örtülür, `.jd-page` inert olur
   (daha heç nə yazılmasın) və «Burada davam et» səhifəni təzə məlumatla açır. Müəllim oxumasa da səhifə bir neçə
   saniyəyə özü yenilənir — açıq pəncərə və ya göndərilməmiş forma (dərs pəncərəsi, kurs işi) yoxdursa.
   Bu səhifədə yazılan xanalar itmir: seyfdədir (və serverdə «Yazılmamış qeydlər»dədir), yeniləndikdən sonra ekrana
   qayıdır və özü göndərilir. Ona görə bu vəziyyətdə brauzerin «Səhifəni tərk edirsiniz?» sualı çıxmır — yalnız seyf
   işləmirsə və ya göndərilməmiş başqa forma varsa çıxır; müəllim sualda «qal» desə düymə yenə işləyir.
   BRAUZER NİŞANI: eyni brauzer «başqa yer» deyil (yenilənən səhifənin gec çatan çıxış göndərişi yeni səhifəni
   dayandırmasın) — localStorage-dəki sabit təsadüfi nişan formaların `sheet_place` sahəsinə yazılır.
   Markup + mətn: registrar/partials/_jd_sheet_moved.html. CSP: inline yoxdur. */
(function () {
    "use strict";

    if (window.EMSJournalSheetMoved) return;

    var RELOAD_MS = 8000;
    var RECHECK_MS = 2000;
    var PLACE_KEY = "jdPlace";
    var state = { shown: false, timer: 0 };

    // Brauzerin sabit nişanı; yaddaş bağlıdırsa «» (server yalnız vərəq qaydası ilə işləyir).
    function place() {
        try {
            var id = window.localStorage.getItem(PLACE_KEY) || "";
            if (!/^[a-z0-9]{8,40}$/.test(id)) {
                id = "";
                while (id.length < 20) id += Math.floor(Math.random() * 36).toString(36);
                window.localStorage.setItem(PLACE_KEY, id);
            }
            return id;
        } catch (err) {
            return "";
        }
    }

    function stamp() {
        var id = place();
        Array.prototype.forEach.call(document.querySelectorAll("input[data-jd-sheet-place]"), function (field) {
            field.value = id;
        });
    }

    // Yazılan xanalar seyfdədir (yaddaşa sığıb) — səhifəni yeniləmək heç nə itirmir.
    function kept() {
        var safe = window.EMSJournalUnsent;
        return !!safe && safe.enabled() && !safe.failed();
    }

    function dirty() {
        var guard = window.EMSJournalFormGuard;
        return !!guard && guard.dirty();
    }

    function box() {
        return document.querySelector("[data-jd-sheet-moved]");
    }

    // Göndərilməmiş forma və ya açıq pəncərə — avtomatik yenilənmə onu silməsin (müəllim düyməni özü basır).
    function busy() {
        if (dirty() || !kept()) return true; // seyf işləmirsə brauzer çıxışda soruşacaq — müəllim düyməni özü basır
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
        place: place,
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
        // Düymə bağlanmır: brauzerin çıxış sualında «qal» seçilsə səhifə örtülü qalır və yenidən basmaq olur.
        window.clearTimeout(state.timer);
        api.reload();
    });
    // Köhnə səhifənin yazısı onsuz da dayanıb və xanalar seyfdədir: avtomatik yazının «yazılmamış xana var» sualı
    // (journal_grid_autosave.js `atRisk`) və çıxış göndərişi burada lazım deyil. `capture` — onlardan ƏVVƏL işləyir.
    window.addEventListener(
        "beforeunload",
        function (event) {
            if (state.shown && kept() && !dirty()) event.stopImmediatePropagation();
        },
        true
    );
    if (window.EMSReady) window.EMSReady(stamp);
    else stamp();
})();
