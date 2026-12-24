/* Vaxtı bitən xana HƏR HALDA ekranda bağlanır (sahib 2026-12-24: «internet kəsildi, nə isə oldu — müəllim xananı aktiv
   görüb dəyişməsin; bunu ona əvvəlcədən ekranda göstərməliyik»). journal_cell_lock_timer.js-dən SONRA yüklənir.

   Əvvəl iki halda xana vaxtı bitəndən sonra da açıq qalırdı: (1) sorğu yolda ilişib / dəyər göndərilməyib — cavab
   gözlənilirdi; (2) internetsiz yazılan q/b-nin 15 dəqiqəsi ümumiyyətlə başlamırdı (yeni son an yalnız serverin
   cavabı ilə gəlirdi). İndi:
     hold(wrapper)      — göndərilməmiş dəyəri olan xana bağlanır, amma SEÇİLMİŞ dəyər ekranda qalır (`--pending`) və
                          göndərilməyə davam edir; server cavab verəndə (`update` / `refuse` / `revert`) `thaw` olunur;
     pending(wrapper)   — dəyər hələ yoldadır, növbədədir və ya yalnız brauzerdədir;
     chosen(select, ms) — son an SEÇİLMƏ anından yerində hesablanır (serverin qaydası ilə eyni, yalnız qısaldır);
     dropped(select)    — müəllim bazadakı dəyərə qayıdıb: serverin verdiyi son an bərpa olunur;
     change qapısı      — siyahı açıq qalıb / kompüter yuxudan oyanıb: vaxtı bitmiş xanada seçim qəbul edilmir. */
