/* ip_allow.js — «IP blokları» → «İcazəli IP-lər» (sahib 2026-12-23): siyahı, əlavə, çıxarma, «İzlə» dialoqu.
 *
 * API: <apiBase>allow/ (GET), allow/create/ (POST target, label, duration), allow/<id>/revoke/ (POST),
 *      allow/<id>/activity/?range=1h|24h|7d (GET).
 * Element qurucuları (table, section, person…) — window.EMSIpBlockDetail.ui (ip_blocks_detail.js, əvvəl yüklənir).
 * Server mətni DOM-a yalnız textContent ilə düşür: yolu və yazılan adı ünvanın sahibi özü seçir.
 * AJAX-safe: EMSReady; dinləyicilər kartın / dialoqun özünə BİR dəfə (WeakSet). Köhnə cavab yenisini əvəz etmir (seq).
 */
(function (window, document) {
    "use strict";

    var bound = new WeakSet();

    function init(root) {
        var card = root.querySelector("#ipa-card");
        var dialog = root.querySelector("#ipa-activity");
        var ui = window.EMSIpBlockDetail && window.EMSIpBlockDetail.ui;
        if (!card || !dialog || !ui || bound.has(card)) return;
        bound.add(card);

        var i18n = {};
        try {
            i18n = JSON.parse(root.querySelector("#ipa-i18n").textContent || "{}");
        } catch (error) {
            i18n = {};
        }
        function t(key) {
            return Object.prototype.hasOwnProperty.call(i18n, key) ? i18n[key] : key;
        }

        var el = ui.el;
        var api = root.dataset.apiBase + "allow/";
        var form = card.querySelector("#ipa-form");
        var errorBox = card.querySelector("[data-ipa-error]");
        var list = card.querySelector("[data-ipa-list]");
        var history = card.querySelector("[data-ipa-history]");
        var rangeForm = dialog.querySelector("[data-ipa-range]");
        var host = dialog.querySelector("[data-ipa-activity-body]");
        var state = { seq: 0, rule: null };

        function request(url, fields) {
            var init = { credentials: "same-origin", headers: { "X-Requested-With": "XMLHttpRequest" } };
            if (fields) {
                init.method = "POST";
                init.headers["X-CSRFToken"] = root.dataset.csrf;
                // Sahəsiz FormData-nı Daphne qatı 400 ilə rədd edir (bax ip_blocks.js) — gövdəsiz göndərilir.
                if (Object.keys(fields).length) {
                    init.body = new FormData();
                    Object.keys(fields).forEach(function (key) { init.body.append(key, fields[key]); });
                }
            }
            return window.fetch(url, init).then(function (response) {
                return response.json().catch(function () { return {}; }).then(function (json) {
                    if (!response.ok) throw new Error(json.detail || t("loadError"));
                    return json.data || {};
                });
            });
        }

        function showError(message) {
            errorBox.textContent = message || "";
            errorBox.hidden = !message;
        }

        function toast(message) {
            if (window.EMSToast && typeof window.EMSToast.show === "function") window.EMSToast.show(message, "success");
        }

        function button(label, icon, attribute, row) {
            var node = el("button", "ems-btn ems-btn--sm");
            node.type = "button";
            node.setAttribute(attribute, row.id);
            node.setAttribute("data-ipa-network", row.network);
            var mark = el("i", "fas " + icon);
            mark.setAttribute("aria-hidden", "true");
            node.appendChild(mark);
            node.appendChild(document.createTextNode(" " + label));
            return node;
        }

        function actions(row) {
            var box = el("div", "ipa-actions");
            var watch = button(t("watch"), "fa-eye", "data-ipa-watch", row);
            watch.setAttribute("aria-haspopup", "dialog");
            box.appendChild(watch);
            if (row.active) box.appendChild(button(t("remove"), "fa-xmark", "data-ipa-remove", row));
            return box;
        }

        function until(row) {
            return row.permanent ? t("permanent") : ui.when(row.expires_at);
        }

        function pastState(row) {
            if (!row.revoked_at) return t("expired") + " · " + ui.when(row.expires_at);
            return ui.fmt(t("removed"), { who: row.revoked_by || "—", when: ui.when(row.revoked_at) });
        }

        function renderList(data) {
            var past = data.history || [];
            list.textContent = "";
            list.appendChild(ui.table(
                [t("colAddress"), t("colLabel"), t("colUntil"), t("colAddedBy"), t("colLastEvent"), ""],
                (data.items || []).map(function (row) {
                    return [el("code", null, row.network), el("span", "ipa-label", row.label), until(row),
                        ui.person(row.created_by, "", ui.when(row.created_at)), ui.when(row.last_event), actions(row)];
                }), t("empty")));
            history.hidden = !past.length;
            var box = history.querySelector("[data-ipa-history-list]");
            box.textContent = "";
            box.appendChild(ui.table([t("colAddress"), t("colLabel"), t("colState"), ""], past.map(function (row) {
                return [el("code", null, row.network), el("span", "ipa-label", row.label), pastState(row), actions(row)];
            }), t("empty")));
        }

        function load() {
            return request(api).then(renderList).catch(function (error) {
                list.textContent = "";
                list.appendChild(el("p", "ipb-empty", error.message || t("loadError")));
            });
        }

        // Avtomatik blok açıla bilər, blok vəziyyəti dəyişir — səhifənin qalan siyahıları da təzələnsin (ip_blocks.js).
        function changed(message) {
            toast(message);
            root.dispatchEvent(new window.CustomEvent("ipb:refresh"));
            return load();
        }

        function requestsPart(data) {
            var box;
            if (data.status !== "ok") {
                box = ui.section(t("requestsTitle"), [], [], data.message || t("requestsUnavailable"));
                box.lastChild.className = "ipb-error";
                return box;
            }
            box = ui.section(t("requestsTitle"), [t("colWhen"), t("colAddress"), t("colMethod"), t("colPath"), t("colStatus")],
                data.items.map(function (row) {
                    return [ui.when(row.ts, true), el("code", null, row.ip), row.method, el("code", "ipa-path", row.path),
                        row.status >= 400 ? ui.tag(row.status, "blocked") : ui.tag(row.status)];
                }), t("requestsEmpty"));
            box.classList.add("ipa-scroll");
            var summary = data.total == null ? t("requestsNoTotal") :
                ui.fmt(t("requestsSummary"), { total: data.total, errors: data.errors });
            if (data.items.length >= data.limit) summary += " " + ui.fmt(t("requestsLast"), { count: data.items.length });
            if (data.items.length || data.total) box.insertBefore(el("p", "ipb-hint", summary), box.children[1]);
            return box;
        }

        function renderActivity(data) {
            var accounts = data.accounts || { items: [] };
            var attempts = data.attempts || { items: [] };
            host.textContent = "";
            if (data.rule) host.appendChild(el("p", "ipb-hint", data.rule.label));
            host.appendChild(requestsPart(data.requests || { status: "degraded" }));
            host.appendChild(ui.section(t("eventsTitle"), [t("colType"), t("colMessage"), t("colHits"), t("colLast")],
                (data.events || []).map(function (row) {
                    return [row.type, el("span", "ipa-path", row.message), row.hits, ui.when(row.last_seen)];
                }), t("eventsEmpty")));
            host.appendChild(ui.section(t("accountsTitle"), [t("colAccount"), t("colRole"), t("colLogins"), t("colLast")],
                accounts.items.map(function (row) {
                    return [ui.person(row.username, row.full_name, row.active ? "" : t("accountInactive")), row.role || "—",
                        row.count, ui.when(row.last_seen)];
                }), t("accountsEmpty")));
            if (accounts.hidden) host.appendChild(el("p", "ipb-hint", ui.fmt(t("accountsHidden"), { count: accounts.hidden })));
            host.appendChild(ui.section(t("attemptsTitle"), [t("colTyped"), t("colTries"), t("colLast")],
                attempts.items.map(function (row) {
                    return [ui.person(row.typed, row.full_name), row.tries, ui.when(row.last_seen)];
                }), t("attemptsEmpty")));
        }

        function loadActivity() {
            var current = (state.seq += 1);
            var checked = rangeForm.querySelector('input[name="range"]:checked');
            host.textContent = "";
            host.appendChild(el("p", "ipb-empty", t("loading")));
            return request(api + state.rule + "/activity/?range=" + encodeURIComponent(checked ? checked.value : "24h"))
                .then(function (data) {
                    if (current === state.seq) renderActivity(data);
                }).catch(function (error) {
                    if (current !== state.seq) return;
                    host.textContent = "";
                    host.appendChild(el("p", "ipb-error", error.message || t("loadError")));
                });
        }

        function remove(node) {
            var network = node.getAttribute("data-ipa-network");
            // EMSConfirm base.html-də həmişə var; yoxdursa təsdiqsiz heç nə etmirik.
            if (!window.EMSConfirm || typeof window.EMSConfirm.open !== "function") return;
            window.EMSConfirm.open({
                title: t("confirmRemoveTitle"), body: ui.fmt(t("confirmRemoveBody"), { target: network }), danger: true,
            }).then(function (ok) {
                if (!ok) return null;
                showError("");
                return request(api + node.getAttribute("data-ipa-remove") + "/revoke/", {}).then(function () {
                    return changed(t("removedDone"));
                });
            }).catch(function (error) { showError(error.message); });
        }

        form.addEventListener("submit", function (event) {
            event.preventDefault();
            var submit = form.querySelector('[type="submit"]');
            showError("");
            submit.disabled = true;
            request(api + "create/", {
                target: form.elements.target.value.trim(),
                label: form.elements.label.value.trim(),
                duration: form.elements.duration.value,
            }).then(function () {
                form.reset();
                if (window.EMSBootstrapSelect && typeof window.EMSBootstrapSelect.refresh === "function") {
                    window.EMSBootstrapSelect.refresh(form.elements.duration);
                }
                return changed(t("added"));
            }).catch(function (error) { showError(error.message); }).then(function () { submit.disabled = false; });
        });

        card.addEventListener("click", function (event) {
            var node = event.target.closest && event.target.closest("[data-ipa-watch],[data-ipa-remove]");
            if (!node) return;
            if (node.hasAttribute("data-ipa-remove")) {
                remove(node);
                return;
            }
            if (!window.EMSOverlay) return;
            state.rule = node.getAttribute("data-ipa-watch");
            document.getElementById("ipa-activity-title").textContent =
                ui.fmt(t("activityTitle"), { ip: node.getAttribute("data-ipa-network") });
            window.EMSOverlay.open(dialog);
            loadActivity();
        });
        rangeForm.addEventListener("submit", function (event) { event.preventDefault(); });
        rangeForm.addEventListener("change", loadActivity);
        dialog.querySelector("[data-ipa-refresh]").addEventListener("click", loadActivity);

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
})(window, document);
