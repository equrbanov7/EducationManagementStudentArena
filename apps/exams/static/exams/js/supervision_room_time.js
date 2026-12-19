/* «Nəzarət otağı» — əlavə vaxt: BİR tələbəyə və ya imtahanda olan HAMIYA (Sahib 2026-12-05).
 *
 * Sətirdəki «+ vaxt» (supervision_room.js → window.SVRTime.openOne) və başlıqdakı «Hamısına əlavə vaxt»
 * ([data-svr-time-all]) eyni dialoqu (#svr-time-dialog, _dialogs.html) açır: dəqiqə (+5/+10/+15) + səbəb.
 *   bir tələbə → dialoq özü təsdiqdir → POST data-time-url-template;
 *   hamıya     → açılanda server aktiv sayı verir (GET data-time-all-url) → «Davam et» → təsdiq addımı → POST.
 * Tələbələrin ekranı yeni vaxtı WS / status sorğusu ilə yenidən yükləmədən alır; otaq dərhal yenilənir.
 * Zaldakı (bilet / zal kompüteri) cəhdlər burada uzadılmır — onların yolu zal monitorudur (server də rədd edir).
 * AJAX-safe: hadisələr bir dəfə (EMSReady.once) EMSDelegate ilə document-ə bağlanır.
 */
