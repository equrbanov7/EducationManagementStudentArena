/* =========================================================================
   Sorğu qurucusu — «Ayarlar»: sorğu linkini kopyala (sahib 2026-12-08).

   «Ayarlar hissəsinə sorğu linkini kopyala yeri olsun, görünürdə yuxarıda.»

   * Blok: `[data-svb-share]` — tam URL serverdə qurulur, readonly `[data-svb-share-url]` sahəsindədir.
   * «Kopyala» (`[data-svb-share-copy]`): `navigator.clipboard.writeText`; alınmasa (təhlükəsiz kontekst
     yoxdur, icazə rədd edildi) sahə seçilir və `document.execCommand("copy")` sınanır. O da alınmasa link
     seçili qalır və istifadəçiyə əl ilə kopyalamaq deyilir.
   * Nəticə `[data-svb-share-status]`-da (role=status) qısa müddət görünür. Mətnlər blokun data-* atributlarındadır.
   * Sahəyə klik — bütün link seçilir.

   AJAX-SAFE: yalnız EMSDelegate (document üzərində) — redaktor XHR ilə dəyişəndə də işləyir.
   ========================================================================= */
(function (window, document) {
    "use strict";

    var HIDE_AFTER_MS = 2500;
    var timers = new WeakMap();

    function selectAll(input) {
        try {
            input.focus();
            input.select();
            input.setSelectionRange(0, input.value.length);
        } catch (error) {
            // Bəzi brauzerlər readonly sahədə setSelectionRange-i rədd edir — select() kifayətdir.
        }
    }

    function legacyCopy(input) {
        selectAll(input);
        try {
            return Boolean(document.execCommand && document.execCommand("copy"));
        } catch (error) {
            return false;
        }
    }

    function report(block, ok) {
        var status = block.querySelector("[data-svb-share-status]");
        if (!status) {
            return;
        }
        status.textContent = block.getAttribute(ok ? "data-copied" : "data-failed") || "";
        status.classList.toggle("is-ok", ok);
        status.classList.toggle("is-error", !ok);
        status.hidden = false;
        var previous = timers.get(block);
        if (previous) {
            window.clearTimeout(previous);
        }
        if (ok) {
            timers.set(block, window.setTimeout(function () {
                status.hidden = true;
            }, HIDE_AFTER_MS));
        }
    }

    function copy(block) {
        var input = block.querySelector("[data-svb-share-url]");
        if (!input || !input.value) {
            return Promise.resolve(false);
        }
        var fallback = function () {
            var ok = legacyCopy(input);
            report(block, ok);
            return ok;
        };
        var clip = window.navigator && window.navigator.clipboard;
        if (clip && typeof clip.writeText === "function" && window.isSecureContext !== false) {
            return clip.writeText(input.value).then(function () {
                report(block, true);
                return true;
            }, fallback);
        }
        return Promise.resolve(fallback());
    }

    function bind() {
        if (!window.EMSDelegate || window.__emsSvbLinkBound) {
            return;
        }
        window.__emsSvbLinkBound = true;
        window.EMSDelegate.on("click", "[data-svb-share-copy]", function (event, button) {
            var block = button.closest("[data-svb-share]");
            if (!block) {
                return;
            }
            event.preventDefault();
            copy(block);
        });
        window.EMSDelegate.on("click", "[data-svb-share-url]", function (event, input) {
            selectAll(input);
        });
    }

    window.EMSSurveyLink = { copy: copy };
    if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    } else {
        document.addEventListener("DOMContentLoaded", bind);
    }
})(window, document);
