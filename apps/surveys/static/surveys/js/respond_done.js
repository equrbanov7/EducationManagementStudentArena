/* =========================================================================
   Sorğu «Təşəkkür» səhifəsi (sahib 2026-12-09): cavab qəbul olundu — formanın bu cihazdakı
   nüsxəsi (`respond.js`, localStorage; köhnə anonim qaralama — sessionStorage) silinir.
   Açar şablondan gəlir (`data-svr-done`), serverə heç nə göndərilmir.

   AJAX-SAFE: EMSReady (idempotent, null-safe).
   ========================================================================= */
(function (window, document) {
    "use strict";

    function forget(store, key) {
        try {
            window[store].removeItem(key);
        } catch (error) {
            /* saxlama bloklanıb — silinəcək nüsxə də yoxdur */
        }
    }

    function init() {
        var node = document.querySelector("[data-svr-done]");
        var key = node ? node.getAttribute("data-svr-done") : "";
        if (!key) {
            return;
        }
        forget("localStorage", key);
        forget("sessionStorage", key);
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(init);
    } else {
        document.addEventListener("DOMContentLoaded", init);
    }
})(window, document);
