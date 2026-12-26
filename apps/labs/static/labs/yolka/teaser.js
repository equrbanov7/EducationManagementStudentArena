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
        var tree = root.querySelector("[data-teaser-tree]"), tip = root.querySelector("[data-tip]");
        if (scene && tree && tip) {
            tree.addEventListener("pointermove", function (event) {
                var box = tree.getBoundingClientRect(), k = Y.GRID / box.width;
                var item = Y.find(scene, (event.clientX - box.left) * k, (event.clientY - box.top) * k, 40);
                Y.label(tree, tip, item && item[4] ? item : null, item && item[4]);
            });
            tree.addEventListener("pointerleave", function () { tip.hidden = true; });
        }
        Y.snow(root.querySelector("[data-teaser-snow]"), {count: 34, alpha: 0.8, size: 2.9});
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
