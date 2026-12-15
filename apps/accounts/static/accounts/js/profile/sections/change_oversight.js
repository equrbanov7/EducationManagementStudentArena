/* =========================================================================
   «Dəyişikliklərə nəzarət» (kabinet bölməsi `change-oversight`) — 2026-12-15

   Sahib: «üzərinə klik edəndə modal açılsın, izah kimi — əvvəl belə idi, sonra
   belə oldu». Jurnal qaydalarının sətri (`[data-cov-detail]`) klikdə dialoqu
   (`#cov-detail`, `ems_ui/overlay.js` — fokus tələsi, Escape, fokusun qayıtması)
   açır və `data-cov-detail-url` JSON ucundan həmin sətrin xanalarını yükləyir:
   jurnal üzrə qruplar, hər xana üçün vaxt, tələbə, dərs / sütun, əvvəl → sonra,
   qeyd (növ + səbəb). Sətirdəki jurnal keçidlərinə klik dialoq açmır.

   AJAX-SAFE: qeydiyyat BİR dəfədir (`window.EMSChangeOversight`), klik
   `EMSDelegate` ilə (panel swap-a davamlı). Server mətni DOM-a yalnız
   `textContent` ilə yazılır.
   ========================================================================= */
(function (window, document) {
    "use strict";

    if (window.EMSChangeOversight) {
        return;
    }
    window.EMSChangeOversight = { version: 1 };

    var DIALOG_ID = "cov-detail";
    var requestSeq = 0;
    var controller = null;

    function i18n() {
        var node = document.getElementById("cov-detail-i18n");
        if (!node) {
            return {};
        }
        try {
            return JSON.parse(node.textContent || "{}") || {};
        } catch (err) {
            return {};
        }
    }

    function fmt(template, values) {
        return String(template || "").replace(/\{(\w+)\}/g, function (match, key) {
            return Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match;
        });
    }

    function el(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined && text !== null) {
            node.textContent = String(text);
        }
        return node;
    }

    function clear(node) {
        while (node && node.firstChild) {
            node.removeChild(node.firstChild);
        }
    }

    function body() {
        var dialog = document.getElementById(DIALOG_ID);
        return dialog ? dialog.querySelector("[data-cov-detail-body]") : null;
    }

    function setTitle(text) {
        var title = document.getElementById(DIALOG_ID + "-title");
        if (title && text) {
            title.textContent = text;
        }
    }

    function message(host, text, tone) {
        clear(host);
        host.appendChild(el("p", "cov-detail__msg" + (tone ? " cov-detail__msg--" + tone : ""), text));
    }

    function header(host, data, t) {
        var head = el("div", "cov-detail__head");
        var who = el("p", "cov-detail__who");
        who.appendChild(el("span", "cov-strong", (data.actor && data.actor.name) || "—"));
        if (data.actor && data.actor.username) {
            who.appendChild(el("span", "cov-muted", data.actor.username));
        }
        head.appendChild(who);
        var meta = (data.window && data.window.label ? data.window.label + " · " : "") +
            fmt(t.summary, { total: data.total || 0, journals: (data.journals || []).length });
        head.appendChild(el("p", "cov-detail__meta", meta));
        if (data.real_actors && data.real_actors.length) {
            head.appendChild(el("p", "cov-detail__meta", (t.real_actor || "") + " " + data.real_actors.join(", ")));
        }
        if (data.truncated) {
            head.appendChild(
                el("p", "cov-detail__note", fmt(t.truncated, { shown: data.shown || 0, total: data.total || 0 }))
            );
        }
        host.appendChild(head);
    }

    function changeCell(cell) {
        var td = el("td", "ems-table__nowrap cov-detail__change");
        td.appendChild(el("span", "cov-detail__old", cell.old));
        td.appendChild(el("span", "cov-detail__arrow", " → "));
        td.appendChild(el("strong", "cov-detail__new", cell.new));
        return td;
    }

    function noteCell(cell) {
        var td = el("td", "cov-note");
        td.appendChild(el("span", "cov-muted", cell.kind_label || ""));
        if (cell.reason) {
            td.appendChild(el("span", "cov-note--block", cell.reason));
        }
        return td;
    }

    function journalBlock(journal, t) {
        var section = el("section", "cov-detail__journal");
        var head = el("header", "cov-detail__jhead");
        var title = el("h3", "cov-detail__jtitle");
        if (journal.url) {
            var link = el("a", "cov-link", journal.label);
            link.href = journal.url;
            title.appendChild(link);
        } else {
            title.textContent = journal.label || "—";
        }
        head.appendChild(title);
        head.appendChild(
            el("span", "cov-rule__count", fmt(t.journal_count, { shown: journal.shown, total: journal.total }))
        );
        section.appendChild(head);

        var wrap = el("div", "ems-tablewrap");
        var scroll = el("div", "ems-tablescroll");
        var table = el("table", "ems-table ems-table--zebra cov-table cov-detail__table");
        var headRow = el("tr");
        [t.col_time, t.col_student, t.col_item, t.col_change, t.col_note].forEach(function (label) {
            var th = el("th", null, label || "");
            th.scope = "col";
            headRow.appendChild(th);
        });
        var thead = el("thead");
        thead.appendChild(headRow);
        table.appendChild(thead);
        var tbody = el("tbody");
        (journal.cells || []).forEach(function (cell) {
            var tr = el("tr");
            tr.appendChild(el("td", "ems-table__nowrap", cell.time));
            tr.appendChild(el("td", null, cell.student));
            tr.appendChild(el("td", null, cell.item));
            tr.appendChild(changeCell(cell));
            tr.appendChild(noteCell(cell));
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        scroll.appendChild(table);
        wrap.appendChild(scroll);
        section.appendChild(wrap);
        return section;
    }

    function render(host, data, t) {
        clear(host);
        header(host, data, t);
        if (!data.journals || !data.journals.length) {
            host.appendChild(el("p", "cov-detail__msg", t.empty));
            return;
        }
        data.journals.forEach(function (journal) {
            host.appendChild(journalBlock(journal, t));
        });
    }

    function load(row) {
        var root = row.closest("[data-cov-detail-url]");
        var host = body();
        if (!root || !host || !window.EMSOverlay || !window.EMSCore) {
            return;
        }
        var t = i18n();
        setTitle(row.getAttribute("data-cov-rule-title"));
        message(host, t.loading, "muted");
        window.EMSOverlay.open(DIALOG_ID);

        if (controller && typeof controller.abort === "function") {
            controller.abort();
        }
        controller = typeof window.AbortController === "function" ? new window.AbortController() : null;
        var seq = (requestSeq += 1);
        var url = root.getAttribute("data-cov-detail-url") + "?" + row.getAttribute("data-cov-detail");
        window.EMSCore.fetchJSON(url, controller ? { signal: controller.signal } : {})
            .then(function (data) {
                if (seq !== requestSeq) {
                    return;
                }
                render(host, data || {}, t);
            })
            .catch(function (err) {
                if (seq !== requestSeq || (err && err.name === "AbortError")) {
                    return;
                }
                var offline = err && err.offline && window.EMSCore.offlineMessage;
                message(host, offline ? window.EMSCore.offlineMessage() : t.error, "danger");
            });
    }

    window.EMSDelegate.on("click", "[data-cov-detail]", function (event, row) {
        // Jurnal keçidi (çip) öz səhifəsinə aparır — dialoq açılmır.
        if (event.target && event.target.closest && event.target.closest("a[href]")) {
            return;
        }
        event.preventDefault();
        load(row);
    });
})(window, document);
