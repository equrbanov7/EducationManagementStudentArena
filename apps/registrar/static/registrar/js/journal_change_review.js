/* Müəllimin seçimi GÖZLƏMƏDƏN yazılır (sahib 2026-12-25: «müəllimin diqqətinə güvənmə»). Əvvəlki təsdiq pəncərəsi
   özü itki yaradırdı: «İmtina» susmaya görə seçili idi, pəncərə açıq ikən gələn cavab təsdiqlənmiş seçimi səssiz
   atırdı. İndi mövcud bal / q/b başqa dəyərlə əvəz olunanda yalnız GÖRÜNƏN bildiriş çıxır (kim, nədən nəyə) —
   müəllim səhv tələbəyə yazdığını dərhal görür və xananı yenidən seçir; köhnə dəyər jurnal tarixçəsində qalır.

   Bildiriş doğru və sakit olmalıdır (QA 2026-12-25):
     * «nədən» — JURNALDAKI dəyərdir (xananın `orig`-i; avtomatik yazısı olmayan səhifədə açılışdakı dəyər), ekrandakı
       yazılmamış ara seçim yox;
     * eyni xanada ardıcıl seçimlər BİR bildiriş verir — son dəyər üçün (`WAIT_MS` sakitlikdən sonra); müəllim jurnaldakı
       dəyərə qayıdıbsa və ya proqram xananı geri qaytarıbsa (kilid, rədd, seyf) bildiriş çıxmır;
     * dərs xanasında «→ —» deyilmir: dolu xananı boşaltmağı server müəllimə yazmır, xana geri qayıdır. İstisna —
       «Data bərpası» (`form[data-jd-full-edit]`) və Midterm (orada bal həqiqətən silinir). */
(function () {
    "use strict";
    if (window.EMSJournalReview) return;
    window.EMSJournalReview = true;
    const selector = "select[data-jd-semselect],select[data-jd-kscore],select[data-joint-attendance]";
    const WAIT_MS = 700;
    const loaded = new WeakMap(); // xana → səhifə açılanda dəyəri
    const waiting = new WeakMap(); // xana → { timer, from }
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
    function quiet() {
        const locks = window.EMSJournalCellLock;
        const link = window.EMSJournalVaultLink;
        return (locks && locks.reverting && locks.reverting()) || (link && link.placing && link.placing());
    }
    // Jurnaldakı dəyər, seçimin öz dilində («status|bal» → q/b · i/e · bal).
    function stored(el) {
        const td = el.closest("td");
        const orig = td && td.querySelector("input[data-jd-orig]");
        if (!orig) return loaded.get(el) || "";
        if (el.matches("[data-jd-kscore]")) return orig.value;
        const bits = orig.value.split("|");
        if (el.matches("[data-joint-attendance]")) return bits[0];
        return bits[0] === "absent" ? "qb" : bits[1] || (bits[0] === "present" ? "ie" : "");
    }
    function clearable(el) {
        return !el.matches("[data-jd-semselect]") || !!el.closest("form[data-jd-full-edit]");
    }
    function announce(el) {
        const from = waiting.get(el).from;
        waiting.delete(el);
        const now = el.value;
        // Yalnız mövcud bal və ya q/b əvəz olunanda (i/e → bal adi axındır).
        if (!el.isConnected || !from || from === now || from === "ie" || from === "present") return;
        if (now === "" && !clearable(el)) return;
        if (window.EMSToast && typeof window.EMSToast.show === "function") {
            window.EMSToast.show([context(el), label(from) + " → " + label(now)].filter(Boolean).join(": "), "info", 6000);
        }
    }
    document.querySelectorAll(selector).forEach(el => loaded.set(el, el.value));
    window.addEventListener("change", event => {
        const el = event.target;
        if (!el.matches?.(selector)) return;
        const pending = waiting.get(el);
        if (pending) window.clearTimeout(pending.timer);
        waiting.delete(el);
        if (quiet()) return; // proqramın qaytardığı dəyər seçim deyil — gözləyən bildiriş də ləğv olunur
        // Ardıcıl seçimlərdə «nədən» ilk seçimdən ƏVVƏL jurnalda olandır: arada gələn cavab `orig`-i dəyişə bilər.
        const from = pending ? pending.from : stored(el);
        waiting.set(el, { from, timer: window.setTimeout(() => announce(el), WAIT_MS) });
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
