/* İmza dialoqu — bir giriş nöqtəsi: `EsdSignDialog.open({ url })` → Promise (server cavabı; bağlanıbsa `null`).
 * Parol və kod yalnız sorğunun gövdəsindədir; hər uğursuz cəhddən sonra və bağlananda sahələr boşaldılır.
 * Təkrar açarı dialoq açılanda yaranır: ikiqat klik və ya kəsilmiş sorğunun təkrarı ikinci imza yazmır.
 */
(function (window) {
    "use strict";

    if (window.EsdSignDialog) {
        return;
    }

    var session = null; // { url, key, resolve }

    function overlay() {
        return document.getElementById("esdSignDialog");
    }

    function clear(form) {
        form.elements.password.value = "";
        if (form.elements.code) {
            form.elements.code.value = "";
        }
    }

    function finish(reply) {
        var ended = session;
        session = null;
        if (ended) {
            ended.resolve(reply);
        }
    }

    function open(options) {
        var box = overlay();
        var form = box && box.querySelector("form");
        if (!form) {
            return Promise.resolve(null);
        }
        finish(null);
        form.reset();
        clear(form);
        window.EsdCabinet.showError(box, "");
        return new Promise(function (resolve) {
            session = { url: options.url, key: window.EsdCabinet.newKey(), resolve: resolve };
            window.EMSOverlay.open(box);
        });
    }

    function missing(form) {
        if (!form.elements.read.checked) return ["read", "read"];
        if (!form.elements.password.value) return ["password", "password"];
        if (form.elements.code && !/^\d{6}$/.test(form.elements.code.value.replace(/\s/g, ""))) return ["code", "code"];
        return null;
    }

    window.EMSDelegate.on("submit", "form[data-esd-sign-form]", function (event, form) {
        event.preventDefault();
        var box = overlay();
        var button = form.querySelector('[type="submit"]');
        if (!session || button.disabled) {
            return;
        }
        var wrong = missing(form);
        if (wrong) {
            window.EsdCabinet.showError(box, form.getAttribute("data-text-" + wrong[1]));
            form.elements[wrong[0]].focus();
            return;
        }
        var current = session;
        var data = { decision: "sign", idempotency_key: current.key, password: form.elements.password.value };
        if (form.elements.code) {
            data.code = form.elements.code.value.replace(/\s/g, "");
        }
        button.disabled = true;
        current.sending = true;
        window.EsdCabinet.showError(box, "");
        window.EMSCore.fetchJSON(current.url, { method: "POST", data: data })
            .then(
                function (reply) {
                    if (session === current) {
                        session = null;
                    }
                    window.EMSOverlay.close(box);
                    current.resolve(reply);
                },
                function (error) {
                    current.sending = false;
                    if (box.hidden) {
                        finish(null);
                        return;
                    }
                    window.EsdCabinet.showError(box, window.EsdCabinet.errorText(error));
                    form.elements.password.focus();
                }
            )
            .then(function () {
                clear(form);
                button.disabled = false;
            });
    });

    window.EMSDelegate.on("ems:overlay:close", "#esdSignDialog", function (event, box) {
        clear(box.querySelector("form"));
        // Sorğu yoldadırsa nəticəsi gözlənilir: imza yazılıbsa səhifə yenə yenilənməlidir.
        if (session && !session.sending) {
            finish(null);
        }
    });

    window.EsdSignDialog = { open: open };
})(window);
