/* «Bildiriş göndər»: seçilən alıcı qruplarında neçə nəfər var (sahib 2026-12-19: «neçə nəfərə bildiriş
 * gedəcəyini göstər»). Seçim dəyişəndə (300 ms gecikmə ilə) serverdən sayı alır — göndərişlə EYNİ qayda,
 * eyni adam bir neçə qrupdadırsa bir dəfə sayılır. AJAX-safe: dinləyicilər `EMSDelegate` ilə bir dəfə.
 */
(function (window, document) {
    "use strict";

    var ROOT_SEL = "[data-pn-root]";
    var timer = null;
    var seq = 0;

    function outputs(root) {
        return root.querySelectorAll("[data-pn-people]");
    }

    function paint(root, text, loading) {
        Array.prototype.forEach.call(outputs(root), function (el) {
            el.hidden = !text;
            el.textContent = text || "";
            el.classList.toggle("is-loading", !!loading);
        });
    }

    function refresh(root) {
        if (!root) {
            return;
        }
        var url = root.getAttribute("data-people-url");
        var targets = Array.prototype.map.call(
            root.querySelectorAll('input[name="notif_targets"]:checked'),
            function (input) { return input.value; }
        );
        // «Bir nəfərə» rejimində (2026-12-22) qrup sayı göstərilmir — alıcı bir nəfərdir.
        var person = window.EMSPublishNotifPerson && window.EMSPublishNotifPerson.mode(root) === "person";
        if (!url || !targets.length || person) {
            seq += 1; // gecikən cavab köhnə sayı geri yazmasın
            paint(root, "", false);
            return;
        }
        var mine = ++seq;
        paint(root, root.getAttribute("data-i18n-people-loading") || "…", true);
        var query = targets.map(function (value) { return "t=" + encodeURIComponent(value); }).join("&");
        window.fetch(url + "?" + query, { credentials: "same-origin", headers: { Accept: "application/json" } })
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (data) {
                if (mine !== seq) {
                    return;
                }
                if (!data || typeof data.count !== "number") {
                    paint(root, "", false);
                    return;
                }
                var tpl = root.getAttribute("data-i18n-people") || "%d";
                // «10 308» — minliklər boşluqla (az yazılışı; brauzerin az-AZ locale-i hər yerdə yoxdur).
                var shown = String(data.count).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
                paint(root, tpl.replace("%d", shown), false);
            })
            .catch(function () {
                if (mine === seq) {
                    paint(root, "", false);
                }
            });
    }

    function schedule(root) {
        window.clearTimeout(timer);
        timer = window.setTimeout(function () { refresh(root); }, 300);
    }

    if (!window.EMSReady || !window.EMSDelegate) {
        return;
    }
    window.EMSReady.once("ems-pn-people", function () {
        var D = window.EMSDelegate;
        D.on("change", 'input[name="notif_targets"], input[name="notif_mode"]', function (event, input) {
            schedule(input.closest(ROOT_SEL));
        });
        // Çip «×», «Seçimi təmizlə» və eksklüziv seçim checkbox-ları kodla dəyişir — kliklərdən sonra yenidən say.
        D.on("click", "[data-pn-clear-targets], .pn-chip button, .pn-chip__x", function (event, el) {
            schedule(el.closest(ROOT_SEL));
        });
    });
    window.EMSReady(function () {
        refresh(document.querySelector(ROOT_SEL));
    });
})(window, document);
