/*
 * «Plan sətri əlavə et» modalının canlı köməkçiləri (`window.EMSWorkloadRowModal`, sahib 2026-12-01).
 *
 *  • Fəsil sahəsi YOXDUR: semestr seçiləndə gizli `season` dövrün fəsli ilə yazılır və altında qeyd çıxır
 *    («Fəsil: Payız — semestrdən götürülür»). Server də fəsli dövrdən törədir (`workload.services.row_derivation`).
 *  • İxtisas seçilmir: qrupların ixtisası qeyd kimi göstərilir; server boş `specialty_id`-ni qruplardan törədir
 *    (ən çox təkrarlanan, bərabərlikdə seçimdəki ilk qrupunku — burada da eyni qayda). Əl ilə seçim «Əlavə sahələr»də.
 *  • «Cəmi» = plan × say — cəm plan × say ilə UYĞUN idisə avtomatik yenilənir; əl ilə fərqli yazılıbsa toxunulmur.
 *  • «Digər yüklər» hamısı 0 olanda yığılı açılır.
 *
 * Açılış siyahıları (`setOptions`) əsas modul `loadOptions`-dan ötürür; doldurma (`sync`) `EMSWorkloadForms.fillRow`
 * sonunda çağırılır. Dinləyicilər `EMSDelegate` ilə bir dəfə (AJAX-safe, null-safe).
 */
