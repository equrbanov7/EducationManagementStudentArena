/* Dərs modalı — növ üzrə saat göstəricisi və dolmuş növün bağlanması (sahib 2026-12-11 / 2026-12-23).

   «DƏRS TİPİ» seçiminin altında seçilmiş növün sətri görünür: «Seminar: 28 / 30 saat keçilib — qalan 2 saat (1 dərs)».
   Alt qruplu növdə hər alt qrupun öz sətri var (`data-group`); alt qrup seçiləndə yalnız onunku qalır. Rəqəmlər
   serverdədir (lesson_hours_cap.modal_budgets — həddi yoxlayan EYNİ hesab), JS heç nə hesablamır:
   * YENİ dərsdə saatı dolmuş növ (`data-kind-full`) siyahıda bağlıdır. «Passiv» saat seçilibsə açılır — passiv dərs
     həddə düşmür. Hazırda seçili növ heç vaxt bağlanmır: bağlı variant formada göndərilmir, dərs səhv növlə yazılardı;
   * seçilmiş növ doludursa və ya qalan saat seçilən saatdan azdırsa forma göndərilmir (yazılan mətn itməsin);
   * REDAKTƏDƏ və başqa müəllimin adına açılan dərsdə (hesab onun payı deyil) heç nə bağlanmır — server yoxlayır.
   AJAX-safe: EMSDelegate (dəyişiklik) + EMSReady.once (modal açılışı, göndəriş). */
(function () {
    "use strict";

    var MODAL = "[data-jd-lesson-modal]";
    var WARN = "jd-field-hint--warn";

    function each(root, selector, fn) {
        Array.prototype.forEach.call(root.querySelectorAll(selector), fn);
    }

    function value(modal, selector) {
        var field = modal.querySelector(selector);
        return field ? String(field.value || "") : "";
    }

    function budgets(modal, kind) {
        return Array.prototype.filter.call(modal.querySelectorAll("[data-jd-kind-budget]"), function (hint) {
            return hint.getAttribute("data-jd-kind-budget") === kind;
        });
    }

    function group(modal, kind) {
        if (kind === "lab") return value(modal, "[data-jd-lesson-lab-group]");
        if (kind === "seminar") return value(modal, "[data-jd-lesson-seminar-group]");
        return "";
    }

    /** Hədd bu dərsə aiddirmi: yeni, passiv olmayan, hesabı göstərilən müəllimin dərsi. */
    function enforced(modal) {
        if (value(modal, "[data-jd-lesson-action]") === "update_lesson") return false;
        if (value(modal, "[data-jd-lesson-hours]").toLowerCase().indexOf("p") === 0) return false;
        var hint = modal.querySelector("[data-jd-kind-budget]");
        var teacher = value(modal, "[data-jd-lesson-instructor]");
        return Boolean(hint) && (!teacher || teacher === hint.getAttribute("data-teacher"));
    }

    /** Seçilmiş dərsin sığmadığı sətirlər (boş siyahı — göndərmək olar). */
    function exceeded(modal) {
        if (!enforced(modal)) return [];
        var kind = value(modal, "[data-jd-lesson-kind]");
        var picked = group(modal, kind);
        var hours = Number(value(modal, "[data-jd-lesson-hours]")) || 0;
        // Lab-da alt qrup məcburidir (ayrıca yoxlanır); seminar «Bütün qrup» — hər alt qrupun saatına yazılır.
        if (kind === "lab" && !picked && budgets(modal, kind).length > 1) return [];
        return budgets(modal, kind).filter(function (hint) {
            var own = hint.getAttribute("data-group") || "";
            if (own && picked && own !== picked) return false;
            return hint.hasAttribute("data-full") || Number(hint.getAttribute("data-left")) < hours;
        });
    }

    function sync(modal) {
        if (!modal) return;
        var select = modal.querySelector("[data-jd-lesson-kind]");
        var kind = select ? select.value : "";
        var picked = group(modal, kind);
        each(modal, "[data-jd-kind-budget]", function (hint) {
            var own = hint.getAttribute("data-group") || "";
            var show = hint.getAttribute("data-jd-kind-budget") === kind && (!own || !picked || own === picked);
            if (hint.hidden === show) hint.hidden = !show;
        });
        var over = exceeded(modal);
        each(modal, "[data-jd-kind-budget]", function (hint) {
            hint.classList.toggle(WARN, hint.hasAttribute("data-full") || over.indexOf(hint) !== -1);
        });
        if (!select) return;
        var active = enforced(modal);
        var closed = false;
        Array.prototype.forEach.call(select.options, function (option) {
            var full = active && budgets(modal, option.value).some(function (hint) {
                return hint.hasAttribute("data-kind-full");
            });
            if (full) closed = true;
            var disabled = full && option.value !== kind;
            if (option.disabled !== disabled) option.disabled = disabled;
        });
        var passive = modal.querySelector("[data-jd-kind-passive-hint]");
        if (passive && passive.hidden === closed) passive.hidden = !closed;
    }

    window.EMSDelegate.on("change", MODAL + " [data-jd-lesson-form]", function (event, form) {
        sync(form.closest(MODAL));
    });

    function bind() {
        document.addEventListener("jd:lesson-modal-open", function (event) {
            var modal = event.target;
            if (modal && modal.matches && modal.matches(MODAL)) sync(modal);
        });
        document.addEventListener(
            "submit",
            function (event) {
                var form = event.target;
                if (!form || !form.matches || !form.matches("[data-jd-lesson-form]")) return;
                var modal = form.closest(MODAL);
                if (!modal || (event.submitter && event.submitter.name === "do_delete")) return;
                sync(modal);
                var over = exceeded(modal);
                if (!over.length) return;
                event.preventDefault();
                event.stopImmediatePropagation();
                over[0].setAttribute("role", "alert");
                if (typeof over[0].scrollIntoView === "function") over[0].scrollIntoView({ block: "center" });
            },
            true
        );
    }

    if (window.EMSReady && typeof window.EMSReady.once === "function") {
        window.EMSReady.once("jd-lesson-kind-budget", bind);
    } else {
        bind();
    }

    window.EMSJournalKindBudget = { sync: sync, exceeded: exceeded };
})();
