/* Elektron imza bölmələrinin ortaq köməkçiləri: sorğu, xəta mətni, düymənin məşğul halı. */
(function (window) {
    "use strict";

    if (window.EMSEsign) { return; }

    function post(url, data) { return window.EMSCore.fetchJSON(url, { method: "POST", data: data || {} }); }

    /* Serverin istifadəçi mətni; yoxdursa ümumi mətn. */
    function errorText(root, error) {
        if (error && error.offline && window.EMSCore.offlineMessage()) { return window.EMSCore.offlineMessage(); }
        var payload = error && (error.payload || error.data);
        var list = payload && payload.errors && payload.errors.__all__;
        if (list && list[0]) { return String(list[0]); }
        if (payload && typeof payload.message === "string" && payload.message) { return payload.message; }
        return root.getAttribute("data-msg-generic") || "";
    }

    function showError(form, text) {
        var box = form.querySelector("[data-ems-form-error]");
        if (!box) { return; }
        box.textContent = text || "";
        box.hidden = !text;
        if (text && box.scrollIntoView) { box.scrollIntoView({ block: "nearest" }); }
    }

    function field(form, name) { return form.querySelector('[data-esign-field="' + name + '"]'); }

    function value(form, name) {
        var input = field(form, name);
        return input ? input.value : "";
    }

    /* İş gedərkən ikinci göndərmə olmur; düymə nə baş verdiyini göstərir. */
    function busy(root, form, work) {
        if (form.dataset.esignBusy === "1") { return Promise.resolve(); }
        var button = form.querySelector('[type="submit"]');
        var label = button ? button.textContent : "";
        form.dataset.esignBusy = "1";
        showError(form, "");
        if (button) {
            button.disabled = true;
            button.textContent = root.getAttribute("data-msg-busy") || label;
        }
        return Promise.resolve().then(work).then(null, function (error) {
            showError(form, error && error.esignText ? error.esignText : errorText(root, error));
        }).then(function () {
            delete form.dataset.esignBusy;
            if (button) {
                button.disabled = false;
                button.textContent = label;
            }
        });
    }

    /* Mətni hazır olan xəta (`data-msg-<ad>`). */
    function problem(root, name) {
        var error = new Error(name);
        error.esignText = root.getAttribute("data-msg-" + name) || root.getAttribute("data-msg-generic") || name;
        return error;
    }

    window.EMSEsign = Object.freeze({
        post: post, errorText: errorText, showError: showError, field: field, value: value, busy: busy, problem: problem
    });
})(window);
