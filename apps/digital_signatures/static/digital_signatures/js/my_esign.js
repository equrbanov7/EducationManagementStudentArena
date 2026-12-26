/* «Mənim elektron imzam» — müraciət, nümunə imza, imza parolunun dəyişməsi, dayandırma.
   İmza parolu serverə GÖNDƏRİLMİR: yalnız EMSPersonalSign-ə verilir və əməliyyatdan sonra sahələr boşaldılır. */
(function (window, document) {
    "use strict";

    var api = window.EMSEsign;
    var delegate = window.EMSDelegate;
    if (!api || !delegate || window.__emsMyEsign) { return; }
    window.__emsMyEsign = true;

    /* Kod birdəfəlikdir: imza parolu səhv yazılanda təsdiq yenidən istənilmir, hazırlıq bir neçə dəqiqə yaddaşda qalır. */
    var KEEP_MS = 4 * 60 * 1000;
    var started = {};
    var fileUrl = "";

    function rootOf(node) { return node.closest("[data-esign-root]"); }

    function crypto(root) {
        var module = window.EMSPersonalSign;
        if (!module || !module.isSupported()) { throw api.problem(root, "unsupported"); }
        return module;
    }

    function translate(root, error) {
        if (error && error.code === "wrong_password") { throw api.problem(root, "wrong"); }
        if (error && error.code === "unsupported") { throw api.problem(root, "unsupported"); }
        throw error;
    }

    function wipe(form) {
        form.querySelectorAll("[data-esign-field]").forEach(function (input) { input.value = ""; });
    }

    function checkNewPassword(root, form) {
        var password = api.value(form, "new");
        var words = (root.getAttribute("data-own-words") || "").split(/[\s._@-]+/);
        var problem = crypto(root).passwordProblem(password, words);
        if (problem) { throw api.problem(root, problem); }
        if (password !== api.value(form, "repeat")) { throw api.problem(root, "repeat"); }
        return password;
    }

    /* Hesab parolu + kod → serverin hazırladığı məlumat. */
    function start(root, name, url, form, signaturePasswords) {
        var kept = started[name];
        if (kept && Date.now() - kept.at < KEEP_MS) { return Promise.resolve(kept.data); }
        var account = api.value(form, "account");
        var code = api.value(form, "code").trim();
        if (!account || !code) { return Promise.reject(api.problem(root, "required")); }
        if (signaturePasswords.indexOf(account) >= 0) { return Promise.reject(api.problem(root, "same")); }
        return api.post(url, { password: account, code: code }).then(function (data) {
            started[name] = { at: Date.now(), data: data };
            return data;
        });
    }

    function forget(name) { delete started[name]; }

    function reload(root) { window.location.assign(root.getAttribute("data-reload-url")); }

    /* ── Müraciət ──────────────────────────────────────────────────────── */

    function showStep(panel, number) {
        panel.querySelectorAll("[data-esign-enrol-step]").forEach(function (form) {
            var current = form.getAttribute("data-esign-enrol-step") === String(number);
            form.hidden = !current;
            if (current) { form.querySelector(".esign-form__title").focus(); }
        });
    }

    delegate.on("submit", '[data-esign-enrol-step="1"]', function (event, form) {
        event.preventDefault();
        var root = rootOf(form);
        api.showError(form, "");
        try {
            checkNewPassword(root, form);
        } catch (error) {
            api.showError(form, error.esignText || root.getAttribute("data-msg-generic"));
            return;
        }
        showStep(form.closest("[data-esign-enrol]"), 2);
    });

    delegate.on("click", "[data-esign-back]", function (event, button) {
        event.preventDefault();
        showStep(button.closest("[data-esign-enrol]"), 1);
    });

    delegate.on("submit", '[data-esign-enrol-step="2"]', function (event, form) {
        event.preventDefault();
        var root = rootOf(form);
        var panel = form.closest("[data-esign-enrol]");
        var first = panel.querySelector('[data-esign-enrol-step="1"]');
        api.busy(root, form, async function () {
            var password = checkNewPassword(root, first);
            var data = await start(root, "enrol", panel.getAttribute("data-start-url"), form, [password]);
            forget("enrol");
            var request = await crypto(root).createKey({ password: password, challenge: data.challenge });
            await api.post(panel.getAttribute("data-finish-url"), request);
            wipe(first);
            wipe(form);
            reload(root);
        });
    });

    delegate.on("click", "[data-esign-withdraw]", function (event, button) {
        event.preventDefault();
        var root = rootOf(button);
        window.EMSConfirm.open({ body: button.getAttribute("data-confirm"), danger: true }).then(function (ok) {
            if (!ok) { return; }
            button.disabled = true;
            api.post(button.getAttribute("data-url")).then(function () { reload(root); }, function (error) {
                button.disabled = false;
                window.EMSToast.show(api.errorText(root, error), "error");
            });
        });
    });

    /* ── Nümunə imza ───────────────────────────────────────────────────── */

    function pdfUrl(base64) {
        var raw = window.atob(base64);
        var bytes = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i += 1) { bytes[i] = raw.charCodeAt(i); }
        if (fileUrl) { window.URL.revokeObjectURL(fileUrl); }
        fileUrl = window.URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        return fileUrl;
    }

    function addSignatureRow(root, result) {
        var list = root.querySelector("[data-esign-signatures]");
        var row = root.querySelector("template[data-esign-signature-row]").content.cloneNode(true);
        row.querySelectorAll("[data-esign-cell]").forEach(function (cell) {
            cell.textContent = result[cell.getAttribute("data-esign-cell")];
        });
        list.querySelector("tbody").prepend(row);
        list.hidden = false;
        var empty = root.querySelector("[data-esign-signatures-empty]");
        if (empty) { empty.remove(); }
    }

    function showResult(root, result) {
        var box = root.querySelector("[data-esign-sample-result]");
        ["signer", "signed_at", "serial"].forEach(function (name) {
            box.querySelector('[data-esign-result="' + name + '"]').textContent = result[name];
        });
        box.querySelector("[data-esign-result-file]").setAttribute("href", pdfUrl(result.pdf));
        addSignatureRow(root, result);
        box.hidden = false;
        box.focus();
    }

    delegate.on("submit", '[data-esign-dialog="sample"] form', function (event, form) {
        event.preventDefault();
        var root = rootOf(form);
        var dialog = form.closest("[data-esign-dialog]");
        api.busy(root, form, async function () {
            var password = api.value(form, "signature");
            if (!password) { throw api.problem(root, "required"); }
            var data = await start(root, "sample", dialog.getAttribute("data-start-url"), form, [password]);
            var signed;
            try {
                signed = await crypto(root).sign({ prepared: data.prepared, password: password });
            } catch (error) {
                translate(root, error);
            }
            forget("sample");
            var result = await api.post(dialog.getAttribute("data-finish-url"), {
                transaction: data.prepared.transaction, signature: signed.signature
            });
            wipe(form);
            window.EMSOverlay.close(form);
            showResult(root, result);
        });
    });

    /* ── İmza parolunun dəyişməsi ──────────────────────────────────────── */

    delegate.on("submit", '[data-esign-dialog="password"] form', function (event, form) {
        event.preventDefault();
        var root = rootOf(form);
        var dialog = form.closest("[data-esign-dialog]");
        api.busy(root, form, async function () {
            var oldPassword = api.value(form, "signature");
            if (!oldPassword) { throw api.problem(root, "required"); }
            var newPassword = checkNewPassword(root, form);
            var data = await start(root, "password", dialog.getAttribute("data-start-url"), form,
                [oldPassword, newPassword]);
            var changed;
            try {
                changed = await crypto(root).changePassword({
                    key: data.key, challenge: data.challenge, oldPassword: oldPassword, newPassword: newPassword
                });
            } catch (error) {
                translate(root, error);
            }
            forget("password");
            forget("sample");
            await api.post(dialog.getAttribute("data-finish-url"), changed);
            wipe(form);
            window.EMSOverlay.close(form);
            window.EMSToast.show(root.getAttribute("data-msg-changed"), "success");
        });
    });

    /* ── Dayandırma ────────────────────────────────────────────────────── */

    delegate.on("click", "[data-esign-suspend]", function (event, button) {
        event.preventDefault();
        var overlay = document.getElementById("esignSuspendDialog");
        var cause = button.getAttribute("data-esign-suspend");
        overlay.querySelector("form").setAttribute("data-cause", cause);
        overlay.querySelector("[data-esign-misuse]").hidden = cause !== "misuse";
        window.EMSOverlay.open(overlay);
    });

    delegate.on("submit", '[data-esign-dialog="suspend"] form', function (event, form) {
        event.preventDefault();
        var root = rootOf(form);
        var cause = form.getAttribute("data-cause");
        api.busy(root, form, async function () {
            await api.post(form.closest("[data-esign-dialog]").getAttribute("data-start-url"), {
                cause: cause, suspected_from: cause === "misuse" ? api.value(form, "suspected_from") : ""
            });
            reload(root);
        });
    });

    /* Dialoq bağlananda parollar ekranda qalmır. */
    document.addEventListener("ems:overlay:close", function (event) {
        var form = event.target.closest && event.target.closest("[data-esign-dialog]") && event.target.querySelector("form");
        if (form && form.dataset.esignBusy !== "1") {
            wipe(form);
            api.showError(form, "");
        }
    });
})(window, document);
