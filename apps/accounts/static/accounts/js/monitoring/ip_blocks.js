/* ip_blocks.js — «Sistem idarəetməsi → IP blokları» (sahib 2026-12-15, SOC).
 *
 * API: /api/superadmin/monitoring/ip-blocks/ (GET siyahı; ?traffic=1 — Loki-dən ən aktiv IP-lər),
 * create/ (POST target, duration, reason), <id>/revoke/, auto/unblock/ (POST ip). Superadmin və RİM rəhbəri.
 * IP-yə (və ya sətrə) klik → həmin ünvandan daxil olan hesablar modalı: ip_blocks_detail.js (sahib 2026-12-16).
 * AJAX-safe: EMSReady hər bölmə dəyişməsində işləyir; hadisələr kök element üzərində BİR dəfə bağlanır
 * (WeakSet). Bütün mətn (IP, səbəb, istifadəçi adı) escape olunur — IP/səbəbi hücumçu da idarə edə bilər.
 * Inline style yoxdur. Təsdiq: EMSConfirm (yoxdursa əməl edilmir).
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
        // Chrome-da «az» lokalı yoxdur (ISO-ya düşür) — gg.aa.iiii əl ilə yığılır.
        var two = function (n) { return String(n).padStart(2, "0"); };
        return [two(d.getDate()), two(d.getMonth() + 1), d.getFullYear()].join(".") + " " +
            two(d.getHours()) + ":" + two(d.getMinutes());
    }

    function confirmDialog(title, body, danger) {
        if (window.EMSConfirm && typeof window.EMSConfirm.open === "function") {
            return window.EMSConfirm.open({ title: title, body: body, danger: Boolean(danger) });
        }
        // EMSConfirm base.html-də həmişə var; yoxdursa təsdiqsiz heç nə etmirik.
        return Promise.resolve(false);
    }

    function init(root) {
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
        var csrf = root.dataset.csrf;
        var body = root.querySelector("#ipb-body");
        var form = root.querySelector("#ipb-form");
        var errorBox = root.querySelector("#ipb-error");
        var traffic = null;

        function post(url, fields) {
            // Sahə yoxdursa gövdəsiz POST: boş FormData-nı prod-un Daphne qatı 400 ilə rədd edir (bax core/http.js) —
            // «Bloku aç» buna görə işləmirdi.
            var keys = Object.keys(fields);
            var data = keys.length ? new FormData() : undefined;
            keys.forEach(function (key) { data.append(key, fields[key]); });
            return fetch(url, {
                method: "POST",
                credentials: "same-origin",
                headers: { "X-CSRFToken": csrf, "X-Requested-With": "XMLHttpRequest" },
                body: data,
            }).then(function (response) {
                return response.json().catch(function () { return {}; }).then(function (json) {
                    if (!response.ok) throw new Error(json.detail || t("loadError"));
                    return json;
                });
            });
        }

        function showError(message) {
            errorBox.textContent = message || "";
            errorBox.hidden = !message;
        }

        function ipButton(ip, disabled) {
            if (disabled) return "";
            return '<button type="button" class="ems-btn ems-btn--sm ems-btn--danger" data-ipb-fill="' + esc(ip) + '">' +
                '<i class="fas fa-ban" aria-hidden="true"></i> ' + esc(t("block")) + "</button>";
        }

        function ipLink(ip) {
            return '<button type="button" class="ipb-ip" data-ipb-detail="' + esc(ip) + '" aria-haspopup="dialog" title="' +
                esc(t("detailOpen")) + '"><code>' + esc(ip) + "</code></button>";
        }

        function rowStart(ip) {
            return '<tr class="ipb-row" data-ipb-detail="' + esc(ip) + '"><td>' + ipLink(ip) + "</td>";
        }

        function status(row) {
            if (row.blocked) return '<span class="ipb-tag ipb-tag--blocked">' + esc(t("blocked")) + "</span>";
            if (row.internal) return '<span class="ipb-tag">' + esc(t("internal")) + "</span>";
            return "";
        }

        function table(title, head, rows, empty, extraHead) {
            var html = '<section class="ipb-card"><header class="ipb-card__head"><h3 class="ipb-card__title">' +
                esc(title) + "</h3>" + (extraHead || "") + "</header>";
            if (!rows.length) return html + '<div class="ipb-empty">' + esc(empty || t("empty")) + "</div></section>";
            html += '<div class="ipb-table-wrap"><table class="ipb-table"><thead><tr>';
            head.forEach(function (label) { html += "<th>" + esc(label) + "</th>"; });
            return html + "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div></section>";
        }

        function manualRows(items) {
            return items.map(function (row) {
                return rowStart(row.network) + '<td class="ipb-wrap">' + esc(row.reason) +
                    "</td><td>" + (row.permanent ? '<span class="ipb-tag ipb-tag--blocked">' + esc(t("permanent")) +
                    "</span>" : esc(when(row.expires_at))) + "</td><td>" + esc(row.created_by || "—") + "</td><td>" +
                    esc(when(row.created_at)) + '</td><td><button type="button" class="ems-btn ems-btn--sm" ' +
                    'data-ipb-revoke="' + esc(row.id) + '" data-ipb-target="' + esc(row.network) + '">' +
                    esc(t("unblock")) + "</button></td></tr>";
            });
        }

        function autoRows(items) {
            return items.map(function (row) {
                return rowStart(row.ip) + '<td class="ipb-wrap">' + esc(row.reason) +
                    '</td><td class="ipb-num">' + esc(row.level) + "</td><td>" +
                    esc(fmt(t("minutesLeft"), { minutes: Math.max(1, Math.round(row.seconds_left / 60)) })) +
                    '</td><td><button type="button" class="ems-btn ems-btn--sm" data-ipb-unblock="' + esc(row.ip) +
                    '">' + esc(t("unblock")) + "</button></td></tr>";
            });
        }

        /* Avtomatik blok 15 dəq–24 saatlıqdır: bitəndə yuxarıdakı siyahıdan itir, izi burada qalır (sahib 2026-12-17). */
        function autoHistoryRows(items) {
            return items.map(function (row) {
                // Sahib 2026-12-22: bu ünvana görə avtomatik xəbərdarlıq almış hesablar — kiçik nişan.
                var warned = (row.warned || []).map(function (name) {
                    return ' <span class="ipb-tag ipb-tag--warn">' + esc(fmt(t("warnedUser"), { user: name })) + "</span>";
                }).join("");
                return rowStart(row.ip) + '<td class="ipb-wrap">' + esc(row.reason) + warned + '</td><td class="ipb-num">' +
                    esc(row.count) + "</td><td>" + esc(when(row.last_seen)) + "</td><td>" +
                    (row.blocked ? status(row) : '<span class="ipb-tag">' + esc(t("notActive")) + "</span>") +
                    "</td><td>" + ipButton(row.ip, row.blocked) + "</td></tr>";
            });
        }

        function attackerRows(items) {
            return items.map(function (row) {
                return rowStart(row.ip) + '<td class="ipb-num">' + esc(row.hits) +
                    '</td><td class="ipb-wrap">' + esc((row.types || []).join(", ")) + "</td><td>" +
                    esc(when(row.last_seen)) + "</td><td>" + status(row) + "</td><td>" +
                    ipButton(row.ip, row.blocked) + "</td></tr>";
            });
        }

        function trafficBlock() {
            var button = '<button type="button" class="ems-btn ems-btn--sm" data-ipb-traffic="1">' +
                '<i class="fas fa-rotate" aria-hidden="true"></i> ' + esc(t("trafficLoad")) + "</button>";
            var title = fmt(t("trafficTitle"), { minutes: (traffic && traffic.minutes) || 15 });
            if (!traffic) return table(title, [], [], " ", button);
            if (traffic.status !== "ok") return table(title, [], [], t("trafficUnavailable"), button);
            var rows = traffic.items.map(function (row) {
                return rowStart(row.ip) + '<td class="ipb-num">' + esc(row.requests) +
                    '</td><td class="ipb-num">' + esc(row.per_minute) + '</td><td class="ipb-num">' + esc(row.errors) +
                    "</td><td>" + status(row) + "</td><td>" + ipButton(row.ip, row.blocked) + "</td></tr>";
            });
            return table(title, [t("colIp"), t("colRequests"), t("colPerMinute"), t("colErrors"), t("colStatus"), ""],
                rows, null, button);
        }

        function historyRows(items) {
            return items.map(function (row) {
                var state = row.revoked_at ? t("revoked") + " · " + (row.revoked_by || "—") + " · " +
                    when(row.revoked_at) : t("expired");
                return rowStart(row.network) + '<td class="ipb-wrap">' + esc(row.reason) +
                    "</td><td>" + esc(row.created_by || "—") + " · " + esc(when(row.created_at)) + "</td><td>" +
                    esc(state) + "</td></tr>";
            });
        }

        function render(data) {
            var myIp = root.querySelector("#ipb-myip");
            if (myIp) myIp.textContent = data.my_ip ? fmt(t("myIp"), { ip: data.my_ip }) : "";
            var shield = data.shield || {};
            var note = shield.auto_block ? fmt(t("shieldState"), {
                threshold: shield.threshold, minutes: Math.round((shield.window_seconds || 600) / 60),
            }) : t("shieldOff");
            body.innerHTML = '<p class="ipb-note"><i class="fas fa-shield-halved" aria-hidden="true"></i> ' +
                esc(note) + "</p>" +
                table(t("manualTitle"), [t("colIp"), t("colReason"), t("colUntil"), t("colWho"), t("colWhen"), ""],
                    manualRows(data.manual || [])) +
                table(t("autoTitle"), [t("colIp"), t("colReason"), t("colLevel"), t("colUntil"), ""],
                    autoRows(data.auto || []), t("autoEmpty")) +
                table(t("autoHistoryTitle"), [t("colIp"), t("colReason"), t("colHits"), t("colWhen"), t("colStatus"), ""],
                    autoHistoryRows(data.auto_history || [])) +
                table(t("attackersTitle"), [t("colIp"), t("colHits"), t("colTypes"), t("colWhen"), t("colStatus"), ""],
                    attackerRows(data.attackers || [])) +
                trafficBlock() +
                table(t("historyTitle"), [t("colIp"), t("colReason"), t("colWho"), t("colStatus")],
                    historyRows(data.history || []));
        }

        function load(withTraffic) {
            return fetch(api + (withTraffic ? "?traffic=1" : ""), {
                credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" },
            }).then(function (response) {
                if (!response.ok) throw new Error(t("loadError"));
                return response.json();
            }).then(function (json) {
                var data = json.data || {};
                if (withTraffic) traffic = data.traffic || { status: "degraded", items: [] };
                render(data);
            }).catch(function () {
                body.innerHTML = '<div class="ipb-empty">' + esc(t("loadError")) + "</div>";
            });
        }

        if (bound.has(root)) {
            load(false);
            return;
        }
        bound.add(root);

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            showError("");
            var target = form.elements.target.value.trim();
            var reason = form.elements.reason.value.trim();
            var choice = form.querySelector('input[name="duration"]:checked');
            var durationLabel = choice ? choice.parentNode.textContent.trim() : "";
            confirmDialog(t("confirmBlockTitle"), fmt(t("confirmBlockBody"), { target: target, duration: durationLabel }),
                true).then(function (ok) {
                if (!ok) return null;
                return post(api + "create/", { target: target, reason: reason, duration: choice ? choice.value : "" })
                    .then(function () {
                        form.elements.target.value = "";
                        form.elements.reason.value = "";
                        return load(Boolean(traffic));
                    });
            }).catch(function (error) { showError(error.message); });
        });

        root.addEventListener("click", function (event) {
            var target = event.target.closest && event.target.closest("[data-ipb-revoke],[data-ipb-unblock],[data-ipb-fill],[data-ipb-traffic],[data-ipb-detail]");
            if (!target || !root.contains(target)) return;
            if (target.hasAttribute("data-ipb-fill")) {
                // Modalın «Blokla» düyməsi də bura düşür: əvvəl modal bağlanır, sonra forma dolur.
                if (window.EMSOverlay && target.closest(".ems-overlay")) window.EMSOverlay.close(target);
                form.elements.target.value = target.getAttribute("data-ipb-fill");
                form.scrollIntoView({ behavior: "smooth", block: "start" });
                form.elements.reason.focus();
                return;
            }
            if (target.hasAttribute("data-ipb-detail")) {
                // Sətirdən mətn seçilirsə (kopyalama) modal açılmasın.
                if (target.tagName === "TR" && String(window.getSelection ? window.getSelection() : "")) return;
                if (window.EMSIpBlockDetail) {
                    window.EMSIpBlockDetail.open({ root: root, ip: target.getAttribute("data-ipb-detail"), t: t });
                }
                return;
            }
            if (target.hasAttribute("data-ipb-traffic")) {
                target.disabled = true;
                load(true);
                return;
            }
            var ip = target.getAttribute("data-ipb-target") || target.getAttribute("data-ipb-unblock");
            confirmDialog(t("confirmUnblockTitle"), fmt(t("confirmUnblockBody"), { target: ip }), false).then(function (ok) {
                if (!ok) return null;
                var request = target.hasAttribute("data-ipb-revoke") ?
                    post(api + target.getAttribute("data-ipb-revoke") + "/revoke/", {}) :
                    post(api + "auto/unblock/", { ip: ip });
                return request.then(function () { return load(Boolean(traffic)); });
            }).catch(function (error) { showError(error.message); });
        });

        load(false);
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
