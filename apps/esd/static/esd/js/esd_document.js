/* Sənədin səhifəsi: qərar düymələri dialoqu açır, dialoq qərarı göndərir, sonra bölmə yerində yenilənir.
 * Bildiriş mətnləri ümumidir — sənədin mövzusu və ya ad panelin xaricinə çıxmır.
 */
(function (window) {
    "use strict";

    if (window.EsdDocumentReady) {
        return;
    }
    window.EsdDocumentReady = true;

    function picker(form) {
        var holder = form.querySelector(".js-esd-person");
        if (!holder) {
            return null;
        }
        return (
            holder._emsSearchable ||
            window.EMSSearchableSelect.create(holder, {
                url: holder.getAttribute("data-url"),
                multi: false,
                skeleton: true,
                emptyText: holder.getAttribute("data-text-empty"),
            })
        );
    }

    function listUrl() {
        return window.location.pathname + "?section=" + window.EsdCabinet.root().getAttribute("data-esd-section");
    }

    function done(form, reply) {
        window.EMSToast.show(form.getAttribute("data-text-done"), "success");
        // Addımı keçirən şəxs sənədi daha görməyə bilər — onda siyahıya qayıdır.
        window.EsdCabinet.go(reply && reply.document === null ? listUrl() : "");
    }

    window.EMSDelegate.on("click", "[data-esd-open]", function (event, button) {
        var box = document.getElementById(button.getAttribute("data-esd-open"));
        var form = box && box.querySelector("form");
        if (!form) {
            return;
        }
        form.reset();
        form._esd = {
            url: button.getAttribute("data-url"),
            decision: button.getAttribute("data-decision") || "",
            key: window.EsdCabinet.newKey(),
        };
        var person = picker(form);
        if (person) {
            person.reset();
        }
        window.EsdCabinet.showError(box, "");
        window.EMSOverlay.open(box);
    });

    window.EMSDelegate.on("click", "[data-esd-sign]", function (event, button) {
        window.EsdSignDialog.open({ url: button.getAttribute("data-url") }).then(function (reply) {
            if (reply) {
                window.EsdCabinet.go("");
            }
        });
    });

    window.EMSDelegate.on("submit", "form[data-esd-decision]", function (event, form) {
        event.preventDefault();
        var button = form.querySelector('[type="submit"]');
        var target = form._esd;
        if (!target || button.disabled) {
            return;
        }
        var data = { idempotency_key: target.key };
        if (target.decision) {
            data.decision = target.decision;
        }
        var person = picker(form);
        if (person) {
            if (!person.value()) {
                window.EsdCabinet.showError(form, form.querySelector("[data-text-person]").getAttribute("data-text-person"));
                return;
            }
            data.assignee = String(person.value());
        }
        var field = form.querySelector("textarea");
        if (field) {
            if (field.value.trim().length < Number(field.getAttribute("data-min"))) {
                window.EsdCabinet.showError(form, field.getAttribute("data-text-short"));
                field.focus();
                return;
            }
            data[field.name] = field.value;
        }
        button.disabled = true;
        window.EsdCabinet.showError(form, "");
        window.EMSCore.fetchJSON(target.url, { method: "POST", data: data })
            .then(function (reply) {
                window.EMSOverlay.close(form);
                done(form, reply);
            })
            .catch(function (error) {
                button.disabled = false;
                window.EsdCabinet.showError(form, window.EsdCabinet.errorText(error));
            });
    });
})(window);