(function () {
    "use strict";

    var CONTROL = "form[data-jd-lock-url] select[data-jd-semselect], form[data-jd-lock-timer] select[data-jd-kscore]";
    var KEPT = ["data-jd-lock-at", "data-jd-lock-next", "data-jd-w"];
    var spans = new WeakMap(); // bağlı saxlanan vidcet → nişan
    var bases = new WeakMap(); // vidcet → serverin verdiyi son an
    var last = new WeakMap(); // select → icazəli son seçim

    function timer() {
        return window.EMSJournalCellLock;
    }

    function wrapperOf(select) {
        return select && select.closest(".jd2-semselect");
    }

    function stored(select) {
        var cell = select.closest("td");
        var orig = cell && cell.querySelector("input[data-jd-orig]");
        var raw = orig ? orig.value : "";
        return select.matches("[data-jd-kscore]") ? raw : timer().selectValue(raw);
    }

    function held(wrapper) {
        return !!wrapper && spans.has(wrapper);
    }

    // `known` — formanın dəyişən xanaları artıq hesablanıb (`sift`): böyük cədvəldə hər xana üçün yenidən sayılmasın.
    function pending(wrapper, known) {
        var auto = window.EMSJournalAutosave;
        var link = window.EMSJournalVaultLink;
        var form = wrapper.closest("form[data-jd-autosave]");
        var select = wrapper.querySelector("select");
        if (!auto || !form || !select || typeof auto.changed !== "function" || typeof auto.state !== "function") return false;
        var st = auto.state(form);
        if (st.inflight && st.flying && st.flying.has(select)) return true;
        if ((known || auto.changed(form, st)).indexOf(select) < 0) return false;
        // Vərəqin yazısı dayanıb — qeydi brauzer seyfi çatdırır; seyfdə də yoxdursa gözləniləsi heç nə yoxdur.
        return !st.stopped || !!(link && typeof link.kept === "function" && link.kept(form, select));
    }

    function sift(wrappers) {
        var auto = window.EMSJournalAutosave;
        var lists = new Map();
        return wrappers.filter(function (wrapper) {
            var form = wrapper.closest("form[data-jd-autosave]");
            if (!auto || !form || typeof auto.changed !== "function") return false;
            if (!lists.has(form)) lists.set(form, auto.changed(form, auto.state(form)));
            return pending(wrapper, lists.get(form));
        });
    }

    function hold(wrapper) {
        var select = wrapper.querySelector("select");
        if (!select || wrapper.hidden || held(wrapper)) return null;
        var span = timer().badge(wrapper, select.value);
        var form = wrapper.closest("form");
        var note = (form && form.getAttribute("data-jd-lock-msg-pending")) || "";
        span.classList.add("jd2-ro--pending");
        span.setAttribute("data-jd-pending", note);
        if (note) span.title = note;
        wrapper.hidden = true;
        spans.set(wrapper, span);
        return span;
    }

    function thaw(wrapper) {
        if (!held(wrapper)) return;
        var span = spans.get(wrapper);
        spans.delete(wrapper);
        if (span.parentNode) span.parentNode.removeChild(span);
        wrapper.hidden = false;
    }

    // ── Son an yerində ────────────────────────────────────────────────────
    function put(wrapper, name, value) {
        if (value) wrapper.setAttribute(name, value);
        else wrapper.removeAttribute(name);
    }

    function chosen(select, ms) {
        var wrapper = wrapperOf(select);
        var form = select.closest("form");
        var win = form ? Number(form.getAttribute("data-jd-win")) * 60000 : 0;
        if (!wrapper || !ms || !win || timer().override(form)) return;
        thaw(wrapper); // bağlı xanada dəyər geri götürülüb / yenidən yerləşib — vaxtı bitibsə növbəti tik yenə bağlayır
        restoreBase(wrapper); // əvvəlki yerli seçim (səhvən q/b) serverdə yoxdur — son an yalnız indiki dəyərə görədir
        var plain = select.value === "" || select.value === "ie";
        if (plain) return; // i/e-nin öz 24 saatı serverin cavabı ilə gəlir; serverin son anı yerində qalır
        var until = ms + win;
        var code = "time";
        if (select.value !== "qb" && !select.matches("[data-jd-kscore]")) {
            var th = timer().header(wrapper);
            until = Math.max(until, (th ? Number(th.getAttribute("data-jd-end")) || 0 : 0) * 1000);
            code = "score";
        }
        var known = Date.parse(wrapper.getAttribute("data-jd-lock-at") || "");
        if (known && known <= until) return;
        if (!bases.has(wrapper)) {
            bases.set(wrapper, KEPT.map(function (name) {
                return wrapper.getAttribute(name);
            }));
        }
        wrapper.setAttribute("data-jd-lock-at", new Date(until).toISOString());
        wrapper.setAttribute("data-jd-lock-next", code);
        wrapper.setAttribute("data-jd-w", String(Math.floor(ms / 1000)));
        timer().arm();
    }

    function restoreBase(wrapper) {
        if (!bases.has(wrapper)) return;
        bases.get(wrapper).forEach(function (value, i) {
            put(wrapper, KEPT[i], value);
        });
        bases.delete(wrapper);
    }

    function dropped(select) {
        var wrapper = wrapperOf(select);
        if (!wrapper) return;
        restoreBase(wrapper);
        thaw(wrapper); // «göndəriləcək» nişanı qalmasın; vaxt həqiqətən bitibsə növbəti tik adi kilid qoyur
        timer().arm();
    }

    // ── Vaxtı bitmiş xanada seçim ─────────────────────────────────────────
    function automatic() {
        var link = window.EMSJournalVaultLink;
        return timer().reverting() || !!(link && link.placing && link.placing());
    }

    function gate(event) {
        var select = event.target;
        if (!select || !select.matches || !select.matches(CONTROL)) return;
        var wrapper = wrapperOf(select);
        if (!wrapper || automatic() || timer().override(select.closest("form"))) {
            last.set(select, select.value);
            return;
        }
        var closed = held(wrapper) || (!wrapper.hidden && timer().due(wrapper));
        if (!closed || select.value === stored(select)) {
            last.set(select, select.value);
            return;
        }
        event.stopImmediatePropagation();
        timer().putBack(select, last.has(select) ? last.get(select) : stored(select));
        timer().close(wrapper, true);
    }

    window.EMSJournalCellFreeze = {
        held: held, pending: pending, sift: sift, hold: hold, thaw: thaw, chosen: chosen, dropped: dropped,
        settled: function (wrapper) { bases.delete(wrapper); }, // serverin yeni son anı gəldi
    };
    if (!timer()) return;
    window.addEventListener("change", gate, true); // xananın bütün işləyicilərindən əvvəl
})();
