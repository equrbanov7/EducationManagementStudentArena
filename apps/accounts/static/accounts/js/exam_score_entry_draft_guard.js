/*
 * exam_score_entry_draft_guard.js — «İmtahan balının daxil edilməsi»: saxlamadan ÇIXIŞ qoruyucusu
 * (`exam_score_entry_draft.js`-dən ayrılıb, modul ölçüsü — QA 2026-12-19). `_draft.js`-dən SONRA yüklənir;
 * onun API-si `window.EMSExamScoreEntryDraft` (`dirty` / `save` / `bypass`).
 *
 *   · Səhifədaxili keçidlər (sidebar, bölmə, növ düymələri) `EMSConfirm` ilə «Yadda saxlamamısınız»;
 *     brauzerin `beforeunload` xəbərdarlığı; filtr dəyişəndə / `pagehide`-də qaralama dərhal yazılır.
 *   · J/B3 (QA 2026-12-19): «Sessiya başa çatdı» pəncərəsinin öz keçidləri («Yenidən daxil ol») və o pəncərə
 *     açıq olarkən heç bir keçid qorunmur — `EMSConfirm` (z-index 1055) sessiya pəncərəsinin (2100) ARXASINDA
 *     açılırdı və düymə «ölü» görünürdü. Girişə gedəndə qaralama brauzerə yazılır; yazıldısa brauzerin
 *     `beforeunload` sualı da susdurulur (qaralama girişdən sonra bərpa olunur), yazılmadısa sual qalır.
 *
 * CSP: inline yoxdur; i18n `#eseI18n`. AJAX-safe: sənəd dinləyiciləri `EMSReady.once` ilə BİR dəfə.
 */
(function (window, document) {
    "use strict";

    function draft() {
        return window.EMSExamScoreEntryDraft || null;
    }

    function root() {
        return document.querySelector("[data-ese-root]");
    }

    function t(key) {
        var el = document.getElementById("eseI18n");
        return el ? el.getAttribute("data-" + key) || "" : "";
    }

    function sessionLocked() {
        return document.documentElement.classList.contains("ems-session-locked");
    }

    function navigable(anchor) {
        if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) {
            return false;
        }
        var href = anchor.getAttribute("href") || "";
        return !!href && href.charAt(0) !== "#" && !/^(javascript|mailto|tel):/i.test(href);
    }

    function shouldGuard(anchor) {
        var d = draft();
        if (!d || d.bypass() || !navigable(anchor)) {
            return false;
        }
        if (anchor.closest("[data-ems-overlay], .ems-drawer, .ems-dialog, [data-ems-session]") || sessionLocked()) {
            return false;
        }
        return d.dirty();
    }

    /* «Yenidən daxil ol»: dialoqsuz keçid; qaralama brauzerdədirsə `beforeunload` sualı da çıxmır. */
    function leaveForLogin(anchor) {
        var d = draft();
        if (!d || !navigable(anchor) || !d.dirty()) {
            return;
        }
        if (d.save()) {
            d.bypass(true);
        }
    }

    window.EMSReady.once("ese-draft-guards", function () {
        document.addEventListener("click", function (event) {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
            }
            var anchor = event.target && event.target.closest ? event.target.closest("a[href]") : null;
            if (anchor && anchor.closest("[data-ems-session]")) {
                leaveForLogin(anchor);
                return;
            }
            if (!shouldGuard(anchor)) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            draft().save();
            var go = function () {
                draft().bypass(true);
                window.location.assign(anchor.href);
            };
            if (!window.EMSConfirm) {
                go();
                return;
            }
            window.EMSConfirm.open({
                title: t("leave-title"),
                body: t("leave-body"),
                confirmLabel: t("leave-confirm"),
                cancelLabel: t("leave-cancel"),
                danger: true,
            }).then(function (ok) {
                if (ok) {
                    go();
                }
            });
        }, true);
        // Filtr dəyişəndə panel SPA ilə yenidən yüklənir — qaralama dərhal yazılsın (gecikmə gözlənilmir).
        document.addEventListener("change", function (event) {
            if (draft() && event.target && event.target.closest && event.target.closest("[data-ems-filters]")) {
                draft().save();
            }
        }, true);
        window.addEventListener("pagehide", function () {
            if (draft()) {
                draft().save();
            }
        });
        window.addEventListener("beforeunload", function (event) {
            var host = root();
            var d = draft();
            if (!d || d.bypass() || !host || host.getAttribute("data-submitting") === "1" || !d.dirty()) {
                return;
            }
            d.save();
            event.preventDefault();
            event.returnValue = "";
        });
    });

    window.EMSExamScoreEntryDraftGuard = { shouldGuard: shouldGuard };
})(window, document);
