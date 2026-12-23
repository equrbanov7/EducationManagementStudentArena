/* ip_blocks_detail.js — «IP blokları»nda IP-yə klik → «bu ünvandan kim daxil olub» modalı (sahib 2026-12-16).
 *
 * window.EMSIpBlockDetail.open({ root, ip, t }) — ip_blocks.js çağırır. Dialoq: #ipb-detail (ems_ui/overlay.js —
 * fokus tələsi, Escape). API: <api>detail/?ip=. Server mətni DOM-a yalnız textContent ilə düşür: uğursuz cəhddə
 * yazılan adı hücumçu özü seçir. Köhnə cavab yenisinin üstünə yazılmır (seq).
 * window.EMSIpBlockDetail.ui — element qurucuları; «İcazəli IP-lər» (ip_allow.js) də onları işlədir.
 */
(function (window, document) {
    "use strict";

    if (window.EMSIpBlockDetail && window.EMSIpBlockDetail.ui) return;

    var DIALOG_ID = "ipb-detail";
    var seq = 0;

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function fmt(text, values) {
        return String(text).replace(/\{(\w+)\}/g, function (match, name) {
            return values[name] != null ? String(values[name]) : match;
        });
    }

    function when(iso, seconds) {
        var d = iso ? new Date(iso) : null;
        if (!d || isNaN(d)) return "—";
        // Chrome-da «az» lokalı yoxdur (ISO-ya düşür) — gg.aa.iiii əl ilə yığılır.
        var two = function (n) { return String(n).padStart(2, "0"); };
        return [two(d.getDate()), two(d.getMonth() + 1), d.getFullYear()].join(".") + " " +
            two(d.getHours()) + ":" + two(d.getMinutes()) + (seconds ? ":" + two(d.getSeconds()) : "");
    }

    function person(username, fullName, extra) {
        var box = el("div", "ipb-person");
        box.appendChild(el("strong", null, fullName || username || "—"));
        if (fullName && username) box.appendChild(el("span", "ipb-sub", username));
        if (extra) box.appendChild(el("span", "ipb-sub", extra));
        return box;
    }

    function tag(text, tone) {
        return el("span", "ipb-tag" + (tone ? " ipb-tag--" + tone : ""), text);
    }

    function table(head, rows, empty) {
        if (!rows.length) return el("p", "ipb-empty", empty);
        var wrap = el("div", "ipb-table-wrap");
        var node = el("table", "ipb-table");
        var headRow = el("tr");
        head.forEach(function (label, index) {
            var th = el("th", typeof rows[0][index] === "number" ? "ipb-num" : null, label);
            th.scope = "col";
            headRow.appendChild(th);
        });
        var thead = el("thead");
        thead.appendChild(headRow);
        node.appendChild(thead);
        var tbody = el("tbody");
        rows.forEach(function (cells) {
            var tr = el("tr");
            cells.forEach(function (cell) {
                var td = el("td", typeof cell === "number" ? "ipb-num" : null);
                if (cell && cell.nodeType) td.appendChild(cell);
                else td.textContent = cell == null ? "" : String(cell);
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        node.appendChild(tbody);
        wrap.appendChild(node);
        return wrap;
    }

    function section(title, head, rows, empty) {
        var box = el("section", "ipb-detail__part");
        box.appendChild(el("h3", "ipb-card__title", title));
        box.appendChild(table(head, rows, empty));
        return box;
    }

    function accountRows(items, t) {
        return items.map(function (row) {
            return [
                person(row.username, row.full_name, row.active ? "" : t("accountInactive")),
                row.role || "—", row.count, when(row.first_seen), when(row.last_seen),
            ];
        });
    }

    function attemptRows(items, t) {
        return items.map(function (row) {
            var state = !row.matched ? tag(t("attemptUnknown")) :
                (row.signed_in ? tag(t("attemptSignedIn"), "ok") : tag(t("attemptNever"), "blocked"));
            var who = el("div", "ipb-person");
            who.appendChild(el("code", null, row.typed));
            if (row.matched) who.appendChild(el("span", "ipb-sub", row.full_name || row.username));
            return [who, row.tries, when(row.last_seen), state];
        });
    }

    function render(host, data, t) {
        var accounts = data.accounts || { items: [] };
        var attempts = data.attempts || { items: [] };
        host.textContent = "";
        var tags = el("p", "ipb-detail__tags");
        if (data.own) tags.appendChild(tag(t("detailOwn"), "ok"));
        if (data.internal) tags.appendChild(tag(t("internal")));
        if (data.allowed) tags.appendChild(tag(t("allowed"), "ok"));
        if (data.blocked) tags.appendChild(tag(t("blocked"), "blocked"));
        if (tags.childNodes.length) host.appendChild(tags);
        host.appendChild(el("p", "ipb-hint", fmt(t("detailSummary"), {
            accounts: accounts.total, logins: accounts.logins, days: data.days,
        })));
        host.appendChild(section(t("accountsTitle"), [t("colAccount"), t("colRole"), t("colLogins"), t("colFirst"), t("colLast")],
            accountRows(accounts.items, t), t("accountsEmpty")));
        if (accounts.total > accounts.items.length) {
            host.appendChild(el("p", "ipb-hint", fmt(t("accountsMore"), { shown: accounts.items.length, total: accounts.total })));
        }
        if (accounts.hidden) host.appendChild(el("p", "ipb-hint", fmt(t("accountsHidden"), { count: accounts.hidden })));
        host.appendChild(section(t("attemptsTitle"), [t("colTyped"), t("colTries"), t("colLast"), t("colStatus")],
            attemptRows(attempts.items, t), t("attemptsEmpty")));
        if (attempts.truncated) {
            host.appendChild(el("p", "ipb-hint", fmt(t("attemptsMore"), { shown: attempts.items.length })));
        }
        host.appendChild(section(t("eventsTitle"), [t("colTypes"), t("colHits"), t("colLast")],
            (data.events || []).map(function (row) { return [row.type, row.hits, when(row.last_seen)]; }), t("eventsEmpty")));
        host.appendChild(el("p", "ipb-hint", t("detailSharedNote")));
    }

    function open(options) {
        var dialog = document.getElementById(DIALOG_ID);
        if (!dialog || !window.EMSOverlay) return;
        var t = options.t;
        var host = dialog.querySelector("[data-ipb-detail-body]");
        var block = dialog.querySelector("[data-ipb-fill]");
        var title = document.getElementById(DIALOG_ID + "-title");
        var current = (seq += 1);
        title.textContent = fmt(t("detailTitle"), { ip: options.ip });
        block.setAttribute("data-ipb-fill", options.ip);
        block.hidden = true;
        host.textContent = "";
        host.appendChild(el("p", "ipb-empty", t("detailLoading")));
        window.EMSOverlay.open(dialog);
        window.fetch(options.root.dataset.apiBase + "detail/?ip=" + encodeURIComponent(options.ip), {
            credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" },
        }).then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (json) {
                if (!response.ok) throw new Error(json.detail || t("loadError"));
                return json.data || {};
            });
        }).then(function (data) {
            if (current !== seq) return;
            render(host, data, t);
            block.hidden = Boolean(data.blocked || data.own || data.allowed);
        }).catch(function (error) {
            if (current !== seq) return;
            host.textContent = "";
            host.appendChild(el("p", "ipb-error", error.message || t("loadError")));
        });
    }

    window.EMSIpBlockDetail = {
        open: open,
        ui: { el: el, fmt: fmt, when: when, person: person, tag: tag, table: table, section: section },
    };
})(window, document);
