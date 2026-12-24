/* «Export» / «Yekun bal vərəqi»: jurnala hələ yazılmamış qeyd varsa fayl natamam çıxmasın (2026-12-24).
   Əvvəl gözləyən qeydlər göndərilir və fayl yalnız sonra yüklənir; yazılmırsa sayı deyilir, düyməyə ikinci dəfə
   basanda fayl olduğu kimi yüklənir. Düymələr: `a[data-jd-export-guard]` (`data-msg-unsaved`, `{n}` — say). */
(function () {
    "use strict";

    var LINK = "a[data-jd-export-guard]";
    var STEP_MS = 300;
    var WAIT_MS = 8000;
    var warned = new WeakSet();
    var waiting = false;

    function pending() {
        var api = window.EMSJournalAutosave;
        var link = window.EMSJournalVaultLink;
        var count = 0;
        if (!api) return count;
        Array.prototype.forEach.call(document.querySelectorAll("form[data-jd-autosave]"), function (form) {
            count += api.changed(form, api.state(form)).length + (link ? link.waiting(form).length : 0);
        });
        return count;
    }

    function saveAll() {
        Array.prototype.forEach.call(document.querySelectorAll("form[data-jd-autosave]"), function (form) {
            window.EMSJournalAutosave.saveNow(form);
        });
    }

    function wait(anchor, until) {
        var left = pending();
        if (left && Date.now() < until) {
            window.setTimeout(function () {
                wait(anchor, until);
            }, STEP_MS);
            return;
        }
        waiting = false;
        anchor.removeAttribute("aria-busy");
        if (!left) {
            window.EMSJournalExportGuard.open(anchor.href);
            return;
        }
        warned.add(anchor);
        var text = (anchor.getAttribute("data-msg-unsaved") || "").replace("{n}", String(left));
        if (text && window.EMSToast) window.EMSToast.show(text, "warning", 12000);
    }

    window.EMSJournalExportGuard = {
        open: function (href) {
            window.location.assign(href);
        },
    };

    if (!window.EMSDelegate) return;
    window.EMSDelegate.on("click", LINK, function (event, anchor) {
        if (warned.has(anchor)) {
            warned.delete(anchor);
            return;
        }
        if (!waiting && !pending()) return;
        event.preventDefault();
        if (waiting) return;
        waiting = true;
        anchor.setAttribute("aria-busy", "true");
        saveAll();
        wait(anchor, Date.now() + WAIT_MS);
    });
})();
