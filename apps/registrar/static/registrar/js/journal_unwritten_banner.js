/* Jurnalın «Yazılmamış qeydlər» zolağı — müəllim öz açıq qeydlərini yerindəcə səbəblə yazır (sahib 2026-12-23).

   Səbəb pəncərəsi cavabsız qalıb və ya jurnal BAŞQA cihazda açılıb: qeydlər server siyahısındadır
   (`#jd-unwritten-cells`, apps/registrar/journal_unwritten.py `open_cells`). «Səbəb yazıb yadda saxla (N)» eyni səbəb
   pəncərəsini açır (journal_full_edit.js) və ayrı yazı yolu YARATMIR:
     * xana bu vərəqdədir və jurnaldakı dəyər müəllimin gördüyüdür → xanaya qoyulur, adi avtomatik yazı aparır;
     * əks halda eyni ünvana, eyni qaydalarla göndərilir (journal_unsent.js `deliver`) — hüquq, kilid və toqquşmanı
       server yoxlayır, yazılmayan sətir siyahıda qalır.
   Bu cihazda sonra yazılmış dəyər heç vaxt köhnəsi ilə əvəz olunmur. Yalnız «Data bərpası» rejimində yüklənir.
   CSP: inline yoxdur; mətnlər data-atributlardadır. */
