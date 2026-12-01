/* =========================================================================
   Kabinet «Sorğular» bölməsi — yeni tabda açılan formadan qayıdanda yeniləmə (2026-12-02).

   Sahib: «Doldur» sorğu formasını YENİ TABDA açsın. İstifadəçi formanı doldurub kabinet
   tabına qayıdanda «Gözləyən» siyahısı / «Gözləyir: N» nişanı köhnə qalmasın deyə bölmə
   yenidən yüklənir: `EMSProfileLoadSection` (quiet, URL dəyişmir, yan menyu nişanlarını da
   təzələyir); bölmə AJAX ilə yüklənə bilmirsə və ya qabıq yoxdursa — `location.reload()`.
   Yalnız «Doldur» basılıbsa işləyir; başqa tablardan qayıdanda heç nə etmir.

   AJAX-SAFE: skript bölmə swap-ında yenidən icra oluna bilər — dinləyicilər bir dəfə
   bağlanır (`window.__emsSurveyInboxBound`), vəziyyət `window`-dadır.
   ========================================================================= */
(function (window, document) {
    "use strict";

    var SECTION = "surveys-inbox";
    var state = window.__emsSurveyInboxState || (window.__emsSurveyInboxState = { opened: false });

    function panel() {
        return document.querySelector('[data-profile-section-panel="' + SECTION + '"].is-active');
    }

    function refresh() {
        if (!state.opened || document.visibilityState === "hidden") {
            return;
        }
        state.opened = false;
        if (!panel()) {
            return; // istifadəçi artıq başqa bölmədədir
        }
        if (typeof window.EMSProfileLoadSection !== "function") {
            window.location.reload();
            return;
        }
        // Bölmə AJAX-safe siyahısında deyilsə (hazırda belədir) loader `false` qaytarır — onda
        // tarixçəyə yeni sətir yazmadan səhifə yenilənir (fallback `location.assign` yazardı).
        window.EMSProfileLoadSection(SECTION, window.location.href, {
            quiet: true,
            updateUrl: false,
            fallbackNavigation: false
        }).then(function (ok) {
            if (!ok) {
                window.location.reload();
            }
        });
    }

    function bind() {
        if (window.__emsSurveyInboxBound || !window.EMSDelegate) {
            return;
        }
        window.__emsSurveyInboxBound = true;
        window.EMSDelegate.on("click", "a[data-svi-fill]", function () {
            state.opened = true;
        });
        window.EMSDelegate.on("auxclick", "a[data-svi-fill]", function () {
            state.opened = true; // orta düymə ilə arxa tabda açılış
        });
        document.addEventListener("visibilitychange", refresh);
        window.addEventListener("focus", refresh);
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    } else {
        document.addEventListener("DOMContentLoaded", bind);
    }
})(window, document);
