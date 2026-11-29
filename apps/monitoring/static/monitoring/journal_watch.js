/* «Nəzarət» kabinet bölməsi (sahib 2026-11-29). Şablon: monitoring/journal_watch/panel.html ([data-jw-root]).

   * şəxs seçicisi — server-backed EMSSearchableSelect (dözümlü canlı axtarış), `?kind=` seçilmiş növdən gəlir;
     növ dəyişəndə seçim sıfırlanır;
   * qayda yarat / redaktə et — formu `jw-rules-data` JSON blokundan doldurur, JSON POST (`data-config-url`);
   * dayandır / bərpa et / sil, ünvan əlavə et / yenidən göndər / çıxar — eyni JSON POST, uğurdan sonra
     EMSToast və bölmə yerində yenilənir (EMSProfileLoadSection). Qapı serverdədir.
   AJAX-safe: hadisələr yalnız EMSDelegate ilə, seçici EMSReady ilə qurulur (create idempotentdir). */
(function () {
    "use strict";

    var ROOT = "[data-jw-root]";
    var SECTION = "journal-watch";

    function attr(el, name) {
        return (el && el.getAttribute(name)) || "";
    }

    function toast(text, level) {
        if (text && window.EMSToast && typeof window.EMSToast.show === "function") {
            window.EMSToast.show(text, level || "success");
        }
    }

    function reloadSection() {
        if (typeof window.EMSProfileLoadSection === "function") {
            window.EMSProfileLoadSection(SECTION, window.location.href);
        } else {
            window.location.reload();
        }
    }

    function errorText(root, err) {
        var payload = err && err.payload;
        if (payload && typeof payload === "object" && (payload.message || payload.detail)) {
            return payload.message || payload.detail;
        }
        return attr(root, "data-msg-generic");
    }

    function rules(root) {
        if (root._jwRules) return root._jwRules;
        var node = root.querySelector("#jw-rules-data");
        try {
            root._jwRules = node ? JSON.parse(node.textContent) : [];
        } catch (e) {
            root._jwRules = [];
        }
        return root._jwRules;
    }

    function kindValue(form) {
        var checked = form.querySelector('input[name="kind"]:checked');
        return checked ? checked.value : "";
    }

    function pickerFor(root) {
        var host = root.querySelector("[data-jw-picker]");
        if (!host || !window.EMSSearchableSelect) return null;
        var form = root.querySelector("[data-jw-editor]");
        var picker = window.EMSSearchableSelect.create(host, {
            url: attr(root, "data-people-url"),
            multi: false,
            skeleton: true,
            emptyText: host.dataset.empty || "",
            dependParam: "kind",
            getDependValue: function () { return kindValue(form); },
        });
        if (picker && !host._jwBound) {
            host._jwBound = true;
            picker.on("change", function () { setError(root, ""); });
        }
        return picker;
    }

    function setError(root, text) {
        var box = root.querySelector("[data-jw-error]");
        if (!box) return;
        box.textContent = text || "";
        box.hidden = !text;
    }

    function setLocked(root, locked) {
        var host = root.querySelector("[data-jw-picker]");
        var input = host && host.querySelector("input");
        if (host) host.classList.toggle("is-locked", locked);
        if (input) input.disabled = locked;
        root.querySelectorAll('[data-jw-kind] input[name="kind"]').forEach(function (radio) {
            radio.disabled = locked;
        });
        var hint = root.querySelector("[data-jw-person-hint]");
        var lockHint = root.querySelector("[data-jw-person-locked]");
        if (hint) hint.hidden = locked;
        if (lockHint) lockHint.hidden = !locked;
    }

    function resetEditor(root) {
        var form = root.querySelector("[data-jw-editor]");
        if (!form) return;
        var picker = pickerFor(root);
        if (picker) picker.reset();
        setLocked(root, false);
        form.querySelector("[data-jw-watch-id]").value = "";
        form.querySelector("[data-jw-active]").value = "1";
        var first = form.querySelector('input[name="kind"]');
        if (first) first.checked = true;
        form.querySelectorAll('input[name="events"]').forEach(function (box) {
            box.checked = box.getAttribute("data-jw-default") === "1";
        });
        form.querySelectorAll('input[name="recipients"]').forEach(function (box) { box.checked = false; });
        form.querySelector("[data-jw-editor-title]").textContent = attr(root, "data-msg-new");
        form.querySelector("[data-jw-save-label]").textContent = attr(root, "data-msg-create");
        form.querySelector("[data-jw-cancel]").hidden = true;
        form.classList.remove("is-editing");
        setError(root, "");
    }

    function fillEditor(root, rule) {
        var form = root.querySelector("[data-jw-editor]");
        if (!form || !rule) return;
        form.querySelectorAll('input[name="kind"]').forEach(function (radio) {
            radio.checked = radio.value === rule.kind;
        });
        var picker = pickerFor(root);
        if (picker) {
            picker.reset();
            picker.setValue(rule.person, rule.person_text);
        }
        setLocked(root, true);
        form.querySelector("[data-jw-watch-id]").value = rule.id;
        form.querySelector("[data-jw-active]").value = rule.active ? "1" : "";
        form.querySelectorAll('input[name="events"]').forEach(function (box) {
            box.checked = rule.events.indexOf(box.value) !== -1;
        });
        form.querySelectorAll('input[name="recipients"]').forEach(function (box) {
            box.checked = rule.recipients.indexOf(box.value) !== -1;
        });
        form.querySelector("[data-jw-editor-title]").textContent = attr(root, "data-msg-edit");
        form.querySelector("[data-jw-save-label]").textContent = attr(root, "data-msg-update");
        form.querySelector("[data-jw-cancel]").hidden = false;
        form.classList.add("is-editing");
        setError(root, "");
        form.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    function checked(form, name) {
        return Array.prototype.map.call(form.querySelectorAll('input[name="' + name + '"]:checked'), function (box) {
            return box.value;
        });
    }

    function send(root, data, button) {
        if (!window.EMSCore || typeof window.EMSCore.fetchJSON !== "function") return;
        if (button) button.disabled = true;
        window.EMSCore.fetchJSON(attr(root, "data-config-url"), { method: "POST", data: data })
            .then(function (payload) {
                toast(payload && payload.message, "success");
                reloadSection();
            })
            .catch(function (err) {
                var text = errorText(root, err);
                if (data.action === "save") setError(root, text);
                toast(text, "error");
                if (button) button.disabled = false;
            });
    }

    function confirmThen(options, run) {
        if (!window.EMSConfirm || typeof window.EMSConfirm.open !== "function") {
            run();
            return;
        }
        window.EMSConfirm.open(options).then(function (ok) {
            if (ok) run();
        });
    }

    var on = window.EMSDelegate.on;

    on("change", ROOT + ' [data-jw-kind] input[name="kind"]', function (event, radio) {
        var picker = pickerFor(radio.closest(ROOT));
        if (picker) picker.reset();
    });

    on("submit", ROOT + " [data-jw-editor]", function (event, form) {
        event.preventDefault();
        var root = form.closest(ROOT);
        var picker = pickerFor(root);
        var person = picker ? picker.value() : "";
        var events = checked(form, "events");
        if (!person) {
            setError(root, attr(root, "data-msg-need-person"));
            return;
        }
        if (!events.length) {
            setError(root, attr(root, "data-msg-need-event"));
            return;
        }
        send(root, {
            action: "save",
            watch_id: form.querySelector("[data-jw-watch-id]").value,
            kind: kindValue(form),
            person: person,
            events: events,
            recipients: checked(form, "recipients"),
            active: form.querySelector("[data-jw-active]").value === "1",
        }, form.querySelector("[data-jw-save]"));
    });

    on("change", ROOT + ' [data-jw-editor] input[name="events"]', function (event, box) {
        setError(box.closest(ROOT), "");
    });

    on("click", ROOT + " [data-jw-cancel]", function (event, button) {
        resetEditor(button.closest(ROOT));
    });

    on("click", ROOT + " [data-jw-edit]", function (event, button) {
        var root = button.closest(ROOT);
        var id = attr(button, "data-jw-edit");
        var rule = rules(root).filter(function (row) { return row.id === id; })[0];
        fillEditor(root, rule);
    });

    on("click", ROOT + " [data-jw-toggle]", function (event, button) {
        send(button.closest(ROOT), {
            action: "toggle",
            watch_id: attr(button, "data-jw-toggle"),
            active: attr(button, "data-active") === "1",
        }, button);
    });

    on("click", ROOT + " [data-jw-remove]", function (event, button) {
        var root = button.closest(ROOT);
        confirmThen({
            title: attr(root, "data-msg-remove-title"),
            body: attr(root, "data-msg-remove-body").replace("%(name)s", attr(button, "data-name")),
            confirmLabel: attr(root, "data-msg-remove-ok"),
            danger: true,
        }, function () {
            send(root, { action: "remove", watch_id: attr(button, "data-jw-remove") }, button);
        });
    });

    on("submit", ROOT + " [data-jw-mail-form]", function (event, form) {
        event.preventDefault();
        var input = form.querySelector("[data-jw-mail-input]");
        if (!input || !input.value.trim()) {
            if (input) input.focus();
            return;
        }
        if (typeof input.checkValidity === "function" && !input.checkValidity()) {
            input.reportValidity();
            return;
        }
        send(form.closest(ROOT), { action: "recipient", email: input.value.trim() }, form.querySelector("button[type=submit]"));
    });

    on("click", ROOT + " [data-jw-own]", function (event, button) {
        send(button.closest(ROOT), { action: "recipient", email: attr(button, "data-jw-own") }, button);
    });

    on("click", ROOT + " [data-jw-resend]", function (event, button) {
        send(button.closest(ROOT), { action: "recipient", email: attr(button, "data-jw-resend") }, button);
    });

    on("click", ROOT + " [data-jw-remove-mail]", function (event, button) {
        var root = button.closest(ROOT);
        confirmThen({
            title: attr(root, "data-msg-mail-title"),
            body: attr(root, "data-msg-mail-body").replace("%(email)s", attr(button, "data-email")),
            confirmLabel: attr(root, "data-msg-mail-ok"),
            danger: true,
        }, function () {
            send(root, { action: "remove_recipient", recipient_id: attr(button, "data-jw-remove-mail") }, button);
        });
    });

    window.EMSReady(function () {
        document.querySelectorAll(ROOT).forEach(function (root) {
            pickerFor(root);
        });
    });
})();
