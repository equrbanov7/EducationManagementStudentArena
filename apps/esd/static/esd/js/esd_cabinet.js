/* «Sənəd dövriyyəsi» — bölmənin ortaq qatı: panel daxili keçidlər və yenilənmə, sorğu və xəta mətni.
 * AJAX-safe: dinləyicilər `EMSDelegate` ilə bir dəfə qoşulur; digər modullar `window.EsdCabinet`-dən istifadə edir.
 */
(function (window) {
    "use strict";

    if (window.EsdCabinet) {
        return;
    }

    function root() {
        return document.querySelector("[data-esd-root]");
    }

    function text(name) {
        var node = root();
        return (node && node.getAttribute("data-text-" + name)) || "";
    }

    /** Bölməni verilmiş ünvanla (boşdursa cari ünvanla) yerində yeniləyir. */
    function go(url) {
        var node = root();
        var target = url || window.location.pathname + window.location.search;
        var section = node && node.getAttribute("data-esd-section");
        if (section && typeof window.EMSProfileLoadSection === "function") {
            window.EMSProfileLoadSection(section, target);
        } else {
            window.location.assign(target);
        }
    }

    /** Serverin istifadəçi üçün yazdığı mətn; cavab gəlməyibsə ümumi mətn. */
    function errorText(error) {
        if (error && error.offline) {
            return text("offline");
        }
        var payload = (error && error.payload) || {};
        var list = payload.errors && payload.errors.__all__;
        return (list && list[0]) || payload.message || text("failed");
    }

    function showError(scope, message) {
        var box = scope && scope.querySelector("[data-ems-form-error]");
        if (!box) {
            return;
        }
        box.textContent = message || "";
        box.hidden = !message;
        if (message) {
            box.scrollIntoView({ block: "nearest" });
        }
    }

    function newKey() {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        return Array.prototype.map
            .call(bytes, function (value) {
                return value.toString(16).padStart(2, "0");
            })
            .join("");
    }

    window.EsdCabinet = { root: root, text: text, go: go, errorText: errorText, showError: showError, newKey: newKey };

    window.EMSDelegate.on("click", "[data-esd-root] a[data-esd-link]", function (event, link) {
        if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
            return; // yeni tab / pəncərə
        }
        event.preventDefault();
        go(link.getAttribute("href"));
    });

    // Axtarış mətni ünvana yazılmır: server onu sessiyada saxlayır, ünvanda yalnız «axtarış var» işarəsi qalır.
    window.EMSDelegate.on("submit", "form[data-esd-search]", function (event, form) {
        event.preventDefault();
        var next = form.getAttribute("data-next");
        window.EMSCore.fetchJSON(form.getAttribute("data-url"), { method: "POST", data: { q: form.elements.q.value } })
            .then(function (reply) {
                go(reply.active ? next + "&esd_s=1" : next);
            })
            .catch(function (error) {
                window.EMSToast.show(errorText(error), "error");
            });
    });

    if (window.EsdFormStart) {
        window.EMSReady(window.EsdFormStart);
    }
})(window);
