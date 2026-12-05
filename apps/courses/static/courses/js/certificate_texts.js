/*
 * courses/js/certificate_texts.js — sertifikat mətnləri redaktorunun canlı önizləməsi (2026-12-05).
 *
 * `[data-crt-field="açar"]` sahəsinə yazdıqca vərəqdəki bütün `[data-crt-text="açar"]` elementləri yenilənir;
 * boş sahə `data-default`-a düşür (serverdə də belədir). Əsas mətndə `{course}` / `{score}` vərəqin
 * `data-course` / `data-score` dəyərləri ilə dolur. AJAX-safe: EMSDelegate (yoxdursa adi delegasiya), EMSReady.
 */
(function () {
    "use strict";

    if (window.__emsCertificateTexts) {
        return;
    }
    window.__emsCertificateTexts = true;

    function clean(value) {
        return String(value || "").replace(/\s+/g, " ").trim();
    }

    function apply(field) {
        var sheet = document.querySelector("[data-crt-sheet]");
        if (!sheet || !field) {
            return;
        }
        var key = field.getAttribute("data-crt-field");
        var value = clean(field.value) || clean(field.getAttribute("data-default"));
        if (key === "body") {
            var body = sheet.querySelector("[data-crt-body]");
            if (body) {
                body.textContent = value
                    .split("{course}").join(sheet.getAttribute("data-course") || "")
                    .split("{score}").join(sheet.getAttribute("data-score") || "");
            }
            return;
        }
        sheet.querySelectorAll('[data-crt-text="' + key + '"]').forEach(function (node) {
            node.textContent = value || node.getAttribute("data-crt-fallback") || "";
        });
    }

    function onInput(event, element) {
        apply(element || (event && event.target));
    }

    if (window.EMSDelegate && typeof window.EMSDelegate.on === "function") {
        window.EMSDelegate.on("input", "[data-crt-texts-form] [data-crt-field]", onInput);
    } else {
        document.addEventListener("input", function (event) {
            var target = event.target instanceof Element ? event.target.closest("[data-crt-texts-form] [data-crt-field]") : null;
            if (target) {
                onInput(event, target);
            }
        });
    }

    function syncAll() {
        document.querySelectorAll("[data-crt-texts-form] [data-crt-field]").forEach(apply);
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(syncAll);
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", syncAll);
    } else {
        syncAll();
    }
})();
