/* Müəllimin seçimini dəyişməzdən əvvəl yoxla. Server cavabı, kilid, qaralama
   və digər proqramlı dəyişikliklər müəllimin yeni seçimi deyil. */
(function () {
    "use strict";
    if (window.EMSJournalReview) return;
    window.EMSJournalReview = true;
    const selector = "select[data-jd-semselect],select[data-jd-kscore],select[data-joint-attendance]";
    const previous = new WeakMap();
    const approved = new WeakSet();
    const label = value => {
        if (value === "present" || value === "ie") return "i/e";
        if (value === "absent" || value === "qb") return "q/b";
        return value || "—";
    };
    function column(el) {
        const td = el.closest("td,th");
        const table = el.closest("table");
        const head = table && table.tHead && table.tHead.rows[0];
        const th = head && td && head.cells[td.cellIndex];
        return (th && th.getAttribute("data-jd-hint-col")) || "";
    }
    function context(el) {
        const row = el.closest("tr");
        const name = row && row.querySelector(".jd2-stu-name");
        return el.getAttribute("aria-label") || [name && name.textContent.trim(), column(el)].filter(Boolean).join(" · ");
    }
    function ask(event, body, apply, action) {
        event.preventDefault();
        event.stopImmediatePropagation();
        window.EMSConfirm.open({ title: gettext("Təsdiq"), body: body, confirmLabel: action, danger: true }).then(ok => {
            if (ok) apply();
        });
    }
    function replay(button) {
        approved.add(button);
        try { button.click(); } finally { approved.delete(button); }
    }
    function emptyCells(button) {
        return Array.from(button.closest("table").querySelectorAll("select[data-jd-semselect]"))
            .filter(el => el.dataset.lesson === button.dataset.lesson && !el.disabled && !el.value &&
                !el.closest("td")?.querySelector("[data-jd-orig]")?.value);
    }
    function reviewBulk(event, button) {
        const cells = emptyCells(button);
        if (!cells.length) return;
        const body = [column(button), gettext("Tələbə sayı") + " · " + cells.length, "— → " + label(button.dataset.jdBulk)];
        ask(event, body.filter(Boolean).join("\n"), () => {
            if (!button.isConnected || button.disabled) return;
            const current = emptyCells(button);
            if (current.length === cells.length && cells.every((el, i) => el === current[i])) replay(button);
        }, cells.length + " × " + label(button.dataset.jdBulk));
    }
    function review(event, select, before, after, apply) {
        const score = select.closest("[data-joint-cell]")?.querySelector("[data-joint-score]");
        const old = score && before === "present" && score.value !== "" ? score.value : before;
        if (!old || before === after || (old === "ie" && after && after !== "qb")) return;
        const snapshot = score && score.value;
        const original = select.closest("td")?.querySelector("[data-jd-orig]");
        const base = original && original.value;
        // Təsdiq zamanı əvvəlki seçimə server cavabı gələ bilər.
        const acknowledged = before === "ie" ? "present|" : before === "qb" ? "absent|" :
            select.matches("[data-jd-semselect]") ? "present|" + before : before;
        select.value = before;
        ask(event, context(select) + "\n" + label(old) + " → " + label(after), () => {
            if (!select.isConnected || select.disabled || select.value !== before) return;
            if ((score && score.value !== snapshot) || (original && original.value !== base && original.value !== acknowledged)) return;
            apply();
            if (select.form && window.EMSJournalFormGuard) window.EMSJournalFormGuard.mark(select.form);
        }, label(old) + " → " + label(after));
    }
    // Bootstrap menyusu native change-i özü yaradır. Dəyər yazılmadan əvvəl soruş.
    document.addEventListener("click", event => {
        const button = event.target.closest?.("[data-jd-bulk],.bootstrap-single-select__option");
        if (!button || approved.has(button) || button.disabled) return;
        if (button.hasAttribute("data-jd-bulk")) {
            if (button.closest("table")) reviewBulk(event, button);
            return;
        }
        const select = button.closest(".bootstrap-single-select")?.querySelector(selector);
        if (!select || select.disabled) return;
        const target = button.dataset.value;
        review(event, select, select.value, target, () => {
            if (button.isConnected && button.dataset.value === target) replay(button);
        });
    }, true);
    // Birgə jurnalda bal ayrıca number sahəsidir. Müəllim yazıb qurtaranda,
    // göndərişdən əvvəl əvvəlki balı dəyişən bütün sətirləri bir dəfə göstər.
    function replacements(form) {
        const changes = [];
        form.querySelectorAll("[data-joint-score]").forEach(field => {
            const editor = field.closest("[data-joint-cell]");
            const orig = editor?.querySelector('input[name^="orig__"]');
            const old = orig && orig.value.split("|")[1];
            if (field.disabled || !old || (field.value !== "" && Number(old) === Number(field.value))) return;
            changes.push(context(field) + " · " + old + " → " + (field.value || "i/e"));
        });
        return changes.join("\n");
    }
    window.addEventListener("submit", event => {
        const form = event.target;
        if (!form.matches?.("[data-joint-marks-form]") || approved.has(form)) return;
        const changes = replacements(form);
        if (!changes) return;
        ask(event, changes, () => {
            if (!form.isConnected || replacements(form) !== changes) return;
            approved.add(form);
            try { form.requestSubmit(); } finally { approved.delete(form); }
        });
    }, true);
    // Native klaviatura və mobil seçim. Avtomatik bərpa da son görünən dəyəri yeniləyir.
    document.querySelectorAll(selector).forEach(el => previous.set(el, el.value));
    window.addEventListener("change", event => {
        const el = event.target;
        if (!el.matches?.(selector)) return;
        const next = el.value;
        if (event.isTrusted && previous.has(el)) {
            review(event, el, previous.get(el), next, () => {
                el.value = next;
                el.dispatchEvent(new Event("change", { bubbles: true }));
            });
        }
        previous.set(el, el.value);
    }, true);
})();

