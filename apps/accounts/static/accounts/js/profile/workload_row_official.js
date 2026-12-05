/*
 * «Plan sətri» modalının 5-ci bölməsi — fənnin RƏSMİ saatı (`window.EMSWorkloadRowOfficial`, sahib 2026-12-05).
 *
 *  • Canlı xülasə: «Rəsmi: 45 s · Müəllim: 35 s · Passiv (avtomatik): 10 s» — müəllimin saatı = bölmə 4-ün PLAN
 *    sahələri (bir axın / qrup üçün), rəsmi = bu bölmə (bir qrup üçün). Rəsmi boşdursa — «məcburidir» qeydi;
 *    növ üzrə müəllimin saatı rəsmidən çoxdursa — xəbərdarlıq (server də rədd edir: `official_hours.prepare_official`).
 *  • Tədris planından fənn seçiləndə (`applyPlan`) planın kontakt saatları rəsmi sahələrə yazılır (boş sahələrə).
 *
 * `EMSWorkloadRowModal.sync` doldurmadan sonra `sync(form)` çağırır. Dinləyicilər `EMSDelegate` ilə bir dəfə
 * (AJAX-safe, null-safe).
 */
(function (window) {
    "use strict";

    var Official = (window.EMSWorkloadRowOfficial = window.EMSWorkloadRowOfficial || {});
    var KINDS = ["lecture", "seminar", "lab"];

    function fmt(template, params) {
        if (typeof window.interpolate === "function") return window.interpolate(template, params, true);
        return String(template || "").replace(/%\((\w+)\)s/g, function (_, key) {
            return params[key] == null ? "" : String(params[key]);
        });
    }

    function num(field) {
        var value = Number(field && field.value);
        return isFinite(value) && value > 0 ? value : 0;
    }

    Official.sync = function sync(form) {
        var box = form && form.querySelector("[data-wl-official-summary]");
        if (!box) return;
        var official = 0;
        var teacher = 0;
        var over = "";
        KINDS.forEach(function (kind) {
            var own = num(form.elements["official_" + kind + "_hours"]);
            var plan = num(form.elements[kind + "_plan"]);
            official += own;
            teacher += plan;
            if (!over && plan > own) over = fmt(box.dataset.over, { kind: box.dataset[kind] || kind });
        });
        var rowKind = form.elements.row_kind ? form.elements.row_kind.value : "teaching";
        var section = form.querySelector("[data-wl-official]");
        if (section) section.hidden = !!rowKind && rowKind !== "teaching";
        box.classList.toggle("is-warning", !official || !!over);
        if (!official) {
            box.textContent = box.dataset.empty;
            return;
        }
        box.textContent = over || fmt(box.dataset.template, {
            official: official,
            teacher: teacher,
            passive: Math.max(0, official - teacher),
        });
    };

    /** Tədris planı təklifi: kontakt saatları boş rəsmi sahələrə köçür (doldurulmuş dəyərə toxunulmur). */
    Official.applyPlan = function applyPlan(form, row) {
        if (!form || !row) return;
        KINDS.forEach(function (kind) {
            var field = form.elements["official_" + kind + "_hours"];
            var value = Number(row[kind + "_hours"]) || 0;
            if (field && !num(field) && value > 0) field.value = value;
        });
        Official.sync(form);
    };

    function bind() {
        var EMSDelegate = window.EMSDelegate;
        if (!EMSDelegate) return;
        var scope = "[data-wl-row-form] ";
        EMSDelegate.on(
            "input",
            scope + "[data-wl-official-kind], " + scope + "[data-wl-plan]",
            function (event, el) { Official.sync(el.form); }
        );
        EMSDelegate.on("change", scope + '[name="row_kind"]', function (event, el) { Official.sync(el.form); });
    }

    if (typeof window.EMSReady === "function" && typeof window.EMSReady.once === "function") {
        window.EMSReady.once("workload-row-official", bind);
    } else if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    }
})(window);
