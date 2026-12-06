/* =========================================================================
   Sorğu qurucusu — çoxdilli sorğu (sahib 2026-12-07).

   * «Suallar»: hər sualın redaktə formasında əlavə dil tab-ları (`[data-svb-langs]`):
     klik / ←→ / Home / End ilə panel dəyişir (ARIA tabs nümunəsi).
   * «Ayarlar»: dil seçiləndə (`[data-svb-lang-toggle]`) həmin dilin ad/təsvir bloku
     (`[data-svb-lang-block]`) açılır, seçim götürüləndə gizlənir (dəyər silinmir).

   AJAX-SAFE: yalnız EMSDelegate (document üzərində) — redaktor XHR ilə dəyişəndə də işləyir.
   Sabit mətn yoxdur (hamısı serverdə render olunub).
   ========================================================================= */
(function (window, document) {
    "use strict";

    function selectTab(tab) {
        var box = tab ? tab.closest("[data-svb-langs]") : null;
        if (!box) {
            return;
        }
        var code = tab.getAttribute("data-svb-lang-tab");
        var tabs = box.querySelectorAll("[data-svb-lang-tab]");
        for (var i = 0; i < tabs.length; i += 1) {
            var active = tabs[i] === tab;
            tabs[i].setAttribute("aria-selected", active ? "true" : "false");
            tabs[i].tabIndex = active ? 0 : -1;
        }
        var panels = box.querySelectorAll("[data-svb-lang-panel]");
        for (var j = 0; j < panels.length; j += 1) {
            panels[j].hidden = panels[j].getAttribute("data-svb-lang-panel") !== code;
        }
    }

    function toggleBlock(input) {
        var form = input.form || document;
        var block = form.querySelector('[data-svb-lang-block="' + input.value + '"]');
        if (block) {
            block.hidden = !input.checked;
        }
    }

    function bind() {
        if (!window.EMSDelegate || window.__emsSurveyLangsBound) {
            return;
        }
        window.__emsSurveyLangsBound = true;

        window.EMSDelegate.on("click", "[data-svb-lang-tab]", function (event, tab) {
            event.preventDefault();
            selectTab(tab);
        });
        window.EMSDelegate.on("keydown", "[data-svb-lang-tab]", function (event, tab) {
            var keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
            if (keys.indexOf(event.key) === -1) {
                return;
            }
            var tabs = Array.prototype.slice.call(
                tab.closest("[role='tablist']").querySelectorAll("[data-svb-lang-tab]")
            );
            var index = tabs.indexOf(tab);
            var next = index;
            if (event.key === "ArrowLeft") {
                next = (index - 1 + tabs.length) % tabs.length;
            } else if (event.key === "ArrowRight") {
                next = (index + 1) % tabs.length;
            } else if (event.key === "Home") {
                next = 0;
            } else {
                next = tabs.length - 1;
            }
            event.preventDefault();
            selectTab(tabs[next]);
            tabs[next].focus();
        });
        window.EMSDelegate.on("change", "[data-svb-lang-toggle]", function (event, input) {
            toggleBlock(input);
        });
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    } else {
        document.addEventListener("DOMContentLoaded", bind);
    }
})(window, document);
