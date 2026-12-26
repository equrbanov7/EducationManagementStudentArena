/* «Qış rejimi» — hər kəs bayram görünüşünü (ana səhifədəki yolka və qar) özü üçün söndürüb yandırır.
   Seçim bu brauzerdə, istifadəçinin öz adına kukidə saxlanır: söndürüləndə server bloku ümumiyyətlə hazırlamır.
   AJAX-safe: hadisə sənədə bir dəfə bağlanır. */
(function (window, document) {
    "use strict";
    if (window.__emsYolkaWinter) return;
    window.__emsYolkaWinter = true;

    function apply(on) {
        document.documentElement.classList.toggle("yk-winter-off", !on);
        document.querySelectorAll("[data-winter-toggle]").forEach(function (b) { b.setAttribute("aria-checked", on ? "true" : "false"); });
    }
    function save(name, on) {
        var secure = window.location.protocol === "https:" ? "; Secure" : "";
        document.cookie = name + "=" + (on ? "" : "off") + "; path=/; SameSite=Lax; max-age=" + (on ? 0 : 60 * 60 * 24 * 120) + secure;
    }
    document.addEventListener("click", function (event) {
        var button = event.target.closest && event.target.closest("[data-winter-toggle]");
        if (!button) return;
        event.preventDefault();
        var on = button.getAttribute("aria-checked") !== "true";
        save(button.dataset.winterToggle, on);
        apply(on);
        // Söndürülmüş halda açılan ana səhifədə yolka yoxdur — yandıranda səhifə yenilənir.
        if (on && document.querySelector("[data-yolka-home]:not(:has([data-yolka-teaser]))")) window.location.reload();
    });
    function boot() {
        var button = document.querySelector("[data-winter-toggle]");
        if (button) apply(button.getAttribute("aria-checked") === "true");
    }
    if (window.EMSReady) window.EMSReady(boot);
    else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
})(window, document);
