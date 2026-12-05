/* journal_final_explain.js — «Yekun qiymət»: tələbə sətrinə klik «niyə bu bal?» dialoqunu açır (sahib 2026-12-05).
 *
 * Ad düyməsi (`data-ems-overlay-open`) onsuz da ems_ui/overlay.js ilə açılır (klaviatura yolu); bu fayl
 * sətrin QALAN hissəsinə klikləri də eyni dialoqa yönəldir. Sətrin içindəki digər düymə/keçidlər
 * (cəhd tarixçəsi və s.) öz işini görür. AJAX-safe: document-səviyyəli EMSDelegate, idempotent. */
(function (window) {
    "use strict";

    if (window.__jfxRowBound || !window.EMSDelegate) {
        return;
    }
    window.__jfxRowBound = true;

    window.EMSDelegate.on("click", "[data-jfx-row]", function (event, row) {
        var target = event.target;
        if (target && target.closest && target.closest("a, button, input, select, textarea, label, [data-ems-overlay-open]")) {
            return;
        }
        var selection = window.getSelection ? window.getSelection() : null;
        if (selection && String(selection).length) {
            return; // mətn seçilirsə dialoq açılmasın
        }
        if (window.EMSOverlay) {
            window.EMSOverlay.open(row.getAttribute("data-jfx-row"));
        }
    });
})(window);
