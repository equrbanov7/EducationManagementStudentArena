/* =========================================================================
   Sorğu qurucusu — çoxdilli sorğu (sahib 2026-12-07).

   * Dil panelləri `<details data-svt-lang>`-dir — açıb-bağlamaq JS-siz işləyir.
   * Canlı sayğac: paneldə yazdıqca «N/M tərcümə olunub» və panelin rəng vəziyyəti
     (`svt-lang--done|partial|empty`) yenilənir; say az mənbəsi olan (`[data-svt-req]`)
     və doldurulmuş sahələrdən gedir (standart şkala etiketi tələb olunmur).
   * «Ayarlar»: dil kartı seçiləndə (`[data-svb-lang-toggle]`) həmin dilin paneli
     (`[data-svb-lang-block]`) açılır, seçim götürüləndə gizlənir (dəyər silinmir).

   AJAX-SAFE: yalnız EMSDelegate (document üzərində) — redaktor XHR ilə dəyişəndə də işləyir.
   Sabit mətn yoxdur (hamısı serverdə render olunub).
   ========================================================================= */
(function (window, document) {
    "use strict";

    var STATES = ["svt-lang--done", "svt-lang--partial", "svt-lang--empty"];

    function recount(panel) {
        if (!panel) {
            return;
        }
        // Say serverlə eynidir: az mənbəsi olan (`[data-svt-req]`) + doldurulmuş istənilən sahə.
        var fields = panel.querySelectorAll(".svt-input");
        var total = 0;
        var filled = 0;
        for (var i = 0; i < fields.length; i += 1) {
            var has = Boolean((fields[i].value || "").trim());
            if (has || fields[i].hasAttribute("data-svt-req")) {
                total += 1;
            }
            if (has) {
                filled += 1;
            }
        }
        var counter = panel.querySelector("[data-svt-filled]");
        var totalNode = panel.querySelector("[data-svt-total]");
        if (counter) {
            counter.textContent = String(filled);
        }
        if (totalNode) {
            totalNode.textContent = String(total);
        }
        var state = "svt-lang--empty";
        if (total && filled === total) {
            state = "svt-lang--done";
        } else if (filled) {
            state = "svt-lang--partial";
        }
        for (var j = 0; j < STATES.length; j += 1) {
            panel.classList.toggle(STATES[j], STATES[j] === state);
        }
    }

    function toggleBlock(input) {
        var form = input.form || document;
        var block = form.querySelector('[data-svb-lang-block="' + input.value + '"]');
        if (!block) {
            return;
        }
        block.hidden = !input.checked;
        if (input.checked) {
            block.open = true;
        }
    }

    function bind() {
        if (!window.EMSDelegate || window.__emsSurveyLangsBound) {
            return;
        }
        window.__emsSurveyLangsBound = true;

        window.EMSDelegate.on("input", "[data-svt-lang] .svt-input", function (event, field) {
            recount(field.closest("[data-svt-lang]"));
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
