/*
 * courses/js/resource_embed.js — kurs video dərsləri: kliklə yüklənən YouTube / Vimeo oynadıcısı (2026-12-03).
 *
 * `[data-resource-embed-play]` basılanda konteynerin `data-embed-src`-i (serverdə tanınmış ID-dən qurulub,
 * youtube-nocookie / player.vimeo) ilə iframe qurulur. Səhifə açılarkən üçüncü tərəf oynadıcısı yüklənmir.
 * AJAX-safe: document səviyyəsində bir dəfə bağlanır.
 */
(function () {
    "use strict";

    if (window.__emsResourceEmbed) {
        return;
    }
    window.__emsResourceEmbed = true;

    var ALLOWED = /^https:\/\/(www\.youtube-nocookie\.com\/embed\/|player\.vimeo\.com\/video\/)/;

    document.addEventListener("click", function (event) {
        var target = event.target instanceof Element ? event.target : null;
        var button = target && target.closest("[data-resource-embed-play]");
        if (!button) {
            return;
        }
        var box = button.closest("[data-resource-embed]");
        var src = box ? box.getAttribute("data-embed-src") || "" : "";
        if (!ALLOWED.test(src)) {
            return;
        }
        event.preventDefault();
        var frame = document.createElement("iframe");
        frame.className = "cd-embed__frame";
        frame.src = src;
        frame.title = box.getAttribute("data-embed-title") || "Video";
        frame.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen";
        frame.allowFullscreen = true;
        frame.referrerPolicy = "strict-origin-when-cross-origin";
        frame.loading = "eager";
        box.classList.add("is-playing");
        box.replaceChildren(frame);
        frame.focus();
    });
})();
