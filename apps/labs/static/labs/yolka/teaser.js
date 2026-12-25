/* Ana səhifədəki «Yeni il yolkası» bloku: asılmış oyuncaqları kiçik yolkada çəkir və qarı YALNIZ blokun içində
   yağdırır. AJAX-safe: blok hər swap-da yenidən gələ bilər — hər nüsxə bir dəfə bağlanır (`data-yolka-bound`),
   qar kətan səhifədən çıxanda özü dayanır (EMSYolka.snow). */
(function (window, document) {
    "use strict";

    function bind(root) {
        var Y = window.EMSYolka;
        if (!Y || root.dataset.yolkaBound === "1") return;
        root.dataset.yolkaBound = "1";
        var node = root.querySelector("#yolka-teaser-scene"), scene = null;
        try { scene = node ? JSON.parse(node.textContent) : null; } catch (err) { scene = null; }
        var canvas = root.querySelector("[data-teaser-ornaments]");
        if (scene && canvas) {
            var paint = function () { if (canvas.isConnected) Y.paint(canvas, scene, scene.mine, scene.mine); };
            paint();
            if (window.ResizeObserver) new window.ResizeObserver(paint).observe(canvas);
        }
        Y.snow(root.querySelector("[data-teaser-snow]"), {count: 26, alpha: 0.75, size: 2.4});
    }

    function boot() {
        document.querySelectorAll("[data-yolka-teaser]").forEach(bind);
    }

    if (window.__emsYolkaTeaser) return boot();
    window.__emsYolkaTeaser = true;
    if (window.EMSReady) window.EMSReady(boot);
    else if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
    else boot();
})(window, document);