(function (window, document) {
    "use strict";

    var RowModal = (window.EMSWorkloadRowModal = window.EMSWorkloadRowModal || {});
    var KINDS = ["lecture", "seminar", "lab"];
    var maps = { groupSpecialty: {}, specialtyName: {}, periods: {} };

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

    function refresh(select) {
        if (window.EMSBootstrapSelect && typeof window.EMSBootstrapSelect.refresh === "function") {
            window.EMSBootstrapSelect.refresh(select);
        }
    }

    /** `options` endpoint-inin cavabı: qrup → ixtisas, ixtisas adı, dövr → fəsil. */
    RowModal.setOptions = function setOptions(payload) {
        maps = { groupSpecialty: {}, specialtyName: {}, periods: {} };
        ((payload && payload.specialties) || []).forEach(function (item) { maps.specialtyName[item.id] = item.name; });
        ((payload && payload.groups) || []).forEach(function (item) {
            if (item.specialty_id) maps.groupSpecialty[item.id] = item.specialty_id;
        });
        ((payload && payload.periods) || []).forEach(function (item) { maps.periods[item.id] = item; });
    };

    function selectedGroups(form) {
        var select = form.elements.group_ids;
        if (!select) return [];
        return Array.prototype.filter.call(select.options, function (option) { return option.selected; })
            .map(function (option) { return option.value; });
    }

    /** Qrupların ixtisasları seçim sırası ilə və server qaydası ilə törəyən TƏK dəyər (ən çox təkrarlanan). */
    RowModal.groupSpecialties = function groupSpecialties(form) {
        var order = [];
        var counts = {};
        selectedGroups(form).forEach(function (id) {
            var specialty = maps.groupSpecialty[id];
            if (!specialty) return;
            if (!counts[specialty]) order.push(specialty);
            counts[specialty] = (counts[specialty] || 0) + 1;
        });
        var best = "";
        order.forEach(function (id) { if (!best || counts[id] > counts[best]) best = id; });
        return { ids: order, derived: best };
    };

    function catalogSeason(form, key) {
        var node = form.closest("[data-profile-section-panel]");
        node = node && node.querySelector("#wl-catalog");
        try {
            var seasons = (JSON.parse((node && node.textContent) || "{}").seasons) || [];
            var found = seasons.filter(function (item) { return (item.key || item.id) === key; })[0];
            return found ? found.label : key;
        } catch (err) {
            return key;
        }
    }

    function seasonNote(form) {
        var note = form.querySelector("[data-wl-season-note]");
        var season = form.elements.season;
        var period = maps.periods[(form.elements.period_id || {}).value || ""];
        if (period && season) season.value = period.season;
        if (!note) return;
        var text = note.dataset.empty;
        if (period) text = fmt(note.dataset.template, { season: period.season_label });
        else if (season && season.value) text = fmt(note.dataset.fallback || note.dataset.template, { season: catalogSeason(form, season.value) });
        note.textContent = text;
        note.classList.toggle("is-derived", !!period);
    }

    function specialtyNote(form) {
        var note = form.querySelector("[data-wl-specialty-note]");
        if (!note) return;
        var override = (form.elements.specialty_id || {}).value || "";
        var ids = override ? [override] : RowModal.groupSpecialties(form).ids;
        var names = ids.map(function (id) { return maps.specialtyName[id] || ""; }).filter(Boolean);
        note.textContent = names.length
            ? fmt(override ? note.dataset.override : note.dataset.template, { names: names.join(", ") })
            : note.dataset.empty;
        note.classList.toggle("is-derived", !!names.length);
    }

    function field(form, attr, kind) {
        return form.querySelector("[" + attr + '="' + kind + '"]');
    }

    function product(form, kind) {
        var count = num(field(form, "data-wl-count", kind));
        if (kind === "lab" && !count) count = num(field(form, "data-wl-count", "seminar")); // `lab_groups_total`
        return num(field(form, "data-wl-plan", kind)) * count;
    }

    function markTotal(form, kind) {
        var total = field(form, "data-wl-total", kind);
        if (!total) return;
        var expected = product(form, kind);
        var synced = num(total) === expected;
        total.dataset.wlSynced = synced ? "1" : "";
        total.classList.toggle("is-manual", !synced);
        total.title = synced ? "" : fmt(total.closest("table").dataset.mismatch || "", { hours: expected });
    }

    function recompute(form, kind) {
        var total = field(form, "data-wl-total", kind);
        if (!total) return;
        if (total.dataset.wlSynced === "1") total.value = String(product(form, kind));
        markTotal(form, kind);
    }

    function otherLoads(form, open) {
        var box = form.querySelector("[data-wl-other-loads]");
        if (!box) return;
        var sum = 0;
        box.querySelectorAll("[data-wl-other]").forEach(function (input) { sum += num(input); });
        var label = box.querySelector("[data-wl-other-sum]");
        if (label) label.textContent = sum ? fmt(label.dataset.template, { hours: sum }) : "";
        if (open !== undefined) box.open = open || sum > 0;
    }

    /** Doldurmadan sonra: qeydlər, «Cəmi» uyğunluğu, yığılan bölmələr; uyğun gələn ixtisas «avtomatik»ə qaytarılır. */
    RowModal.sync = function sync(form) {
        if (!form) return;
        var specialty = form.elements.specialty_id;
        var extra = form.querySelector("[data-wl-extra-fields]");
        if (specialty && specialty.value && specialty.value === RowModal.groupSpecialties(form).derived) {
            specialty.value = ""; // qruplardan eyni dəyər törəyir — əl seçimi deyil
            refresh(specialty);
        }
        if (extra) extra.open = !!(specialty && specialty.value);
        KINDS.forEach(function (kind) { markTotal(form, kind); });
        otherLoads(form, false);
        seasonNote(form);
        specialtyNote(form);
        if (window.EMSWorkloadRowOfficial) window.EMSWorkloadRowOfficial.sync(form); // rəsmi saat (2026-12-05)
    };

    /** Plan təklifi seçiləndə: semestr boşdursa təklifin fəslinə uyğun (seçilmiş tədris ilinin) dövrü seç. */
    RowModal.planApplied = function planApplied(form, row) {
        var period = form && form.elements.period_id;
        if (period && !period.value && row && row.season) {
            var panel = form.closest("[data-profile-section-panel]");
            var year = ((panel && panel.querySelector("[data-wl-year]")) || {}).value || "";
            var match = Object.keys(maps.periods).map(function (id) { return maps.periods[id]; }).filter(function (item) {
                return item.season === row.season && (!year || item.academic_year === year);
            })[0];
            if (match) {
                period.value = match.id;
                refresh(period);
            }
        }
        if (form) {
            seasonNote(form);
            specialtyNote(form);
        }
    };

    function bind() {
        var EMSDelegate = window.EMSDelegate;
        if (!EMSDelegate) return;
        var scope = "[data-wl-row-form] ";
        EMSDelegate.on("change", scope + '[name="period_id"]', function (event, el) { seasonNote(el.form); });
        EMSDelegate.on("change", scope + '[name="group_ids"], ' + scope + '[name="specialty_id"]', function (event, el) {
            specialtyNote(el.form);
        });
        EMSDelegate.on("input", scope + "[data-wl-plan], " + scope + "[data-wl-count]", function (event, el) {
            var kind = el.dataset.wlPlan || el.dataset.wlCount;
            recompute(el.form, kind);
            if (kind === "seminar") recompute(el.form, "lab"); // lab sayı 0 olanda seminar sayı işlənir
        });
        EMSDelegate.on("input", scope + "[data-wl-total]", function (event, el) { markTotal(el.form, el.dataset.wlTotal); });
        EMSDelegate.on("input", scope + "[data-wl-other]", function (event, el) { otherLoads(el.form); });
    }

    if (typeof window.EMSReady === "function" && typeof window.EMSReady.once === "function") {
        window.EMSReady.once("workload-row-modal", bind);
    } else if (typeof window.EMSReady === "function") {
        window.EMSReady(bind);
    }
})(window, document);
