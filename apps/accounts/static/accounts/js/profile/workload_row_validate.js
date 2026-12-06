/* «Plan sətri əlavə et» — görünən xətalar (sahib 2026-12-06: «yadda saxlaya vuranda input xətalarını gözə çarpacaq
 * formada göstərmir; fənnin krediti önəmlidir, bunu yazmadan icazə vermə»).
 *
 * * `ok(form)` — «Yadda saxla» sorğusundan ƏVVƏL: fənn, kredit və (dərs sətrində) rəsmi saat boşdursa sahə qırmızı
 *   çərçivə alır, xəta formanın ÜSTÜNDƏ çıxır, modal birinci səhv sahəyə sürüşür; sorğu getmir.
 * * server xətası `[data-wl-row-error]`-ə yazılanda (hansı moduldan olursa olsun) modal ona sürüşür.
 * * sahə dəyişəndə onun qırmızı çərçivəsi və (hamısı düzələndə) üstdəki xəta silinir.
 * Server eyni qaydaları ayrıca yoxlayır (`row_credit.prepare_credit`, `official_hours.prepare_official`). */
(function (window) {
    "use strict";
    var gettext = window.gettext || function (value) { return value; };
    var api = (window.EMSWorkloadRowCheck = {});

    function num(form, name) {
        var field = form.elements[name];
        var value = field ? parseInt(String(field.value || "").trim(), 10) : 0;
        return isNaN(value) ? 0 : value;
    }

    function text(form, name) {
        var field = form.elements[name];
        return field ? String(field.value || "").trim() : "";
    }

    // Görünən hədəf: gizli native `select`-in yerinə onun komponent düyməsi.
    function target(field) {
        if (!field) return null;
        var wrap = field.closest(".bootstrap-single-select, .ems-multi-select");
        return (wrap && wrap.querySelector(".bootstrap-single-select__toggle")) || field;
    }

    function mark(field, on) {
        var node = target(field);
        if (!node) return;
        node.classList.toggle("is-invalid", !!on);
        if (field !== node) field.classList.toggle("is-invalid", !!on);
        if (on) field.setAttribute("aria-invalid", "true"); else field.removeAttribute("aria-invalid");
    }

    function errorNode(form) {
        return form.querySelector("[data-wl-row-error]");
    }

    function reveal(node) {
        if (!node || node.hidden || !node.scrollIntoView) return;
        node.scrollIntoView({ block: "center", behavior: "smooth" });
    }

    api.problems = function (form) {
        var out = [];
        var teaching = text(form, "row_kind") === "" || text(form, "row_kind") === "teaching";
        if (!text(form, "subject_id") && !text(form, "subject_text")) {
            out.push({ field: form.elements.subject_id, message: gettext("Fənni seçin və ya adını yazın.") });
        }
        var planCredit = parseInt((text(form, "credits").match(/\d+/) || ["0"])[0], 10); // server: ilk ədəd > 0
        if (teaching && num(form, "credits_value") <= 0 && !(planCredit > 0)) {
            out.push({ field: form.elements.credits_value, also: form.elements.credits,
                message: gettext("Fənnin kreditini yazın — kreditsiz plan sətri saxlanmır.") });
        }
        var official = ["official_lecture_hours", "official_seminar_hours", "official_lab_hours"];
        if (teaching && form.elements.official_lecture_hours &&
                !official.some(function (name) { return num(form, name) > 0; })) {
            out.push({ field: form.elements.official_lecture_hours,
                also: [form.elements.official_seminar_hours, form.elements.official_lab_hours],
                message: gettext("Fənnin rəsmi saatını yazın (5-ci bölmə) — ən azı bir növ.") });
        }
        return out;
    };

    api.ok = function (form) {
        if (!form) return true;
        form.querySelectorAll(".is-invalid").forEach(function (node) { node.classList.remove("is-invalid"); });
        var problems = api.problems(form);
        var box = errorNode(form);
        if (!problems.length) return true;
        problems.forEach(function (item) {
            mark(item.field, true);
            [].concat(item.also || []).forEach(function (field) { mark(field, true); });
        });
        if (box) {
            box.textContent = problems.map(function (item) { return item.message; }).join(" ");
            box.hidden = false;
        }
        var first = target(problems[0].field);
        if (first && first.scrollIntoView) first.scrollIntoView({ block: "center", behavior: "smooth" });
        if (first && first.focus) first.focus({ preventScroll: true });
        return false;
    };

    function watch() {
        var dist = window.EMSWorkloadDist;
        var form = dist && dist.q ? dist.q("[data-wl-row-form]") : document.querySelector("[data-wl-row-form]");
        var box = form && errorNode(form);
        if (!box || box.dataset.wlWatched || !window.MutationObserver) return;
        box.dataset.wlWatched = "1";
        new window.MutationObserver(function () { reveal(box); })
            .observe(box, { attributes: true, attributeFilter: ["hidden"], childList: true, characterData: true });
    }

    function bind() {
        if (!window.EMSDelegate) return;
        window.EMSDelegate.on("input", "[data-wl-row-form] input, [data-wl-row-form] textarea", clear);
        window.EMSDelegate.on("change", "[data-wl-row-form] select, [data-wl-row-form] input", clear);
    }

    // «Yadda saxla»dan sonra (sahələr artıq işarəlidir) yoxlama canlı gedir: düzələn sahənin çərçivəsi gedir,
    // hamısı düzələndə üstdəki xəta da gizlənir. Server xətası (işarəsiz) toxunulmaz qalır.
    function clear(event, field) {
        var form = field && field.closest("[data-wl-row-form]");
        if (!form || !form.querySelector(".is-invalid")) return;
        form.querySelectorAll(".is-invalid").forEach(function (node) { node.classList.remove("is-invalid"); });
        var problems = api.problems(form);
        problems.forEach(function (item) {
            mark(item.field, true);
            [].concat(item.also || []).forEach(function (node) { mark(node, true); });
        });
        var box = errorNode(form);
        if (!box) return;
        if (problems.length) {
            box.textContent = problems.map(function (item) { return item.message; }).join(" ");
        } else {
            box.hidden = true;
            box.textContent = "";
        }
    }

    if (window.EMSReady) {
        window.EMSReady.once("workload-row-validate", bind);
        window.EMSReady(watch);
    }
})(window);
