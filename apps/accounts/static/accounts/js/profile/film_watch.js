/* «Video izləmə» (sahib 2026-12-21) — sections/_film_watch.html: azad etmə (səbəblə) və azadlığın ləğvi.
   AJAX-safe: hadisələr yalnız EMSDelegate ilə; qapı serverdədir. */
(function () {
    "use strict";

    if (window.EMSFilmWatch) { return; }
    window.EMSFilmWatch = true;

    var ROOT = "[data-fw-root]";
    var DIALOG = "fwExemptDialog";

    function toast(text, level) {
        if (text && window.EMSToast) { window.EMSToast.show(text, level); }
    }

    function send(root, data, button) {
        button.disabled = true;
        // Server `request.POST` oxuyur — `data` JSON göndərərdi və əməl tanınmazdı.
        window.EMSCore.fetchJSON(root.dataset.actionUrl, { method: "POST", body: new URLSearchParams(data) })
            .then(function (payload) {
                if (data.action === "exempt") { window.EMSOverlay.close(document.getElementById(DIALOG)); }
                toast(payload.message, "success");
                window.EMSProfileLoadSection("film-watch", window.location.href);
            })
            .catch(function (err) {
                toast((err && err.payload && err.payload.message) || root.dataset.msgGeneric, "error");
                button.disabled = false;
            });
    }

    window.EMSDelegate.on("click", ROOT + " [data-fw-exempt]", function (event, button) {
        var dialog = document.getElementById(DIALOG);
        var form = dialog.querySelector("[data-fw-form]");
        form.reset();
        form.elements.user.value = button.dataset.user;
        form.querySelector("[data-fw-name]").textContent = button.dataset.name;
        form.querySelector("[data-fw-error]").hidden = true;
        dialog.querySelector("[data-fw-submit]").disabled = false;
        window.EMSOverlay.open(DIALOG);
    });

    window.EMSDelegate.on("submit", "[data-fw-form]", function (event, form) {
        event.preventDefault();
        var reason = form.elements.reason.value.trim();
        form.querySelector("[data-fw-error]").hidden = Boolean(reason);
        if (!reason) { form.elements.reason.focus(); return; }
        send(document.querySelector(ROOT), { action: "exempt", user: form.elements.user.value, reason: reason },
            document.querySelector("[data-fw-submit]"));
    });

    window.EMSDelegate.on("click", ROOT + " [data-fw-restore]", function (event, button) {
        var root = button.closest(ROOT);
        window.EMSConfirm.open({
            title: root.dataset.msgRestoreTitle,
            body: button.dataset.name,
            confirmLabel: root.dataset.msgRestoreOk
        }).then(function (ok) {
            if (ok) { send(root, { action: "restore", user: button.dataset.user }, button); }
        });
    });
})();
