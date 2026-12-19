/*
 * «Yük bölgüsü» — açılmış «İntensiv kurs»un saatını və kreditini dəyişmək (sahib 2026-12-16).
 *
 * Sətrin «Redaktə et» düyməsi dəyərləri `data-hours` (JSON) ilə verir; yazı `intensive_hours` əməlidir
 * (`apps/workload/services/intensive_hours.py`): keçilmiş saat həddi, səbəb və icazə serverdə yoxlanır.
 * Başlama / bitmə tarixi (2026-12-19) sətrin `data-starts` / `data-ends`-indən; ikisi də boşdursa göndərilmir.
 * Fənnin adi saatı heç yazılmayıbsa (hamısı 0) göndərilmir — server onu «dəyişmə» sayır, 0 isə xəta verərdi.
 * AJAX-safe: `EMSDelegate` + DOM hər çağırışda yenidən axtarılır.
 */
(function (window, document) {
    "use strict";

    var MIN_REASON = 10;
    var OFFICIAL = ["official_lecture_hours", "official_seminar_hours", "official_lab_hours"];

    function modalEl() {
        return document.querySelector("[data-wlie-modal]");
    }

    function num(value) {
        var parsed = parseInt(value, 10);
        return isNaN(parsed) || parsed < 0 ? 0 : parsed;
    }

    function showError(el, text) {
        var node = el.querySelector("[data-wlie-error]");
        node.textContent = text || "";
        node.hidden = !text;
    }

    function recalc() {
        var el = modalEl();
        if (!el) return;
        ["official", "plan"].forEach(function (key) {
            var sum = 0;
            el.querySelectorAll("[data-wlie-" + key + "]").forEach(function (input) { sum += num(input.value); });
            el.querySelector('[data-wlie-sum="' + key + '"]').textContent = String(sum);
        });
    }

    function open(button) {
        var el = modalEl();
        if (!el || !window.bootstrap || !window.bootstrap.Modal) return;
        var hours = {};
        try { hours = JSON.parse(button.dataset.hours || "{}") || {}; } catch (err) { hours = {}; }
        var form = el.querySelector("[data-wlie-form]");
        form.reset();
        var fields = form.elements;
        fields.namedItem("row").value = button.dataset.rowId || "";
        fields.namedItem("lecture_hours").value = num(hours.lecture_total);
        fields.namedItem("seminar_hours").value = num(hours.seminar_total);
        fields.namedItem("lab_hours").value = num(hours.lab_total);
        OFFICIAL.forEach(function (name) { fields.namedItem(name).value = num(hours[name]); });
        fields.namedItem("credits").value = num(hours.credits_value) || "";
        // Sahib 2026-12-19: başlama / bitmə tarixi də dəyişdirilə bilir (server semestr və son dərs həddini yoxlayır).
        ["starts_on", "ends_on"].forEach(function (name) {
            var input = fields.namedItem(name); // tarix sahəsi olmayan köhnə modal (keş) da işləsin
            if (input) input.value = button.dataset[name === "starts_on" ? "starts" : "ends"] || "";
        });
        el.querySelector("[data-wlie-subject]").textContent = button.dataset.title || "";
        showError(el, "");
        recalc();
        window.bootstrap.Modal.getOrCreateInstance(el).show();
    }

    function payload(form) {
        var data = new FormData(form);
        data.set("action", "intensive_hours");
        var official = OFFICIAL.some(function (name) { return num(data.get(name)) > 0; });
        if (!official) OFFICIAL.forEach(function (name) { data.delete(name); });
        // QA 2026-12-19: «0» silinirdi → server dəyişməz saxlayır, amma «saxlanıldı» görünürdü; yalnız BOŞ sahə buraxılır.
        if (String(data.get("credits") || "").trim() === "") data.delete("credits");
        if (!data.get("starts_on") && !data.get("ends_on")) { data.delete("starts_on"); data.delete("ends_on"); }
        return data;
    }

    function submit(button) {
        var el = modalEl();
        var form = el && el.querySelector("[data-wlie-form]");
        if (!form) return;
        showError(el, "");
        if (String(form.elements.namedItem("reason").value || "").trim().length < MIN_REASON) {
            showError(el, el.dataset.textReason);
            form.elements.namedItem("reason").focus();
            return;
        }
        button.disabled = true;
        window.EMSCore.fetchJSON(el.dataset.actionUrl, { method: "POST", body: payload(form) })
            .then(function () {
                window.bootstrap.Modal.getOrCreateInstance(el).hide();
                if (window.EMSToast && typeof window.EMSToast.show === "function") {
                    window.EMSToast.show(el.dataset.textDone, "success");
                }
                if (window.EMSWorkloadDist) window.EMSWorkloadDist.loadRows();
            })
            .catch(function (err) {
                var body = err && err.payload;
                showError(el, (body && (body.message || body.error)) || el.dataset.textError);
            })
            .then(function () { button.disabled = false; });
    }

    function bind() {
        if (!window.EMSDelegate || bind.done) return;
        bind.done = true;
        window.EMSDelegate.on("click", "[data-wl-intensive-edit]", function (event, button) { open(button); });
        window.EMSDelegate.on("click", "[data-wlie-submit]", function (event, button) { submit(button); });
        window.EMSDelegate.on("input", "[data-wlie-official], [data-wlie-plan]", function () { recalc(); });
        window.EMSDelegate.on("submit", "[data-wlie-form]", function (event) {
            event.preventDefault();
            submit(modalEl().querySelector("[data-wlie-submit]"));
        });
    }

    if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    } else {
        document.addEventListener("DOMContentLoaded", bind);
    }
})(window, document);
