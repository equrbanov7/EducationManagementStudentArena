/* ip_blocks_filters.js — «IP blokları»: filtrlər, «Bloklar» və «Riskli hesablar» (sahib 2026-12-22).
 *
 * API: <apiBase>search/ (GET q, group, period, kind, warned, page, risky_page) → {blocks, risky, actions};
 *      <apiBase>warn/ (POST user, title, message) — bir nəfərə xəbərdarlıq (təsdiqdən sonra).
 * Hər şey serverdə filtrlənir və səhifələnir; pager — layihənin EMSPager komponenti (.ems-pager).
 * Sətirlərdəki IP / «Bloku aç» / «Blokla» düymələri ip_blocks.js-in kök dinləyicisinə düşür (eyni data-atributlar);
 * ip_blocks.js hər yenilənmədə `ipb:changed` göndərir — siyahı təzələnir.
 * AJAX-safe: EMSReady; dinləyicilər kök elementə BİR dəfə (WeakSet). Bütün mətn escape olunur. Inline style yoxdur.
 */
(function () {
    "use strict";

    var bound = new WeakSet();

    function esc(value) {
        return String(value == null ? "" : value)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }

    function fmt(text, values) {
        return String(text).replace(/\{(\w+)\}/g, function (match, name) {
            return values && values[name] != null ? String(values[name]) : match;
        });
    }

    function when(iso) {
        var d = iso ? new Date(iso) : null;
        if (!d || isNaN(d)) return "—";
        var two = function (n) { return String(n).padStart(2, "0"); };
        return [two(d.getDate()), two(d.getMonth() + 1), d.getFullYear()].join(".") + " " +
            two(d.getHours()) + ":" + two(d.getMinutes());
    }

    function confirmDialog(title, body) {
        if (window.EMSConfirm && typeof window.EMSConfirm.open === "function") {
            return window.EMSConfirm.open({ title: title, body: body, danger: true });
        }
        return Promise.resolve(false);
    }

    function init(root) {
        var form = root.querySelector("#ipb-filters");
        var box = root.querySelector("#ipb-filtered");
        if (!form || !box) return;
        var i18n = {};
        try {
            var node = root.closest("[data-profile-section-panel]").querySelector("#ipb-i18n");
            i18n = node ? JSON.parse(node.textContent || "{}") : {};
        } catch (error) {
            i18n = {};
        }
        function t(key) {
            return Object.prototype.hasOwnProperty.call(i18n, key) ? i18n[key] : key;
        }
        var api = root.dataset.apiBase;
        var state = { page: 1, riskyPage: 1, seq: 0, timer: null, risky: {} };

        function query() {
            var params = new URLSearchParams();
            var data = new FormData(form);
            ["q", "group", "period", "kind"].forEach(function (name) {
                var value = String(data.get(name) || "").trim();
                if (value) params.set(name, value);
            });
            if (data.get("warned")) params.set("warned", "1");
            params.set("page", String(state.page));
            params.set("risky_page", String(state.riskyPage));
            return params.toString();
        }

        function load() {
            var current = (state.seq += 1);
            return fetch(api + "search/?" + query(), {
                credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" },
            }).then(function (response) {
                if (!response.ok) throw new Error(t("loadError"));
                return response.json();
            }).then(function (json) {
                if (current === state.seq) render(json.data || {});
            }).catch(function () {
                if (current !== state.seq) return;
                box.querySelector("[data-ipb-blocks]").innerHTML = '<div class="ipb-empty">' + esc(t("loadError")) + "</div>";
                box.querySelector("[data-ipb-risky]").innerHTML = "";
            });
        }

        function reload(resetPages) {
            if (resetPages) {
                state.page = 1;
                state.riskyPage = 1;
            }
            load();
        }

        function ipLink(ip) {
            return '<button type="button" class="ipb-ip" data-ipb-detail="' + esc(ip) + '" aria-haspopup="dialog" title="' +
                esc(t("detailOpen")) + '"><code>' + esc(ip) + "</code></button>";
        }

        function personCell(person) {
            if (!person) return '<span class="ipb-sub">' + esc(t("noPerson")) + "</span>";
            return '<span class="ipb-person"><strong>' + esc(person.full_name || person.username) + "</strong>" +
                '<span class="ipb-sub">' + esc(person.username) + (person.place ? " · " + esc(person.place) : "") +
                "</span></span>";
        }

        function warnedCell(warned) {
            if (!warned) return '<span class="ipb-sub">' + esc(t("notWarned")) + "</span>";
            return '<span class="ipb-tag ipb-tag--warn">' +
                esc(fmt(t(warned.auto ? "warnedAuto" : "warnedManual"), { when: when(warned.at) })) + "</span>";
        }

        function accountCell(status) {
            if (status === "auto_suspended") {
                return '<span class="ipb-tag ipb-tag--blocked">' + esc(t("accountAutoSuspended")) + "</span>";
            }
            if (status === "blocked") return '<span class="ipb-tag ipb-tag--blocked">' + esc(t("accountBlocked")) + "</span>";
            return '<span class="ipb-tag ipb-tag--ok">' + esc(t("accountActive")) + "</span>";
        }

        function blockState(row) {
            if (row.kind === "manual") {
                if (row.active) {
                    return '<span class="ipb-tag ipb-tag--blocked">' + esc(row.permanent ? t("permanent") :
                        t("stateActive") + " · " + when(row.expires_at)) + "</span>";
                }
                if (row.revoked_at) return esc(t("revoked") + " · " + (row.revoked_by || "—") + " · " + when(row.revoked_at));
                return esc(t("expired"));
            }
            if (row.internal) return '<span class="ipb-tag">' + esc(t("internal")) + "</span>";
            return row.active ? '<span class="ipb-tag ipb-tag--blocked">' + esc(t("blocked")) + "</span>" :
                '<span class="ipb-tag">' + esc(t("notActive")) + "</span>";
        }

        function blockAction(row) {
            if (row.kind === "manual") {
                if (!row.active) return "";
                return '<button type="button" class="ems-btn ems-btn--sm" data-ipb-revoke="' + esc(row.id) +
                    '" data-ipb-target="' + esc(row.ip) + '">' + esc(t("unblock")) + "</button>";
            }
            if (row.active || row.internal) return "";
            return '<button type="button" class="ems-btn ems-btn--sm ems-btn--danger" data-ipb-fill="' + esc(row.ip) + '">' +
                '<i class="fas fa-ban" aria-hidden="true"></i> ' + esc(t("block")) + "</button>";
        }

        function blockRows(items) {
            return items.map(function (row) {
                var who = row.kind === "manual" && row.created_by ? '<span class="ipb-sub">' + esc(row.created_by) + "</span>" : "";
                return '<tr class="ipb-row" data-ipb-detail="' + esc(row.ip) + '"><td>' + ipLink(row.ip) + "</td><td>" +
                    '<span class="ipb-tag">' + esc(t(row.kind === "manual" ? "kindManual" : "kindAuto")) + "</span></td>" +
                    '<td class="ipb-wrap">' + esc(row.reason) + "</td><td>" + personCell(row.person) +
                    (row.person && row.person.warned ? " " + warnedCell(row.person.warned) : "") +
                    '</td><td class="ipb-num">' + esc(row.kind === "auto" ? row.hits : "—") + "</td><td>" +
                    esc(when(row.when)) + who + "</td><td>" + blockState(row) + "</td><td>" + blockAction(row) + "</td></tr>";
            });
        }

        function riskyActions(row, actions) {
            var html = "";
            if (actions.can_warn) {
                html += '<button type="button" class="ems-btn ems-btn--sm" data-ipb-warn="' + esc(row.id) + '">' +
                    '<i class="fas fa-triangle-exclamation" aria-hidden="true"></i> ' + esc(t("warnAction")) + "</button>";
            }
            if (actions.block_url && row.status === "active") {
                html += '<a class="ems-btn ems-btn--sm ems-btn--danger" href="' + esc(actions.block_url +
                    encodeURIComponent(row.username)) + '" title="' + esc(t("blockAccountHint")) + '">' +
                    '<i class="fas fa-user-lock" aria-hidden="true"></i> ' + esc(t("blockAccount")) + "</a>";
            }
            return '<div class="ipb-actions">' + html + "</div>";
        }

        function riskyRows(risky, actions) {
            state.risky = {};
            return (risky.items || []).map(function (row) {
                state.risky[String(row.id)] = row;
                var ips = (row.ips || []).map(ipLink).join(" ");
                if (row.ip_count > (row.ips || []).length) {
                    ips += ' <span class="ipb-sub">' + esc(fmt(t("ipsMore"), { count: row.ip_count - row.ips.length })) + "</span>";
                }
                var hot = row.blocks >= risky.threshold ?
                    ' <span class="ipb-tag ipb-tag--blocked" title="' + esc(t("overThreshold")) + '">!</span>' : "";
                return "<tr><td>" + personCell(row) + '</td><td class="ipb-num">' + esc(row.blocks) + hot +
                    '</td><td><span class="ipb-sub">' + esc(row.ip_count) + '</span><div class="ipb-ips">' + ips +
                    "</div></td><td>" + esc(when(row.last_block)) + "</td><td>" + warnedCell(row.warned) + "</td><td>" +
                    accountCell(row.status) + "</td><td>" + riskyActions(row, actions) + "</td></tr>";
            });
        }

        function table(head, rows, empty) {
            if (!rows.length) return '<div class="ipb-empty">' + esc(empty) + "</div>";
            var html = '<div class="ipb-table-wrap"><table class="ipb-table"><thead><tr>';
            head.forEach(function (label) { html += "<th>" + esc(label) + "</th>"; });
            return html + "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
        }

        function pager(host, meta, onPage) {
            if (!host) return;
            if (!window.EMSPager) {
                host.textContent = "";
                return;
            }
            window.EMSPager.render(host, {
                page: meta.page, pages: meta.pages, total: meta.total, first: meta.first, last: meta.last, onPage: onPage,
            });
        }

        function render(data) {
            var blocks = data.blocks || { items: [] };
            var risky = data.risky || { items: [] };
            var actions = data.actions || {};
            state.lastRisky = risky;
            box.querySelector("[data-ipb-blocks]").innerHTML = table(
                [t("colIp"), t("colType"), t("colReason"), t("colPerson"), t("colHits"), t("colWhen"), t("colStatus"), ""],
                blockRows(blocks.items || []), t("blocksEmpty"));
            box.querySelector("[data-ipb-risky]").innerHTML = table(
                [t("colPerson"), t("colBlocks"), t("colIps"), t("colLastBlock"), t("colWarned"), t("colAccountState"), ""],
                riskyRows(risky, actions), t("riskyEmpty"));
            box.querySelector("[data-ipb-blocks-total]").textContent = fmt(t("blocksTotal"), { total: blocks.total || 0 });
            box.querySelector("[data-ipb-risky-total]").textContent = fmt(t("blocksTotal"), { total: risky.total || 0 });
            pager(box.querySelector("[data-ipb-blocks-pager]"), blocks, function (number) {
                state.page = number;
                load();
            });
            pager(box.querySelector("[data-ipb-risky-pager]"), risky, function (number) {
                state.riskyPage = number;
                load();
            });
        }

        function openWarn(row) {
            var dialog = root.querySelector("#ipb-warn");
            if (!dialog || !window.EMSOverlay) return;
            var warnForm = dialog.querySelector("#ipb-warn-form");
            warnForm.elements.user.value = String(row.id);
            warnForm.elements.title.value = (state.lastRisky && state.lastRisky.warning_title) || "";
            warnForm.elements.message.value = row.warning_text || "";
            dialog.querySelector("[data-ipb-warn-to]").textContent = fmt(t("warnTo"), {
                person: (row.full_name || row.username) + " · " + row.username,
            });
            var error = dialog.querySelector("[data-ipb-warn-error]");
            error.hidden = true;
            error.textContent = "";
            window.EMSOverlay.open(dialog);
        }

        function sendWarn(button) {
            var dialog = root.querySelector("#ipb-warn");
            var warnForm = dialog.querySelector("#ipb-warn-form");
            var error = dialog.querySelector("[data-ipb-warn-error]");
            var row = state.risky[warnForm.elements.user.value] || {};
            confirmDialog(t("confirmWarnTitle"), fmt(t("confirmWarnBody"), {
                person: row.full_name || row.username || "",
            })).then(function (ok) {
                if (!ok) return null;
                button.disabled = true;
                return fetch(api + "warn/", {
                    method: "POST",
                    credentials: "same-origin",
                    headers: { "X-CSRFToken": root.dataset.csrf, "X-Requested-With": "XMLHttpRequest" },
                    body: new FormData(warnForm),
                }).then(function (response) {
                    return response.json().catch(function () { return {}; }).then(function (json) {
                        if (!response.ok) throw new Error(json.detail || t("loadError"));
                        if (window.EMSOverlay) window.EMSOverlay.close(dialog);
                        if (window.EMSToast && typeof window.EMSToast.show === "function") window.EMSToast.show(t("warnSent"), "success");
                        return load();
                    });
                });
            }).catch(function (err) {
                error.textContent = err.message || t("loadError");
                error.hidden = false;
            }).then(function () { button.disabled = false; });
        }

        if (bound.has(root)) {
            reload(true);
            return;
        }
        bound.add(root);

        form.addEventListener("submit", function (event) { event.preventDefault(); reload(true); });
        form.addEventListener("input", function (event) {
            if (event.target.name !== "q") return;
            window.clearTimeout(state.timer);
            state.timer = window.setTimeout(function () { reload(true); }, 350);
        });
        form.addEventListener("change", function (event) {
            if (event.target.name === "q") return;
            reload(true);
        });
        form.addEventListener("reset", function () {
            window.setTimeout(function () {
                var select = form.querySelector("#ipb-group");
                if (select && window.EMSBootstrapSelect && typeof window.EMSBootstrapSelect.refresh === "function") {
                    window.EMSBootstrapSelect.refresh(select);
                }
                reload(true);
            }, 0);
        });
        root.addEventListener("ipb:changed", function () { load(); });
        root.addEventListener("click", function (event) {
            var warn = event.target.closest && event.target.closest("[data-ipb-warn]");
            if (warn && root.contains(warn)) {
                event.preventDefault();
                openWarn(state.risky[warn.getAttribute("data-ipb-warn")] || {});
                return;
            }
            var send = event.target.closest && event.target.closest("[data-ipb-warn-send]");
            if (send && root.contains(send)) {
                event.preventDefault();
                sendWarn(send);
            }
        });
        load();
    }

    function boot() {
        var root = document.getElementById("ipb-root");
        if (root) init(root);
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(boot);
    } else if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
