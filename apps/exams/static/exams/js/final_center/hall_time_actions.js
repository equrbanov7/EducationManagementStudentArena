/**
 * Zal / oturum monitoru — «Zala əlavə vaxt» dialoqu (Sahib 2026-12-05).
 *
 * Başlıqdakı düymə ([data-hall-time-open]) → #fxc-hall-time-dialog (markup: _snapshot_modal.html). Açılanda server
 * aktiv tələbə sayını verir (GET data-url); dəqiqə (+5/+10/+15) + səbəb → «Davam et» → təsdiq addımı (say və dəqiqə
 * açıq yazılır) → POST. Hər aktiv tələbənin vaxtı qalan vaxtının üstünə uzanır; tələbələrin ekranı WS / status
 * sorğusu ilə yenidən yükləmədən yenilənir. Monitorun özü öz canlı mexanizmi ilə (WS / polling, server keşi
 * commit-dən sonra silinir) yeni vaxtı göstərir; modal açıqdırsa FXCSnapshot.reload() da çağırılır.
 * AJAX-safe: hadisələr bir dəfə (EMSReady.once) EMSDelegate ilə document-ə bağlanır, elementlər hər dəfə oxunur.
 */
(function () {
    "use strict";

    var DIALOG_ID = "fxc-hall-time-dialog";
    var state = { active: null, busy: false, minutes: 0, reason: "" };

    function dialog() {
        return document.getElementById(DIALOG_ID);
    }

    function part(root, selector) {
        return root ? root.querySelector(selector) : null;
    }

    function fmt(template, values) {
        var out = String(template || "");
        Object.keys(values).forEach(function (key) {
            out = out.split("%(" + key + ")s").join(String(values[key]));
        });
        return out;
    }

    function setText(root, selector, text) {
        var el = part(root, selector);
        if (!el) return;
        el.textContent = text || "";
        el.hidden = !text;
    }

    // QA 2026-12-19 (G/B6): səbəb yazılanda «Əlavə vaxtın səbəbini yazın» xəbərdarlığı qalmasın.
    document.addEventListener("input", function (event) {
        var box = event.target && event.target.closest ? event.target.closest("[data-i18n-reason-required]") : null;
        var warn = box ? box.querySelector("[data-hall-warning]") : null;
        if (warn && warn.textContent === box.dataset.i18nReasonRequired) {
            setText(box, "[data-hall-warning]", "");
        }
    });

    function showStep(root, step) {
        var form = part(root, "[data-hall-step='form']");
        var confirm = part(root, "[data-hall-step='confirm']");
        if (form) form.hidden = step !== "form";
        if (confirm) confirm.hidden = step !== "confirm";
        var next = part(root, "[data-hall-action='next']");
        var back = part(root, "[data-hall-action='back']");
        var submit = part(root, "[data-hall-action='submit']");
        if (next) next.hidden = step !== "form";
        if (back) back.hidden = step !== "confirm";
        if (submit) submit.hidden = step !== "confirm";
    }

    function setActive(root, count) {
        state.active = count;
        var text = "";
        if (count === 0) text = root.dataset.i18nNone || "";
        else if (count > 0) text = fmt(root.dataset.i18nActive, { count: count });
        setText(root, "[data-hall-active]", text);
        var next = part(root, "[data-hall-action='next']");
        if (next) next.disabled = count === 0;
    }

    function loadCount(root) {
        setActive(root, null);
        window.EMSCore.fetchJSON(root.dataset.url)
            .then(function (payload) {
                var count = parseInt(payload && payload.active, 10);
                setActive(root, isNaN(count) ? null : count);
            })
            .catch(function () { setActive(root, null); });
    }

    function open() {
        var root = dialog();
        if (!root || !window.EMSOverlay) return;
        state.busy = false;
        setText(root, "[data-hall-note]", "");
        setText(root, "[data-hall-warning]", "");
        var reason = part(root, "[data-hall-reason]");
        if (reason) reason.value = "";
        var minutes = part(root, "[data-hall-minutes]");
        if (minutes) minutes.value = "10";
        showStep(root, "form");
        window.EMSOverlay.open(DIALOG_ID);
        loadCount(root);
    }

    function readMinutes(root) {
        var input = part(root, "[data-hall-minutes]");
        var value = parseInt(input ? input.value : "", 10);
        var max = parseInt(input ? input.max : "60", 10) || 60;
        if (isNaN(value) || value < 1 || value > max) return 0;
        return value;
    }

    function onNext(root) {
        var minutes = readMinutes(root);
        var reasonEl = part(root, "[data-hall-reason]");
        var reason = reasonEl ? reasonEl.value.trim() : "";
        setText(root, "[data-hall-note]", "");
        if (!minutes) {
            setText(root, "[data-hall-warning]", root.dataset.i18nMinutesRequired || "");
            var input = part(root, "[data-hall-minutes]");
            if (input) input.focus();
            return;
        }
        if (!reason) {
            setText(root, "[data-hall-warning]", root.dataset.i18nReasonRequired || "");
            if (reasonEl) reasonEl.focus();
            return;
        }
        setText(root, "[data-hall-warning]", "");
        state.minutes = minutes;
        state.reason = reason;
        var text = state.active > 0
            ? fmt(root.dataset.i18nConfirm, { count: state.active, minutes: minutes })
            : fmt(root.dataset.i18nConfirmAny, { minutes: minutes });
        setText(root, "[data-hall-step='confirm']", text);
        showStep(root, "confirm");
        var submit = part(root, "[data-hall-action='submit']");
        if (submit) submit.focus();
    }

    function refreshMonitor() {
        var modal = document.getElementById("fxc-snapshot-modal");
        if (modal && !modal.hidden && window.FXCSnapshot && typeof window.FXCSnapshot.reload === "function") {
            window.FXCSnapshot.reload();
        }
    }

    function onSubmit(root) {
        if (state.busy || !state.minutes) return;
        state.busy = true;
        var submit = part(root, "[data-hall-action='submit']");
        if (submit) submit.disabled = true;
        var body = new URLSearchParams({ minutes: String(state.minutes), reason: state.reason });
        window.EMSCore.fetchJSON(root.dataset.url, { method: "POST", body: body })
            .then(function (payload) {
                if (!payload || !payload.success) throw { payload: payload };
                showStep(root, "done");
                setText(root, "[data-hall-warning]", "");
                setText(root, "[data-hall-note]", payload.message || "");
                refreshMonitor();
            })
            .catch(function (err) {
                var payload = err && err.payload;
                showStep(root, "form");
                setText(root, "[data-hall-warning]", (payload && payload.error) || root.dataset.i18nFailed || "");
            })
            .then(function () {
                state.busy = false;
                if (submit) submit.disabled = false;
            });
    }

    window.EMSReady.once("fxc-hall-time-actions", function () {
        window.EMSDelegate.on("click", "[data-hall-time-open]", function () { open(); });
        window.EMSDelegate.on("click", "#fxc-hall-time-dialog [data-hall-quick]", function (evt, btn) {
            var input = part(dialog(), "[data-hall-minutes]");
            if (input) input.value = btn.dataset.hallQuick;
        });
        window.EMSDelegate.on("click", "#fxc-hall-time-dialog [data-hall-action]", function (evt, btn) {
            var root = dialog();
            if (!root) return;
            var action = btn.dataset.hallAction;
            if (action === "next") onNext(root);
            else if (action === "back") showStep(root, "form");
            else if (action === "submit") onSubmit(root);
        });
    });
})();
