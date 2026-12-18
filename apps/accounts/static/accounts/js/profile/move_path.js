/* «Əvvəlki qrup → Yeni qrup» zolağı (2026-12-19, `partials/_move_path.html`).
 *
 * «Əvvəlki»: dialoqu açan düymənin `data-move-path-from-label` atributu (düymədə `data-tof-open` dialoq id-si) və ya
 * `EMSMovePath.set(scope, label)`. «Yeni»: `select[data-move-path-target]`-in seçilmiş variantı (dəyişdikcə).
 * AJAX-safe: dinləyicilər `EMSDelegate` ilə BİR dəfə; heç nə göndərmir — yalnız göstəriş.
 */
(function (window, document) {
    "use strict";

    if (window.EMSMovePath) {
        return;
    }

    function pathIn(scope) {
        if (!scope) {
            return null;
        }
        return scope.matches && scope.matches("[data-move-path]") ? scope : scope.querySelector("[data-move-path]");
    }

    function syncTo(scope) {
        var path = pathIn(scope);
        if (!path) {
            return;
        }
        var host = path.closest("form, dialog, [role='dialog'], .rim-modal") || path.parentNode;
        var select = host ? host.querySelector("select[data-move-path-target]") : null;
        var to = path.querySelector("[data-move-path-to]");
        if (!to) {
            return;
        }
        var option = select && select.value ? select.options[select.selectedIndex] : null;
        to.textContent = option ? option.textContent.trim() : to.getAttribute("data-empty") || "—";
    }

    function set(scope, fromLabel) {
        var path = pathIn(scope);
        if (!path) {
            return;
        }
        var from = path.querySelector("[data-move-path-from]");
        if (from) {
            from.textContent = fromLabel || "—";
        }
        syncTo(path);
    }

    window.EMSMovePath = { set: set, sync: syncTo };

    if (!window.EMSReady || !window.EMSDelegate) {
        return;
    }
    window.EMSReady.once("ems-move-path", function () {
        var D = window.EMSDelegate;
        D.on("change", "select[data-move-path-target]", function (event, select) {
            var host = select.closest("form, dialog, [role='dialog'], .rim-modal");
            syncTo(host);
        });
        D.on("click", "[data-move-path-from-label]", function (event, button) {
            var id = button.getAttribute("data-tof-open") || "";
            var label = button.getAttribute("data-move-path-from-label");
            // Dialoqun öz açıcısı prefill-i (hədəf qrup) bu klikdə yazır — «yeni»ni ondan SONRA oxu.
            window.setTimeout(function () {
                set(id ? document.getElementById(id) : null, label);
            }, 0);
        });
    });
})(window, document);