// Boş xana q/b və ya iştirak kimi təxmin edilmir. Müəllim birbaşa boş xanaya keçə bilər.
(function () {
    "use strict";
    document.querySelectorAll("[data-jd-empty-next]").forEach(button => {
        const form = button.closest("form");
        if (!form || button.dataset.ready) return;
        button.dataset.ready = "1";
        const count = button.querySelector("b");
        const bar = form.querySelector("[data-jd-save-summary]");
        const clean = bar?.dataset.msgClean;
        const saved = form.querySelector("[data-jd-autosave-status]")?.dataset.msgSaved;
        let last = null;
        let queued = false;
        function scan() {
            queued = false;
            const empty = Array.from(form.querySelectorAll("select[data-jd-semselect],select[data-jd-kscore]"))
                .filter(el => !el.disabled && el.value === "" && !el.closest("[hidden]"));
            button.hidden = !empty.length;
            count.textContent = String(empty.length);
            if (clean && saved) {
                bar.dataset.msgClean = empty.length ? saved : clean;
                if (bar.dataset.state === "clean") bar.textContent = bar.dataset.msgClean;
            }
            return empty;
        }
        function schedule() {
            if (!queued) {
                queued = true;
                window.setTimeout(scan, 0);
            }
        }
        button.addEventListener("click", () => {
            const empty = scan();
            if (!empty.length) return;
            const el = empty[(empty.indexOf(last) + 1) % empty.length];
            last = el;
            const wrapper = el.closest(".bootstrap-single-select");
            const target = wrapper?.querySelector(".dropdown-toggle") || el;
            target.scrollIntoView({ block: "center", inline: "center" });
            target.focus({ preventScroll: true });
            const td = el.closest("td");
            if (td) {
                td.classList.add("jd-empty-target");
                window.setTimeout(() => td.classList.remove("jd-empty-target"), 2000);
            }
        });
        form.addEventListener("change", schedule);
        const table = form.querySelector("table");
        if (table) new MutationObserver(changes => {
            if (changes.some(m => m.target.matches("select,tbody,.jd2-semselect"))) schedule();
        }).observe(table, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
        scan();
    });
})();
