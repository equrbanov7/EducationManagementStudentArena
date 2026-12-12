/* «Konkret şəxsə yönləndir» (sahib 2026-12-12): yönləndirmə dialoqunda hədəf şöbənin
   emalçılarından birini seçmək olar — o şöbədə müraciəti YALNIZ həmin şəxs görür.
   Seçim istəyə bağlıdır; boş qalsa şöbənin hamısı görür. Prorektor şöbəsinin öz
   (məcburi) seçicisi var (applications_recipients.js) — orada bu seçici çıxmır. */
(function () {
    "use strict";
    var NS = window.EMSApplications = window.EMSApplications || {};
    var base = NS.recipientPicker;
    if (!base || base.__personal) { return; }

    function removeField(box) {
        var old = box.querySelector("[data-apx-personal-field]");
        if (old) { old.remove(); }
    }

    function load(box, field) {
        var select = field.querySelector("[data-apx-personal]");
        var scope = box.querySelector("[data-apx-scope]");
        var query = "?unit=" + encodeURIComponent(box.__unit || "") +
            "&scope=" + encodeURIComponent((scope && scope.value) || "");
        var token = (box.__personalToken || 0) + 1;
        box.__personalToken = token;
        while (select.options.length > 1) { select.remove(1); }
        select.value = "";
        if (!NS.urls.people) { return; }
        window.EMSCore.fetchJSON(NS.urls.people.replace(NS.ID_PLACEHOLDER, box.__app.id) + query)
            .then(function (payload) {
                if (box.__personalToken !== token) { return; } // köhnə cavab — şöbə/bölmə dəyişib
                var people = payload.results || [];
                if (people.length > 6) { select.setAttribute("data-live-search", "true"); }
                people.forEach(function (person) {
                    var option = new Option(person.name, person.id);
                    if (person.title) { option.setAttribute("data-subtext", person.title); }
                    option.setAttribute("data-search", person.name + " " + (person.title || ""));
                    select.add(option);
                });
                field.hidden = !people.length;
            })
            .catch(function () {
                field.hidden = true;
            });
    }

    function build(box) {
        var field = document.createElement("div");
        field.className = "apx-field";
        field.setAttribute("data-apx-personal-field", "");
        field.hidden = true;
        var label = document.createElement("label");
        label.className = "apx-field__label";
        label.htmlFor = "apx-personal-select";
        label.textContent = NS.t("personalLabel");
        var wrap = document.createElement("div");
        wrap.className = "bootstrap-single-select bootstrap-single-select--ems";
        var select = document.createElement("select");
        select.id = "apx-personal-select";
        select.className = "apx-select bootstrap-single-select__native";
        select.setAttribute("data-apx-personal", "");
        select.setAttribute("data-bootstrap-select", "");
        select.add(new Option(NS.t("personalAll"), ""));
        wrap.appendChild(select);
        var hint = document.createElement("p");
        hint.className = "apx-field__hint";
        hint.textContent = NS.t("personalHint");
        field.appendChild(label);
        field.appendChild(wrap);
        field.appendChild(hint);
        var anchor = box.querySelector("[data-apx-scope-field]") || box.querySelector("[data-apx-unit-list]");
        anchor.parentNode.insertBefore(field, anchor.nextSibling);
        return field;
    }

    NS.recipientPicker = function (box, item) {
        base(box, item);
        removeField(box);
        var destination = item && (item.destination || item);
        if (!box.__app || !destination || destination.requires_recipient) { return; }
        load(box, build(box));
    };
    NS.recipientPicker.__personal = true;

    /* Kafedra/məktəb seçiləndə siyahı həmin bölmənin əməkdaşları ilə yenilənir. */
    function start() {
        window.EMSDelegate.on("change", "[data-apx-dialog='forward'] [data-apx-scope]", function (event, node) {
            var box = node.closest("[data-apx-dialog]");
            var field = box && box.querySelector("[data-apx-personal-field]");
            if (field && box.__app) { load(box, field); }
        });
    }
    (function ready(attempt) {
        if (window.EMSDelegate) { start(); return; }
        if (attempt < 40) { window.setTimeout(function () { ready(attempt + 1); }, 50); }
    })(0);
})();
