/* Jurnal vərəqi ↔ brauzer seyfi (journal_unsent.js) — sahib 2026-12-23. journal_grid_autosave.js-dən ƏVVƏL yüklənir.
     remember(form, select, confirmed) — dəyişən xananı dərhal seyfə yazır (əvvəlki dəyərə qayıdıbsa silir);
     settled(form, sent, data)         — serverin `safe: true` cavabından sonra göndərilən xanaları seyfdən silir;
     owns(entry)                       — seyfdəki xananı bu vərəqin öz avtomatik yazısı aparır;
     restore()                         — açılışda seyfdə qalan xanaları ekrana qaytarır. */
(function () {
    "use strict";

    var FORM = "form[data-jd-autosave]";
    var CONTROL = "select[data-jd-semselect], select[data-jd-kscore]";
    var C = window.EMSJournalCell;

    function safe() {
        return window.EMSJournalUnsent || null;
    }

    function kindOf(form) {
        return form.getAttribute("data-jd-draft") === "kollokvium" ? "midterm" : "mark";
    }

    function offering() {
        var page = document.querySelector(".jd-page[data-offering-id]");
        return page ? page.getAttribute("data-offering-id") : "";
    }

    function remember(form, select, confirmed) {
        var store = safe();
        var locks = window.EMSJournalCellLock;
        // Kilid / toqquşma xananı bazadakı dəyərə QAYTARIR — bu, müəllimin qərarı deyil, seyfdəki qeyd qalır.
        if (!store || select.disabled || (locks && locks.reverting && locks.reverting())) return;
        var value = C.value(select);
        var orig = C.orig(select);
        var same = select.value === confirmed || (orig && orig.value === value);
        if (!value || value.indexOf("clear") === 0 || same) store.drop(offering(), kindOf(form), C.key(select));
        else store.keep(offering(), kindOf(form), C.key(select), value, C.fields(select));
    }

    function settled(form, sentValues, data) {
        var store = safe();
        if (!store || !data || data.safe !== true) return;
        sentValues.forEach(function (pair) {
            store.drop(offering(), kindOf(form), C.key(pair[0]), pair[2]);
        });
    }

    function selectOf(entry) {
        var found = null;
        if (entry.off !== offering()) return found;
        Array.prototype.forEach.call(document.querySelectorAll(FORM), function (form) {
            if (found || kindOf(form) !== entry.kind) return;
            var orig = form.querySelector('input[data-jd-orig][name$="__' + entry.cell + '"]');
            var select = orig ? C.cell(orig).querySelector(CONTROL) : null;
            if (select && !select.disabled) found = select;
        });
        return found;
    }

    function owns(entry) {
        var select = selectOf(entry);
        var auto = window.EMSJournalAutosave;
        if (!select || !auto) return false;
        if (C.orig(select).value === entry.v) {
            safe().drop(entry.off, entry.kind, entry.cell, entry.v); // artıq jurnaldadır
            return true;
        }
        return C.value(select) === entry.v && !auto.state(select.closest(FORM)).stopped;
    }

    // Bazada dəyər arada dəyişibsə xanaya toxunulmur — seyf özü göndərir, server toqquşmanı görüb siyahıda saxlayır.
    function restore() {
        var store = safe();
        if (!store) return;
        store.list(offering()).forEach(function (entry) {
            var select = selectOf(entry);
            if (!select || C.value(select) === entry.v) return;
            var orig = C.orig(select);
            var seen = String(entry.f[orig.name] || "");
            var sent = String(entry.f[orig.name.replace("orig__", "origsent__")] || "").split(";");
            if (orig.value !== seen && (!orig.value || sent.indexOf(orig.value) < 0)) return;
            var target = C.selectValue(select, entry.v);
            var known = Array.prototype.some.call(select.options, function (option) {
                return option.value === target;
            });
            if (!known) return;
            select.value = target;
            select.dispatchEvent(new Event("change", { bubbles: true }));
        });
    }

    window.EMSJournalVaultLink = { remember: remember, settled: settled, owns: owns, restore: restore };
})();