(function (window, document) {
    "use strict";

    var DIALOG_ID = "svr-time-dialog";
    var state = { mode: "one", row: null, active: null, busy: false, minutes: 0, reason: "" };

    function root() {
        return document.getElementById("svr-root");
    }

    function dialog() {
        return document.getElementById(DIALOG_ID);
    }

    function part(node, selector) {
        return node ? node.querySelector(selector) : null;
    }

    function fmt(template, values) {
        var out = String(template || "");
        Object.keys(values).forEach(function (key) {
            out = out.split("%(" + key + ")s").join(String(values[key]));
        });
        return out;
    }

    function setText(node, selector, text) {
        var el = part(node, selector);
        if (!el) return;
        el.textContent = text || "";
        el.hidden = !text;
    }

    // QA 2026-12-19 (G/B6): səbəb yazılanda «Əlavə vaxtın səbəbini yazın» xəbərdarlığı qalmasın.
    document.addEventListener("input", function (event) {
        var box = event.target && event.target.closest ? event.target.closest("[data-i18n-reason-required]") : null;
        var warn = box ? box.querySelector("[data-svr-time-warning]") : null;
        if (warn && warn.textContent === box.dataset.i18nReasonRequired) {
            setText(box, "[data-svr-time-warning]", "");
        }
    });

    function showStep(dlg, step) {
        var form = part(dlg, "[data-svr-time-step='form']");
        var confirm = part(dlg, "[data-svr-time-step='confirm']");
        if (form) form.hidden = step !== "form";
        if (confirm) confirm.hidden = step !== "confirm";
        var many = state.mode === "all";
        var next = part(dlg, "[data-svr-time-action='next']");
        var back = part(dlg, "[data-svr-time-action='back']");
        var submit = part(dlg, "[data-svr-time-action='submit']");
        if (next) next.hidden = !(many && step === "form");
        if (back) back.hidden = !(many && step === "confirm");
        if (submit) submit.hidden = !((!many && step === "form") || (many && step === "confirm"));
    }

    function toggleAllButton(snapshot) {
        var btn = document.querySelector("[data-svr-time-all]");
        if (!btn) return;
        var actions = (snapshot && snapshot.time_actions) || {};
        btn.hidden = !(parseInt(actions.extendable, 10) > 0);
    }

    function prepare(mode, row) {
        var dlg = dialog();
        if (!dlg || !window.EMSOverlay) return null;
        state.mode = mode;
        state.row = row || null;
        state.busy = false;
        state.active = null;
        var title = part(dlg, "[data-svr-time-title]");
        if (title) title.textContent = mode === "all" ? dlg.dataset.i18nTitleAll : dlg.dataset.i18nTitleOne;
        var sub = row ? row.name + " (@" + row.username + ")" : "";
        setText(dlg, "[data-svr-time-sub]", sub);
        var given = row && row.extra_minutes ? fmt(dlg.dataset.i18nGiven, { minutes: row.extra_minutes }) : "";
        setText(dlg, "[data-svr-time-given]", given);
        setText(dlg, "[data-svr-time-note]", "");
        setText(dlg, "[data-svr-time-warning]", "");
        var minutes = part(dlg, "[data-svr-time-minutes]");
        if (minutes) minutes.value = mode === "all" ? "10" : "5";
        var reason = part(dlg, "[data-svr-time-reason]");
        if (reason) reason.value = "";
        showStep(dlg, "form");
        window.EMSOverlay.open(DIALOG_ID);
        return dlg;
    }

    function openOne(row) {
        prepare("one", row);
    }

    function openAll() {
        var dlg = prepare("all", null);
        if (!dlg) return;
        var host = root();
        window.EMSCore.fetchJSON(host.getAttribute("data-time-all-url"))
            .then(function (payload) {
                var count = parseInt(payload && payload.active, 10);
                state.active = isNaN(count) ? null : count;
                setText(dlg, "[data-svr-time-sub]", state.active === null ? "" :
                    (state.active > 0 ? fmt(dlg.dataset.i18nActive, { count: state.active }) : dlg.dataset.i18nNone));
                var next = part(dlg, "[data-svr-time-action='next']");
                if (next) next.disabled = state.active === 0;
            })
            .catch(function () { state.active = null; });
    }

    function readInput(dlg) {
        var input = part(dlg, "[data-svr-time-minutes]");
        var minutes = parseInt(input ? input.value : "", 10);
        var reasonEl = part(dlg, "[data-svr-time-reason]");
        var reason = reasonEl ? reasonEl.value.trim() : "";
        if (isNaN(minutes) || minutes < 1 || minutes > 60) {
            setText(dlg, "[data-svr-time-warning]", dlg.dataset.i18nMinutesRequired || "");
            if (input) input.focus();
            return false;
        }
        if (!reason) {
            setText(dlg, "[data-svr-time-warning]", dlg.dataset.i18nReasonRequired || "");
            if (reasonEl) reasonEl.focus();
            return false;
        }
        setText(dlg, "[data-svr-time-warning]", "");
        state.minutes = minutes;
        state.reason = reason;
        return true;
    }

    function onNext(dlg) {
        if (!readInput(dlg)) return;
        var text = state.active > 0
            ? fmt(dlg.dataset.i18nConfirmAll, { count: state.active, minutes: state.minutes })
            : fmt(dlg.dataset.i18nConfirmAny, { minutes: state.minutes });
        setText(dlg, "[data-svr-time-step='confirm']", text);
        showStep(dlg, "confirm");
    }

    function urlFor() {
        var host = root();
        if (state.mode === "all") return host.getAttribute("data-time-all-url");
        var tpl = host.getAttribute("data-time-url-template") || "";
        return tpl.replace(/\/0\/extra-time\/$/, "/" + state.row.attempt_id + "/extra-time/");
    }

    function onSubmit(dlg) {
        if (state.busy) return;
        if (state.mode === "one" && (!state.row || !readInput(dlg))) return;
        state.busy = true;
        var button = part(dlg, "[data-svr-time-action='submit']");
        if (button) button.disabled = true;
        var body = new URLSearchParams({ minutes: String(state.minutes), reason: state.reason });
        window.EMSCore.fetchJSON(urlFor(), { method: "POST", body: body })
            .then(function (payload) {
                if (!payload || !payload.success) throw { payload: payload };
                showStep(dlg, "done");
                var submit = part(dlg, "[data-svr-time-action='submit']");
                if (submit) submit.hidden = true;
                setText(dlg, "[data-svr-time-warning]", "");
                setText(dlg, "[data-svr-time-note]", payload.message || "");
                if (window.SVRRoom) window.SVRRoom.refresh();
            })
            .catch(function (error) {
                var payload = (error && error.payload) || {};
                showStep(dlg, "form");
                setText(dlg, "[data-svr-time-warning]", payload.error || dlg.dataset.i18nFailed || "");
            })
            .then(function () {
                state.busy = false;
                if (button) button.disabled = false;
            });
    }

    window.SVRTime = { openOne: openOne, openAll: openAll };

    window.EMSReady(function () {
        var node = document.getElementById("svr-initial-snapshot");
        if (!node) return;
        try {
            toggleAllButton(JSON.parse(node.textContent || "null"));
        } catch (error) { /* düymə gizli qalır */ }
    });

    window.EMSReady.once("supervision-room-time", function () {
        document.addEventListener("svr:snapshot", function (event) { toggleAllButton(event.detail); });
        window.EMSDelegate.on("click", "[data-svr-time-all]", function () { openAll(); });
        window.EMSDelegate.on("click", "#svr-time-dialog [data-svr-time-quick]", function (event, btn) {
            var input = part(dialog(), "[data-svr-time-minutes]");
            if (input) input.value = btn.getAttribute("data-svr-time-quick");
        });
        window.EMSDelegate.on("click", "#svr-time-dialog [data-svr-time-action]", function (event, btn) {
            var dlg = dialog();
            if (!dlg) return;
            var action = btn.getAttribute("data-svr-time-action");
            if (action === "next") onNext(dlg);
            else if (action === "back") showStep(dlg, "form");
            else if (action === "submit") onSubmit(dlg);
        });
    });
})(window, document);
