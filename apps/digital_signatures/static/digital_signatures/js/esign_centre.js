/* «Elektron imza mərkəzi» — təsdiq, imtina və ləğv dialoqları. */
(function (window, document) {
    "use strict";

    var api = window.EMSEsign;
    var delegate = window.EMSDelegate;
    if (!api || !delegate || window.__emsEsignCentre) { return; }
    window.__emsEsignCentre = true;

    function chosenCause(form) {
        var radio = form.querySelector('[name="esign_cause"]:checked');
        return radio ? radio.value : "";
    }

    function syncMisuse(form) {
        var box = form.querySelector("[data-esign-misuse]");
        if (box) { box.hidden = chosenCause(form) !== "misuse"; }
    }

    delegate.on("click", "[data-esign-open]", function (event, button) {
        event.preventDefault();
        var overlay = document.getElementById(button.getAttribute("data-esign-open"));
        if (!overlay) { return; }
        var form = overlay.querySelector("form");
        form.reset();
        api.showError(form, "");
        form.setAttribute("data-url", button.getAttribute("data-url"));
        form.querySelector("[data-esign-who]").textContent = button.getAttribute("data-who");
        // Şəxsin özünün dediyi səbəb və tarix yalnız təklifdir — qərarı məsul şəxs verir.
        form.querySelectorAll('[name="esign_cause"]').forEach(function (radio) {
            radio.checked = radio.value === button.getAttribute("data-cause");
        });
        var date = api.field(form, "compromised_from");
        if (date) { date.value = button.getAttribute("data-date") || ""; }
        syncMisuse(form);
        window.EMSOverlay.open(overlay);
    });

    /* Telefonda seçilmiş siyahının adı sürüşən zolaqdan kənarda qalmasın. */
    window.EMSReady(function () {
        var tab = document.querySelector('[data-esign-centre] .ems-tabs [aria-current="page"]');
        if (tab) { tab.parentElement.scrollLeft = tab.offsetLeft - tab.parentElement.offsetLeft - 16; }
    });

    delegate.on("change", '[data-esign-centre] [name="esign_cause"]', function (event, radio) { syncMisuse(radio.form); });

    delegate.on("submit", "[data-esign-centre] .ems-overlay form", function (event, form) {
        event.preventDefault();
        var root = form.closest("[data-esign-centre]");
        api.busy(root, form, async function () {
            var data = {};
            var confirmed = form.querySelector("[data-esign-confirm]");
            if (confirmed && !confirmed.checked) { throw api.problem(root, "confirm"); }
            if (api.field(form, "compare_code")) { data.compare_code = api.value(form, "compare_code"); }
            var reason = form.querySelector("[data-ems-reason-field]");
            if (reason) { data.reason = reason.value; }
            if (form.querySelector('[name="esign_cause"]')) {
                data.cause = chosenCause(form);
                if (!data.cause) { throw api.problem(root, "cause"); }
                data.compromised_from = data.cause === "misuse" ? api.value(form, "compromised_from") : "";
            }
            await api.post(form.getAttribute("data-url"), data);
            window.location.reload();
        });
    });
})(window, document);
