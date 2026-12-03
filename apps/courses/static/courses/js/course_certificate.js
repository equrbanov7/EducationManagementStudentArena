/*
 * courses/js/course_certificate.js — sertifikat səhifəsinin düymələri (2026-12-03).
 *
 * `[data-crt-print]` → brauzerin çap dialoqu (çap CSS-i yalnız vərəqi A4 üfüqi çıxarır);
 * `[data-crt-copy]`  → publik yoxlama keçidini buferə kopyalayır (uğurda EMSToast).
 * AJAX-safe: document səviyyəsində bir dəfə bağlanır (EMSDelegate yoxdursa adi delegasiya).
 */
(function () {
    "use strict";

    if (window.__emsCourseCertificate) {
        return;
    }
    window.__emsCourseCertificate = true;

    function toast(message) {
        if (window.EMSToast && typeof window.EMSToast.show === "function") {
            window.EMSToast.show(message, "success");
        }
    }

    function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text);
        }
        return new Promise(function (resolve, reject) {
            var area = document.createElement("textarea");
            area.value = text;
            area.setAttribute("readonly", "");
            area.className = "visually-hidden";
            document.body.appendChild(area);
            area.select();
            try {
                document.execCommand("copy");
                resolve();
            } catch (error) {
                reject(error);
            } finally {
                area.remove();
            }
        });
    }

    document.addEventListener("click", function (event) {
        var target = event.target instanceof Element ? event.target : null;
        if (!target) {
            return;
        }
        if (target.closest("[data-crt-print]")) {
            event.preventDefault();
            window.print();
            return;
        }
        var copyButton = target.closest("[data-crt-copy]");
        if (copyButton) {
            event.preventDefault();
            copyText(copyButton.getAttribute("data-crt-copy") || "").then(function () {
                toast(copyButton.getAttribute("data-copied-label") || "OK");
            });
        }
    });
})();
