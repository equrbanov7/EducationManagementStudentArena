/* Jurnalın vəziyyət zolağı (sahib 2026-12-23: «jurnalda nələr save olunub, nələr olunmayıb görünsün»).

   * `[data-jd-save-summary]` — dəqiq saylar: «Hamısı jurnala yazılıb» / «N qeyd yazılır» / «N qeyd HƏLƏ YAZILMAYIB».
     «Yazılıb» yalnız serverin cavabından sonra deyilir (journal_grid_autosave.js `changed` / `heldCells` / `parkedCells`).
   * Xana işarələri: `jd-cell--pending` (hələ yazılmayıb), `jd-cell--written` (indicə yazıldı), `jd-cell--unwritten`
     (server yazmayıb, «Yazılmamış qeydlər»dədir — səhifə yenilənəndə də görünür: `#jd-unwritten-cells` JSON-u).
   * «Yadda saxla» — səhifəni tərk etmir: bütün gözləyən xanaları göndərir, nəticəni SERVERİN cavabı ilə deyir. Avtomatik
     yazı skripti işləmirsə düymə əvvəlki kimi tam POST edir.
   CSP: inline yoxdur; mətnlər zolağın data-atributlarındadır. Xarici HTML yazılmır (textContent / title). */
(function () {
    "use strict";

    var FORM = "form[data-jd-autosave]";
    var MARKS = ["jd-cell--pending", "jd-cell--unwritten"];
    var asked = new WeakSet(); // «Yadda saxla» basılıb, nəticə gözlənilir
    var listed = new Set(); // səhifə açılanda «Yazılmamış qeydlər»də olan xanalar (müəllim yenidən yazanadək sayılır)
    var before = new WeakMap(); // form → əvvəlki anda yazılmamış [xana, dəyər] («indicə yazıldı» işarəsi üçün)
    var listedValue = new WeakMap(); // siyahıdakı xana → sətirdəki dəyər

    function auto() {
        return window.EMSJournalAutosave || null;
    }

    function text(el, key, count) {
        return (el.getAttribute("data-msg-" + key) || "").replace("{n}", String(count));
    }

    function toast(message, kind) {
        if (message && window.EMSToast && typeof window.EMSToast.show === "function") window.EMSToast.show(message, kind, 9000);
    }

    // Serverin yadda saxladığı, amma jurnala düşməyən xanalar (səhifə açılanda).
    function stored() {
        var el = document.getElementById("jd-unwritten-cells");
        try {
            return el ? JSON.parse(el.textContent) || [] : [];
        } catch (err) {
            return [];
        }
    }

    function cellOf(kind, key) {
        var field = document.querySelector('input[data-jd-orig][name="' + (kind === "midterm" ? "korig__" : "orig__") + key + '"]');
        return field ? field.closest("td") : document.querySelector('[data-jd-cell="' + key + '"]');
    }

    function markStored() {
        var root = document.querySelector("[data-jd-unwritten]");
        if (!root) return;
        stored().forEach(function (item) {
            var cell = cellOf(item.kind, item.key);
            if (!cell) return;
            listed.add(cell);
            listedValue.set(cell, item.value);
            cell.classList.add("jd-cell--unwritten");
            cell.setAttribute("data-jd-why", item.note || "");
            cell.title = (root.getAttribute("data-cell-tpl") || "")
                .replace("{value}", item.text)
                .replace("{author}", item.author)
                .replace("{at}", item.at)
                .replace("{reason}", item.reason);
        });
    }

    // Siyahıdakı sətir bağlanıb (yazılıb / imtina edilib) — qırmızı çərçivə qalmasın.
    function unlist(event) {
        var detail = event.detail || {};
        (detail.cells || []).forEach(function (key) {
            var cell = cellOf(detail.kind, key);
            if (!cell || !listed.delete(cell)) return;
            cell.classList.remove("jd-cell--unwritten");
            cell.removeAttribute("title");
            cell.removeAttribute("data-jd-why");
        });
        updateAll();
    }

    // Seyf qeydi özü aparıb (QA 2026-12-25): jurnala düşən qeydin siyahı sətrini server bağlayır — qırmızı çərçivə və
    // köhnə izah («bu səhifə köhnədir — yeniləyin») qalmır; yazılmayanın izahı serverin YENİ cavabındakıdır.
    function vaultDone(event) {
        var detail = event.detail || {};
        (detail.delivered || []).forEach(function (entry) {
            var cell = cellOf(entry.kind, entry.cell);
            if (cell && listedValue.get(cell) === entry.v) unlist({ detail: { kind: entry.kind, cells: [entry.cell] } });
        });
        (detail.told || []).forEach(function (item) {
            var cell = cellOf(item.kind, item.cell);
            if (cell && listed.has(cell)) cell.setAttribute("data-jd-why", item.note);
        });
        updateAll();
    }

    function paint(form, open, held) {
        var api = window.EMSJournalCell;
        var last = before.get(form) || [];
        last.forEach(function (pair) {
            var select = pair[0];
            var cell = api.cell(select);
            if (!cell) return;
            MARKS.forEach(function (name) {
                cell.classList.remove(name);
            });
            // Rədd olunub bazadakı dəyərə qayıdan xana «yazıldı» deyil: yaşıl yalnız seçilən dəyər yerində qalanda.
            if (select.value === pair[1] && open.indexOf(select) < 0 && held.indexOf(select) < 0 && !select.disabled && !cell.classList.contains("jd-cell--conflict")) {
                cell.classList.add("jd-cell--written");
                window.setTimeout(function () {
                    cell.classList.remove("jd-cell--written");
                }, 2500);
            }
        });
        open.forEach(function (select) {
            api.cell(select).classList.remove("jd-cell--written");
            api.cell(select).classList.add("jd-cell--pending");
        });
        held.forEach(function (select) {
            api.cell(select).classList.add("jd-cell--unwritten");
        });
        before.set(form, open.concat(held).map(function (select) { return [select, select.value]; }));
    }

    // Qırmızı xanaların izahı ekranda (sahib 2026-12-25: «müəllim başa düşmür niyə belə olur») — hər səbəb bir dəfə, sayla.
    function explain(form, cells, going) {
        var box = form.querySelector("[data-jd-save-why]");
        if (!box) return;
        var counts = {};
        cells.forEach(function (cell) {
            var note = going.indexOf(cell) < 0 && cell.getAttribute("data-jd-why"); // yolda olan qeydin köhnə izahı deyilmir
            if (note) counts[note] = (counts[note] || 0) + 1;
        });
        var lines = Object.keys(counts).map(function (note) {
            return counts[note] + " × " + note;
        });
        if (box.textContent !== lines.join("\n")) box.textContent = lines.join("\n");
        box.hidden = !lines.length;
        var toggle = form.querySelector("[data-jd-save-why-toggle]");
        if (toggle) toggle.hidden = !lines.length;
    }

    function update(form) {
        var api = auto();
        var bar = form.querySelector("[data-jd-save-summary]");
        if (!api || !bar) return;
        var st = api.state(form);
        var open = api.changed(form, st);
        var held = api.heldCells(form);
        st.refused.forEach(function (select) {
            if (open.indexOf(select) < 0 && held.indexOf(select) < 0) held.push(select);
        });
        open.concat(held).forEach(function (select) {
            listed.delete(window.EMSJournalCell.cell(select));
        });
        var red = held.map(window.EMSJournalCell.cell);
        listed.forEach(function (cell) {
            if (form.contains(cell)) red.push(cell);
        });
        var kept = red.length;
        var vault = window.EMSJournalUnsent;
        var link = window.EMSJournalVaultLink;
        var waiting = link ? link.waiting(form) : []; // yalnız brauzer seyfində (kilidlənib / vərəqdə görünmür)
        var alone = waiting.length;
        // Seyfin elə indi apardığı qeydlər (əvvəlki səhifədən qalıb, QA 2026-12-25): «yazılır», «hələ yazılmayıb» yox.
        var soon = vault && typeof vault.soon === "function" ? vault.soon() : {};
        var going = waiting.filter(function (entry) {
            return soon[entry.key];
        });
        explain(form, red, going.map(function (entry) {
            return cellOf(entry.kind, entry.cell);
        }));
        var missing = open.length + alone;
        var parked = api.parkedCells(form).length;
        var trouble = alone > going.length || st.stopped || st.attempts > 0 || parked > 0;
        var kind = missing ? (trouble ? "unsaved" : "pending") : kept ? "held" : "clean";
        paint(form, open, held);
        // Yalnız səbəb gözləyir («Data bərpası», journal_full_edit.js) — müəllim nə etməli olduğunu görsün.
        var label = (parked && parked === missing && text(bar, "reason", parked)) || text(bar, kind, missing || kept);
        if (missing && vault && vault.enabled() && vault.failed()) label += " " + text(bar, "nostore", 0);
        if (bar.textContent !== label) bar.textContent = label;
        bar.setAttribute("data-state", kind);
        if (asked.has(form) && !api.busy(form) && !(vault && vault.busy())) {
            asked.delete(form);
            if (kind === "clean" && st.denied) toast(text(bar, "asked-bad", st.denied), "warning"); // server rədd edib
            else if (kind === "clean") {
                var empty = form.querySelector("[data-jd-empty-next]:not([hidden])");
                if (empty) toast(text(bar, "clean", 0) + " · " + empty.textContent.trim(), "warning");
                else toast(text(bar, "asked-ok", 0), "success");
            }
            else toast(text(bar, kind === "held" ? "held" : "asked-bad", missing || kept), "warning");
        }
    }

    function updateAll() {
        Array.prototype.forEach.call(document.querySelectorAll(FORM), update);
    }

    // Telefonda izah yığılıb (journal_autosave.css) — müəllim özü açır.
    function onToggle(event) {
        var button = event.target && event.target.closest ? event.target.closest("[data-jd-save-why-toggle]") : null;
        var box = button && button.closest(FORM) && button.closest(FORM).querySelector("[data-jd-save-why]");
        if (box) button.setAttribute("aria-expanded", String(box.classList.toggle("is-open")));
    }

    // CAPTURE: digər «submit» işləyiciləri (qaralama, ikiqat göndəriş qapısı, avtomatik yazını dayandıran) işə düşmür.
    function onSubmit(event) {
        var form = event.target;
        var api = auto();
        if (!form || !form.matches || !form.matches(FORM) || !api || typeof api.saveNow !== "function") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        asked.add(form);
        api.saveNow(form);
        update(form);
    }

    if (!window.EMSReady) return;
    window.EMSReady(function () {
        markStored();
        updateAll();
    });
    var wire = function () {
        document.addEventListener("submit", onSubmit, true);
        document.addEventListener("click", onToggle);
        ["jd:autosave-state", "jd:autosave-refused"].forEach(function (name) {
            document.addEventListener(name, function (event) {
                var form = event.target && event.target.closest ? event.target.closest(FORM) : null;
                if (form) window.setTimeout(function () { update(form); }, 0); // cavabın bütün xanaları emal olunsun
            });
        });
        document.addEventListener("jd:vault-changed", vaultDone);
        document.addEventListener("jd:unwritten-closed", unlist);
        window.addEventListener("offline", updateAll);
        window.addEventListener("online", updateAll);
    };
    if (window.EMSReady.once) window.EMSReady.once("journal-savebar", wire);
    else wire();
    window.EMSJournalSavebar = { update: update };
})();
