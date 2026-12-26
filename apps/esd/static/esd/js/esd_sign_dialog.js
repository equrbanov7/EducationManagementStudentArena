/* İmza dialoqu — bir giriş nöqtəsi: `EsdSignDialog.open({ url, prepareUrl })` → Promise (imza yazılıbsa server cavabı;
 * bağlanıbsa `null`).
 *
 * Hesab təsdiqi: parol (və kod) bir sorğuda gedir.
 * Şəxsi elektron imza (`data-personal`): hesab parolu + kod → server hazırlayır → brauzer imza parolu ilə imzalayır →
 * hazır imza göndərilir. İmza parolu heç bir sorğuya düşmür. O səhvdirsə hazırlıq qalır və yalnız o yenidən soruşulur.
 *
 * Təkrar açarı dialoq açılanda yaranır: ikiqat klik və ya kəsilmiş sorğunun təkrarı ikinci imza yazmır. Bağlananda bütün
 * sahələr və hazırlıq silinir.
 */
(function (window) {
    "use strict";

    if (window.EsdSignDialog) {
        return;
    }

    /* Server hazırlığı 5 dəqiqə saxlayır; brauzer bir az tez yenidən başlayır. */
    var KEEP_MS = 4.5 * 60 * 1000;
    /* Bu hallarda hazırlıq yararsızdır — parol və yeni kod yenidən lazımdır. */
    var RESTART = [
        "conflict.signed", "conflict.used", "conflict.expired", "conflict.file", "conflict.missing",
        "conflict.certificate", "conflict.version", "conflict.no_certificate", "permission.reauth",
    ];
    /* Səhifə açılandan sonra imzalama üsulu dəyişib — bağlananda bölmə yenilənir. */
    var OUTDATED = ["conflict.no_certificate", "permission.personal_signature"];
    var SECRETS = ["password", "code", "signature"];

    var session = null; // { url, prepareUrl, key, prepared, until, busy, sending, outdated, resolve }

    function overlay() {
        return document.getElementById("esdSignDialog");
    }

    function toggle(form, selector, visible) {
        var node = form.querySelector(selector);
        if (node) {
            node.hidden = !visible;
        }
    }

    function clear(form) {
        SECRETS.forEach(function (name) {
            if (form.elements[name]) {
                form.elements[name].value = "";
            }
        });
    }

    /** Hansı sahələrin göründüyü: hazırlıq varsa yalnız imza parolu. */
    function show(form, prepared) {
        toggle(form, "[data-esd-identity]", !prepared);
        toggle(form, "[data-esd-confirmed]", prepared);
    }

    function progress(form, name) {
        var node = form.querySelector("[data-esd-progress]");
        node.textContent = name ? form.getAttribute("data-text-" + name) : "";
        node.hidden = !name;
    }

    function finish(reply) {
        var ended = session;
        session = null;
        if (ended) {
            ended.prepared = null;
            ended.resolve(reply || (ended.outdated ? {} : null));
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
        show(form, false);
        progress(form, "");
        form.querySelector('[type="submit"]').disabled = false;
        window.EsdCabinet.showError(box, "");
        return new Promise(function (resolve) {
            session = {
                url: options.url,
                prepareUrl: options.prepareUrl,
                key: window.EsdCabinet.newKey(),
                resolve: resolve,
            };
            window.EMSOverlay.open(box);
        });
    }

    function value(form, name) {
        return form.elements[name] ? form.elements[name].value : "";
    }

    function code(form) {
        return value(form, "code").replace(/\s/g, "");
    }

    /** `[sahə, mətn]` — nə çatmır. */
    function missing(form, prepared) {
        if (!form.elements.read.checked) return ["read", "read"];
        if (!prepared) {
            if (!value(form, "password")) return ["password", "password"];
            if (form.elements.code && !/^\d{6}$/.test(code(form))) return ["code", "code"];
        }
        if (form.elements.signature) {
            if (!value(form, "signature")) return ["signature", "signature"];
            // İmza parolu səhvən hesab parolu sahəsinə yazılıbsa, serverə getməməlidir.
            if (!prepared && value(form, "signature") === value(form, "password")) return ["signature", "same"];
        }
        return null;
    }

    function post(url, data) {
        return window.EMSCore.fetchJSON(url, { method: "POST", data: data });
    }

    function problem(text, focus) {
        var error = new Error("esd-sign");
        error.esdText = text;
        error.esdFocus = focus;
        return error;
    }

    function codeOf(error) {
        var errors = error && error.payload && error.payload.errors;
        return (errors && errors.code && errors.code[0]) || "";
    }

    /** Pəncərə bu arada bağlanıbsa iş davam etmir. */
    function alive(current) {
        if (session !== current) {
            throw problem("");
        }
    }

    async function confirmed(form, current) {
        if (current.prepared) {
            return current.prepared;
        }
        progress(form, "confirming");
        var reply = await post(current.prepareUrl, {
            idempotency_key: current.key, password: value(form, "password"), code: code(form),
        });
        alive(current);
        if (reply.done) {
            return null;
        }
        current.prepared = reply.prepared;
        current.until = Date.now() + KEEP_MS;
        form.elements.password.value = "";
        form.elements.code.value = "";
        show(form, true);
        return current.prepared;
    }

    async function signed(form, prepared) {
        var module = window.EMSPersonalSign;
        progress(form, "signing");
        try {
            return (await module.sign({ prepared: prepared, password: value(form, "signature") })).signature;
        } catch (error) {
            var wrong = error && error.code === "wrong_password";
            throw problem(form.getAttribute(wrong ? "data-text-wrong" : "data-text-unsupported"), "signature");
        }
    }

    async function personal(form, current) {
        if (!window.EMSPersonalSign || !window.EMSPersonalSign.isSupported()) {
            throw problem(form.getAttribute("data-text-unsupported"));
        }
        var prepared = await confirmed(form, current);
        if (!prepared) {
            return {};
        }
        var signature = await signed(form, prepared);
        alive(current);
        progress(form, "writing");
        current.sending = true;
        return post(current.url, {
            decision: "sign",
            idempotency_key: current.key,
            transaction: prepared.transaction,
            base: prepared.base,
            signature: signature,
        });
    }

    function account(form, current) {
        var data = { decision: "sign", idempotency_key: current.key, password: value(form, "password") };
        if (form.elements.code) {
            data.code = code(form);
        }
        current.sending = true;
        return post(current.url, data);
    }

    function restart(form, current) {
        current.prepared = null;
        show(form, false);
    }

    function failed(box, form, current, error) {
        current.sending = false;
        if (session !== current) {
            return;
        }
        if (box.hidden) {
            finish(null);
            return;
        }
        var reason = codeOf(error);
        if (OUTDATED.indexOf(reason) >= 0) {
            current.outdated = true;
        }
        if (RESTART.indexOf(reason) >= 0) {
            restart(form, current);
        }
        window.EsdCabinet.showError(box, error.esdText || window.EsdCabinet.errorText(error));
        var focus = form.elements[error.esdFocus || (current.prepared ? "signature" : "password")];
        if (focus) {
            focus.focus();
        }
    }

    window.EMSDelegate.on("submit", "form[data-esd-sign-form]", function (event, form) {
        event.preventDefault();
        var box = overlay();
        var button = form.querySelector('[type="submit"]');
        var current = session;
        if (!current || current.busy) {
            return;
        }
        if (current.prepared && Date.now() > current.until) {
            restart(form, current);
            clear(form);
            window.EsdCabinet.showError(box, form.getAttribute("data-text-expired"));
            form.elements.password.focus();
            return;
        }
        var wrong = missing(form, current.prepared);
        if (wrong) {
            window.EsdCabinet.showError(box, form.getAttribute("data-text-" + wrong[1]));
            form.elements[wrong[0]].focus();
            return;
        }
        current.busy = true;
        button.disabled = true;
        window.EsdCabinet.showError(box, "");
        (form.hasAttribute("data-personal") ? personal(form, current) : account(form, current))
            .then(
                function (reply) {
                    if (session === current) {
                        session = null;
                    }
                    window.EMSOverlay.close(box);
                    current.prepared = null;
                    current.resolve(reply);
                },
                function (error) {
                    failed(box, form, current, error);
                }
            )
            .then(function () {
                current.busy = false;
                if (session && session !== current) {
                    return; // dialoq artıq başqa addım üçün açılıb
                }
                clear(form);
                progress(form, "");
                button.disabled = false;
            });
    });

    window.EMSDelegate.on("ems:overlay:close", "#esdSignDialog", function (event, box) {
        clear(box.querySelector("form"));
        // İmza yoldadırsa nəticəsi gözlənilir: yazılıbsa səhifə yenə yenilənməlidir.
        if (session && !session.sending) {
            finish(null);
        }
    });

    window.EsdSignDialog = { open: open };
})(window);
