/* =========================================================================
   Sorğu qurucusu — «Nəticələri görə bilənlər» şəxs seçicisi (sahib 2026-12-05).

   Şablon: surveys/builder/_settings.html (`[data-svb-viewer-picker]`).
   * Server-backed EMSSearchableSelect (multi) — `data-url` (dözümlü ad axtarışı, səhifələmə).
   * İlkin çiplər gizli `viewer_users` sahələrindən (`data-text`) qurulur; hər dəyişiklikdə gizli
     sahələr yenidən yazılır. JS işləməsə server-render olunmuş sahələr mövcud siyahını saxlayır.
   * Qapı serverdədir (`survey_access.can_edit_viewers`) — burada yalnız UI.

   AJAX-SAFE: EMSReady (idempotent; `create` ikiqat init-i özü qaytarır), null-safe.
   Mətnlər data-atributlardadır — burada sabit mətn yoxdur.
   ========================================================================= */
(function (window, document) {
    "use strict";

    function writeInputs(box, ids) {
        while (box.firstChild) {
            box.removeChild(box.firstChild);
        }
        ids.forEach(function (id) {
            var input = document.createElement("input");
            input.type = "hidden";
            input.name = "viewer_users";
            input.value = id;
            box.appendChild(input);
        });
    }

    function setup(host) {
        if (!host || host._svbViewersBound || !window.EMSSearchableSelect || !host.dataset.url) {
            return;
        }
        var box = host.parentElement ? host.parentElement.querySelector("[data-svb-viewer-inputs]") : null;
        if (!box) {
            return;
        }
        var initial = Array.prototype.map.call(box.querySelectorAll("input[name='viewer_users']"), function (input) {
            return { id: input.value, text: input.getAttribute("data-text") || input.value };
        });
        var picker = window.EMSSearchableSelect.create(host, {
            url: host.dataset.url,
            multi: true,
            skeleton: true,
            emptyText: host.dataset.empty || "",
            removeLabel: host.dataset.removeLabel || "",
        });
        if (!picker) {
            return;
        }
        host._svbViewersBound = true;
        initial.forEach(function (item) {
            picker.setValue(item.id, item.text);
        });
        picker.on("change", function () {
            writeInputs(box, picker.ids());
        });
    }

    function init() {
        var hosts = document.querySelectorAll("[data-svb-viewer-picker]");
        for (var i = 0; i < hosts.length; i += 1) {
            setup(hosts[i]);
        }
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(init);
    }
})(window, document);