(function () {
    "use strict";

    if (!window.EMSDelegate || !window.EMSReady) return;

    var MODE = "form[data-jd-full-edit]";
    var closed = {}; // yazılmış / imtina edilmiş ÖZ sətirləri («növ:açar»)
    var job = null;

    function root() {
        return document.querySelector("[data-jd-unwritten]");
    }

    function vault() {
        var api = window.EMSJournalUnsent;
        return api && api.enabled() ? api : null;
    }

    function rows() {
        var el = document.getElementById("jd-unwritten-cells");
        try {
            return el ? JSON.parse(el.textContent) || [] : [];
        } catch (err) {
            return [];
        }
    }

    // Sətirlərin yaşı səhifə AÇILANDA hesablanıb; ondan sonra başqa cihazda yazılanı bu vərəq bilmir.
    function openedAt() {
        var el = document.getElementById("jd-unwritten-cells");
        if (!el) return Date.now();
        if (!el.hasAttribute("data-opened-at")) el.setAttribute("data-opened-at", String(Date.now()));
        return Number(el.getAttribute("data-opened-at"));
    }

    function entryOf(row) {
        var bits = row.value.split("|");
        var fields = {};
        fields["att__" + row.key] = bits[0];
        fields["score__" + row.key] = bits[1] || "";
        fields["orig__" + row.key] = row.seen;
        var link = window.EMSJournalVaultLink;
        return { off: link.offering(), kind: row.kind, cell: row.key, v: row.value, f: fields, at: openedAt() - (row.age || 0) * 1000 };
    }

    // Müəllim xananı bu vərəqdə yenidən yazıb və server qəbul edib (toqquşma / rədd deyil) — köhnə sətir bağlanıb.
    function rewritten(select, orig) {
        var before = select.closest("td").getAttribute("data-jd-unwritten-orig");
        var form = select.closest("form");
        return before !== null && orig !== before && !window.EMSJournalAutosave.state(form).refused.has(select);
    }

    // done — artıq jurnaldadır; grid — xanadadır / qoyula bilər; send — birbaşa göndərilir; newer — burada yeni dəyər var.
    function stateOf(row) {
        if (row.mine && closed[row.kind + ":" + row.key]) return "done";
        var C = window.EMSJournalCell;
        var entry = entryOf(row);
        var select = window.EMSJournalVaultLink.selectOf(entry);
        if (select) {
            var orig = C.orig(select).value;
            if (orig === row.value || (row.mine && rewritten(select, orig))) return "done";
            if (C.stamp(select) === row.value) return "grid";
            if (C.value(select) !== orig) return "newer";
        }
        var local = vault() && vault().list(entry.off).some(function (item) {
            return item.kind === row.kind && item.cell === row.key && item.v !== row.value;
        });
        if (local) return "newer";
        return select && orig === row.seen ? "grid" : "send";
    }

    function writable() {
        if (!vault() || !window.EMSJournalFullEdit) return [];
        return rows().filter(function (row) {
            return row.mine && row.kind === "mark" && ["grid", "send"].indexOf(stateOf(row)) >= 0;
        });
    }

    function refresh() {
        var box = root();
        if (!box) return;
        var left = rows().filter(function (row) {
            var done = stateOf(row) === "done";
            var item = box.querySelector('[data-jd-unwritten-item="' + row.id + '"]');
            if (item) item.hidden = done;
            return !done;
        }).length;
        Array.prototype.forEach.call(box.querySelectorAll("[data-jd-unwritten-group]"), function (group) {
            group.hidden = !group.querySelector("[data-jd-unwritten-item]:not([hidden])");
        });
        box.hidden = !left;
        var text = box.querySelector("[data-jd-unwritten-text]");
        if (text) text.textContent = (box.getAttribute("data-count-tpl") || "").replace("{n}", String(left));
        var button = box.querySelector("[data-jd-unwritten-save]");
        if (!button) return;
        var mine = writable().length;
        button.hidden = !mine;
        button.textContent = (button.getAttribute("data-label") || "").replace("{n}", String(mine));
    }

    function close(kind, cells) {
        if (cells.length) document.dispatchEvent(new CustomEvent("jd:unwritten-closed", { detail: { kind: kind, cells: cells } }));
    }

    // Xanaya qoyulan qeyd əvvəl öz yazılma vaxtı ilə seyfə düşür — server onu «indi yazılıb» sayıb başqa cihazdakı daha
    // yeni qeydi əvəz etməsin.
    function place(row) {
        var link = window.EMSJournalVaultLink;
        var entry = entryOf(row);
        if (window.EMSJournalCell.stamp(link.selectOf(entry)) !== entry.v) vault().keep(entry.off, entry.kind, entry.cell, entry.v, entry.f, entry.at);
        return link.place(entry);
    }

    function save(reason) {
        var form = document.querySelector(MODE);
        var rest = writable().filter(function (row) {
            return !(form && stateOf(row) === "grid" && place(row));
        });
        if (rest.length) {
            vault().deliver(rest.map(entryOf), { full_edit_reason: reason }, function (written, silent) {
                close("mark", written);
                var box = root();
                var text = (silent && box && box.getAttribute("data-msg-failed")) || "";
                if (text && window.EMSToast) window.EMSToast.show(text, "warning", 12000);
            });
        }
        var retry = form && form.querySelector("[data-jd-autosave-retry]");
        if (retry) retry.click(); // gözləmədən: vərəqdə səbəb gözləyən bütün xanalar bu səbəblə gedir
    }

    // Yalnız təsdiqdə sayılan qeydlər: vərəqdəki nüsxə də geri qayıdır, serverdəki öz sətirləri bağlanır.
    function discard(list) {
        var form = document.querySelector(MODE);
        var cells = [];
        list.forEach(function (row) {
            var select = window.EMSJournalVaultLink.selectOf(entryOf(row));
            if (select && window.EMSJournalCell.stamp(select) === row.value) cells.push({ select: select, value: select.value });
        });
        if (form && cells.length) window.EMSJournalFullEdit.revert(form, cells);
        vault().withdraw(window.EMSJournalVaultLink.offering(), "mark", list.map(function (row) {
            return row.key;
        }), 0, openedAt());
    }

    function lessons(list) {
        var out = [];
        list.forEach(function (row) {
            var name = row.label || "—";
            var known = out.filter(function (item) {
                return item.date === name;
            })[0];
            if (known) known.count += 1;
            else out.push({ date: name, count: 1 });
        });
        return out;
    }

    // Eyni səbəb vərəqdə gözləyən xanalara da gedir (`save` → retry) — pəncərə onların dərslərini də göstərir.
    function onSheet(list) {
        var form = document.querySelector(MODE);
        var auto = window.EMSJournalAutosave;
        return (form && auto ? auto.parkedCells(form) : [])
            .filter(function (select) {
                var key = window.EMSJournalCell.key(select);
                return !list.some(function (row) {
                    return row.key === key;
                });
            })
            .map(function (select) {
                var head = document.getElementById("jd-lesson-" + select.getAttribute("data-lesson"));
                return { label: head ? head.getAttribute("data-jd-hint-col") : "" };
            });
    }

    window.EMSDelegate.on("click", "[data-jd-unwritten-save]", function () {
        var list = writable();
        if (!list.length) return;
        job = job || { form: null, items: writable, confirm: save, discard: discard };
        window.EMSJournalFullEdit.ask(job, lessons(list.concat(onSheet(list))));
    });

    window.EMSReady(function () {
        // Səhifə açılandakı jurnal dəyəri: sonra dəyişibsə müəllim xananı bu vərəqdə özü yazıb.
        rows().forEach(function (row) {
            var link = window.EMSJournalVaultLink;
            var select = link && link.selectOf(entryOf(row));
            var td = select && select.closest("td");
            if (td && !td.hasAttribute("data-jd-unwritten-orig")) td.setAttribute("data-jd-unwritten-orig", window.EMSJournalCell.orig(select).value);
        });
        if (window.EMSJournalVaultLink) refresh();
    });
    window.EMSReady.once("journal-unwritten-banner", function () {
        // EMSDelegate YOX: eyni hadisə + seçici journal_grid_autosave.js-in işləyicisini əvəz edər, heç nə yazılmazdı.
        document.addEventListener("change", function (event) {
            if (event.target && event.target.closest && event.target.closest("form[data-jd-autosave] select")) refresh();
        });
        document.addEventListener("jd:unwritten-closed", function (event) {
            (event.detail.cells || []).forEach(function (key) {
                closed[event.detail.kind + ":" + key] = true;
            });
            refresh();
        });
        ["jd:autosave-saved", "jd:autosave-state", "jd:vault-changed"].forEach(function (name) {
            document.addEventListener(name, function () {
                window.setTimeout(refresh, 0); // cavabın bütün xanaları emal olunsun
            });
        });
    });
})();
